import { apiFetch } from "./endpoint";
import { t } from "@/lib/i18n";

/**
 * Masquage avant l'envoi à un modèle distant (gateway/src/anonymisation.ts,
 * 15/12/2026) : la liste « toujours masquer » de la personne, le réglage de
 * l'instance, et l'aperçu de ce qui serait masqué dans un brouillon. C'est
 * l'instance qui masque, au moment de l'envoi ; l'écran ne fait que demander
 * et montrer.
 */

export type CategorieMasquee =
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

export interface EtatMasquage {
  /** Imposé par l'administrateur pour toute l'instance. */
  impose: boolean;
  /** Les noms relevés aussi par un modèle de l'instance déjà en mémoire. */
  detectionLocale: boolean;
  /** La liste « toujours masquer » de la personne. */
  noms: string[];
  admin: boolean;
  bornes: { noms: number; longueurNom: number; apercu: number };
}

export interface ElementApercu {
  categorie: CategorieMasquee;
  valeur: string;
  marqueur: string;
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}

const poster = (chemin: string, corps: unknown, signal?: AbortSignal) =>
  apiFetch(chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps), signal });

export async function etatMasquage(): Promise<EtatMasquage> {
  return lire<EtatMasquage>(await apiFetch("/helix/anonymisation"));
}

export async function enregistrerNomsMasques(noms: string[]): Promise<string[]> {
  return (await lire<{ noms: string[] }>(await poster("/helix/anonymisation/noms", { noms }))).noms;
}

export async function reglerMasquageInstance(r: { impose?: boolean; detectionLocale?: boolean }): Promise<{ impose: boolean; detectionLocale: boolean }> {
  return lire(await poster("/helix/anonymisation/instance", r));
}

/** Ce que l'instance masquerait dans ce texte, par ses règles et les listes (sans le modèle local). */
export async function apercuMasquage(texte: string, signal?: AbortSignal): Promise<ElementApercu[]> {
  return (await lire<{ elements: ElementApercu[] }>(await poster("/helix/anonymisation/apercu", { texte }, signal))).elements;
}

/** Le nom de chaque sorte, pour l'aperçu. */
export function libelleCategorie(c: CategorieMasquee): string {
  switch (c) {
    case "PERSONNE":
      return t("Nom");
    case "ADRESSE":
      return t("Adresse");
    case "EMAIL":
      return t("E-mail");
    case "TEL":
      return t("Téléphone");
    case "IBAN":
      return t("IBAN");
    case "NIR":
      return t("Numéro de sécurité sociale");
    case "SIRET":
      return t("SIRET");
    case "SIREN":
      return t("SIREN");
    case "CARTE":
      return t("Carte bancaire");
    case "DATE_NAISSANCE":
      return t("Date de naissance");
    case "DOSSIER":
      return t("Numéro de dossier");
  }
}

/** Un modèle en ligne : branché par une clé, ou fourni par le prestataire (comme l'instance en juge). */
export const modeleEnLigne = (m: { origine?: string } | undefined): boolean => m?.origine === "cle" || m?.origine === "agence";
