import { apiFetch } from "@/lib/endpoint";
import { langue, t } from "@/lib/i18n";
import { prevenirConsignes } from "@/lib/consignes";
import { relireMaintenant } from "@/lib/store/sync";

/**
 * Outils métier, côté écran (14/12/2026). L'instance tient la liste, relit
 * chaque outil et pose les briques (gateway/src/modelesMetier.ts) ; l'écran
 * montre ce qui sera installé, demande pour qui, puis relit ce qui a changé :
 * les consignes (leurs routes) et l'agent et les compétences (la
 * synchronisation, sans attendre son prochain passage).
 */

export type Portee = "moi" | "instance";

export interface EtatInstallation {
  version: string;
  langue: string;
  installeLe: string;
  misAJourLe: string;
  elements: number;
  aJour: boolean;
}

export interface OutilMetier {
  id: string;
  version: string;
  icone: string;
  /** La profession (15/12/2026), ou `null` : pour toute entreprise. */
  profession: string | null;
  /** La langue des textes ci-dessous : celle de l'écran, ou l'anglais, ou le français. */
  langue: string;
  langues: string[];
  titre: string;
  description: string;
  connecteurs: string[];
  agent: { nom: string; description: string; instructions: string } | null;
  competences: { cle: string; nom: string; quand: string; instructions: string }[];
  consignes: { cle: string; titre: string; texte: string }[];
  installe: { moi: EtatInstallation | null; instance: EtatInstallation | null };
}

export interface ListeOutils {
  admin: boolean;
  modeles: OutilMetier[];
}

export interface BilanInstallation {
  crees: number;
  misAJour: number;
  deja: number;
  gardes: number;
  message: string;
}

export interface BilanRetrait {
  retires: number;
  absents: number;
  gardes: { genre: "agent" | "competence" | "consigne"; nom: string }[];
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}

const poster = (chemin: string, corps: unknown) =>
  apiFetch(chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

export async function chargerOutils(): Promise<ListeOutils> {
  return lire<ListeOutils>(await apiFetch(`/helix/modeles-metier?langue=${encodeURIComponent(langue())}`));
}

/** Après un changement : les consignes et la copie locale de l'agent et des compétences se relisent. */
async function relire(): Promise<void> {
  prevenirConsignes();
  await relireMaintenant().catch(() => undefined);
}

export async function installerOutil(id: string, portee: Portee): Promise<BilanInstallation> {
  const r = await lire<BilanInstallation>(await poster("/helix/modeles-metier/installer", { id, portee, langue: langue() }));
  await relire();
  return r;
}

export async function desinstallerOutil(id: string, portee: Portee): Promise<BilanRetrait> {
  const r = await lire<BilanRetrait>(await poster("/helix/modeles-metier/desinstaller", { id, portee }));
  await relire();
  return r;
}

/**
 * Le nom d'un connecteur suggéré. Les noms de services restent les leurs ;
 * les autres se traduisent.
 */
export function nomConnecteur(cle: string): string {
  const services: Record<string, string> = {
    drive: "Google Drive",
    sheets: "Google Sheets",
    slack: "Slack",
    stripe: "Stripe",
    pipedrive: "Pipedrive",
    salesforce: "Salesforce",
    zendesk: "Zendesk",
    shopify: "Shopify",
    woocommerce: "WooCommerce",
  };
  if (services[cle]) return services[cle];
  switch (cle) {
    case "courrier":
      return t("Messagerie (e-mail)");
    case "agenda":
      return t("Agenda");
    case "microsoft":
      return t("Microsoft 365 (Outlook, OneDrive)");
    case "web":
      return t("Recherche sur le web");
    default:
      return cle;
  }
}

/** Ce qu'un outil pose, compté : pour la carte. */
export const nombreElements = (o: OutilMetier) => (o.agent ? 1 : 0) + o.competences.length + o.consignes.length;

/**
 * Les sections de la page (15/12/2026), dans l'ordre : d'abord ce qui sert à
 * toute entreprise, puis chaque profession. Les clés sont celles de
 * PROFESSIONS_MODELES (gateway/src/modelesMetierRegles.ts) ; une clé inconnue
 * de cet écran (outil plus récent que lui) tombe dans « toute entreprise ».
 */
export const SECTIONS_OUTILS = ["tous", "architecte", "medecin", "avocat", "expert-comptable", "immobilier", "artisan"] as const;
export type SectionOutils = (typeof SECTIONS_OUTILS)[number];

export const sectionDe = (o: OutilMetier): SectionOutils =>
  o.profession && (SECTIONS_OUTILS as readonly string[]).includes(o.profession) ? (o.profession as SectionOutils) : "tous";

export function nomSection(s: SectionOutils): string {
  switch (s) {
    case "architecte":
      return t("Architectes");
    case "medecin":
      return t("Médecins et cabinets médicaux");
    case "avocat":
      return t("Avocats");
    case "expert-comptable":
      return t("Experts-comptables et gestion");
    case "immobilier":
      return t("Agences immobilières");
    case "artisan":
      return t("Artisans et BTP");
    default:
      return t("Pour toute entreprise");
  }
}

/** Ce que l'écran rappelle en tête d'une section ; vide si rien de particulier. */
export function noteSection(s: SectionOutils): string {
  switch (s) {
    case "medecin":
      return t("Ces outils aident le médecin à rédiger : ils ne posent pas de diagnostic, ne remplacent pas son jugement, et tout est relu par lui. Les données de santé ne quittent pas l'instance tant que vous utilisez un modèle local et aucun connecteur extérieur : gardez l'instance sur une machine que le cabinet maîtrise.");
    case "avocat":
      return t("Brouillons à relire par l'avocat. Le modèle peut inventer des références : vérifiez la jurisprudence et les textes, et ne citez jamais une décision sans l'avoir vérifiée.");
    case "architecte":
      return t("Pour un permis de construire, la liste des pièces qui fait foi est celle du service instructeur et des textes en vigueur.");
    default:
      return "";
  }
}

/* ---- Démarrage guidé par métier (15/12/2026) ------------------------------- */

/** Les métiers proposés : les professions du catalogue, puis « autre ». */
export const METIERS = ["architecte", "medecin", "avocat", "expert-comptable", "immobilier", "artisan", "autre"] as const;
export type Metier = (typeof METIERS)[number];

export interface Demarrage {
  /** Le métier choisi, « passe » si l'étape a été passée, `null` si rien n'a encore été demandé. */
  metier: string | null;
  metiers: { cle: string; outils: string[] }[];
}

export async function lireDemarrage(): Promise<Demarrage> {
  return lire<Demarrage>(await apiFetch("/helix/modeles-metier/demarrage"));
}

/** Retient le métier (ou « passe », ou `null` pour reposer la question). N'installe rien. */
export async function retenirMetier(metier: Metier | "passe" | null): Promise<{ metier: string | null; outils: string[] }> {
  return lire(await poster("/helix/modeles-metier/demarrage", { metier }));
}

export function nomMetier(cle: string): string {
  return cle === "autre" ? t("Autre métier") : nomSection((SECTIONS_OUTILS as readonly string[]).includes(cle) ? (cle as SectionOutils) : "tous");
}
