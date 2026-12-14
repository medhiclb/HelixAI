import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "./endpoint";
import { t } from "@/lib/i18n";

/**
 * Sous-agents personnalisés de l'écran Code (gateway/src/sousAgentsCode.ts,
 * 14/12/2026). L'instance les garde, chiffrés, et ne rend à chacun que les
 * siens ; c'est elle qui écrit leurs droits pour OpenCode. L'écran ne fait que
 * les décrire.
 */

export type OutilSousAgent = "lire" | "chercher" | "modifier" | "commandes" | "web" | "connecteurs";
export const OUTILS: OutilSousAgent[] = ["lire", "chercher", "modifier", "commandes", "web", "connecteurs"];

export interface SousAgent {
  id: string;
  nom: string;
  description: string;
  consigne: string;
  outils: OutilSousAgent[];
  extensions: string[];
  modele?: string;
  exemple?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DonneesSousAgent {
  nom: string;
  description: string;
  consigne: string;
  outils: OutilSousAgent[];
  extensions: string[];
  /** Vide : celui de la session. */
  modele: string;
  exemple?: string;
}

export interface ModeleProposable {
  uid: string;
  nom: string;
  fournisseur: string;
  /**
   * Un modèle de la machine (14/12/2026) : `tient` dit s'il se charge en
   * mémoire à côté du modèle de la session ; sinon `raison`, chiffrée par
   * l'instance (« 14 Go demandés, 10 Go disponibles »). L'instance refait le
   * calcul à l'enregistrement et au lancement du sous-agent.
   */
  local?: boolean;
  tient?: boolean;
  raison?: string;
}

/** Mêmes bornes que l'instance, pour le dire avant l'envoi. Celles de l'instance font foi. */
export const BORNES = { nom: 40, description: 300, consigne: 6000, parCompte: 20 } as const;

/** Les noms que l'instance refuse : ceux de l'agent de code et de ses sous-agents livrés. */
export const NOMS_RESERVES = ["build", "plan", "general", "explore", "compaction", "title", "summary"];
export const NOM_SUR = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Le nom d'un sous-agent personnalisé à partir de son nom chez OpenCode
 * (`relecteur-u1a2b3c4d`, le suffixe désigne son auteur) ; rien pour un
 * sous-agent livré (`general`, `explore`).
 */
export function nomSousAgent(cle: unknown): string | undefined {
  return typeof cle === "string" ? /^([a-z0-9]+(?:-[a-z0-9]+)*)-u[0-9a-f]{8}$/.exec(cle)?.[1] : undefined;
}

/** Un nom proposé à partir d'un texte libre : minuscules sans accent, tirets. */
export function nomPropose(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, BORNES.nom)
    .replace(/-+$/, "");
}

export function libelleOutil(o: OutilSousAgent): { titre: string; detail: string } {
  switch (o) {
    case "lire":
      return { titre: t("Lire"), detail: t("Ouvrir les fichiers du projet et lister les dossiers.") };
    case "chercher":
      return { titre: t("Chercher"), detail: t("Trouver des fichiers et chercher dans le code.") };
    case "modifier":
      return { titre: t("Modifier et écrire"), detail: t("Changer et créer des fichiers, après votre accord selon le niveau d'approbation.") };
    case "commandes":
      return { titre: t("Commandes"), detail: t("Lancer des commandes (tests, compilation, git), après votre accord.") };
    case "web":
      return { titre: t("Web"), detail: t("Lire des pages web, après votre accord.") };
    case "connecteurs":
      return { titre: t("Connecteurs"), detail: t("Utiliser les connecteurs branchés (Drive, courrier, agenda...), avec les mêmes approbations que l'agent.") };
  }
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}

const poster = (chemin: string, corps: unknown) =>
  apiFetch(chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

export interface EtatSousAgents {
  sousAgents: SousAgent[];
  modeles: ModeleProposable[];
  /** Place que deux modèles de la machine peuvent se partager ; `reference` : le modèle de session pris pour le calcul. */
  memoire?: { disponibleGo: number; ou: "unifiee" | "carte" | "vive"; reference?: string };
  /** L'agent de code n'a pas encore relu les derniers changements. */
  enAttente: boolean;
}

export async function chargerSousAgents(): Promise<EtatSousAgents> {
  return lire<EtatSousAgents>(await apiFetch("/helix/code/sous-agents"));
}

export async function creerSousAgent(d: DonneesSousAgent): Promise<SousAgent> {
  return (await lire<{ sousAgent: SousAgent }>(await poster("/helix/code/sous-agents", d))).sousAgent;
}

export async function modifierSousAgent(id: string, d: Partial<DonneesSousAgent>): Promise<SousAgent> {
  return (await lire<{ sousAgent: SousAgent }>(await poster(`/helix/code/sous-agents/${encodeURIComponent(id)}`, d))).sousAgent;
}

export async function supprimerSousAgent(id: string): Promise<void> {
  await lire(await poster(`/helix/code/sous-agents/${encodeURIComponent(id)}/supprimer`, {}));
}

/**
 * Trois exemples, proposés et jamais imposés : ajoutés seulement si l'on
 * clique, puis modifiables comme les autres.
 */
export function exemplesDeSousAgents(): (DonneesSousAgent & { exemple: string })[] {
  return [
    {
      exemple: "relecteur",
      nom: "relecteur",
      description: t("Relit du code déjà écrit et signale les erreurs, les cas oubliés et les risques, sans rien modifier. À appeler après une modification importante."),
      consigne: t("Relis le code indiqué dans la tâche. Cherche les erreurs, les cas limites oubliés, les problèmes de sécurité et ce qui contredit le reste du projet. Ne modifie rien. Rends une liste courte, du plus grave au moins grave, avec pour chaque point le fichier, la ligne et la correction proposée."),
      outils: ["lire", "chercher"],
      extensions: [],
      modele: "",
    },
    {
      exemple: "testeur",
      nom: "testeur",
      description: t("Lance les tests et les contrôles du projet, et rend ce qui échoue avec la cause probable. À appeler après une modification, pour vérifier."),
      consigne: t("Trouve comment le projet se teste (package.json, Makefile, pytest, README), lance les tests et les contrôles utiles, puis rends le résultat : ce qui passe, ce qui échoue, et pour chaque échec la cause probable avec le fichier en cause. Ne modifie aucun fichier."),
      outils: ["lire", "chercher", "commandes"],
      extensions: [],
      modele: "",
    },
    {
      exemple: "documentaliste",
      nom: "documentaliste",
      description: t("Écrit ou met à jour la documentation du projet (fichiers .md) à partir du code. À appeler quand une fonction change ou qu'un guide manque."),
      consigne: t("Lis le code concerné et écris ou mets à jour la documentation en Markdown : à quoi sert chaque partie, comment l'utiliser, un exemple. Écris des phrases simples et ne décris que ce que le code fait vraiment. Ne touche qu'aux fichiers .md."),
      outils: ["lire", "chercher", "modifier"],
      extensions: ["md"],
      modele: "",
    },
  ];
}

/* ---------------------------------- hook ---------------------------------- */

/**
 * L'état des sous-agents. `null` tant que rien n'est arrivé ; une lecture
 * ratée laisse l'état d'avant en place, jamais une liste vide à sa place
 * (règle du projet). `actif` à faux : rien n'est demandé.
 */
export function useSousAgents(actif = true) {
  const [etat, setEtat] = useState<EtatSousAgents | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const recharger = useCallback(async () => {
    try {
      setEtat(await chargerSousAgents());
      setErreur(null);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => {
    if (actif) void recharger();
  }, [actif, recharger]);
  return { etat, erreur, recharger };
}
