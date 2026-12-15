import { apiFetch } from "@/lib/endpoint";
import { t } from "@/lib/i18n";

/**
 * Boîte de réception, côté écran (15/12/2026). L'instance relève la boîte,
 * fait trier chaque message par un modèle (de la machine par défaut) et garde
 * le tout chiffré (gateway/src/boiteReception.ts). L'écran montre, laisse
 * relire et corriger un brouillon, puis le dépose dans la messagerie sur un
 * clic : rien n'est envoyé, supprimé ni archivé.
 */

export type Categorie = "urgent" | "a-repondre" | "pour-info" | "publicite";

export interface MessageBoite {
  id: string;
  date: string;
  expediteur: string;
  objet: string;
  apercu: string;
  repondreA: string;
  categorie: Categorie | null;
  metier: string;
  resume: string;
  brouillon: string;
  modele: string;
  origine: "local" | "agence" | null;
  erreurTri?: string;
  alerte: boolean;
  brouillonDepose?: { dossier: string; le: string };
  remarques: string[];
}

export interface ModeleBoite {
  id: string;
  distant: boolean;
  fournisseur: string;
  pays?: string;
}

export interface EtatBoite {
  branchee: boolean;
  source?: "personnelle" | "commune";
  adresse?: string;
  serveur?: string;
  depuis?: string;
  releveMinutes: number;
  modele: string | null;
  distantAccepte: boolean;
  derniereReleve?: string;
  derniereErreur?: string;
  enCours: boolean;
  illisible?: boolean;
  messages: MessageBoite[];
  communeDisponible: boolean;
  adresseCommune?: string;
  modeles: ModeleBoite[];
  masquage: boolean;
  chiffrementDonnees: boolean;
}

export interface CompteImap {
  adresse: string;
  serveur: string;
  port: number;
  chiffrement: "tls" | "starttls";
  identifiant: string;
  motDePasse: string;
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}

const poster = (chemin: string, corps: unknown) =>
  apiFetch(`/helix/boite-reception${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

export const chargerBoite = async (): Promise<EtatBoite> => lire<EtatBoite>(await apiFetch("/helix/boite-reception"));

export const brancherBoite = async (corps: CompteImap | { source: "commune" }): Promise<EtatBoite> => lire<EtatBoite>(await poster("/brancher", corps));

export const retirerBoite = async (): Promise<EtatBoite> => lire<EtatBoite>(await poster("/retirer", {}));

export const reglerBoite = async (corps: { releveMinutes?: number; modele?: string | null; distantAccepte?: boolean }): Promise<EtatBoite> =>
  lire<EtatBoite>(await poster("/reglages", corps));

export const releverBoite = async (): Promise<{ nouveaux: number; tries: number; erreurs: number; etat: EtatBoite }> => lire(await poster("/relever", {}));

export const deposerBrouillon = async (id: string, corps: string): Promise<{ dossier: string }> => lire(await poster("/brouillon", { id, corps }));

/** Le nom affiché d'une catégorie. */
export function nomCategorie(c: Categorie): string {
  switch (c) {
    case "urgent":
      return t("Urgent");
    case "a-repondre":
      return t("À répondre");
    case "pour-info":
      return t("Pour info");
    case "publicite":
      return t("Publicité");
  }
}
