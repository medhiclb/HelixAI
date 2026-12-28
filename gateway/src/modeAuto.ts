import { db } from "./db.ts";
import { pinnedModel } from "./deployment.ts";
import { t, tf } from "./langue.ts";
import { noteDuModeleServi } from "./notesModeles.ts";
import { besoinDe, machine, modeleLocal, tiennentEnsemble } from "./placeModeles.ts";
import { models } from "./router.ts";
import { estDefaillant } from "./santeModeles.ts";
import type { ModelInfo } from "./types.ts";

/**
 * Le mode « Auto » du Chat choisit selon la question (28/12/2026).
 *
 * Jusqu'ici « Auto » prenait le modèle déjà en mémoire, quelle que soit la
 * demande. Il garde ce choix pour une question simple, et passe à un modèle
 * plus capable pour du code, un long document ou un raisonnement, si la
 * machine en a un et si l'écart en vaut la peine.
 *
 * Ce qui a guidé les règles :
 *  - changer de modèle coûte de quelques secondes à une minute. On ne monte
 *    donc que pour une demande qui le mérite, on ne redescend jamais (le
 *    modèle capable, une fois là, sert aussi aux questions simples), et deux
 *    changements sont espacés de `REPOS_MS` : deux collègues sur la même
 *    instance ne doivent pas se renvoyer la mémoire à chaque message ;
 *  - jamais un modèle branché par une clé (payant), entraîné ici, défaillant
 *    sur cette machine, d'un autre moteur, ou trop gros pour elle ;
 *  - un programme juge la demande, pas un modèle : ce tri doit être immédiat,
 *    et ne rien envoyer nulle part ;
 *  - le profil de déploiement et un modèle choisi à la main priment toujours.
 */

export type Besoin = "code" | "document" | "raisonnement";

/** Au-delà, le texte est un document à lire, plus une question. Environ 2 000 jetons. */
const LONG = 8_000;
const REPOS_MS = 3 * 60_000;
/** Sous ce débit mesuré, un modèle plus juste fait trop attendre pour être choisi d'office. */
const DEBIT_MIN = 5;

/** Les noms de langages et d'outils s'écrivent pareil dans toutes les langues de l'interface. */
const NOMS_CODE = /\b(python|javascript|typescript|java|php|sql|html|css|regex|c\+\+|c#|golang|kotlin|swift|bash|powershell|docker|react|node\.js|vba|json|xml|yaml|stack ?trace|traceback)\b/i;
const SIGNES_CODE = /```|^\s*(import|from|const|let|def|class|function|public|SELECT|#include)\b.*[({;:=]|=>|<\/[a-z]+>/m;
const MOTS_RAISONNEMENT = [
  // « \b » ne connaît que l'ASCII : rien d'accentué au bord d'un mot.
  /\b(analyse[rz]?|compare[rz]?|démontre[rz]?|raisonne|calcule[rz]?|tape par étape|avantages et inconvénients|stratégi(e|que))/i,
  /\b(analy[sz]e|compare|prove|reason|calculate|step by step|pros and cons|trade-?offs?|strategy)\b/i,
  /\b(analiza|analizar|compara|comparar|demuestra|calcula|paso a paso|ventajas y desventajas|estrategia)\b/i,
  /\b(analysiere|vergleiche|beweise|berechne|schritt für schritt|vor- und nachteile|strategie)\b/i,
  /分析|比较|比較|证明|計算|计算|一步一步|段階的|利弊|戦略|策略/,
  /(проанализируй|сравни|докажи|рассчитай|вычисли|шаг за шагом|стратеги)/i,
  /(حلل|حلّل|قارن|برهن|احسب|خطوة بخطوة|استراتيجية)/,
  /(विश्लेषण|तुलना|सिद्ध|गणना|चरण दर चरण|रणनीति)/,
];

function texteDe(contenu: unknown): string {
  if (typeof contenu === "string") return contenu;
  if (!Array.isArray(contenu)) return "";
  return contenu.map((p) => (p && typeof p === "object" && typeof (p as { text?: unknown }).text === "string" ? (p as { text: string }).text : "")).join("\n");
}

/** Pur : ce que la dernière demande exige, ou null pour une question simple. */
export function besoinDeLaDemande(messages: unknown[], effort?: unknown): Besoin | null {
  const dernier = [...messages].reverse().find((m) => (m as { role?: unknown } | null)?.role === "user") as { content?: unknown } | undefined;
  const texte = texteDe(dernier?.content);
  // Seulement le début et la fin : une pièce jointe de plusieurs mégaoctets ne doit pas occuper la passerelle.
  const vu = texte.length > 2 * LONG ? `${texte.slice(0, LONG)}\n${texte.slice(-LONG)}` : texte;
  if (SIGNES_CODE.test(vu) || (texte.length < LONG && NOMS_CODE.test(vu))) return "code";
  if (texte.length >= LONG) return "document";
  if (effort === "eleve" || effort === "max") return "raisonnement";
  return texte.length >= 40 && MOTS_RAISONNEMENT.some((r) => r.test(vu)) ? "raisonnement" : null;
}

/** Ce qu'on retient d'un banc d'essai de la personne : des notes, jamais une réponse. */
export interface BancConnu {
  cle: string;
  notes: Record<string, Record<string, [number, number]>>;
  debits: Record<string, number>;
}

const DOMAINES: Record<Besoin, string[]> = { code: ["code"], document: ["documents", "extraction"], raisonnement: ["raisonnement", "consignes"] };

const somme = (notes: Record<string, [number, number]>, domaines?: string[]): [number, number] =>
  Object.entries(notes)
    .filter(([d]) => !["gsm8k", "mmlu", "miennes"].includes(d) && (!domaines || domaines.includes(d)))
    .reduce<[number, number]>((s, [, n]) => [s[0] + n[0], s[1] + n[1]], [0, 0]);

/** Borne basse de Wilson à 95 %, comme le classement du banc d'essai (src/lib/banc.ts). */
function borneBasse([justes, posees]: [number, number]): number {
  if (posees === 0) return 0;
  const z = 1.96;
  const p = justes / posees;
  return (p + (z * z) / (2 * posees) - z * Math.sqrt((p * (1 - p)) / posees + (z * z) / (4 * posees * posees))) / (1 + (z * z) / posees);
}

const poids = (m: ModelInfo): number => Number.parseFloat((m.params ?? "").replace(",", ".")) || (m.sizeBytes ?? 0) / 1e9;

export type Preuve = "banc" | "note" | "taille";

/**
 * Pur : `b` est-il nettement meilleur que `a` ? La preuve la plus proche de la
 * personne l'emporte : son banc d'essai, puis la note publiée, puis la taille.
 * Si le banc connaît les deux modèles, lui seul décide, même pour dire non.
 */
export function nettementMeilleur(a: ModelInfo, b: ModelInfo, besoin: Besoin, bancs: BancConnu[]): Preuve | null {
  for (const banc of bancs) {
    const na = banc.notes[a.uid];
    const nb = banc.notes[b.uid];
    if (!na || !nb) continue;
    const [ta, tb] = [somme(na), somme(nb)];
    if (ta[1] === 0 || ta[1] !== tb[1]) continue;
    const [da, dbb] = [somme(na, DOMAINES[besoin]), somme(nb, DOMAINES[besoin])];
    const pasPireIci = da[1] === 0 || dbb[1] === 0 || dbb[0] / dbb[1] >= da[0] / da[1];
    return pasPireIci && borneBasse(tb) > ta[0] / ta[1] ? "banc" : null;
  }
  const [ea, eb] = [noteDuModeleServi(a)?.eci, noteDuModeleServi(b)?.eci];
  if (ea !== undefined && eb !== undefined) return eb - ea >= 5 ? "note" : null;
  const [pa, pb] = [poids(a), poids(b)];
  return pa > 0 && pb >= 1.8 * pa ? "taille" : null;
}

/** Pur : le modèle à prendre à la place de `actuel`, ou null pour ne rien changer. */
export function choisir(actuel: ModelInfo, liste: ModelInfo[], besoin: Besoin, bancs: BancConnu[], tient: (m: ModelInfo) => boolean): { modele: ModelInfo; preuve: Preuve } | null {
  let mieux: { modele: ModelInfo; preuve: Preuve } | null = null;
  for (const m of liste) {
    if (m.uid === actuel.uid || m.backendId !== actuel.backendId || !m.roles.includes("chat")) continue;
    if (m.origine === "cle" || m.entraine || estDefaillant(m.id) || !tient(m)) continue;
    // Le Chat propose des outils : ne pas quitter un modèle qui sait les appeler pour un qui ne sait pas.
    if (actuel.outils === true && m.outils === false) continue;
    // Un modèle spécialisé en code ne sert que pour du code (router.ts, 04/11/2026).
    if (besoin !== "code" && /coder|codestral|devstral|starcoder/i.test(m.id)) continue;
    const debit = bancs.map((b) => b.debits[m.uid]).find((v) => v !== undefined);
    if (debit !== undefined && debit < DEBIT_MIN) continue;
    const preuve = nettementMeilleur(mieux?.modele ?? actuel, m, besoin, bancs);
    if (preuve) mieux = { modele: m, preuve };
  }
  return mieux;
}

/** Les bancs terminés de cette personne, du plus récent au plus ancien. Illisibles : on s'en passe. */
async function bancsDe(userId: string | undefined): Promise<BancConnu[]> {
  if (!userId) return [];
  try {
    const v = (await db().read("bancs")) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((b) => b?.ownerId === userId && Array.isArray(b.modeles))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((b) => {
        const finis = b.modeles.filter((m: { statut?: string }) => m.statut === "termine");
        return {
          cle: String(b.id),
          notes: b.options?.helix ? Object.fromEntries(finis.map((m: { uid: string; notes?: object }) => [m.uid, m.notes ?? {}])) : {},
          debits: Object.fromEntries(finis.filter((m: { vitesse?: { debit?: number } }) => typeof m.vitesse?.debit === "number").map((m: { uid: string; vitesse: { debit: number } }) => [m.uid, m.vitesse.debit])),
        } as BancConnu;
      });
  } catch {
    return [];
  }
}

/** Demandes de Chat en cours : on ne retire pas son modèle à quelqu'un qui attend sa réponse. */
let enCours = 0;
let dernierChangement = 0;
export function demandeEnCours(): () => void {
  enCours++;
  let fini = false;
  return () => {
    if (!fini) enCours--;
    fini = true;
  };
}

/**
 * Le modèle à prendre pour cette demande, et la phrase qui le dit. `null` :
 * garder celui que le routeur a retenu.
 */
export async function modelePourLaDemande(actuel: ModelInfo, messages: unknown[], effort: unknown, qui: string | undefined): Promise<{ modele: ModelInfo; message: string } | null> {
  if (!modeleLocal(actuel) || pinnedModel("chat")) return null;
  const besoin = besoinDeLaDemande(messages, effort);
  if (!besoin) return null;
  const m = machine();
  const choix = choisir(actuel, await models(), besoin, await bancsDe(qui), (x) => x.loaded === true || tiennentEnsemble(m, [besoinDe(x)]).tient);
  if (!choix) return null;
  if (!choix.modele.loaded) {
    if (enCours > 1 || Date.now() - dernierChangement < REPOS_MS) return null;
    dernierChangement = Date.now();
  }
  const sujet = besoin === "code" ? t("du code") : besoin === "document" ? t("un long document") : t("un raisonnement");
  const raison = choix.preuve === "banc" ? t("mieux noté dans votre banc d'essai") : choix.preuve === "note" ? t("mieux noté") : t("plus capable");
  return { modele: choix.modele, message: tf("Mode Auto : {0} pour {1}, {2}.", choix.modele.id, sujet, raison) };
}
