/**
 * Masquage avant l'envoi à un modèle distant : les règles, sans rien d'autre
 * (15/12/2026). Ce fichier n'importe rien : il ne lit ni disque, ni réseau, ni
 * réglage, et ne journalise rien. Il trouve les données identifiantes dans un
 * texte, les remplace par des marqueurs stables (`[PERSONNE_1]`, `[EMAIL_2]`…)
 * et remet les vraies valeurs dans ce qui revient, y compris morceau par
 * morceau. L'instance s'en sert dans anonymisation.ts ; l'essai
 * scripts/essai-anonymisation.mjs l'appelle aussi directement.
 *
 * Demande de Medhi du 15/12/2026 : quand une personne parle à un modèle en
 * ligne, remplacer avant l'envoi noms et coordonnées, et rendre les vraies
 * valeurs dans la réponse affichée. Le tableau de correspondance (`Masque`)
 * vit le temps d'une demande, dans la passerelle : il ne part jamais chez le
 * fournisseur et n'est jamais journalisé.
 *
 * Ce que les règles trouvent :
 *  - formats structurés, vérifiés quand ils portent une clé : e-mail ;
 *    téléphone français et international ; IBAN (clé modulo 97) ; numéro de
 *    sécurité sociale (clé à deux chiffres, Corse comprise) ; SIRET (Luhn,
 *    et la règle propre à La Poste) ; SIREN (Luhn, seulement à côté du mot
 *    SIREN ou RCS : neuf chiffres seuls sont trop souvent autre chose) ;
 *    carte bancaire (15 à 19 chiffres, Luhn) ;
 *  - dates de naissance : une date précédée de « né le », « née le »,
 *    « date de naissance », « DDN », « born », « date of birth », « DOB » ;
 *    les autres dates (échéances, rendez-vous) restent, elles servent à la
 *    réponse ;
 *  - numéros de dossier : un identifiant d'au moins deux chiffres après
 *    « dossier », « réf. », « n° client », « contrat », « patient »,
 *    « matricule », « IPP »… ;
 *  - adresses postales françaises courantes : numéro, type de voie (rue,
 *    avenue, boulevard, chemin, allée, place…), nom de la voie, et le code
 *    postal et la ville s'ils suivent ;
 *  - noms de personnes : ceux d'une liste (celle de la personne, les comptes
 *    de l'instance, ceux qu'un modèle local a relevés), et ceux qui suivent
 *    une civilité (« M. », « Mme », « Madame », « Dr », « Maître »…).
 *
 * Ce qu'elles ne trouvent pas, et l'écran le dit en une phrase : un nom de
 * personne écrit seul, sans civilité et absent des listes ; une adresse
 * étrangère ou rédigée autrement ; un identifiant sans mot qui l'annonce ;
 * le texte des images (une image jointe part telle quelle).
 */

export type Categorie =
  | "PERSONNE"
  | "ADRESSE"
  | "EMAIL"
  | "TEL"
  | "IBAN"
  | "NIR"
  | "SIRET"
  | "SIREN"
  | "CARTE"
  | "DATE_NAISSANCE"
  | "DOSSIER";

export const CATEGORIES: readonly Categorie[] = [
  "PERSONNE",
  "ADRESSE",
  "EMAIL",
  "TEL",
  "IBAN",
  "NIR",
  "SIRET",
  "SIREN",
  "CARTE",
  "DATE_NAISSANCE",
  "DOSSIER",
];

/** Une valeur masquée et son marqueur. */
export interface ElementMasque {
  categorie: Categorie;
  valeur: string;
  marqueur: string;
}

/** Un élément trouvé dans un texte. */
export interface Trouvaille {
  debut: number;
  fin: number;
  categorie: Categorie;
  valeur: string;
}

/*
 * Ordre de préférence quand deux trouvailles se recouvrent : la plus sûre
 * d'abord. Un e-mail contient souvent un nom (« claire.martin@… ») ; un IBAN,
 * des suites de chiffres qu'on prendrait pour un téléphone ; une adresse, un
 * nom de personne (« 12 rue Victor Hugo »).
 */
const PRIORITE: Record<Categorie, number> = {
  EMAIL: 0,
  IBAN: 1,
  NIR: 2,
  CARTE: 3,
  SIRET: 4,
  SIREN: 5,
  TEL: 6,
  DATE_NAISSANCE: 7,
  DOSSIER: 8,
  ADRESSE: 9,
  PERSONNE: 10,
};

const chiffres = (s: string) => s.replace(/\D/g, "");

/** Clé de Luhn (cartes, SIREN, SIRET). */
export function luhn(nombre: string): boolean {
  if (!/^\d+$/.test(nombre)) return false;
  let somme = 0;
  for (let i = 0; i < nombre.length; i++) {
    let c = Number(nombre[nombre.length - 1 - i]);
    if (i % 2 === 1) {
      c *= 2;
      if (c > 9) c -= 9;
    }
    somme += c;
  }
  return somme % 10 === 0;
}

/** IBAN : longueur 15 à 34, clé modulo 97 égale à 1 (norme ISO 13616). */
export function ibanValide(brut: string): boolean {
  const s = brut.replace(/[\s ]/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const r = s.slice(4) + s.slice(0, 4);
  let reste = 0;
  for (const ch of r) {
    const v = ch >= "A" && ch <= "Z" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) reste = (reste * 10 + Number(d)) % 97;
  }
  return reste === 1;
}

/** Numéro de sécurité sociale : 13 caractères et une clé, 97 moins le reste modulo 97 (2A vaut 19, 2B vaut 18). */
export function nirValide(brut: string): boolean {
  const s = brut.replace(/[\s. ]/g, "").toUpperCase();
  if (!/^[1-478]\d{4}(?:\d{2}|2A|2B)\d{6}\d{2}$/.test(s)) return false;
  const corps = s.slice(0, 13).replace("2A", "19").replace("2B", "18");
  const cle = Number(s.slice(13));
  return cle === 97 - Number(BigInt(corps) % 97n);
}

/** SIRET : Luhn, sauf La Poste (SIREN 356000000), dont la somme des chiffres est un multiple de 5. */
export function siretValide(brut: string): boolean {
  const s = chiffres(brut);
  if (s.length !== 14) return false;
  if (s.startsWith("356000000")) return [...s].reduce((a, c) => a + Number(c), 0) % 5 === 0;
  return luhn(s);
}

/* ------------------------------------------------------------------------ */
/* Expressions                                                               */
/* ------------------------------------------------------------------------ */

const EMAIL = /[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?)*\.[A-Za-z]{2,24}/g;
/*
 * Téléphone français : 0X XX XX XX XX, +33 X…, 0033 X…, +33 (0)X…, avec
 * espaces, points ou tirets. International : « + », indicatif, puis 8 à 15
 * chiffres en tout (E.164), groupés comme on veut.
 */
const TEL_FR = /(?<![\d+\p{L}])(?:(?:\+|00)33[ . -]?(?:\(0\)[ . -]?)?|0)[1-9](?:[ . -]?\d{2}){4}(?!\d)/gu;
const TEL_INTL = /(?<![\w+])\+[1-9]\d{0,2}(?:[ . -]?\(?\d{1,4}\)?){2,6}(?!\d)/g;
const IBAN = /(?<![A-Za-z0-9])[A-Z]{2}\d{2}(?:[  ]?[A-Z0-9]){11,40}/g;
const NIR = /(?<!\d)[1-478][ . ]?\d{2}[ . ]?\d{2}[ . ]?(?:\d{2}|2[ABab])[ . ]?\d{3}[ . ]?\d{3}[ . ]?\d{2}(?!\d)/g;
const SIRET = /(?<!\d)\d{3}[  ]?\d{3}[  ]?\d{3}[  ]?\d{5}(?!\d)/g;
const SIREN = /(?<![\p{L}])(?:SIREN|siren|Siren|RCS|rcs)\b[^\d\n]{0,30}(\d{3}[  ]?\d{3}[  ]?\d{3})(?!\d)/dgu;
const CARTE = /(?<!\d)\d(?:[  -]?\d){14,18}(?!\d)/g;

const MOIS = "janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre|january|february|march|april|may|june|july|august|september|october|november|december";
const DATE = `(?:\\d{1,2}[/.\\-]\\d{1,2}[/.\\-](?:\\d{4}|\\d{2})|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}(?:er)?\\s+(?:${MOIS})\\s+\\d{4}|(?:${MOIS})\\s+\\d{1,2},?\\s+\\d{4})`;
const DATE_NAISSANCE = new RegExp(
  `(?<![\\p{L}])(?:n[ée]e?s?\\s+le|n[ée]e?s?\\s+en|date\\s+de\\s+naissance|naissance|DDN|born(?:\\s+on)?|date\\s+of\\s+birth|DOB|birth\\s*date)\\s*[:,]?\\s*(?:le\\s+|on\\s+)?(${DATE})(?!\\d)`,
  "dgiu",
);

const DOSSIER = new RegExp(
  "(?<![\\p{L}])(?:dossier|r[ée]f(?:[ée]rence)?\\.?|n°\\s*(?:de\\s+)?(?:client|contrat|patient|adh[ée]rent|sinistre|police|affaire|dossier)|num[ée]ro\\s+(?:de\\s+)?(?:client|contrat|patient|adh[ée]rent|sinistre|police|dossier|affaire)|contrat|matricule|IPP|patient)" +
    "\\s*(?:n°|no\\.?|num(?:[ée]ro)?\\.?|#)?\\s*[:\\-]?\\s*([A-Za-z0-9][A-Za-z0-9\\-/.]{2,30}[A-Za-z0-9])",
  "dgiu",
);

/** « Rue » ou « rue », « Avenue » ou « avenue » : la première lettre seulement, sans changer de casse ailleurs. */
const initialeLibre = (mot: string) => `[${mot[0]!.toUpperCase()}${mot[0]!.toLowerCase()}]${mot.slice(1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;
const VOIES = [
  "rue", "avenue", "av.", "boulevard", "bd", "bld", "place", "allée", "allee", "impasse", "chemin", "route", "quai",
  "cours", "square", "passage", "faubourg", "rond-point", "voie", "résidence", "residence", "lieu-dit", "hameau",
  "sentier", "esplanade", "promenade", "parvis", "villa", "cité", "cite", "ruelle", "chaussée", "chaussee", "montée",
].map(initialeLibre).join("|");
// Un nombre entier, jamais le début d'un code postal : « … des Lilas 69003 Lyon » laissait « 3 Lyon » (28/12/2026).
const MOT_VOIE = "(?:\\p{Lu}[\\p{L}'’\\-]*|(?:l|d)['’]\\s?\\p{Lu}[\\p{L}'’\\-]*|\\d{1,4}(?:er|e)?(?![\\p{L}\\d]))";
const PARTICULE = "(?:de|du|des|la|le|les|aux|au|sur|sous|en|et|lès|les)";
const ADRESSE = new RegExp(
  `(?<![\\p{L}\\d])\\d{1,4}(?:\\s?(?:bis|ter|quater|[A-D])(?![\\p{L}]))?,?[ \\u00A0]+(?:${VOIES})(?![\\p{L}])` +
    `(?:[ \\u00A0]+(?:${PARTICULE}[ \\u00A0]+)*${MOT_VOIE}){1,6}` +
    `(?:[ \\u00A0]*,?[ \\u00A0]*(?:\\d{5}|\\d{2}[ \\u00A0]\\d{3})[ \\u00A0]+\\p{Lu}[\\p{L}'’\\-]*(?:[ \\-]\\p{Lu}[\\p{L}'’\\-]*){0,3}(?:[ \\u00A0]+(?:CEDEX|Cedex)(?:[ \\u00A0]+\\d{1,2})?)?)?`,
  "gu",
);

const CIVILITE = new RegExp(
  "(?<![\\p{L}])(?:M\\.|MM\\.|Mme|Mmes|Mlle|Mlles|Monsieur|Madame|Mademoiselle|Dr\\.?|Docteur|Pr\\.?|Professeur|Maître|Maitre|Mr\\.?|Mrs\\.?|Ms\\.?)" +
    "[ \\u00A0]+(\\p{Lu}[\\p{L}'’\\-]+(?:[ \\u00A0]+\\p{Lu}[\\p{L}'’\\-]+){0,2})",
  "dgu",
);

/** Les marqueurs que ces règles écrivent, et rien d'autre. */
export const MARQUEUR = new RegExp(`\\[(${CATEGORIES.join("|")})_(\\d{1,4})\\]`, "g");

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* ------------------------------------------------------------------------ */
/* Détection                                                                  */
/* ------------------------------------------------------------------------ */

function trouverTout(texte: string, re: RegExp, categorie: Categorie, garder: (v: string) => boolean = () => true, groupe = 0): Trouvaille[] {
  const sortie: Trouvaille[] = [];
  re.lastIndex = 0;
  for (const m of texte.matchAll(re)) {
    let debut = m.index!;
    let valeur = m[0];
    if (groupe > 0) {
      const ind = (m as RegExpMatchArray & { indices?: [number, number][] }).indices?.[groupe];
      if (!ind || m[groupe] === undefined) continue;
      debut = ind[0];
      valeur = m[groupe]!;
    }
    if (garder(valeur)) sortie.push({ debut, fin: debut + valeur.length, categorie, valeur });
  }
  return sortie;
}

/** IBAN : la plus longue suite valide en partant du pays, pour ne pas manger le mot qui suit. */
function trouverIban(texte: string): Trouvaille[] {
  const sortie: Trouvaille[] = [];
  for (const m of texte.matchAll(IBAN)) {
    const brut = m[0];
    // Positions des caractères utiles dans la correspondance.
    const positions: number[] = [];
    for (let i = 0; i < brut.length; i++) if (/[A-Z0-9]/.test(brut[i]!)) positions.push(i);
    const compact = positions.map((i) => brut[i]).join("");
    for (let n = Math.min(34, compact.length); n >= 15; n--) {
      if (!ibanValide(compact.slice(0, n))) continue;
      const finLocale = positions[n - 1]! + 1;
      const apres = texte[m.index! + finLocale];
      // La suite doit s'arrêter là : un caractère collé après n'est pas un IBAN fini.
      if (apres !== undefined && /[A-Za-z0-9]/.test(apres)) continue;
      sortie.push({ debut: m.index!, fin: m.index! + finLocale, categorie: "IBAN", valeur: brut.slice(0, finLocale) });
      break;
    }
  }
  return sortie;
}

/** Adresse : les particules qui finiraient la correspondance (« … de la ») ne font pas partie du nom de la voie. */
function trouverAdresses(texte: string): Trouvaille[] {
  const sortie: Trouvaille[] = [];
  for (const m of texte.matchAll(ADRESSE)) {
    const valeur = m[0].replace(new RegExp(`(?:[ \\u00A0,]+${PARTICULE})+[ \\u00A0,]*$`, "u"), "").replace(/[  ,]+$/, "");
    sortie.push({ debut: m.index!, fin: m.index! + valeur.length, categorie: "ADRESSE", valeur });
  }
  return sortie;
}

/** Noms d'une liste : le nom entier sans égard à la casse ; une partie (« Martin » de « Claire Martin ») seulement avec sa majuscule. */
function trouverNoms(texte: string, noms: readonly string[]): Trouvaille[] {
  const sortie: Trouvaille[] = [];
  const vus = new Set<string>();
  const motifs: { re: RegExp }[] = [];
  const ajouter = (nom: string, casse: boolean) => {
    const propre = nom.trim().replace(/\s+/g, " ");
    if (propre.length < 2) return;
    // Quand la casse compte, « Martin » et « MARTIN » sont deux motifs (28/12/2026).
    const cle = casse ? `c:${propre}` : `i:${propre.toLowerCase()}`;
    if (vus.has(cle)) return;
    vus.add(cle);
    const corps = propre.split(" ").map(echapper).join("[ \\u00A0]+");
    motifs.push({ re: new RegExp(`(?<![\\p{L}\\p{N}])${corps}(?![\\p{L}\\p{N}])`, casse ? "gu" : "giu") });
  };
  for (const nom of noms) {
    ajouter(nom, false);
    const mots = nom.trim().split(/\s+/);
    if (mots.length > 1) for (const mot of mots) if (mot.length >= 3 && /^\p{Lu}/u.test(mot)) ajouter(mot, true);
  }
  for (const { re } of motifs) sortie.push(...trouverTout(texte, re, "PERSONNE"));
  return sortie;
}

/** Noms qui suivent une civilité : relevés pour être masqués partout ailleurs dans la demande. */
export function nomsApresCivilite(texte: string): string[] {
  const noms: string[] = [];
  for (const t of trouverTout(texte, CIVILITE, "PERSONNE", () => true, 1)) noms.push(t.valeur);
  return noms;
}

/**
 * Tout ce que les règles trouvent dans un texte, sans recouvrement : la
 * trouvaille la plus sûre l'emporte (PRIORITE), puis la plus longue.
 */
export function detecter(texte: string, noms: readonly string[] = []): Trouvaille[] {
  if (!texte) return [];
  const brutes: Trouvaille[] = [
    ...trouverTout(texte, EMAIL, "EMAIL"),
    ...trouverIban(texte),
    ...trouverTout(texte, NIR, "NIR", nirValide),
    ...trouverTout(texte, CARTE, "CARTE", (v) => {
      const c = chiffres(v);
      return c.length >= 15 && c.length <= 19 && /^[2-6]/.test(c) && luhn(c);
    }),
    ...trouverTout(texte, SIRET, "SIRET", siretValide),
    ...trouverTout(texte, SIREN, "SIREN", (v) => luhn(chiffres(v)), 1),
    ...trouverTout(texte, TEL_FR, "TEL"),
    ...trouverTout(texte, TEL_INTL, "TEL", (v) => {
      const n = chiffres(v).length;
      return n >= 8 && n <= 15;
    }),
    ...trouverTout(texte, DATE_NAISSANCE, "DATE_NAISSANCE", () => true, 1),
    ...trouverTout(texte, DOSSIER, "DOSSIER", (v) => (v.match(/\d/g)?.length ?? 0) >= 2, 1),
    ...trouverAdresses(texte),
    ...trouverTout(texte, CIVILITE, "PERSONNE", () => true, 1),
    ...trouverNoms(texte, noms),
  ];
  brutes.sort((a, b) => PRIORITE[a.categorie] - PRIORITE[b.categorie] || b.fin - b.debut - (a.fin - a.debut) || a.debut - b.debut);
  const gardees: Trouvaille[] = [];
  for (const t of brutes) {
    if (t.fin <= t.debut) continue;
    if (gardees.some((g) => t.debut < g.fin && g.debut < t.fin)) continue;
    // Un marqueur déjà posé n'est jamais repris pour une donnée.
    if (/^\[[A-Z_]+_\d+\]$/.test(t.valeur)) continue;
    gardees.push(t);
  }
  return gardees.sort((a, b) => a.debut - b.debut);
}

/* ------------------------------------------------------------------------ */
/* Le tableau de correspondance d'une demande                                 */
/* ------------------------------------------------------------------------ */

const normaliser = (c: Categorie, v: string) =>
  c === "PERSONNE" || c === "ADRESSE" || c === "EMAIL" || c === "DOSSIER"
    ? `${c}:${v.toLowerCase().replace(/[\s ]+/g, " ").trim()}`
    : `${c}:${v.replace(/[^A-Za-z0-9]/g, "").toUpperCase()}`;

/**
 * Le tableau d'une demande : chaque valeur a son marqueur, le même partout
 * dans la demande (message, historique, pièce jointe, passage d'une base de
 * connaissances, résultat d'outil). Rien ici ne s'écrit ailleurs qu'en
 * mémoire ; l'objet disparaît avec la demande.
 */
export class Masque {
  private readonly versMarqueur = new Map<string, string>();
  private readonly versValeur = new Map<string, string>();
  private readonly compteurs = new Map<Categorie, number>();
  private readonly noms: string[];
  private readonly categoriesVues = new Map<Categorie, number>();

  constructor(noms: readonly string[] = []) {
    this.noms = [...new Set(noms.map((n) => n.trim()).filter((n) => n.length >= 2))];
  }

  /** Nombre de valeurs différentes masquées jusqu'ici. */
  get nombre(): number {
    return this.versValeur.size;
  }

  /** Combien par sorte, pour l'écran : jamais les valeurs. */
  parCategorie(): Partial<Record<Categorie, number>> {
    return Object.fromEntries(this.categoriesVues) as Partial<Record<Categorie, number>>;
  }

  /**
   * Avant de masquer : les noms qui suivent une civilité, n'importe où dans la
   * demande, rejoignent la liste (le nom seul, plus loin, est alors masqué
   * aussi) ; les marqueurs déjà écrits par la personne réservent leur numéro,
   * pour qu'un « [EMAIL_1] » qu'elle a tapé ne devienne jamais une adresse.
   */
  apprendre(textes: readonly string[]): void {
    for (const texte of textes) {
      for (const nom of nomsApresCivilite(texte)) {
        if (!this.noms.includes(nom)) this.noms.push(nom);
        const mots = nom.split(/\s+/);
        const dernier = mots[mots.length - 1]!;
        if (mots.length > 1 && dernier.length >= 3 && !this.noms.includes(dernier)) this.noms.push(dernier);
      }
      for (const m of texte.matchAll(MARQUEUR)) {
        const c = m[1] as Categorie;
        const n = Number(m[2]);
        if (!this.versValeur.has(m[0]) && n > (this.compteurs.get(c) ?? 0)) this.compteurs.set(c, n);
      }
    }
  }

  /** Ajoute des noms à masquer (relevés par un modèle local, par exemple). */
  ajouterNoms(noms: readonly string[]): void {
    for (const n of noms) {
      const propre = n.trim();
      if (propre.length >= 2 && !this.noms.includes(propre)) this.noms.push(propre);
    }
  }

  private marqueurPour(c: Categorie, valeur: string): string {
    const cle = normaliser(c, valeur);
    const deja = this.versMarqueur.get(cle);
    if (deja) return deja;
    const n = (this.compteurs.get(c) ?? 0) + 1;
    this.compteurs.set(c, n);
    const marqueur = `[${c}_${n}]`;
    this.versMarqueur.set(cle, marqueur);
    this.versValeur.set(marqueur, valeur);
    this.categoriesVues.set(c, (this.categoriesVues.get(c) ?? 0) + 1);
    return marqueur;
  }

  /** Le texte, ses données remplacées par leurs marqueurs. */
  masquer(texte: string): string {
    if (typeof texte !== "string" || !texte) return texte;
    const trouvees = detecter(texte, this.noms);
    if (trouvees.length === 0) return texte;
    let sortie = "";
    let curseur = 0;
    for (const t of trouvees) {
      sortie += texte.slice(curseur, t.debut) + this.marqueurPour(t.categorie, t.valeur);
      curseur = t.fin;
    }
    return sortie + texte.slice(curseur);
  }

  /**
   * Les messages d'une requête au format OpenAI, masqués : texte des
   * messages (chaîne ou parties `text`), réflexion gardée dans l'historique,
   * arguments des appels d'outils et résultats d'outils. Les images partent
   * telles quelles (rien ne lit leur texte ici). L'original n'est pas touché.
   */
  masquerMessages(messages: unknown): unknown {
    if (!Array.isArray(messages)) return messages;
    this.apprendre(textesDesMessages(messages));
    return messages.map((brut) => {
      if (!brut || typeof brut !== "object") return brut;
      const m = { ...(brut as Record<string, unknown>) };
      if (typeof m.content === "string") m.content = this.masquer(m.content);
      else if (Array.isArray(m.content)) {
        m.content = m.content.map((p) => {
          const part = p as { type?: string; text?: unknown };
          return part && part.type === "text" && typeof part.text === "string" ? { ...part, text: this.masquer(part.text) } : p;
        });
      }
      if (typeof m.reasoning_content === "string") m.reasoning_content = this.masquer(m.reasoning_content);
      if (Array.isArray(m.tool_calls)) {
        m.tool_calls = m.tool_calls.map((a) => {
          const appel = a as { function?: { arguments?: unknown } };
          if (!appel?.function || typeof appel.function.arguments !== "string") return a;
          return { ...appel, function: { ...appel.function, arguments: this.masquer(appel.function.arguments) } };
        });
      }
      return m;
    });
  }

  /** Ce qui a été masqué, dans l'ordre : pour l'aperçu de la personne, jamais pour un journal. */
  elements(): ElementMasque[] {
    return [...this.versValeur].map(([marqueur, valeur]) => ({ categorie: marqueur.slice(1, marqueur.lastIndexOf("_")) as Categorie, valeur, marqueur }));
  }

  /** Les vraies valeurs remises à la place des marqueurs. `json` : dans une chaîne JSON (arguments d'outil). */
  restaurer(texte: string, json = false): string {
    if (typeof texte !== "string" || this.versValeur.size === 0 || !texte.includes("[")) return texte;
    return texte.replace(MARQUEUR, (m) => {
      const v = this.versValeur.get(m);
      if (v === undefined) return m;
      return json ? JSON.stringify(v).slice(1, -1) : v;
    });
  }

  /** Un restaurateur pour un flux : un marqueur coupé entre deux morceaux attend le suivant. */
  flux(json = false): RestaurationFlux {
    return new RestaurationFlux(this, json);
  }
}

/** Plus long marqueur possible : « [DATE_NAISSANCE_9999] ». */
const LONGUEUR_MAX_MARQUEUR = 22;

/**
 * Remet les vraies valeurs dans un texte qui arrive par morceaux. Un début de
 * marqueur en fin de morceau (« … écrire à [EMA ») est retenu jusqu'au
 * morceau suivant ; `finir` rend ce qui reste.
 */
export class RestaurationFlux {
  private reste = "";
  private readonly masque: Masque;
  private readonly json: boolean;
  constructor(masque: Masque, json: boolean) {
    this.masque = masque;
    this.json = json;
  }

  ajouter(morceau: string): string {
    if (!morceau) return "";
    let s = this.reste + morceau;
    this.reste = "";
    const i = s.lastIndexOf("[");
    if (i >= 0 && s.indexOf("]", i) < 0 && s.length - i < LONGUEUR_MAX_MARQUEUR && /^\[[A-Z_]*\d{0,4}$/.test(s.slice(i))) {
      this.reste = s.slice(i);
      s = s.slice(0, i);
    }
    return this.masque.restaurer(s, this.json);
  }

  finir(): string {
    const s = this.reste;
    this.reste = "";
    return this.masque.restaurer(s, this.json);
  }

  get enAttente(): boolean {
    return this.reste.length > 0;
  }
}

/** Le texte d'une liste de messages, pour apprendre les noms et pour l'aperçu. */
export function textesDesMessages(messages: readonly unknown[]): string[] {
  const textes: string[] = [];
  for (const brut of messages) {
    if (!brut || typeof brut !== "object") continue;
    const m = brut as { content?: unknown; reasoning_content?: unknown; tool_calls?: unknown };
    if (typeof m.content === "string") textes.push(m.content);
    else if (Array.isArray(m.content)) {
      for (const p of m.content) {
        const part = p as { type?: string; text?: unknown };
        if (part?.type === "text" && typeof part.text === "string") textes.push(part.text);
      }
    }
    if (typeof m.reasoning_content === "string") textes.push(m.reasoning_content);
    if (Array.isArray(m.tool_calls)) {
      for (const a of m.tool_calls) {
        const args = (a as { function?: { arguments?: unknown } })?.function?.arguments;
        if (typeof args === "string") textes.push(args);
      }
    }
  }
  return textes;
}

/**
 * Le flux SSE d'un fournisseur, réécrit pour un client de l'API (relais) :
 * texte, réflexion et arguments d'outils restaurés morceau par morceau. Ce
 * qu'un restaurateur retient encore est rendu avant la fin du choix
 * (`finish_reason`) ou avant `[DONE]`, dans un morceau à lui.
 */
export class RestaurationSSE {
  private tampon = "";
  private readonly texte: RestaurationFlux;
  private readonly reflexion: RestaurationFlux;
  private readonly raisonnement: RestaurationFlux;
  private readonly outils = new Map<number, RestaurationFlux>();
  private dernier: Record<string, unknown> = {};
  private readonly masque: Masque;

  constructor(masque: Masque) {
    this.masque = masque;
    this.texte = masque.flux();
    this.reflexion = masque.flux();
    this.raisonnement = masque.flux();
  }

  private vider(): string {
    const delta: Record<string, unknown> = {};
    const t = this.texte.finir();
    const r = this.reflexion.finir();
    const r2 = this.raisonnement.finir();
    if (t) delta.content = t;
    if (r) delta.reasoning_content = r;
    if (r2) delta.reasoning = r2;
    const appels: unknown[] = [];
    for (const [index, f] of this.outils) {
      const reste = f.finir();
      if (reste) appels.push({ index, function: { arguments: reste } });
    }
    if (appels.length > 0) delta.tool_calls = appels;
    if (Object.keys(delta).length === 0) return "";
    const { choices: _c, usage: _u, ...entete } = this.dernier;
    return `data: ${JSON.stringify({ ...entete, choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`;
  }

  private evenement(evt: string): string {
    const lignes = evt.split("\n");
    let sortie = "";
    for (const ligne of lignes) {
      if (!ligne.startsWith("data:")) {
        sortie += `${ligne}\n`;
        continue;
      }
      const brut = ligne.slice(5).trim();
      if (brut === "[DONE]") {
        sortie += this.vider() + `${ligne}\n`;
        continue;
      }
      let json: Record<string, unknown>;
      try {
        json = JSON.parse(brut) as Record<string, unknown>;
      } catch {
        sortie += `${ligne}\n`;
        continue;
      }
      const choix = Array.isArray(json.choices) ? (json.choices as Record<string, unknown>[]) : [];
      let avant = "";
      for (const c of choix) {
        const d = c.delta as Record<string, unknown> | undefined;
        if (d) {
          if (typeof d.content === "string") d.content = this.texte.ajouter(d.content);
          if (typeof d.reasoning_content === "string") d.reasoning_content = this.reflexion.ajouter(d.reasoning_content);
          if (typeof d.reasoning === "string") d.reasoning = this.raisonnement.ajouter(d.reasoning);
          if (Array.isArray(d.tool_calls)) {
            for (const a of d.tool_calls as { index?: number; function?: { arguments?: unknown } }[]) {
              const fn = a?.function;
              if (!fn || typeof fn.arguments !== "string") continue;
              const index = typeof a.index === "number" ? a.index : 0;
              let f = this.outils.get(index);
              if (!f) this.outils.set(index, (f = this.masque.flux(true)));
              fn.arguments = f.ajouter(fn.arguments);
            }
          }
        }
        const m = c.message as Record<string, unknown> | undefined;
        if (m && typeof m.content === "string") m.content = this.masque.restaurer(m.content);
        if (c.finish_reason) avant = this.vider();
      }
      this.dernier = json;
      sortie += avant + `data: ${JSON.stringify(json)}\n`;
    }
    return sortie;
  }

  /** Un morceau du flux amont ; rend ce qui peut partir chez le client. */
  pousser(morceau: string): string {
    this.tampon += morceau;
    const evenements = this.tampon.split("\n\n");
    this.tampon = evenements.pop() ?? "";
    return evenements.map((e) => `${this.evenement(e)}\n`).join("");
  }

  /** Fin du flux amont : ce qui restait. */
  finir(): string {
    const reste = this.tampon ? `${this.evenement(this.tampon)}\n` : "";
    this.tampon = "";
    return reste + this.vider();
  }
}

/** Une réponse JSON entière (appel sans flux) : contenu, réflexion et arguments d'outils restaurés. */
export function restaurerReponse(masque: Masque, corps: unknown): unknown {
  if (!corps || typeof corps !== "object") return corps;
  const c = corps as { choices?: unknown };
  if (!Array.isArray(c.choices)) return corps;
  return {
    ...(corps as Record<string, unknown>),
    choices: c.choices.map((brut) => {
      const choix = brut as { message?: Record<string, unknown> };
      if (!choix?.message) return brut;
      const m = { ...choix.message };
      if (typeof m.content === "string") m.content = masque.restaurer(m.content);
      if (typeof m.reasoning_content === "string") m.reasoning_content = masque.restaurer(m.reasoning_content);
      if (typeof m.reasoning === "string") m.reasoning = masque.restaurer(m.reasoning);
      if (Array.isArray(m.tool_calls)) {
        m.tool_calls = m.tool_calls.map((a) => {
          const appel = a as { function?: { arguments?: unknown } };
          if (!appel?.function || typeof appel.function.arguments !== "string") return a;
          return { ...appel, function: { ...appel.function, arguments: masque.restaurer(appel.function.arguments, true) } };
        });
      }
      return { ...choix, message: m };
    }),
  };
}

/** Aperçu d'un texte : ce qui serait masqué, dans l'ordre, sans doublon. */
export function apercu(texte: string, noms: readonly string[] = []): { elements: ElementMasque[]; texte: string } {
  const m = new Masque(noms);
  m.apprendre([texte]);
  const masque = m.masquer(texte);
  return { elements: m.elements(), texte: masque };
}
