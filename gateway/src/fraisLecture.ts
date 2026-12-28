import { dateSure, decimales, ligneSure, lireNombre, proportion } from "./facturesRegles.ts";

/**
 * Lire un ticket (28/12/2026) : du texte rendu par la lecture d'image (ocr.ts)
 * ou par un PDF, vers un commerçant, une date, un total, une devise, la TVA par
 * taux et une catégorie. Sans stockage ni modèle ; frais.ts s'en sert.
 *
 *  - **Rien n'est inventé.** Chaque valeur est un morceau du texte, et la ligne
 *    d'où elle vient est gardée pour que l'écran la montre. Ce qui est ambigu,
 *    abîmé ou contredit par le calcul reste vide, avec ce qui a été vu en
 *    proposition : la personne choisit d'un clic.
 *  - Une lettre prise pour un chiffre (« 23,5O ») n'est corrigée d'office que si
 *    le même montant est écrit proprement ailleurs, ou si HT + TVA le donne.
 *  - Montants en entiers, comme les factures (facturesRegles.ts).
 *  - Le texte est une donnée : il n'est comparé qu'à des motifs, jamais exécuté
 *    ni suivi.
 */

export const CATEGORIES = ["repas", "transport", "hebergement", "fournitures", "autre"] as const;
export type Categorie = (typeof CATEGORIES)[number];
export const CHAMPS = ["commercant", "date", "total", "devise", "tva", "categorie"] as const;
export type Champ = (typeof CHAMPS)[number];

export interface LigneTva {
  /** Points de base ; `null` : le ticket donne la TVA sans son taux. */
  taux: number | null;
  /** Hors taxes de ce taux, si le ticket l'écrit. */
  base: number | null;
  tva: number;
}

/**
 * D'où vient un champ. `lu` : une règle l'a trouvé sans hésiter ; `modele` : un
 * modèle de la machine l'a désigné, et il est bien dans le texte ; `douteux` :
 * vu, mais pas assez sûr, donc laissé vide ; `absent` : rien vu.
 */
export interface Releve {
  etat: "lu" | "modele" | "douteux" | "absent";
  extrait?: string;
  propositions?: (string | number)[];
  raison?: "ambigu" | "abime" | "incoherent" | "date";
}

export interface Lecture {
  commercant: string;
  date: string;
  total: number | null;
  devise: string;
  tva: LigneTva[];
  categorie: Categorie | "";
  releves: Record<Champ, Releve>;
}

export const TEXTE_MAX = 20_000;
const LIGNES_MAX = 600;

/* ---- Préparer le texte ------------------------------------------------------------ */

/** Chiffres arabes et devanagari en chiffres ordinaires ; formes pleine chasse ramenées aux simples. */
const chiffres = (s: string) =>
  s
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x6f0))
    .replace(/[\u0966-\u096f]/g, (c) => String(c.charCodeAt(0) - 0x966))
    .replace(/\u066b/g, ",")
    .replace(/\u066c/g, "'");

export function lignesDe(texte: string): string[] {
  return chiffres(texte.slice(0, TEXTE_MAX).normalize("NFKC"))
    .split(/\r\n?|\n/)
    .map((l) => ligneSure(l, 200))
    .filter((l) => l && !/^## Page \d+$/.test(l))
    .slice(0, LIGNES_MAX);
}

/**
 * Majuscules sans accents, **même longueur** : une position trouvée ici vaut
 * dans la ligne d'origine. Dans un mot, 0 et 1 redeviennent O et I : « T0TAL ».
 */
function plier(s: string): string {
  const nu = [...s].map((c) => {
    // Latin et arabe seulement : décomposé, « ド » deviendrait « ト », et une syllabe coréenne, une lettre.
    const x = (/[\p{Script=Latin}\p{Script=Arabic}]/u.test(c) ? c.normalize("NFD")[0]! : c).toUpperCase();
    return x.length === c.length ? x : c;
  }).join("");
  return nu.replace(/[A-Z01|]{3,}/g, (m) => (m.replace(/[^A-Z]/g, "").length >= 2 ? m.replace(/0/g, "O").replace(/[1|]/g, "I") : m));
}

const effacer = (s: string, motif: RegExp) => s.replace(motif, (m) => "\u0001".repeat(m.length));
const POURCENT = /(?<![\d.,])(\d{1,2}(?:[.,]\d{1,3})?)\s?%/g;
const HEURE = /(?<!\d)\d{1,2}\s?[:hH]\s?\d{2}(?::\d{2})?(?!\d)/g;

/* ---- Devises -------------------------------------------------------------------------- */

/** Ce qui désigne une devise sans hésiter, cherché dans la ligne pliée. */
const DEVISES: [string, RegExp][] = [
  ["EUR", /€|\bEUR(?:OS?)?\b/], ["GBP", /£|\bGBP\b/], ["CHF", /\bCHF\b|\bSFR\b/], ["USD", /\bUS ?\$|\bUSD\b/], ["CAD", /\bCAD\b|\bCA? ?\$/],
  ["AUD", /\bAUD\b|\bA\$/], ["JPY", /円|\bJPY\b/], ["CNY", /元|\bCNY\b|\bRMB\b/], ["INR", /₹|\bINR\b/], ["RUB", /₽|\bRUB\b|РУБ/],
  ["PLN", /\bPLN\b|\bZ[LŁ]\b/], ["CZK", /\bCZK\b|\bKC\b/], ["HUF", /\bHUF\b/], ["RON", /\bRON\b/], ["SEK", /\bSEK\b/], ["NOK", /\bNOK\b/], ["DKK", /\bDKK\b/],
  ["TRY", /₺|\bTRY\b/], ["MAD", /\bMAD\b/], ["TND", /\bTND\b/], ["DZD", /\bDZD\b/], ["AED", /\bAED\b/], ["SAR", /\bSAR\b/], ["EGP", /\bEGP\b/],
  ["BRL", /\bR\$|\bBRL\b/], ["MXN", /\bMXN\b/], ["KRW", /₩|원|\bKRW\b/], ["SGD", /\bSGD\b|\bS\$/], ["HKD", /\bHKD\b|\bHK\$/], ["THB", /฿|\bTHB\b/], ["XOF", /\bXOF\b|\bF ?CFA\b/],
];
/** Les signes que plusieurs pays partagent : proposés, jamais tranchés. */
const PARTAGES: [RegExp, string[]][] = [
  [/(?<![A-Z])\$/, ["USD", "CAD", "AUD"]],
  [/¥/, ["JPY", "CNY"]],
  [/(?<=\d ?)KR\b|\bKR(?= ?\d)/, ["SEK", "NOK", "DKK"]],
];

/* ---- Montants --------------------------------------------------------------------------- */

interface Montant {
  v: number;
  /** Position dans la ligne. */
  i: number;
  fin: number;
  /** Lu en corrigeant une lettre, ou avec un chiffre détaché devant : jamais pris sans confirmation. */
  abime: boolean;
}

const SOSIES: Record<string, string> = { O: "0", o: "0", Q: "0", D: "0", I: "1", l: "1", "|": "1", "!": "1", S: "5", s: "5", B: "8", Z: "2", z: "2" };
const redresser = (s: string) => s.replace(/[OoQDIl|!SsBZz]/g, (c) => SOSIES[c]!);
/** Collé devant un montant sans l'abîmer : un signe, une devise, rien d'autre. */
const DEVANT = /(?:^|[^\p{L}\d]|EUR|GBP|CHF|USD|CAD|AUD|JPY|CNY|INR|PLN|SEK|NOK|DKK|MAD|TND|AED|SAR|TRY|RS|KR)$/u;

function montantsDe(ligne: string, devise: string): Montant[] {
  const dec = decimales(devise) ?? 2;
  let s = effacer(ligne, POURCENT);
  s = effacer(s, HEURE);
  for (const d of datesDans(ligne, "tous")) s = s.slice(0, d.i) + "\u0001".repeat(d.fin - d.i) + s.slice(d.fin);
  const sortie: Montant[] = [];
  const poser = (brut: string, i: number, abime: boolean) => {
    // Sans décimales, « 1,100 » ne peut être que mille cent.
    const v = lireNombre(dec === 0 ? brut.replace(/\D/g, "") : brut.replace(/([.,]) /, "$1"), dec);
    if (v !== null && v >= 0 && v <= 1e11 && !sortie.some((m) => i < m.fin && i + brut.length > m.i)) sortie.push({ v, i, fin: i + brut.length, abime });
  };
  if (dec > 0) {
    const net = new RegExp(`(?<![\\d.,])(?:\\d{1,3}(?:[ .,'’]\\d{3})+|\\d{1,7})[.,] ?\\d{${dec}}(?!\\d|[.,]\\d)`, "g");
    for (const m of s.matchAll(net)) {
      const avant = s.slice(0, m.index);
      // « l2,50 » : la lettre était peut-être un chiffre. « 2 3,50 » : le chiffre détaché aussi.
      poser(m[0], m.index, !DEVANT.test(avant.toUpperCase()) || /(?<![\d.,])\d{1,2} $/.test(avant));
    }
    const flou = new RegExp(`(?<![\\p{L}\\d.,])[\\dOoQDIl|!SsBZz]{1,6}[.,] ?[\\dOoQDIl|!SsBZz]{${dec}}(?![\\p{L}\\d])`, "gu");
    for (const m of s.matchAll(flou)) if (/\d/.test(m[0]) && /[^\d., ]/.test(m[0])) poser(redresser(m[0]), m.index, true);
  }
  // Sans décimales : seulement contre un signe de devise (« 45 € »), ou dans une devise qui n'en a pas.
  const entier = dec === 0 ? /(?<![\d.,])(?:\d{1,3}(?:[ .,']\d{3})+|\d{1,9})(?!\d|[.,]\d)/g : /(?<=[€£₹₺¥$] ?)\d{1,6}(?!\d|[.,] ?\d)|(?<![\d.,'’] ?)\d{1,6}(?= ?(?:€|£|EUR\b|CHF\b))/g;
  const entiers = [...s.matchAll(entier)];
  // « 合計 2点 ¥1,100 » : le nombre d'articles n'est pas un montant. Sans signe pour départager, rien n'est sûr.
  const signes = entiers.filter((m) => /[¥₩] ?$/.test(s.slice(0, m.index)) || /^ ?(?:円|원|JPY|KRW)/.test(s.slice(m.index + m[0].length)));
  for (const m of dec === 0 && signes.length ? signes : entiers) poser(m[0], m.index, dec === 0 && signes.length === 0 && entiers.length > 1);
  return sortie.sort((a, b) => a.i - b.i);
}

/** La ligne n'est qu'un montant : le total que la lecture a renvoyé sous son libellé. */
const seulMontant = (ligne: string, devise: string): Montant | null => {
  const m = montantsDe(ligne, devise);
  return m.length === 1 && !/[\p{L}\d]/u.test(plier(ligne.slice(0, m[0]!.i) + ligne.slice(m[0]!.fin)).replace(/EUR|USD|GBP|CHF/g, "")) ? m[0]! : null;
};

/* ---- Dates ---------------------------------------------------------------------------------- */

const MOIS: [RegExp, number][] = [
  [/^(?:JAN|ENE|ЯНВ)/, 1], [/^(?:FEV|FEB|ФЕВ)/, 2], [/^(?:MAR|MAE|МАР)/, 3], [/^(?:AVR|APR|ABR|АПР)/, 4], [/^(?:MAI|MAY|МАЙ|МАЯ)/, 5], [/^(?:JUIN|JUN|ИЮН)/, 6],
  [/^(?:JUIL|JUL|ИЮЛ)/, 7], [/^(?:AOU|AUG|AGO|АВГ)/, 8], [/^(?:SEP|СЕН)/, 9], [/^(?:OCT|OKT|ОКТ)/, 10], [/^(?:NOV|НОЯ)/, 11], [/^(?:DEC|DEZ|DIC|ДЕК)/, 12],
];
interface DateVue {
  isos: string[];
  i: number;
  fin: number;
  abime: boolean;
}
type Ordre = "jma" | "mja" | "tous";

/** Les dates d'une ligne, chacune avec toutes ses lectures possibles dans cet ordre. */
function datesDans(ligne: string, ordre: Ordre): DateVue[] {
  const plie = plier(ligne);
  const sortie: DateVue[] = [];
  const iso = (a: string | number, m: string | number, j: string | number) => dateSure(`${String(a).length === 2 ? `20${a}` : a}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}`);
  const poser = (i: number, brut: string, isos: string[], abime = false) => {
    const bons = [...new Set(isos.filter(Boolean))];
    if (bons.length && !sortie.some((d) => i < d.fin && i + brut.length > d.i)) sortie.push({ isos: bons, i, fin: i + brut.length, abime });
  };
  for (const m of ligne.matchAll(/(?<!\d)(20\d\d) ?[-/.年] ?(\d{1,2}) ?[-/.月] ?(\d{1,2})(?!\d)日?/g)) poser(m.index, m[0], [iso(m[1]!, m[2]!, m[3]!)]);
  const chiffree = (s: string, abime: boolean, motif: RegExp) => {
    for (const m of s.matchAll(motif)) {
      if (abime && !/[^\d/.\- ]/.test(m[0])) continue;
      const [a, sep, b, c] = [redresser(m[1]!), m[2]!, redresser(m[3]!), redresser(m[4]!)];
      const jma = iso(c, b, a);
      const mja = sep === "." || ordre === "jma" ? "" : iso(c, a, b);
      // « 26-12-28 » : l'année est parfois en tête quand elle n'a que deux chiffres.
      const amj = sep === "-" && c.length === 2 ? iso(a, b, c) : "";
      // Un jour après le 12 ne laisse qu'une lecture possible ; l'ordre du pays ne départage que le reste.
      poser(m.index, m[0], ordre === "mja" && mja ? [mja] : [jma, mja, amj], abime);
    }
  };
  chiffree(ligne, false, /(?<![\d.,/-])(\d{1,2}) ?([/.-]) ?(\d{1,2}) ?\2 ?(\d{4}|\d{2})(?![\d/-]|[.,]\d)/g);
  chiffree(ligne, true, /(?<![\p{L}\d.,/-])([\dOoIlSBZ]{2})([/.-])([\dOoIlSBZ]{2})\2((?:2[Oo0]|[\dOoIlSBZ]{2})?[\dOoIlSBZ]{2})(?![\p{L}\d])/gu);
  const nomme = (mot: string) => MOIS.find(([r]) => r.test(mot))?.[1] ?? 0;
  for (const m of plie.matchAll(/(?<!\d)(\d{1,2})(?:ER|ST|ND|RD|TH|\.)? ?(?:DE )?([\p{Lu}]{3,10})\.?,? ?(?:DE )?(20\d\d)(?!\d)/gu)) poser(m.index, m[0], [iso(m[3]!, nomme(m[2]!), m[1]!)]);
  for (const m of plie.matchAll(/(?<!\p{L})([\p{Lu}]{3,10})\.? (\d{1,2})(?:ST|ND|RD|TH)?,? (20\d\d)(?!\d)/gu)) poser(m.index, m[0], [iso(m[3]!, nomme(m[1]!), m[2]!)]);
  return sortie.sort((a, b) => a.i - b.i);
}

const PAS_LA_DATE = /ECHEANCE|A PAYER AVANT|VALABLE|VALIDITE|EXPIR|JUSQU|NAISSANCE|DUE DATE|VALID|BIRTH|FALLIG|GULTIG|VENCIM|CADUC|IMPRIME|PRINTED|CAPITAL/;

function trouverDate(lignes: string[], devise: string, jour: string): { date: string; releve: Releve } {
  const ordre: Ordre = devise === "USD" ? "mja" : devise && devise !== "CAD" ? "jma" : "tous";
  // Lendemain admis : le fuseau du ticket n'est pas forcément celui de la machine.
  const demain = new Date(Date.parse(`${jour}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const ancien = `${Number(jour.slice(0, 4)) - 5}${jour.slice(4)}`;
  const vues = lignes.flatMap((ligne, n) => {
    const plie = plier(ligne);
    if (PAS_LA_DATE.test(plie)) return [];
    return datesDans(ligne, ordre).map((d) => ({
      ...d,
      ligne,
      rang: (/\bDATE\b|DATUM|FECHA|ДАТА|日付|التاريخ/.test(plie) ? 2 : 0) + (new RegExp(HEURE.source).test(ligne) || new RegExp(`^\\W*${HEURE.source}`).test(lignes[n + 1] ?? "") ? 1 : 0),
    }));
  });
  if (vues.length === 0) return { date: "", releve: { etat: "absent" } };
  const possibles = vues.map((d) => ({ ...d, isos: d.isos.filter((x) => x <= demain && x >= ancien) })).filter((d) => d.isos.length > 0);
  // Une date à venir, ou vieille de plus de cinq ans : sans doute un chiffre mal lu.
  if (possibles.length === 0) return { date: "", releve: { etat: "douteux", raison: "date", extrait: vues[0]!.ligne, propositions: [...new Set(vues.flatMap((d) => d.isos))].slice(0, 3) } };
  const nettes = possibles.filter((d) => !d.abime);
  const haut = Math.max(...(nettes.length ? nettes : possibles).map((d) => d.rang));
  const retenues = (nettes.length ? nettes : possibles).filter((d) => d.rang === haut);
  const isos = [...new Set(retenues.flatMap((d) => d.isos))];
  if (isos.length === 1 && nettes.length) return { date: isos[0]!, releve: { etat: "lu", extrait: retenues[0]!.ligne } };
  return { date: "", releve: { etat: "douteux", raison: nettes.length ? "ambigu" : "abime", extrait: retenues[0]!.ligne, propositions: isos.slice(0, 3) } };
}

/* ---- Total ---------------------------------------------------------------------------------------- */

const FORT = /T[OQ]TA[LI] ?(?:EUR(?:OS?)? ?)?\(?T\.?T\.?C|NET A PAYER|(?:TOTAL|MONTANT|RESTE|SOMME) A (?:PAYER|REGLER)|MONTANT (?:TOTAL )?T\.?T\.?C|TOTAL A PAGAR|IMPORTE TOTAL|GRAND TOTAL|AMOUNT (?:DUE|PAYABLE)|TOTAL (?:DUE|AMOUNT|TO PAY|PAID|INCL)|BALANCE DUE|GESAMT(?:BETRAG|SUMME)?|ENDBETRAG|RECHNUNGSBETRAG|ZU ZAHLEN|TOTALE COMPLESSIVO|合計|总计|合计|应付|К ОПЛАТЕ|ИТОГО?|الاجمالي|المجموع|कुल/g;
const MOYEN = /\bT[OQ]TA[LI]\b|\bSUMME\b|\bSOMME\b|\bMONTANT\b|\bBETRAG\b|\bTTC\b|\bAMOUNT\b/g;
const PAIEMENT = /\b(?:CB|CARTE|CARD|VISA|MASTERCARD|MAESTRO|AMEX|DEBIT|CREDIT|KARTE|KARTENZAHLUNG|GIROCARD|TARJETA|SANS CONTACT|CONTACTLESS|PAID|PAYE)\b/g;
/** Un total, mais pas celui qu'on cherche. */
const AUTRE_TOTAL = /SO(?:US|U5)[ -]?T[OQ]TA|SUB ?-?T[OQ]TA|ZWISCHEN|小計|小计|ПОДЫТОГ|T[OQ]TA[LI] ?(?:DE |DES |LA )*\(?(?:H\.?T|HORS|T\.?V\.?A|TAX|VAT|MWST|UST|IVA|NET\b|NETTO|REMISE|REDUC|ECONOM|SAV|DISCOUNT|RABATT|ARTICLE|ITEM|QTY|QTE|POINT|FIDEL)|MONTANT ?(?:H\.?T|T\.?V\.?A|REMISE)|TAX AMOUNT|VAT AMOUNT/;
const HT = /(?:TOTAL|MONTANT|NET|BASE)? ?\bH\.?T\b\.?|\bNETTO\b|SUB ?-?TOTAL|TOTAL HORS TAXES?/g;
const TAXE = /\bT\.? ?V\.? ?A\b|\bVAT\b|\bMW ?ST\b|\bUST\b|MEHRWERTSTEUER|\bIVA\b|\bBTW\b|\bTAX(?:ES|E)?\b|\bGST\b|\bHST\b|НДС|消費税|内税|税|ضريبة/g;
const PAS_LA_TAXE = /INTRA|N[°O.] ?(?:DE )?(?:T\.?V\.?A|VAT)|VAT (?:NO|REG|NUM)|UST-?ID|STEUERNUMMER|TAX (?:ID|INVOICE)|NON APPLICABLE/;
const RABAIS = /REMISE|REDUCTION|RABAIS|DISCOUNT|RABATT|\bOFF\b|POURBOIRE|\bTIPS?\b|SERVICE|FIDELITE/;

interface Vu extends Montant {
  ligne: string;
}

/** Les montants qui suivent un libellé, sur sa ligne ou seuls sur la suivante. */
function apres(lignes: string[], motif: RegExp, devise: string, exclu: (zone: string, plie: string) => boolean): Vu[] {
  const sortie: Vu[] = [];
  lignes.forEach((ligne, n) => {
    // Le détail entre parenthèses (« dont TVA 3,92 ») n'est pas le montant du libellé.
    const plie = plier(ligne).replace(/\([^()]*(?:TVA|VAT|TAX|MWST|IVA)[^()]*\)/g, (m) => "\u0001".repeat(m.length));
    const trouves = [...plie.matchAll(motif)];
    trouves.forEach((m, k) => {
      const debut = m.index;
      const fin = debut + m[0].length;
      if (exclu(plie.slice(Math.max(0, debut - 6), fin + 12), plie)) return;
      const borne = trouves[k + 1]?.index ?? Infinity;
      const tous = montantsDe(ligne, devise).filter((x) => x.i >= fin && x.i < borne && plie[x.i] !== "\u0001");
      const ici = tous[0];
      if (ici) return void sortie.push({ ...ici, ligne });
      const suite = /\d/.test(plie.slice(fin)) ? null : lignes[n + 1] ? seulMontant(lignes[n + 1]!, devise) : null;
      if (suite) sortie.push({ ...suite, ligne: `${ligne} ${lignes[n + 1]}` });
    });
  });
  return sortie;
}

function trouverTotal(lignes: string[], devise: string, tva: LigneTva[], tvaTotale: number | null): { total: number | null; releve: Releve } {
  const horsTotal = (zone: string) => AUTRE_TOTAL.test(zone);
  const forts = apres(lignes, FORT, devise, horsTotal).filter((x) => x.v > 0);
  const moyens = apres(lignes, MOYEN, devise, horsTotal).filter((x) => x.v > 0);
  const payes = apres(lignes, PAIEMENT, devise, () => false).filter((x) => x.v > 0);
  const nets = apres(lignes, HT, devise, () => false).filter((x) => !x.abime);
  const taxes = tvaTotale ?? (tva.length ? tva.reduce((a, x) => a + x.tva, 0) : null);
  const bases = tva.length > 0 && tva.every((x) => x.base !== null) ? tva.reduce((a, x) => a + x.base!, 0) : null;
  const calcules = new Set(taxes === null ? [] : [...nets.map((x) => x.v + taxes), ...(bases === null ? [] : [bases + taxes])]);
  const confirme = (v: number) => calcules.has(v) || payes.some((x) => x.v === v && !x.abime);

  const doute = (raison: Releve["raison"], vus: Vu[]): { total: null; releve: Releve } => ({ total: null, releve: { etat: "douteux", raison, extrait: vus[0]!.ligne, propositions: [...new Set(vus.map((x) => x.v))].slice(0, 3) } });
  const bon = (v: number, vus: Vu[]) => ({ total: v, releve: { etat: "lu" as const, extrait: vus.find((x) => x.v === v)!.ligne } });

  for (const vus of [forts, moyens]) {
    if (vus.length === 0) continue;
    const valeurs = [...new Set(vus.map((x) => x.v))];
    const surs = valeurs.filter(confirme);
    if (valeurs.length > 1) {
      if (surs.length === 1) return bon(surs[0]!, vus);
      return doute("ambigu", vus);
    }
    const v = valeurs[0]!;
    if (surs.length === 0 && vus.every((x) => x.abime)) return doute("abime", vus);
    // Le ticket donne le HT et la TVA, et leur somme n'est pas ce total : l'un des trois est mal lu.
    if (surs.length === 0 && nets.length > 0 && taxes !== null && ![...calcules].some((c) => Math.abs(c - v) <= 2)) return doute("incoherent", vus);
    return bon(v, vus);
  }
  return payes.length ? doute("ambigu", payes) : { total: null, releve: { etat: "absent" } };
}

/* ---- TVA --------------------------------------------------------------------------------------------- */

const TAUX_CONNUS = new Set([210, 550, 850, 1000, 2000, 700, 1900, 260, 380, 810, 500, 400, 2100, 600, 900, 1200, 2200, 2500, 1300, 800]);

function trouverTva(lignes: string[], devise: string): { tva: LigneTva[]; totale: number | null; releve: Releve } {
  const rangs: (LigneTva & { ligne: string })[] = [];
  const sansTaux: Vu[] = [];
  let doute: { raison: Releve["raison"]; ligne: string } | null = null;
  let entete = -99;
  const proche = (a: number, b: number) => Math.abs(a - b) <= 1;
  /** (HT, TVA) ou (TTC, TVA) parmi ces montants, si le calcul le prouve. */
  const couple = (vs: number[], taux: number): { base: number | null; tva: number } | null => {
    for (const base of vs) for (const tva of vs) if (tva > 0 && base > tva && proche(tva, proportion(base, taux, 10_000)) && (vs.length === 2 || vs.some((x) => proche(x, base + tva)))) return { base, tva };
    for (const ttc of vs) for (const tva of vs) if (tva > 0 && ttc > tva && proche(tva, proportion(ttc, taux, 10_000 + taux))) return { base: null, tva };
    for (const base of vs) for (const tva of vs) if (tva > 0 && base > tva && proche(tva, proportion(base, taux, 10_000))) return { base, tva };
    return null;
  };
  let tous: number[] | null = null;
  const partout = () => (tous ??= [...new Set(lignes.slice(0, 200).flatMap((l) => montantsDe(l, devise).map((m) => m.v)))].slice(0, 400));
  lignes.forEach((ligne, n) => {
    const plie = plier(ligne);
    const parle = plie.search(new RegExp(TAXE.source)) >= 0;
    if (parle) entete = n;
    if (PAS_LA_TAXE.test(plie) || RABAIS.test(plie)) return;
    const montants = montantsDe(ligne, devise);
    const vs = montants.map((x) => x.v);
    const taux = [...ligne.matchAll(new RegExp(POURCENT.source, "g"))].map((m) => lireNombre(m[1]!, 2)).filter((x): x is number => x !== null && x > 0 && x <= 3000);
    if (taux.length === 1) {
      const c = vs.length >= 2 ? couple(vs, taux[0]!) : null;
      // Une ligne qui porte HT, TVA et TTC se prouve seule, même au-dessus du mot « TVA ».
      const prouve = c?.base != null && vs.some((x) => proche(x, c.base! + c.tva));
      if (c && (parle || n - entete <= 6 || prouve)) rangs.push({ taux: taux[0]!, ...c, ligne });
      else if (parle) {
        const seul = montants.length === 1 ? montants[0]! : montants.length === 0 && lignes[n + 1] ? seulMontant(lignes[n + 1]!, devise) : null;
        /*
         * Un taux inconnu (« 3 % ») est d'abord un taux mal lu : vu le 28/12/2026
         * sur une vraie image, « TVA 10,00 % 4,05 » lu « TVA 10,00 3% ». Il ne
         * passe que si un autre montant du ticket le prouve.
         */
        const croyable = seul && (TAUX_CONNUS.has(taux[0]!) || partout().some((x) => x !== seul.v && couple([x, seul.v], taux[0]!)?.tva === seul.v));
        if (seul && !croyable) doute ??= { raison: "incoherent", ligne };
        else if (seul && !seul.abime) rangs.push({ taux: taux[0]!, base: null, tva: seul.v, ligne: montants.length ? ligne : `${ligne} ${lignes[n + 1]}` });
        else if (seul || montants.length > 1) doute ??= { raison: seul ? "abime" : "incoherent", ligne };
      }
      return;
    }
    // Un tableau sans « % » (« B  10,00  21,36  2,14  23,50 ») : le calcul doit tomber juste.
    if (taux.length === 0 && vs.length >= 3 && n - entete <= 6) {
      const t = vs.find((x, i) => TAUX_CONNUS.has(x) && couple(vs.filter((_, j) => j !== i), x));
      if (t !== undefined) {
        rangs.push({ taux: t, ...couple(vs.filter((x) => x !== t), t)!, ligne });
        return;
      }
    }
    if (parle && taux.length === 0) sansTaux.push(...apres([ligne, ...(lignes[n + 1] ? [lignes[n + 1]!] : [])].slice(0, 2), TAXE, devise, () => false).filter((x) => x.ligne.startsWith(ligne)));
  });
  const totales = [...new Set(sansTaux.filter((x) => !x.abime && x.v > 0).map((x) => x.v))];
  const tva: LigneTva[] = [];
  for (const { ligne, ...r } of rangs) {
    const deja = tva.find((x) => x.taux === r.taux);
    if (!deja) tva.push(r);
    else if (deja.tva === r.tva) deja.base ??= r.base;
    else doute ??= { raison: "ambigu", ligne };
  }
  const somme = tva.reduce((a, x) => a + x.tva, 0);
  if (tva.length > 0 && totales.length === 1 && Math.abs(totales[0]! - somme) > 2) doute ??= { raison: "incoherent", ligne: rangs[0]!.ligne };
  if (doute) return { tva: [], totale: null, releve: { etat: "douteux", raison: doute.raison, extrait: doute.ligne } };
  if (tva.length) return { tva: tva.sort((a, b) => b.taux! - a.taux!), totale: somme, releve: { etat: "lu", extrait: [...new Set(rangs.map((r) => r.ligne))].slice(0, 3).join(" / ") } };
  if (totales.length === 1) return { tva: [{ taux: null, base: null, tva: totales[0]! }], totale: totales[0]!, releve: { etat: "lu", extrait: sansTaux.find((x) => x.v === totales[0])!.ligne } };
  if (totales.length > 1 || sansTaux.some((x) => x.abime)) return { tva: [], totale: null, releve: { etat: "douteux", raison: totales.length > 1 ? "ambigu" : "abime", extrait: sansTaux[0]!.ligne } };
  return { tva: [], totale: null, releve: { etat: "absent" } };
}

/* ---- Devise, commerçant, catégorie --------------------------------------------------------------------- */

function trouverDevise(lignes: string[]): { devise: string; releve: Releve } {
  const scores = new Map<string, { points: number; ligne: string; total: boolean }>();
  let partage: { codes: string[]; ligne: string } | null = null;
  const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(lignes.join(""));
  for (const ligne of lignes) {
    const plie = plier(ligne);
    const surTotal = (plie.search(new RegExp(FORT.source)) >= 0 || plie.search(new RegExp(MOYEN.source)) >= 0) && /\d/.test(ligne);
    let connue = false;
    for (const [code, motif] of DEVISES) {
      if (!motif.test(plie)) continue;
      connue = true;
      const s = scores.get(code);
      if (!s || (surTotal && !s.total)) scores.set(code, { points: (s?.points ?? 0) + (surTotal ? 5 : 1), ligne, total: surTotal });
      else s.points += surTotal ? 5 : 1;
    }
    // Des kana sur le ticket : « ¥ » y est le yen, pas le yuan.
    if (!connue && /¥/.test(plie) && /\d/.test(ligne) && kana) {
      connue = true;
      const s = scores.get("JPY");
      scores.set("JPY", { points: (s?.points ?? 0) + (surTotal ? 5 : 1), ligne: s?.total ? s.ligne : ligne, total: surTotal || s?.total === true });
    }
    if (!connue) for (const [motif, codes] of PARTAGES) if (motif.test(plie) && /\d/.test(ligne)) partage ??= { codes, ligne };
  }
  const tri = [...scores].sort((a, b) => b[1].points - a[1].points);
  const [un, deux] = tri;
  // Un paiement converti par la banque écrit deux totaux, dans deux devises : à la personne de dire laquelle.
  if (un && deux && (deux[1].total || deux[1].points === un[1].points)) return { devise: "", releve: { etat: "douteux", raison: "ambigu", extrait: un[1].ligne, propositions: tri.slice(0, 3).map(([c]) => c) } };
  if (un) return { devise: un[0], releve: { etat: "lu", extrait: un[1].ligne } };
  if (partage) return { devise: "", releve: { etat: "douteux", raison: "ambigu", extrait: partage.ligne, propositions: partage.codes } };
  return { devise: "", releve: { etat: "absent" } };
}

const PAS_LE_NOM = /TICKET|FACTURE|RECU\b|RECEIPT|INVOICE|RECHNUNG|QUITTUNG|KASSENBON|FACTURA|RECIBO|DUPLICATA|DUPLICATE|COPIE|CLIENT|CUSTOMER|KUNDE|MERCI|THANK|DANKE|GRACIAS|\bTEL\b|PHONE|\bFAX\b|WWW|HTTP|@|\.(?:COM|FR|DE|NET|ORG)\b|SIRET|SIREN|\bRCS\b|\bNAF\b|\bAPE\b|\bTVA\b|\bVAT\b|\bTVQ\b|UST-?ID|STEUER|\bDATE\b|\bCAISSE\b|\bTABLE\b|SERVEUR|SERVER|KASSE|CARTE BANCAIRE|SANS CONTACT|\bTOTAL\b(?! ?ENERG)|BIENVENUE$|WELCOME$|WILLKOMMEN$|DESCRIPTION|DESIGNATION|DOIT|領収書|レシート|收据|发票/;
const ADRESSE = /^\W*\d+\s*(?:BIS|TER)?,? ?(?:RUE|AV|BD|BLD|PLACE|QUAI|CHEMIN|ROUTE|ALLEE|IMPASSE|COURS)|\b(?:RUE|AVENUE|BOULEVARD|STREET|ROAD|CALLE|PLAZA|STRASSE|STR\.)|STRASSE|STR\. ?\d|\b\d{5}\b|\bCEDEX\b/;
const FORME = /\b(?:SARL|SAS|SASU|EURL|S\.A\.S?|GMBH|LTD|LLC|INC|S\.?L\.?U?|BV|AG|SPRL|CORP|LIMITED)\b/;

function trouverCommercant(lignes: string[]): { commercant: string; releve: Releve } {
  const candidats: { nom: string; ligne: string; note: number }[] = [];
  for (const [n, ligne] of lignes.slice(0, 12).entries()) {
    const plie = plier(ligne);
    // Une facture nomme aussi son destinataire : ce qui suit n'est plus le vendeur.
    if (/FACTURE A\b|ADRESSE? A\b|BILL(?:ED)? TO|SOLD TO|LIVRE A\b|RECHNUNG AN/.test(plie)) break;
    const accueil = /^(?:BIENVENUE (?:CHEZ|A|AU)|WELCOME TO|WILLKOMMEN (?:BEI|IM)) /.exec(plie);
    const nom = ligne.slice(accueil?.[0].length ?? 0).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)!&]+$/gu, "").trim();
    const p = plier(nom);
    const lettres = nom.replace(/[^\p{L}\p{M}]/gu, "").length;
    if (lettres < 2 || nom.length > 60 || PAS_LE_NOM.test(p) || ADRESSE.test(p) || datesDans(ligne, "tous").length > 0 || montantsDe(ligne, "EUR").length > 0) continue;
    // Du bruit de lecture : trop de signes, ou des bouts d'une ou deux lettres (« ~ |. Ae = »).
    const propre = lettres / nom.replace(/\s/g, "").length;
    const mots = nom.split(/\s+/);
    if (propre < 0.6 || (/\p{Script=Latin}/u.test(nom) && !mots.some((m) => m.replace(/[^\p{L}]/gu, "").length >= 3))) continue;
    candidats.push({ nom, ligne, note: 10 - n + (FORME.test(p) ? 4 : 0) + (nom === nom.toUpperCase() ? 1 : 0) + (propre > 0.85 ? 2 : 0) });
  }
  candidats.sort((a, b) => b.note - a.note);
  const [un] = candidats;
  if (!un) return { commercant: "", releve: { etat: "absent" } };
  if (un.note < 6) return { commercant: "", releve: { etat: "douteux", raison: "ambigu", extrait: un.ligne, propositions: candidats.slice(0, 3).map((c) => c.nom) } };
  return { commercant: un.nom, releve: { etat: "lu", extrait: un.ligne } };
}

const MOTS: Record<Exclude<Categorie, "autre">, RegExp> = {
  repas: /RESTAURANT|BRASSERIE|BISTRO|PIZZ|\bCAFE\b|CAFETERIA|BOULANGERIE|PATISSERIE|\bMENU\b|COUVERTS?\b|DEJEUNER|\bDINER\b|\bPLAT\b|DESSERT|BURGER|SANDWICH|SUSHI|TRAITEUR|TRATTORIA|\bBAR\b|\bLUNCH\b|BREAKFAST|BACKEREI|GASTHAUS|GASTSTATTE|SPEISEN|GETRANKE|COFFEE|MITTAGESSEN|RESTAURANTE|COMIDA|РЕСТОРАН|КАФЕ|レストラン|餐|مطعم|रेस्तरां/g,
  transport: /\bSNCF\b|\bRATP\b|\bTGV\b|\bTRAIN\b|\bTAXI\b|\bUBER\b|\bBOLT\b|\bVTC\b|PARKING|STATIONNEMENT|\bPEAGE\b|AUTOROUTE|CARBURANT|GAZOLE|GASOIL|\bSP ?9[58]\b|ESSENCE|DIESEL|\bFUEL\b|PETROL|TANKSTELLE|BENZIN|\bMETRO\b|\bTRAM\b|\bBILLET\b|\bVOL\b|FLIGHT|AIRLINE|BOARDING|\bBAHN\b|FAHRKARTE|\bGARE\b|TAXIFAHRT|LOCATION DE VEHICULE|CAR RENTAL|TOLL\b|LITRES?\b|GASOLINA|ТАКСИ|タクシー|駐車|出租车|تاكسي|टैक्सी/g,
  hebergement: /\bHOTEL\b|\bNUIT(?:EE)?S?\b|CHAMBRE|\bROOM\b|\bNIGHTS?\b|ZIMMER|UBERNACHTUNG|AUBERGE|HOSTEL|AIRBNB|TAXE DE SEJOUR|CITY TAX|HABITACION|ALOJAMIENTO|ГОСТИНИЦА|ОТЕЛЬ|ホテル|酒店|فندق|होटल/g,
  fournitures: /PAPETERIE|FOURNITURE|CARTOUCHE|\bENCRE\b|\bTONER\b|\bSTYLOS?\b|CAHIER|CLASSEUR|RAMETTE|\bPAPIER\b|IMPRIMANTE|CLAVIER|SOURIS|\bCABLE\b|\bUSB\b|STATIONERY|OFFICE SUPPL|\bPAPER\b|\bPENS?\b|\bINK\b|BUROBEDARF|SCHREIBWAREN|QUINCAILLERIE|PAPELERIA|文具|КАНЦЕЛЯР/g,
};

function trouverCategorie(lignes: string[]): { categorie: Categorie | ""; releve: Releve } {
  const scores = (Object.keys(MOTS) as (keyof typeof MOTS)[]).map((c) => {
    const vus = new Set<string>();
    let ligne = "";
    lignes.forEach((l, n) => {
      // L'enseigne compte double : une note de restaurant d'hôtel reste un repas si c'est le restaurant qui signe.
      for (const m of plier(l).matchAll(MOTS[c])) {
        vus.add(`${m[0]}${n < 4 ? "+" : ""}`);
        ligne ||= l;
      }
    });
    return { c, points: [...vus].reduce((a, v) => a + (v.endsWith("+") ? 2 : 1), 0), ligne };
  }).filter((x) => x.points > 0).sort((a, b) => b.points - a.points);
  const [un, deux] = scores;
  if (!un) return { categorie: "", releve: { etat: "absent" } };
  if (deux && deux.points === un.points) return { categorie: "", releve: { etat: "douteux", raison: "ambigu", extrait: un.ligne, propositions: [un.c, deux.c] } };
  return { categorie: un.c, releve: { etat: "lu", extrait: un.ligne } };
}

/* ---- Tout ensemble ------------------------------------------------------------------------------------------ */

export function lireTicket(texte: string, jour: string): Lecture {
  const lignes = lignesDe(texte);
  const { devise, releve: rDevise } = trouverDevise(lignes);
  // Devise partagée (« $ », « ¥ ») : le yen n'a pas de centimes, le reste se lit à deux décimales.
  const pour = devise || (rDevise.propositions?.[0] === "JPY" ? "JPY" : "EUR");
  let { tva, totale, releve: rTva } = trouverTva(lignes, pour);
  let { total, releve: rTotal } = trouverTotal(lignes, pour, tva, totale);
  if (total !== null && tva.length > 0) {
    // Plus de TVA qu'un tel total ne peut en porter, ou HT + TVA au-delà du TTC : la TVA est mal lue.
    const trop = tva.some((x) => x.tva > (x.taux === null ? total! / 2 : proportion(total!, x.taux, 10_000 + x.taux) + 2));
    const plein = tva.reduce((a, x) => a + (x.base ?? 0) + x.tva, 0) > total + 2;
    if (trop || plein) {
      rTva = { etat: "douteux", raison: "incoherent", ...(rTva.extrait ? { extrait: rTva.extrait } : {}) };
      tva = [];
    }
  }
  const { date, releve: rDate } = trouverDate(lignes, devise, jour);
  const { commercant, releve: rNom } = trouverCommercant(lignes);
  const { categorie, releve: rCategorie } = trouverCategorie(lignes);
  // Un total sans devise : son nombre de décimales en dépend, il attend donc avec elle.
  if (!devise && total !== null && rDevise.propositions?.some((c) => decimales(String(c)) !== decimales(pour))) {
    rTotal = { etat: "douteux", raison: "ambigu", ...(rTotal.extrait ? { extrait: rTotal.extrait } : {}) };
    total = null;
    tva = [];
  }
  return { commercant, date, total, devise, tva, categorie, releves: { commercant: rNom, date: rDate, total: rTotal, devise: rDevise, tva: rTva, categorie: rCategorie } };
}

/* ---- Le renfort d'un modèle, vérifié ---------------------------------------------------------------------------- */

export const SCHEMA_TICKET = {
  nom: "ticket",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["commercant", "date", "total", "categorie"],
    properties: { commercant: { type: "string" }, date: { type: "string" }, total: { type: "string" }, categorie: { type: "string", enum: ["", ...CATEGORIES] } },
  },
};

/** Ce qu'un modèle peut encore aider à trouver : rien si les règles ont tout lu. */
export const aChercher = (l: Lecture): Champ[] =>
  (["commercant", "date", "total", "categorie"] as const).filter((c) => l.releves[c].etat === "absent" || (l.releves[c].etat === "douteux" && l.releves[c].raison === "ambigu"));

/**
 * Complète une lecture avec la réponse d'un modèle. Une valeur n'entre que si
 * elle est dans le texte, au caractère près pour le nom, au centime et au jour
 * près pour le reste ; elle garde l'étiquette `modele`, que l'écran montre. La
 * catégorie est un avis, pas une lecture : elle doit seulement exister.
 */
export function completerLecture(l: Lecture, texte: string, reponse: unknown, jour: string): Lecture {
  const r = (reponse && typeof reponse === "object" ? reponse : {}) as Record<string, unknown>;
  const n: Lecture = { ...l, releves: { ...l.releves } };
  const lignes = lignesDe(texte);
  const manque = new Set(aChercher(l));
  const nom = ligneSure(r.commercant, 60);
  if (manque.has("commercant") && nom.replace(/[^\p{L}]/gu, "").length >= 2) {
    const ligne = lignes.find((x) => plier(x).includes(plier(nom)));
    if (ligne) {
      n.commercant = ligne.slice(plier(ligne).indexOf(plier(nom))).slice(0, nom.length);
      n.releves.commercant = { etat: "modele", extrait: ligne };
    }
  }
  if (manque.has("date")) {
    const voulues = new Set([dateSure(r.date), ...datesDans(ligneSure(r.date, 40), "tous").flatMap((d) => d.isos)].filter((x) => x && x <= jour));
    const vue = lignes.flatMap((ligne) => datesDans(ligne, "tous").filter((d) => !d.abime && d.isos.some((x) => voulues.has(x))).map((d) => ({ d, ligne })))[0];
    const communes = vue?.d.isos.filter((x) => voulues.has(x)) ?? [];
    // Le modèle ne lève pas l'ambiguïté du 3/4 et du 4/3 : elle reste à la personne.
    if (communes.length === 1 && vue!.d.isos.filter((x) => x <= jour).length === 1) {
      n.date = communes[0]!;
      n.releves.date = { etat: "modele", extrait: vue!.ligne };
    }
  }
  if (manque.has("total") && l.devise) {
    const v = montantsDe(ligneSure(r.total, 40), l.devise)[0]?.v ?? lireNombre(ligneSure(r.total, 40), decimales(l.devise) ?? 2);
    const ligne = v ? lignes.find((x) => montantsDe(x, l.devise).some((m) => m.v === v && !m.abime)) : undefined;
    if (v && ligne && v > l.tva.reduce((a, x) => a + x.tva + (x.base ?? 0), 0) - 3) {
      n.total = v;
      n.releves.total = { etat: "modele", extrait: ligne };
    }
  }
  if (manque.has("categorie") && CATEGORIES.includes(r.categorie as Categorie)) {
    n.categorie = r.categorie as Categorie;
    n.releves.categorie = { etat: "modele" };
  }
  return n;
}
