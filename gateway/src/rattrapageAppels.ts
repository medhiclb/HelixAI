import { randomBytes } from "node:crypto";
import { appelsDansLeTexte, appelsLus, empreinteAppel } from "./petitsModeles.ts";

/**
 * Les appels d'outils écrits dans le texte, rattrapés sur le relais de Helix
 * Code (15/12/2026).
 *
 * Signalé par une personne qui essayait de petits modèles locaux dans
 * OpenCode (gpt-oss 20B et d'autres) : « ils n'arrivent pas à utiliser les
 * outils ». L'erreur la plus courante d'un modèle local dans une boucle
 * d'outils est d'**écrire** l'appel (`<tool_call>{…}</tool_call>`, le XML
 * `<function=…>` de Qwen3.5, ou une réponse qui n'est qu'un objet JSON) au
 * lieu de le faire : l'agent reçoit du texte, croit la réponse finie, et rien
 * ne se passe. Cowork rattrape ces appels depuis le 27/09/2026 (chat.ts,
 * `appelsDansLeTexte`) ; le relais de Code, lui, retransmettait le flux octet
 * pour octet, et OpenCode s'arrêtait sur ce texte.
 *
 * Ici, le flux part toujours tel quel, morceau par morceau, sauf la ligne
 * finale `data: [DONE]`, gardée jusqu'à la fin. Si le moteur n'a fait aucun
 * vrai appel et que sa réponse (ou, réponse vide, sa réflexion) en écrit un
 * vers un outil **proposé par OpenCode**, un morceau de plus porte cet appel,
 * au format de l'API, avec la raison de fin `tool_calls` : OpenCode l'exécute,
 * avec sa propre barrière d'approbation, comme un appel du modèle. Le texte de
 * l'appel reste visible dans la réponse : il est déjà parti.
 *
 * Même garde que Cowork (SECURITE.md § 41) : un appel qui ne fait que recopier
 * un appel écrit dans ce que le modèle a lu (un fichier, un résultat de
 * commande, la demande) n'est pas lancé.
 */
export class RattrapageAppels {
  private tampon = "";
  private contenu = "";
  private reflexion = "";
  private vraiAppel = false;
  private finRetenue = false;
  private id = "";
  private modele = "";
  private cree = 0;
  /** Nombre d'appels rattrapés à la fin (pour le journal). */
  rattrapes: string[] = [];

  private readonly noms: string[];
  private readonly messages: unknown[];

  // Sans propriétés de paramètres : la passerelle tourne en TypeScript « dépouillé » (node --strip-types).
  constructor(noms: string[], messages: unknown[]) {
    this.noms = noms;
    this.messages = messages;
  }

  /** Le texte reçu du moteur ; rend ce qui part tout de suite vers le client. */
  pousser(texte: string): string {
    this.tampon += texte;
    let sortie = "";
    for (;;) {
      const m = /\r?\n\r?\n/.exec(this.tampon);
      if (!m) break;
      const evenement = this.tampon.slice(0, m.index);
      this.tampon = this.tampon.slice(m.index + m[0].length);
      sortie += this.traiter(evenement, m[0]);
    }
    return sortie;
  }

  /** La fin du flux : le reste, l'appel rattrapé s'il y en a un, puis `[DONE]` s'il avait été retenu. */
  finir(): string {
    let sortie = "";
    if (this.tampon.trim()) sortie += this.traiter(this.tampon, "\n\n");
    this.tampon = "";
    const appels = this.appels();
    if (appels.length > 0) {
      this.rattrapes = appels.map((a) => a.name);
      const suffixe = randomBytes(6).toString("hex");
      const base = { id: this.id || `chatcmpl-helix-${suffixe}`, object: "chat.completion.chunk", created: this.cree || Math.floor(Date.now() / 1000), model: this.modele };
      const appel = {
        ...base,
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: appels.map((a, k) => ({ index: k, id: `helix_texte_${suffixe}_${k}`, type: "function", function: { name: a.name, arguments: a.args } })),
            },
            finish_reason: null,
          },
        ],
      };
      const fin = { ...base, choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] };
      sortie += `data: ${JSON.stringify(appel)}\n\ndata: ${JSON.stringify(fin)}\n\n`;
    }
    if (this.finRetenue) sortie += "data: [DONE]\n\n";
    return sortie;
  }

  private traiter(evenement: string, separateur: string): string {
    const donnees = evenement
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .join("\n");
    if (donnees === "[DONE]") {
      this.finRetenue = true;
      return "";
    }
    if (donnees) this.observer(donnees);
    return evenement + separateur;
  }

  private observer(donnees: string): void {
    let json: unknown;
    try {
      json = JSON.parse(donnees);
    } catch {
      return;
    }
    const c = json as {
      id?: unknown;
      model?: unknown;
      created?: unknown;
      choices?: { delta?: { content?: unknown; reasoning_content?: unknown; reasoning?: unknown; tool_calls?: unknown } }[];
    } | null;
    if (!c || typeof c !== "object") return;
    if (typeof c.id === "string" && !this.id) this.id = c.id;
    if (typeof c.model === "string" && !this.modele) this.modele = c.model;
    if (typeof c.created === "number" && !this.cree) this.cree = c.created;
    const delta = Array.isArray(c.choices) ? c.choices[0]?.delta : undefined;
    if (!delta) return;
    if (Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0) this.vraiAppel = true;
    // Bornes : `appelsDansLeTexte` ne lit pas au-delà de 400 000 caractères.
    if (typeof delta.content === "string" && this.contenu.length < 400_000) this.contenu += delta.content;
    const pense = typeof delta.reasoning_content === "string" ? delta.reasoning_content : typeof delta.reasoning === "string" ? delta.reasoning : "";
    if (pense && this.reflexion.length < 400_000) this.reflexion += pense;
  }

  private appels(): { name: string; args: string }[] {
    if (this.vraiAppel || this.noms.length === 0) return [];
    let ecrits = appelsDansLeTexte(this.contenu, this.noms);
    if (ecrits.length === 0 && !this.contenu.trim() && this.reflexion) ecrits = appelsDansLeTexte(this.reflexion, this.noms);
    if (ecrits.length === 0) return [];
    const lus = appelsLus(this.messages, this.noms);
    return ecrits.filter((e) => !lus.has(empreinteAppel(e)));
  }
}
