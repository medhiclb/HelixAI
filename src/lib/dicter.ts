import type { EtatPartout } from "@/lib/partout";

/**
 * Dicter dans toutes les applications (28/12/2026), côté interface : les ponts
 * vers electron/dicter.cjs. `dicterReglage` dans la fenêtre principale,
 * `dicter` dans la pastille seulement (electron/partout/preloadDicter.cjs).
 */
export type MotifEcriture = "accessibilite" | "wayland" | "terminal" | "fenetre" | "systeme" | "confidentiel" | "irremplacable" | "nonRemis";

export interface PontDicter {
  surAppui: (rappel: () => void) => () => void;
  ecrire: (texte: string) => Promise<{ ok: boolean; motif?: MotifEcriture }>;
  copier: (texte: string) => Promise<{ ok: boolean }>;
  /** Plus rien en cours ; la pastille s'agrandit, davantage s'il y a un texte à copier. */
  fini: (avecTexte: boolean) => void;
  ouvrirApplication: () => void;
  fermer: () => void;
}
export interface PontReglageRaccourci {
  etat: () => Promise<EtatPartout>;
  regler: (r: { actif?: boolean; raccourci?: string }) => Promise<EtatPartout>;
}

const helix = () => (typeof window === "undefined" ? undefined : (window as unknown as { helix?: { dicter?: PontDicter; dicterReglage?: PontReglageRaccourci } }).helix);
export const pontDicter = (): PontDicter | undefined => helix()?.dicter;
export const pontDicterReglage = (): PontReglageRaccourci | undefined => helix()?.dicterReglage;

/** La page est-elle la pastille de dictée (`?vue=dicter`) ? */
export const estVueDicter = (): boolean => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("vue") === "dicter";
