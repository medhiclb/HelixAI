/**
 * Outils métier : les règles pures (14/12/2026).
 *
 * Demande de Medhi : « en 2 clics tu peux créer un logiciel métier ou un truc
 * du style, une bibliothèque de trucs déjà prêts ». Un outil métier n'est pas
 * un moteur de plus : c'est un fichier du dépôt, `catalogue/modeles/<id>.json`,
 * qui pose d'un coup des briques que l'instance sait déjà tenir (un agent, des
 * compétences, des consignes enregistrées) et nomme les connecteurs qu'il
 * vaut la peine de brancher, sans jamais les brancher.
 *
 * Ce module ne lit ni n'écrit rien et n'importe rien : la passerelle
 * (modelesMetier.ts), `scripts/securite.mjs` et `scripts/essai-modeles-metier.mjs`
 * appliquent les mêmes règles. Un fichier qui n'y entre pas n'est pas
 * proposé, et l'instance le dit dans son journal ; il n'est jamais corrigé ni
 * tronqué en silence.
 *
 * ── Plus strict qu'une compétence écrite à la main ─────────────────────────
 *
 * Un outil métier est proposé à toutes les instances au nom du projet, et
 * installé en un clic. Son texte est donc relu par ces règles avant d'être
 * montré : schéma fermé (une clé inconnue est refusée, pas ignorée), bornes de
 * taille plus courtes que celles d'une compétence, aucune adresse (ni lien, ni
 * `mailto:`, ni `data:`), aucun bloc de code, aucun chevron, aucune commande
 * de terminal, aucun caractère de contrôle hors retour à la ligne, et pas de
 * tiret cadratin (le texte s'affiche tel quel). Les connecteurs ne sont que
 * des clés d'une liste fermée : l'écran en tire un libellé et un lien vers
 * la page des connecteurs, rien d'autre.
 */

/** Les langues de l'interface ; un outil métier porte au moins le français et l'anglais. */
export const LANGUES_MODELES = ["fr", "en", "zh", "ja", "es", "de", "ar", "ru", "hi"] as const;

/** Connecteurs qu'un outil métier peut suggérer : des clés, traduites par l'écran. */
export const CONNECTEURS_MODELES = [
  "courrier",
  "agenda",
  "drive",
  "microsoft",
  "slack",
  "sheets",
  "stripe",
  "pipedrive",
  "salesforce",
  "zendesk",
  "shopify",
  "woocommerce",
  "web",
] as const;

/** Pictogrammes permis : l'écran a une icône pour chacun. */
export const ICONES_MODELES = [
  "facture",
  "courrier",
  "rh",
  "commercial",
  "reunion",
  "veille",
  "support",
  "juridique",
  // Outils par profession (15/12/2026).
  "architecture",
  "sante",
  "comptabilite",
  "immobilier",
  "chantier",
] as const;

/**
 * Professions (15/12/2026, demande de Medhi : « des outils pour des
 * professions, où le fait que tout tourne en local est un vrai atout »). Champ
 * facultatif : un outil sans profession est « pour toute entreprise ». Une
 * liste fermée, parce que l'écran range les outils par section et a un
 * intitulé traduit pour chacune.
 */
export const PROFESSIONS_MODELES = ["architecte", "medecin", "avocat", "expert-comptable", "immobilier", "artisan"] as const;

/**
 * Bornes. Un outil métier tient en quelques kilo-octets par langue : ce qu'il
 * pose doit se relire avant d'être installé. Les textes restent sous les
 * bornes des briques qu'ils deviennent (consignes.ts : titre 80, texte 8 000 ;
 * competencesRegles.ts : nom 80, quand 300, manière de faire 12 000).
 */
export const BORNES_MODELE = {
  fichier: 64 * 1024,
  modeles: 40,
  titre: 60,
  description: 300,
  agentNom: 60,
  agentDescription: 200,
  agentInstructions: 4000,
  competences: 3,
  competenceNom: 80,
  competenceQuand: 300,
  competenceInstructions: 6000,
  consignes: 5,
  consigneTitre: 80,
  consigneTexte: 2000,
  connecteurs: 6,
} as const;

/*
 * Ce qu'aucun texte d'outil métier ne contient. Les adresses : un outil
 * métier ne mène nulle part. Le bloc de code et les chevrons : rien qui se
 * présente comme une balise ou un programme. Les commandes : un modèle qui
 * lirait « lance curl… » dans une compétence installée au nom du projet
 * pourrait le proposer à quelqu'un qui le ferait.
 */
const INTERDITS: [RegExp, string][] = [
  [/https?:|\bwww\.|mailto:|ftp:|file:|data:|javascript:|vbscript:/i, "adresse"],
  [/[`<>]/, "bloc de code ou chevron"],
  [/[—–]/, "tiret cadratin ou demi-cadratin"],
  [/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/, "caractère de contrôle"],
  [/\b(sudo|curl|wget|powershell|bash|chmod|rm -rf|npm install|pip install|eval)\b/i, "commande"],
];

export interface TexteLocalise {
  [langue: string]: string;
}

export interface ModeleMetier {
  id: string;
  version: string;
  icone: (typeof ICONES_MODELES)[number];
  /** Absent : pour toute entreprise. */
  profession?: (typeof PROFESSIONS_MODELES)[number];
  langues: string[];
  titre: TexteLocalise;
  description: TexteLocalise;
  connecteurs: string[];
  agent?: { nom: TexteLocalise; description: TexteLocalise; instructions: TexteLocalise };
  competences: { cle: string; nom: TexteLocalise; quand: TexteLocalise; instructions: TexteLocalise }[];
  consignes: { cle: string; titre: TexteLocalise; texte: TexteLocalise }[];
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Les clés d'un objet sont-elles exactement celles permises (les facultatives en plus) ? */
function clesExactes(o: Record<string, unknown>, obligatoires: string[], facultatives: string[] = []): string | null {
  for (const k of obligatoires) if (!(k in o)) return `clé manquante : ${k}`;
  for (const k of Object.keys(o)) if (!obligatoires.includes(k) && !facultatives.includes(k)) return `clé inconnue : ${k}`;
  return null;
}

/** Un texte de l'outil : une chaîne non vide, bornée, sans rien d'interdit. */
function problemeTexte(v: unknown, max: number, ou: string): string | null {
  if (typeof v !== "string" || v.trim() === "") return `${ou} : texte vide ou absent`;
  if ([...v].length > max) return `${ou} : plus de ${max} caractères`;
  for (const [motif, quoi] of INTERDITS) if (motif.test(v)) return `${ou} : ${quoi}`;
  return null;
}

/** Un texte par langue déclarée, et aucune autre. */
function problemeLocalise(v: unknown, langues: string[], max: number, ou: string): string | null {
  if (!estObjet(v)) return `${ou} : un objet par langue est attendu`;
  const c = clesExactes(v, langues);
  if (c) return `${ou} : ${c}`;
  for (const l of langues) {
    const p = problemeTexte(v[l], max, `${ou}.${l}`);
    if (p) return p;
  }
  return null;
}

const CLE = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const identifiantModeleValide = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9][a-z0-9-]{1,40}$/.test(v);

/**
 * Ce qui empêche d'accepter un outil métier, ou `null`. `idAttendu` : le nom
 * du fichier, qui doit être son identifiant (un fichier renommé ne prend pas
 * la place d'un autre).
 */
export function problemeModele(brut: unknown, idAttendu?: string): string | null {
  if (!estObjet(brut)) return "pas un objet";
  try {
    if (JSON.stringify(brut).length > BORNES_MODELE.fichier) return "fichier trop grand";
  } catch {
    return "illisible";
  }
  const c = clesExactes(brut, ["id", "version", "icone", "langues", "titre", "description", "connecteurs", "competences", "consignes"], ["agent", "profession"]);
  if (c) return c;
  if (!identifiantModeleValide(brut.id)) return "identifiant invalide";
  if (idAttendu !== undefined && brut.id !== idAttendu) return "l'identifiant ne correspond pas au nom du fichier";
  if (typeof brut.version !== "string" || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(brut.version)) return "version invalide";
  if (!(ICONES_MODELES as readonly string[]).includes(brut.icone as string)) return "icône inconnue";
  if (brut.profession !== undefined && !(PROFESSIONS_MODELES as readonly string[]).includes(brut.profession as string)) return "profession inconnue";
  const langues = brut.langues;
  if (!Array.isArray(langues) || langues.some((l) => !(LANGUES_MODELES as readonly string[]).includes(l)) || new Set(langues).size !== langues.length) {
    return "langues invalides";
  }
  if (!langues.includes("fr") || !langues.includes("en")) return "le français et l'anglais sont obligatoires";
  const L = langues as string[];
  const p =
    problemeLocalise(brut.titre, L, BORNES_MODELE.titre, "titre") ?? problemeLocalise(brut.description, L, BORNES_MODELE.description, "description");
  if (p) return p;
  const cx = brut.connecteurs;
  if (
    !Array.isArray(cx) ||
    cx.length > BORNES_MODELE.connecteurs ||
    cx.some((k) => !(CONNECTEURS_MODELES as readonly string[]).includes(k)) ||
    new Set(cx).size !== cx.length
  ) {
    return "connecteurs invalides";
  }
  if (brut.agent !== undefined) {
    const a = brut.agent;
    if (!estObjet(a)) return "agent : un objet est attendu";
    const ca = clesExactes(a, ["nom", "description", "instructions"]);
    if (ca) return `agent : ${ca}`;
    const pa =
      problemeLocalise(a.nom, L, BORNES_MODELE.agentNom, "agent.nom") ??
      problemeLocalise(a.description, L, BORNES_MODELE.agentDescription, "agent.description") ??
      problemeLocalise(a.instructions, L, BORNES_MODELE.agentInstructions, "agent.instructions");
    if (pa) return pa;
  }
  const cles = new Set<string>();
  const comp = brut.competences;
  if (!Array.isArray(comp) || comp.length > BORNES_MODELE.competences) return "compétences invalides";
  for (const [i, x] of comp.entries()) {
    if (!estObjet(x)) return `compétence ${i} : un objet est attendu`;
    const cc = clesExactes(x, ["cle", "nom", "quand", "instructions"]);
    if (cc) return `compétence ${i} : ${cc}`;
    if (typeof x.cle !== "string" || !CLE.test(x.cle) || cles.has(`c:${x.cle}`)) return `compétence ${i} : clé invalide ou en double`;
    cles.add(`c:${x.cle}`);
    const pc =
      problemeLocalise(x.nom, L, BORNES_MODELE.competenceNom, `compétence ${x.cle}.nom`) ??
      problemeLocalise(x.quand, L, BORNES_MODELE.competenceQuand, `compétence ${x.cle}.quand`) ??
      problemeLocalise(x.instructions, L, BORNES_MODELE.competenceInstructions, `compétence ${x.cle}.instructions`);
    if (pc) return pc;
  }
  const cons = brut.consignes;
  if (!Array.isArray(cons) || cons.length > BORNES_MODELE.consignes) return "consignes invalides";
  for (const [i, x] of cons.entries()) {
    if (!estObjet(x)) return `consigne ${i} : un objet est attendu`;
    const cc = clesExactes(x, ["cle", "titre", "texte"]);
    if (cc) return `consigne ${i} : ${cc}`;
    if (typeof x.cle !== "string" || !CLE.test(x.cle) || cles.has(`s:${x.cle}`)) return `consigne ${i} : clé invalide ou en double`;
    cles.add(`s:${x.cle}`);
    const pc =
      problemeLocalise(x.titre, L, BORNES_MODELE.consigneTitre, `consigne ${x.cle}.titre`) ??
      problemeLocalise(x.texte, L, BORNES_MODELE.consigneTexte, `consigne ${x.cle}.texte`);
    if (pc) return pc;
  }
  // Un outil qui ne pose rien n'en est pas un.
  if (brut.agent === undefined && comp.length === 0 && cons.length === 0) return "rien à installer";
  return null;
}

/**
 * La langue des textes posés : celle demandée si l'outil l'a, sinon l'anglais,
 * sinon le français (repli décidé le 14/12/2026 : les outils métier sont
 * écrits en français et en anglais, les autres langues viennent ensuite).
 */
export function langueDuModele(langues: string[], voulue: unknown): string {
  if (typeof voulue === "string" && langues.includes(voulue)) return voulue;
  return langues.includes("en") ? "en" : "fr";
}
