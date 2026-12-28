import { apiFetch } from "@/lib/endpoint";
import { nomDeFichier, telecharger } from "@/lib/fichierLocal";
import { locale, t } from "@/lib/i18n";

/**
 * Devis et factures (28/12/2026), côté écran. L'écran ne calcule rien : il
 * envoie ce qui est saisi, l'instance rend les totaux et les mentions
 * absentes (gateway/src/factures.ts, facturesRegles.ts). Les montants
 * voyagent en entiers (centimes), les taux en points de base, les quantités
 * en millièmes ; ils ne deviennent du texte qu'ici, pour les montrer.
 */

export type TypeDocument = "devis" | "facture" | "acompte" | "avoir";

export interface Entreprise {
  id: string;
  nom: string;
  entrepreneurIndividuel: boolean;
  formeJuridique: string;
  capital: string;
  adresse: string;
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
  premierNumero: number;
  facturesEmises: boolean;
  devisEmis: boolean;
}

export interface Client {
  id: string;
  nom: string;
  professionnel: boolean;
  adresse: string;
  pays: string;
  identifiant: string;
  tvaIntra: string;
  email: string;
}

export interface Ligne {
  designation: string;
  quantite: number;
  unite: string;
  prix: number;
  remise: number;
  taux: number;
}

export interface Contenu {
  langue: string;
  devise: string;
  objet: string;
  lignes: Ligne[];
  remise: { type: "pourcent" | "montant"; valeur: number } | null;
  dateOperation: string;
  echeance: string;
  validite: string;
  nature: "" | "biens" | "services" | "mixte";
  bonCommande: string;
  livraison: string;
  mentionTva: string;
  notes: string;
}

export interface Totaux {
  lignes: number[];
  brut: number;
  remise: number;
  ht: number;
  tva: number;
  ttc: number;
  parTaux: { taux: number; base: number; tva: number }[];
  net: { ht: number; tva: number; ttc: number };
}

export interface DocumentFacture {
  id: string;
  type: TypeDocument;
  etat: "brouillon" | "valide";
  emetteurId: string;
  clientId: string;
  entreprise: string;
  client: string;
  clientProfessionnel: boolean;
  francais: boolean;
  franchise: boolean;
  contenu: Contenu;
  totaux: Totaux;
  acomptes: { numero: string; date: string; ttc: number }[];
  origine?: { id: string; numero: string; date: string };
  numero?: string;
  emisLe?: string;
  reponse?: { etat: "accepte" | "refuse"; le: string };
  paye?: { le: string };
  parChat?: boolean;
  manques?: string[];
  empreinte?: string;
  reste?: number;
  annulee?: boolean;
  facture?: boolean;
  updatedAt: string;
}

export interface Factures {
  emetteurs: Entreprise[];
  clients: Client[];
  documents: DocumentFacture[];
  mentionsFr: { franchise: string; penalites: string; escompte: string };
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}
const poster = async <T,>(chemin: string, corps: unknown = {}) =>
  lire<T>(await apiFetch(`/helix/factures/${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }));

export const chargerFactures = async () => lire<Factures>(await apiFetch("/helix/factures"));
export const enregistrerFiche = (genre: "entreprises" | "clients", id: string | null, corps: unknown) => poster<{ entreprise?: Entreprise; client?: Client }>(id ? `${genre}/${encodeURIComponent(id)}` : genre, corps);
export const supprimerFiche = (genre: "entreprises" | "clients", id: string) => poster(`${genre}/${encodeURIComponent(id)}/supprimer`);
export const creerDocument = async (corps: unknown) => (await poster<{ document: DocumentFacture }>("documents", corps)).document;

export type Action = "" | "calculer" | "valider" | "dupliquer" | "reponse" | "facturer" | "avoir" | "paiement";
export const agir = async (id: string, action: Action, corps: unknown = {}) =>
  (await poster<{ document: DocumentFacture }>(`documents/${encodeURIComponent(id)}${action ? `/${action}` : ""}`, corps)).document;
export const supprimerBrouillon = (id: string) => poster(`documents/${encodeURIComponent(id)}/supprimer`);

async function fichier(chemin: string, nom: string): Promise<void> {
  const res = await apiFetch(`/helix/factures/${chemin}`);
  if (!res.ok) await lire(res);
  telecharger(await res.blob(), nom);
}
export const exporterCsv = () => fichier("csv", nomDeFichier(t("Factures"), ".csv"));
/** Tout ce qui est émis, en pages lisibles partout, avec le tableau : à garder avant d'effacer un compte. */
export const archiverFactures = () => fichier("archive", nomDeFichier(t("Factures"), ".zip"));

/**
 * Le PDF fait par l'application ; sans elle (instance sur un serveur), la même
 * page s'ouvre à l'impression. Le cadre n'exécute aucun script (`sandbox`).
 */
export async function telechargerDocument(d: DocumentFacture): Promise<void> {
  const res = await apiFetch(`/helix/factures/documents/${encodeURIComponent(d.id)}/pdf`);
  if (res.ok && res.headers.get("Content-Type")?.startsWith("application/pdf")) {
    return telecharger(await res.blob(), nomDeFichier(d.numero ?? nomType(d.type), ".pdf"));
  }
  imprimerPage((await lire<{ html: string }>(res)).html);
}

/** Une page écrite par l'instance, ouverte à l'impression dans un cadre qui n'exécute aucun script. */
export function imprimerPage(html: string): void {
  const cadre = document.createElement("iframe");
  cadre.setAttribute("aria-hidden", "true");
  cadre.setAttribute("sandbox", "allow-same-origin allow-modals");
  cadre.style.cssText = "position:fixed;width:0;height:0;border:0;inset-inline-start:-9999px";
  cadre.onload = () => {
    cadre.contentWindow?.focus();
    cadre.contentWindow?.print();
  };
  cadre.srcdoc = html;
  document.body.appendChild(cadre);
  setTimeout(() => cadre.remove(), 60_000);
}

export const nomType = (x: TypeDocument): string => (x === "devis" ? t("Devis") : x === "facture" ? t("Facture") : x === "acompte" ? t("Facture d'acompte") : t("Avoir"));

/* ---- Des entiers au texte ---------------------------------------------------- */

export function decimales(devise: string): number {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: devise }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** Pour un champ de saisie : sans séparateur de milliers, à la décimale de la langue, zéros de fin retirés au-delà de `minimum`. */
export function saisie(v: number, dec: number, minimum = 0): string {
  const s = String(Math.abs(v)).padStart(dec + 1, "0");
  let fraction = dec ? s.slice(-dec) : "";
  while (fraction.length > minimum && fraction.endsWith("0")) fraction = fraction.slice(0, -1);
  const sep = new Intl.NumberFormat(locale()).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ",";
  return `${v < 0 ? "-" : ""}${dec ? s.slice(0, -dec) : s}${fraction ? sep + fraction : ""}`;
}

/** Affichage seulement : aucun calcul ne repart d'ici. */
export const montant = (v: number, devise: string): string => {
  try {
    return new Intl.NumberFormat(locale(), { style: "currency", currency: devise }).format(v / 10 ** decimales(devise));
  } catch {
    return `${saisie(v, 2, 2)} ${devise}`;
  }
};
export const pourcent = (v: number): string => `${saisie(v, 2)} %`;
export const jourEcrit = (iso?: string): string => (iso ? new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`)) : "");
