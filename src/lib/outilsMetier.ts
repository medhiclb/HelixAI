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
