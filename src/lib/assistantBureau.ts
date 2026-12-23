import { branding } from "@/config/branding";

/**
 * Assistant de bureau (15/12/2026), côté interface : le pont vers le processus
 * principal (electron/preload.cjs, `assistant`) et le mode compact.
 *
 * Dans l'application de bureau, une pastille flotte sur l'écran et ouvre une
 * fenêtre compacte qui charge cette interface avec `?vue=assistant`
 * (electron/assistant.cjs). Dans un navigateur (version web, Docker), pas de
 * pastille : « Ouvrir » ouvre la même vue compacte dans un onglet.
 */

export interface EtatAssistant {
  pastilleAuLancement: boolean;
  pastilleVisible: boolean;
  /** Cette page est-elle la fenêtre compacte ? */
  compacte: boolean;
  /** La fenêtre compacte est-elle à l'écran ? */
  visible: boolean;
}

export interface PontAssistant {
  etat: () => Promise<EtatAssistant>;
  regler: (reglage: { pastilleAuLancement?: boolean; pastilleVisible?: boolean }) => Promise<EtatAssistant>;
  ouvrir: () => void;
  reduire: () => void;
  ouvrirApplication: () => void;
  nom: (nom: string) => void;
  ecoute: (actif: boolean) => void;
  surVisibilite: (rappel: (visible: boolean) => void) => () => void;
  surArretEcoute: (rappel: () => void) => () => void;
}

/** Le pont de l'application de bureau, ou `undefined` dans un navigateur (ou une version d'avant). */
export function pontAssistant(): PontAssistant | undefined {
  if (typeof window === "undefined") return undefined;
  const p = (window as unknown as { helix?: { assistant?: PontAssistant } }).helix?.assistant;
  return p && typeof p.ouvrir === "function" ? p : undefined;
}

/** La page est-elle la vue compacte (`?vue=assistant`) ? */
export function estVueAssistant(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("vue") === "assistant";
}

/**
 * Faut-il chercher aussi dans les autres Chats de la personne ? Oui si elle
 * l'a demandé ; dans la fenêtre de l'assistant, avec un modèle de la machine
 * seulement (« machine », vérifié par l'instance), sauf si elle l'a éteint.
 */
export function chercherDansMesChats(profil: { memoireAutresChats?: boolean; assistantMemoire?: boolean }): boolean | "machine" {
  if (profil.memoireAutresChats === true) return true;
  return estVueAssistant() && profil.assistantMemoire !== false ? "machine" : false;
}

/**
 * Ouvre l'assistant : la fenêtre compacte dans l'application de bureau, un
 * onglet sur la vue compacte dans un navigateur. Même adresse, même origine :
 * l'onglet retrouve la séance de la personne.
 */
export function ouvrirAssistant(): void {
  const pont = pontAssistant();
  if (pont) {
    pont.ouvrir();
    return;
  }
  const adresse = new URL(window.location.href);
  adresse.search = "?vue=assistant";
  adresse.hash = "";
  window.open(adresse.toString(), "_blank", "noopener");
}

/** Revenir à l'application : la fenêtre principale, ou l'accueil dans un navigateur. */
export function ouvrirApplication(): void {
  const pont = pontAssistant();
  if (pont) {
    pont.ouvrirApplication();
    return;
  }
  const adresse = new URL(window.location.href);
  adresse.search = "";
  adresse.hash = "";
  window.open(adresse.toString(), "_blank", "noopener");
}

/** Titre de l'onglet de la vue compacte : le nom de l'assistant, puis celui de l'application. */
export const titreOnglet = (nom: string): string => `${nom} · ${branding.name}`;
