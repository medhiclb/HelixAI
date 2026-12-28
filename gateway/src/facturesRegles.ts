import { locale, t, tf } from "./langue.ts";

/**
 * Règles des devis et factures (28/12/2026), sans stockage : lire un montant,
 * calculer, relever les mentions absentes, mettre en page, écrire le CSV.
 *
 * Tout montant est un entier dans la plus petite unité de la devise (le
 * centime pour l'euro, le yen pour le yen) ; un taux est en points de base
 * (20 % = 2000) ; une quantité, en millièmes. Les produits passent par BigInt :
 * aucun calcul ne traverse un nombre à virgule. Rien ici ne vient d'un modèle,
 * qui ne donne que des lignes ; les totaux sont toujours refaits ici.
 *
 * Règle d'arrondi, écrite une fois : au plus proche, le demi vers l'extérieur ;
 * chaque ligne est arrondie, puis la TVA est calculée **une fois par taux** sur
 * la somme des lignes de ce taux.
 */

export const TYPES = ["devis", "facture", "acompte", "avoir"] as const;
export type TypeDocument = (typeof TYPES)[number];
export type Nature = "biens" | "services" | "mixte";

export interface Ligne {
  designation: string;
  /** Millièmes. */
  quantite: number;
  unite: string;
  /** Hors taxes, dans la plus petite unité de la devise. */
  prix: number;
  /** Points de base. */
  remise: number;
  /** Points de base. */
  taux: number;
}

export interface Remise {
  type: "pourcent" | "montant";
  /** Points de base, ou plus petite unité de la devise. */
  valeur: number;
}

export interface ParTaux {
  taux: number;
  base: number;
  tva: number;
}

export interface Acompte {
  id: string;
  numero: string;
  date: string;
  ttc: number;
  parTaux: ParTaux[];
}

export interface Totaux {
  lignes: number[];
  brut: number;
  remise: number;
  ht: number;
  tva: number;
  ttc: number;
  parTaux: ParTaux[];
  /** Ce qui reste une fois les acomptes déjà facturés retirés : c'est cela que le document facture. */
  net: { ht: number; tva: number; ttc: number; parTaux: ParTaux[] };
}

export interface Emetteur {
  id: string;
  ownerId: string;
  nom: string;
  entrepreneurIndividuel: boolean;
  formeJuridique: string;
  capital: string;
  adresse: string;
  /** Code ISO à deux lettres. */
  pays: string;
  identifiant: string;
  tvaIntra: string;
  email: string;
  telephone: string;
  iban: string;
  assurance: string;
  devise: string;
  tauxDefaut: number;
  delaiJours: number;
  franchise: boolean;
  mentionFranchise: string;
  tvaDebits: boolean;
  penalites: string;
  escompte: string;
  mentions: string;
  prefixe: string;
  prefixeDevis: string;
  /** Premier numéro de facture, réglable tant qu'aucune n'est émise. */
  premierNumero: number;
  /** Dernier rang attribué, par série (« F2026 »), et date de la dernière émission. */
  compteurs: Record<string, number>;
  derniereEmission?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Client {
  id: string;
  ownerId: string;
  nom: string;
  professionnel: boolean;
  adresse: string;
  pays: string;
  identifiant: string;
  tvaIntra: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export type VueEmetteur = Omit<Emetteur, "ownerId" | "compteurs" | "derniereEmission" | "createdAt" | "updatedAt" | "id" | "prefixe" | "prefixeDevis" | "premierNumero">;
export type VueClient = Omit<Client, "ownerId" | "createdAt" | "updatedAt" | "id">;

/** Ce qui se modifie tant que le document est un brouillon. */
export interface Contenu {
  langue: string;
  devise: string;
  objet: string;
  lignes: Ligne[];
  remise: Remise | null;
  /** AAAA-MM-JJ, ou vide. */
  dateOperation: string;
  echeance: string;
  /** Devis seulement : valable jusqu'au. */
  validite: string;
  nature: Nature | "";
  bonCommande: string;
  livraison: string;
  mentionTva: string;
  notes: string;
}

/* ---- Lire des nombres ------------------------------------------------------ */

const PRIX_MAX = 100_000_000_000; // 1 milliard d'euros la ligne : au-delà, une faute de frappe.
const TOTAL_MAX = 1_000_000_000_000_000;

/** Décimales de la devise (2 pour l'euro, 0 pour le yen, 3 pour le dinar koweïtien) ; `null` si elle est inconnue. */
export function decimales(devise: string): number | null {
  if (!/^[A-Z]{3}$/.test(devise)) return null;
  try {
    if (!(Intl.supportedValuesOf("currency") as string[]).includes(devise)) return null;
    const n = new Intl.NumberFormat("en", { style: "currency", currency: devise }).resolvedOptions().maximumFractionDigits ?? 2;
    return n >= 0 && n <= 3 ? n : null;
  } catch {
    return null;
  }
}

/**
 * Un nombre écrit par une personne ou un modèle, en entier de `dec` décimales.
 * « 1 234,50 », « 1,234.50 » et « 1.234,50 » se lisent ; « 1,234 » en euros est
 * refusé plutôt que deviné, comme toute décimale en trop : rien n'est arrondi
 * en silence à la saisie. Là où trois décimales sont permises (quantités,
 * dinars), « 1,234 » serait 1,234 en français et 1234 en anglais : il n'est lu
 * que si son séparateur est la décimale de la langue de la personne.
 */
export function lireNombre(brut: unknown, dec: number): number | null {
  if (typeof brut === "number") {
    if (!Number.isFinite(brut) || Math.abs(brut) >= 1e15) return null;
    brut = String(brut);
  }
  if (typeof brut !== "string" || brut.length > 40) return null;
  let s = brut.replace(/[\s\u00a0\u202f'’]/g, "").replace(/^\+/, "");
  const signe = /^[-−]/.test(s) ? -1 : 1;
  s = s.replace(/^[-−]/, "");
  const virgule = s.lastIndexOf(",");
  const point = s.lastIndexOf(".");
  const groupe = (entier: string, sep: string) => new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`).test(entier);
  if (virgule >= 0 && point >= 0) {
    const [i, sep] = virgule > point ? [virgule, "."] : [point, ","];
    if (!groupe(s.slice(0, i), sep)) return null;
    s = `${s.slice(0, i).split(sep).join("")}.${s.slice(i + 1)}`;
  } else {
    const sep = virgule >= 0 ? "," : ".";
    if (s.split(sep).length > 2) {
      if (!groupe(s, sep)) return null;
      s = s.split(sep).join("");
    } else {
      if (dec >= 3 && sep !== separateur() && /^[1-9]\d{0,2}[.,]\d{3}$/.test(s)) return null;
      s = s.replace(",", ".");
    }
  }
  const m = /^(\d{1,15})(?:\.(\d*))?$/.exec(s);
  if (!m) return null;
  const fraction = (m[2] ?? "").replace(/0+$/, "");
  if (fraction.length > dec) return null;
  const v = Number(m[1]! + fraction.padEnd(dec, "0"));
  return Number.isSafeInteger(v) ? (v === 0 ? 0 : signe * v) : null;
}

/** La décimale de la langue en cours. */
export const separateur = (): string => new Intl.NumberFormat(locale()).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ",";

/** L'inverse, pour l'affichage : `1234` à deux décimales donne « 12,34 » dans la langue demandée. */
export function ecrireNombre(v: number, dec: number, minimum = dec): string {
  const negatif = v < 0;
  const s = String(Math.abs(v)).padStart(dec + 1, "0");
  const entier = dec ? s.slice(0, -dec) : s;
  let fraction = dec ? s.slice(-dec) : "";
  while (fraction.length > minimum && fraction.endsWith("0")) fraction = fraction.slice(0, -1);
  return `${negatif ? "-" : ""}${new Intl.NumberFormat(locale()).format(BigInt(entier))}${fraction ? separateur() + fraction : ""}`;
}

export const ecrireMontant = (v: number, devise: string): string => `${ecrireNombre(v, decimales(devise) ?? 2)}\u00a0${devise === "EUR" ? "€" : devise}`;
export const ecrireTaux = (v: number): string => `${ecrireNombre(v, 2, 0)}\u00a0%`;

/* ---- Calculer ---------------------------------------------------------------- */

/** a × b ÷ d, arrondi au plus proche, le demi vers l'extérieur. */
export function proportion(a: number, b: number, d: number): number {
  const p = BigInt(a) * BigInt(b);
  const q = BigInt(d);
  const abs = p < 0n ? -p : p;
  const r = Number((abs * 2n + q) / (q * 2n));
  return p < 0n ? -r : r;
}

/** Répartit `total` au prorata des poids, au centime près : la somme des parts est toujours `total`. */
export function repartir(total: number, poids: number[]): number[] {
  const somme = poids.reduce((a, b) => a + BigInt(b), 0n);
  if (somme === 0n) return poids.map(() => 0);
  const bruts = poids.map((p) => BigInt(total) * BigInt(p));
  const parts = bruts.map((b) => Number(b / somme));
  let reste = total - parts.reduce((a, b) => a + b, 0);
  const ordre = bruts.map((b, i) => ({ i, r: b % somme })).sort((x, y) => (x.r < y.r ? 1 : x.r > y.r ? -1 : x.i - y.i));
  for (const { i } of ordre) {
    if (reste <= 0) break;
    parts[i]!++;
    reste--;
  }
  return parts;
}

const sommer = (l: ParTaux[]) => ({ ht: l.reduce((a, x) => a + x.base, 0), tva: l.reduce((a, x) => a + x.tva, 0) });

/** Retire de `de` ce que `retrait` a déjà facturé (ou corrigé), taux par taux. */
export function moins(de: ParTaux[], retrait: ParTaux[][]): ParTaux[] {
  const m = new Map(de.map((x) => [x.taux, { ...x }]));
  for (const x of retrait.flat()) {
    const y = m.get(x.taux) ?? { taux: x.taux, base: 0, tva: 0 };
    m.set(x.taux, { taux: x.taux, base: y.base - x.base, tva: y.tva - x.tva });
  }
  return [...m.values()].sort((a, b) => b.taux - a.taux);
}

/**
 * Les totaux d'un document. `plafond` sert aux avoirs : ce qui reste à
 * corriger sur la facture d'origine. Un avoir qui solde un taux en reprend la
 * TVA restante exacte : deux avoirs partiels ne rendent pas un centime de plus
 * que la facture n'en a compté.
 */
export function calculer(
  lignes: Ligne[],
  remise: Remise | null,
  options: { franchise?: boolean; acomptes?: Acompte[]; plafond?: ParTaux[] } = {},
): Totaux {
  const nets = lignes.map((l) => {
    const brut = proportion(l.quantite, l.prix, 1000);
    return brut - proportion(brut, l.remise, 10_000);
  });
  const bases = new Map<number, number>();
  lignes.forEach((l, i) => {
    const taux = options.franchise ? 0 : l.taux;
    bases.set(taux, (bases.get(taux) ?? 0) + nets[i]!);
  });
  const taux = [...bases.keys()].sort((a, b) => b - a);
  const brut = nets.reduce((a, b) => a + b, 0);
  const montantRemise = !remise ? 0 : Math.min(brut, remise.type === "pourcent" ? proportion(brut, remise.valeur, 10_000) : remise.valeur);
  const parts = repartir(montantRemise, taux.map((x) => bases.get(x)!));
  const parTaux = taux.map((x, i) => {
    const base = bases.get(x)! - parts[i]!;
    let tva = proportion(base, x, 10_000);
    const reste = options.plafond?.find((p) => p.taux === x);
    if (reste) tva = base === reste.base ? reste.tva : Math.min(tva, reste.tva);
    return { taux: x, base, tva };
  });
  const { ht, tva } = sommer(parTaux);
  const netParTaux = moins(parTaux, (options.acomptes ?? []).map((a) => a.parTaux));
  const net = sommer(netParTaux);
  return { lignes: nets, brut, remise: montantRemise, ht, tva, ttc: ht + tva, parTaux, net: { ht: net.ht, tva: net.tva, ttc: net.ht + net.tva, parTaux: netParTaux } };
}

/* ---- Lire un contenu --------------------------------------------------------- */

export const LIGNES_MAX = 200;
export type Lu<T> = { ok: true; valeur: T } | { ok: false; message: string };
const refus = (message: string): { ok: false; message: string } => ({ ok: false, message });

/** Sans caractère de contrôle ni de réordonnancement : un nom ne doit pas retourner la ligne où il s'affiche. */
const propre = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ");
export const ligneSure = (v: unknown, max: number): string => propre(v).replace(/\s+/g, " ").trim().slice(0, max);
export const texteSur = (v: unknown, max: number): string => propre(v).trim().slice(0, max);

/** Une date AAAA-MM-JJ qui existe, ou vide. */
export function dateSure(v: unknown): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "";
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : "";
}

export function lireLigne(brut: unknown, i: number, dec: number, tauxDefaut: number): Lu<Ligne> {
  const o = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const designation = texteSur(o.designation, 1000);
  const quantite = o.quantite === undefined || o.quantite === "" ? 1000 : lireNombre(o.quantite, 3);
  const prix = o.prix === undefined || o.prix === "" ? 0 : lireNombre(o.prix, dec);
  const remise = o.remise === undefined || o.remise === "" ? 0 : lireNombre(o.remise, 2);
  const taux = o.taux === undefined || o.taux === "" || o.taux === null ? tauxDefaut : lireNombre(o.taux, 2);
  if (quantite === null || quantite < 0 || quantite > 1_000_000_000) return refus(tf("Ligne {0} : quantité illisible.", i + 1));
  // Un prix négatif serait une remise ou un avoir déguisé : chacun a sa place.
  if (prix === null || prix < 0 || prix > PRIX_MAX) return refus(tf("Ligne {0} : prix illisible.", i + 1));
  if (remise === null || remise < 0 || remise > 10_000) return refus(tf("Ligne {0} : la remise doit être entre 0 et 100 %.", i + 1));
  if (taux === null || taux < 0 || taux > 10_000) return refus(tf("Ligne {0} : le taux de TVA doit être entre 0 et 100 %.", i + 1));
  return { ok: true, valeur: { designation, quantite, unite: ligneSure(o.unite, 20), prix, remise, taux } };
}

export function lireContenu(brut: Record<string, unknown>, defaut: { devise: string; taux: number; langue: string }): Lu<Contenu> {
  const devise = ligneSure(brut.devise, 3).toUpperCase() || defaut.devise;
  const dec = decimales(devise);
  if (dec === null) return refus(t("Devise inconnue : écrivez son code à trois lettres, par exemple EUR."));
  const lignes: Ligne[] = [];
  const brutes = Array.isArray(brut.lignes) ? brut.lignes : [];
  if (brutes.length > LIGNES_MAX) return refus(tf("{0} lignes au plus.", LIGNES_MAX));
  for (const [i, x] of brutes.entries()) {
    const l = lireLigne(x, i, dec, defaut.taux);
    if (!l.ok) return l;
    lignes.push(l.valeur);
  }
  let remise: Remise | null = null;
  const r = brut.remise as Record<string, unknown> | null | undefined;
  if (r && typeof r === "object" && r.valeur !== "" && r.valeur !== undefined) {
    const type = r.type === "montant" ? "montant" : "pourcent";
    const valeur = lireNombre(r.valeur, type === "montant" ? dec : 2);
    if (valeur === null || valeur < 0 || (type === "pourcent" && valeur > 10_000)) return refus(t("La remise est illisible."));
    if (valeur > 0) remise = { type, valeur };
  }
  if (calculer(lignes, null).brut > TOTAL_MAX) return refus(t("Le total est trop grand."));
  return {
    ok: true,
    valeur: {
      langue: LANGUES_DOCUMENT.includes(brut.langue as string) ? (brut.langue as string) : defaut.langue,
      devise,
      objet: ligneSure(brut.objet, 200),
      lignes,
      remise,
      dateOperation: dateSure(brut.dateOperation),
      echeance: dateSure(brut.echeance),
      validite: dateSure(brut.validite),
      nature: brut.nature === "biens" || brut.nature === "services" || brut.nature === "mixte" ? brut.nature : "",
      bonCommande: ligneSure(brut.bonCommande, 100),
      livraison: texteSur(brut.livraison, 500),
      mentionTva: ligneSure(brut.mentionTva, 300),
      notes: texteSur(brut.notes, 4000),
    },
  };
}
export const LANGUES_DOCUMENT = ["fr", "en", "zh", "ja", "es", "de", "ar", "ru", "hi"];

/* ---- Mentions françaises ------------------------------------------------------- */

/**
 * Textes juridiques posés sur une nouvelle entreprise française, modifiables.
 * En français dans toutes les langues de l'écran, volontairement : c'est la
 * formule officielle qui compte sur la facture, pas sa traduction.
 *
 * Franchise : les pages officielles lues le 28/12/2026 ne s'accordent pas sur
 * le nouvel article (« L. 223 et s. » du CIBS sur service-public, « L. 223-3 »
 * ou « L. 233-3 » sur impots.gouv.fr), mais l'ancienne référence reste admise
 * jusqu'au 31/12/2027. C'est donc elle qui est proposée ; après cette date,
 * `manques` demande de la changer.
 */
export const MENTIONS_FR = {
  franchise: "TVA non applicable, art. 293 B du CGI",
  penalites: "Pénalités de retard : trois fois le taux d'intérêt légal, exigibles sans rappel.",
  escompte: "Escompte pour paiement anticipé : néant.",
  indemnite: "Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 €.",
  debits: "Option pour le paiement de la taxe d'après les débits",
} as const;
const FIN_293B = "2027-12-31";

/** SIREN (9 chiffres) ou SIRET (14) : la forme et la clé de contrôle des neuf premiers. */
export function sirenPlausible(v: string): boolean {
  const s = v.replace(/[\s.]/g, "");
  if (!/^(\d{9}|\d{14})$/.test(s)) return false;
  const somme = [...s.slice(0, 9)].reduce((a, c, i) => {
    const n = Number(c) * (i % 2 ? 2 : 1);
    return a + (n > 9 ? n - 9 : n);
  }, 0);
  return somme % 10 === 0;
}

/**
 * Les mentions absentes, dites avant la validation. Elles signalent, elles
 * n'empêchent pas : la personne connaît son activité, et la liste officielle a
 * des exceptions que le programme ne voit pas. Hors de France, rien n'est
 * réclamé : les champs restent libres.
 */
export function manques(
  type: TypeDocument,
  c: Contenu,
  e: VueEmetteur,
  k: VueClient | null,
  totaux: Totaux,
  jour: string,
): string[] {
  if (e.pays !== "FR") return [];
  const m: string[] = [];
  const si = (absent: boolean, texte: string) => {
    if (absent) m.push(texte);
  };
  si(!e.adresse, t("l'adresse de votre entreprise"));
  si(!sirenPlausible(e.identifiant), t("un SIREN ou SIRET valide pour votre entreprise"));
  si(!e.entrepreneurIndividuel && (!e.formeJuridique || !e.capital), t("la forme juridique et le capital de votre société"));
  si(!k?.adresse, t("l'adresse du client"));
  si(c.lignes.some((l) => !l.designation), t("une désignation sur chaque ligne"));
  if (type === "devis") {
    si(!c.validite, t("la durée de validité du devis"));
    si(Boolean(c.validite) && c.validite < jour, t("une date de validité qui ne soit pas déjà passée"));
    return m;
  }
  si(!e.franchise && !e.tvaIntra && totaux.ht > 15_000, t("votre numéro de TVA"));
  si(e.franchise && !e.mentionFranchise, t("la mention de franchise de TVA"));
  si(e.franchise && jour > FIN_293B && /293\s*B/i.test(e.mentionFranchise), t("la nouvelle référence de la franchise de TVA (l'article 293 B n'est plus admis depuis 2028)"));
  si(!e.franchise && !c.mentionTva && c.lignes.some((l) => l.taux === 0), t("la raison du taux de TVA à 0 % (exonération, autoliquidation…)"));
  if (type === "avoir") return m;
  si(!c.dateOperation, t("la date de la vente ou de la prestation"));
  si(!c.echeance, t("la date d'échéance du paiement"));
  si(Boolean(c.echeance) && c.echeance < jour, t("une date d'échéance qui ne soit pas déjà passée"));
  si(!c.nature, t("la nature de l'opération (biens, services ou les deux)"));
  si(!e.escompte, t("les conditions d'escompte"));
  if (k?.professionnel) {
    si(!e.penalites, t("le taux des pénalités de retard"));
    si(k.pays === "FR" && !sirenPlausible(k.identifiant), t("le SIREN du client"));
    si(!k.tvaIntra && !e.franchise && totaux.ht > 15_000, t("le numéro de TVA du client, s'il en a un"));
  }
  return m;
}

/* ---- Mise en page ---------------------------------------------------------------- */

export interface Imprimable {
  type: TypeDocument;
  /** Absent : brouillon, marqué comme tel sur la page. */
  numero?: string;
  emisLe?: string;
  origine?: { numero: string; date: string };
  contenu: Contenu;
  emetteur: VueEmetteur;
  client: VueClient | null;
  acomptes: Acompte[];
  totaux: Totaux;
}

export const echapper = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const nomDuType = (x: TypeDocument): string =>
  x === "devis" ? t("Devis") : x === "facture" ? t("Facture") : x === "acompte" ? t("Facture d'acompte") : t("Avoir");

const dateEcrite = (iso: string) => (iso ? new Intl.DateTimeFormat(locale(), { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`)) : "");

/** Une désignation d'office (acompte, avoir par taux) gardée telle quelle : le reste du document suit sa langue. */
const enLignes = (s: string) => echapper(s).replace(/\n/g, "<br>");

/**
 * La page A4, à appeler dans la langue du document (`dansLaLangue`). Tout ce
 * qui vient de la personne, d'un client ou d'un modèle est échappé ici, sans
 * exception : aucun balisage n'est accepté dans aucun champ.
 */
export function enHtml(d: Imprimable, langue: string): string {
  const { contenu: c, emetteur: e, client: k, totaux: x } = d;
  // Un avoir s'écrit en montants positifs, sous le titre « Avoir » ; il est négatif dans l'export CSV.
  const m = (v: number) => echapper(ecrireMontant(v, c.devise));
  const brouillon = !d.numero;
  const titre = nomDuType(d.type);
  const paire = (nom: string, valeur: string) => (valeur ? `<tr><th>${echapper(nom)}</th><td dir="auto">${enLignes(valeur)}</td></tr>` : "");
  const infos = [
    paire(t("Date"), dateEcrite(d.emisLe ?? "")),
    paire(d.type === "devis" ? t("Date d'exécution prévue") : t("Date de la vente ou de la prestation"), dateEcrite(c.dateOperation)),
    d.type === "devis" ? paire(t("Valable jusqu'au"), dateEcrite(c.validite)) : "",
    d.type === "facture" || d.type === "acompte" ? paire(t("À payer avant le"), dateEcrite(c.echeance)) : "",
    d.origine ? paire(d.type === "avoir" ? t("Corrige la facture") : t("Suivant le devis"), tf("{0} du {1}", d.origine.numero, dateEcrite(d.origine.date))) : "",
    paire(t("Bon de commande"), c.bonCommande),
    paire(t("Nature de l'opération"), c.nature === "biens" ? t("Livraison de biens") : c.nature === "services" ? t("Prestation de services") : c.nature === "mixte" ? t("Biens et services") : ""),
    paire(t("Adresse de livraison"), c.livraison),
  ].join("");
  const identite = (nom: string, lignes: string[]) => `<strong dir="auto">${echapper(nom)}</strong>${lignes.filter(Boolean).map((l) => `<div dir="auto">${enLignes(l)}</div>`).join("")}`;
  const avecRemise = c.lignes.some((l) => l.remise > 0);
  const lignes = c.lignes
    .map(
      (l, i) =>
        `<tr><td dir="auto">${enLignes(l.designation)}</td><td class="n">${echapper(ecrireNombre(l.quantite, 3, 0))}${l.unite ? ` <span dir="auto">${echapper(l.unite)}</span>` : ""}</td><td class="n">${echapper(ecrireMontant(l.prix, c.devise))}</td>${avecRemise ? `<td class="n">${l.remise ? echapper(ecrireTaux(l.remise)) : ""}</td>` : ""}${e.franchise ? "" : `<td class="n">${echapper(ecrireTaux(l.taux))}</td>`}<td class="n">${m(x.lignes[i]!)}</td></tr>`,
    )
    .join("");
  const total = (nom: string, valeur: string, fort = false) => `<tr${fort ? ' class="fort"' : ""}><th>${echapper(nom)}</th><td class="n">${valeur}</td></tr>`;
  const totaux = [
    x.remise ? total(t("Total avant remise"), m(x.brut)) + total(t("Remise"), m(-x.remise)) : "",
    total(t("Total HT"), m(x.ht)),
    ...(e.franchise ? [] : x.parTaux.map((p) => total(tf("TVA {0} sur {1}", ecrireTaux(p.taux), ecrireMontant(p.base, c.devise)), m(p.tva)))),
    total(d.type === "avoir" ? t("Total de l'avoir TTC") : t("Total TTC"), m(x.ttc), d.acomptes.length === 0),
    ...d.acomptes.map((a) => total(tf("Acompte {0} du {1}, dont TVA {2}", a.numero, dateEcrite(a.date), ecrireMontant(a.parTaux.reduce((s, p) => s + p.tva, 0), c.devise)), m(-a.ttc))),
    d.acomptes.length ? total(t("Reste à payer"), m(x.net.ttc), true) : "",
  ].join("");
  const fr = e.pays === "FR";
  const facture = d.type === "facture" || d.type === "acompte";
  const mentions = [
    e.franchise ? e.mentionFranchise : "",
    c.mentionTva,
    fr && e.tvaDebits && !e.franchise && facture ? MENTIONS_FR.debits : "",
    facture ? e.escompte : "",
    facture && k?.professionnel ? e.penalites : "",
    facture && k?.professionnel && fr ? MENTIONS_FR.indemnite : "",
    e.assurance,
    e.mentions,
  ].filter(Boolean);
  const pied = [
    `${e.nom}${fr && e.entrepreneurIndividuel ? " (EI)" : ""}`,
    [e.formeJuridique, e.capital].filter(Boolean).join(", "),
    e.identifiant ? (fr ? `SIREN/SIRET ${e.identifiant}` : e.identifiant) : "",
    e.tvaIntra ? tf("N° de TVA {0}", e.tvaIntra) : "",
  ].filter(Boolean);
  return `<!DOCTYPE html>
<html lang="${echapper(langue)}" dir="${langue === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${echapper(`${titre} ${d.numero ?? ""}`.trim())}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  @page { size: A4; }
  body { font-family: -apple-system, "Segoe UI", "Helvetica Neue", "Noto Sans", "Hiragino Sans", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans Arabic", "Kohinoor Devanagari", "Nirmala UI", "Noto Sans Devanagari", Arial, sans-serif;
         font-size: 10pt; line-height: 1.45; color: rgb(24, 24, 27); margin: 0; overflow-wrap: anywhere; }
  .haut { display: flex; justify-content: space-between; gap: 24pt; margin-bottom: 20pt; }
  .haut > div { flex: 1; }
  h1 { font-size: 18pt; margin: 0 0 6pt; }
  .brouillon { display: inline-block; border: 1pt solid rgb(180, 83, 9); color: rgb(180, 83, 9); padding: 2pt 8pt; margin-bottom: 8pt; }
  .petit { font-size: 8.5pt; color: rgb(82, 82, 91); }
  table { border-collapse: collapse; }
  .infos th { text-align: start; font-weight: normal; color: rgb(82, 82, 91); padding: 1pt 0; padding-inline-end: 10pt; vertical-align: top; }
  .infos td { padding: 1pt 0; }
  .lignes { width: 100%; margin: 18pt 0 12pt; }
  .lignes th { text-align: start; border-bottom: 1pt solid rgb(24, 24, 27); padding: 4pt 6pt; font-size: 9pt; }
  .lignes td { border-bottom: 0.5pt solid rgb(212, 212, 216); padding: 5pt 6pt; vertical-align: top; }
  .lignes tr, .totaux tr, .mentions p { break-inside: avoid; }
  .n, .lignes th.n { text-align: end; white-space: nowrap; }
  .totaux { margin-inline-start: auto; min-width: 50%; break-inside: avoid; }
  .totaux th { text-align: start; font-weight: normal; padding: 2pt 0; padding-inline-end: 12pt; }
  .totaux .fort th, .totaux .fort td { font-weight: 700; font-size: 11.5pt; border-top: 1pt solid rgb(24, 24, 27); padding-top: 5pt; }
  /* Page arabe : une adresse en lettres latines reste du côté du nom (vu sur un vrai PDF le 28/12/2026). */
  [dir="rtl"] .haut [dir="auto"], [dir="rtl"] > body > p, [dir="rtl"] .mentions p, [dir="rtl"] footer { text-align: right; }
  .mentions { margin-top: 18pt; }
  .mentions p { margin: 0 0 4pt; }
  .accord { margin-top: 18pt; border: 0.5pt solid rgb(161, 161, 170); padding: 8pt; min-height: 60pt; break-inside: avoid; }
  footer { margin-top: 20pt; border-top: 0.5pt solid rgb(212, 212, 216); padding-top: 6pt; }
</style></head><body>
${brouillon ? `<div class="brouillon">${echapper(t("Brouillon, sans valeur de facture ni de devis"))}</div>` : ""}
<div class="haut"><div>${identite(e.nom + (fr && e.entrepreneurIndividuel ? ", entrepreneur individuel (EI)" : ""), [e.adresse, e.email, e.telephone])}</div>
<div><span class="petit">${echapper(t("Client"))}</span><br>${k ? identite(k.nom, [k.adresse, k.identifiant ? (k.pays === "FR" && k.professionnel ? `SIREN/SIRET ${k.identifiant}` : k.identifiant) : "", k.tvaIntra ? tf("N° de TVA {0}", k.tvaIntra) : ""]) : ""}</div></div>
<h1>${echapper(titre)}${d.numero ? ` ${echapper(d.numero)}` : ""}</h1>
${c.objet ? `<p dir="auto"><strong>${echapper(c.objet)}</strong></p>` : ""}
<table class="infos">${infos}</table>
<table class="lignes"><thead><tr><th>${echapper(t("Désignation"))}</th><th class="n">${echapper(t("Quantité"))}</th><th class="n">${echapper(t("Prix unitaire HT"))}</th>${avecRemise ? `<th class="n">${echapper(t("Remise"))}</th>` : ""}${e.franchise ? "" : `<th class="n">${echapper(t("TVA"))}</th>`}<th class="n">${echapper(t("Total HT"))}</th></tr></thead><tbody>${lignes}</tbody></table>
<table class="totaux">${totaux}</table>
<div class="mentions">${c.notes ? `<p dir="auto">${enLignes(c.notes)}</p>` : ""}${facture && e.iban ? `<p>${echapper(tf("Paiement par virement : {0}", e.iban))}</p>` : ""}${mentions.map((x) => `<p class="petit" dir="auto">${enLignes(x)}</p>`).join("")}</div>
${d.type === "devis" ? `<div class="accord">${echapper(t("Bon pour accord : date, nom et signature du client"))}</div>` : ""}
<footer class="petit" dir="auto">${pied.map(echapper).join(" · ")}</footer>
</body></html>`;
}

/* ---- CSV -------------------------------------------------------------------------- */

/**
 * Une cellule de tableur : jamais une formule. Un nom de client « =2+3 » ou
 * « @SUM » reçoit une apostrophe, espaces et signes pleine chasse compris ; un
 * nombre négatif écrit par nous reste un nombre.
 */
export function cellule(v: string, sep: string): string {
  const s = /^[\s\u00a0]*[=+\-@＝＋－＠\t]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v) ? `'${v}` : v;
  return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Montant nu pour un tableur : ni espace ni symbole. */
export function nombreCsv(v: number, dec: number, virgule: string): string {
  const s = String(Math.abs(v)).padStart(dec + 1, "0");
  return `${v < 0 ? "-" : ""}${dec ? `${s.slice(0, -dec)}${virgule}${s.slice(-dec)}` : s}`;
}
