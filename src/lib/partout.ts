import { getSession, createSession, deriveTitle, updateSession } from "@/lib/store/sessions";
import { currentUser, isSignedIn } from "@/lib/store/identity";
import { newId } from "@/lib/store/storage";
import { notifySessionsChanged } from "@/hooks/useSessions";
import { t } from "@/lib/i18n";

/**
 * « Helix partout » (28/12/2026), côté interface : les ponts vers le processus
 * principal (electron/partout.cjs). Deux ponts, dans deux fenêtres :
 *  - `partoutReglage`, dans la fenêtre principale : le réglage, et le Chat reçu ;
 *  - `partout`, dans la petite fenêtre seulement (electron/partout/preload.cjs).
 */

export interface EtatPartout {
  actif: boolean;
  raccourci: string;
  /** Allumé, mais une autre application tient déjà ce raccourci. */
  pris: boolean;
  wayland: boolean;
  /** macOS : l'application a l'autorisation Accessibilité. Vrai ailleurs. */
  accessibilite: boolean;
  /** Pourquoi le dernier réglage a été refusé. */
  refus?: "format" | "faible" | "altgr" | "reserve" | "pris" | "disque";
}

interface PontReglage {
  etat: () => Promise<EtatPartout>;
  regler: (r: { actif?: boolean; raccourci?: string }) => Promise<EtatPartout>;
  autoriser: () => Promise<EtatPartout>;
  surChat: (rappel: (chat: unknown) => void) => () => void;
}

export type MotifPartout = "accessibilite" | "wayland" | "systeme" | "confidentiel" | "irremplacable" | "nonRemis" | "vide" | "long";

export interface SelectionPartout {
  texte: string;
  motif?: MotifPartout;
  remplacer: boolean;
}

/** Ce qui passe de la petite fenêtre à la fenêtre principale pour devenir un Chat. */
export interface ChatPartout {
  question: string;
  reponse: string;
  modele?: string;
  enLigne: boolean;
}

export interface PontPartout {
  selection: () => Promise<SelectionPartout>;
  copier: (texte: string) => Promise<{ ok: boolean }>;
  remplacer: (texte: string) => Promise<{ ok: boolean; motif?: string }>;
  ouvrirChat: (chat: ChatPartout) => Promise<{ ok: boolean }>;
  ouvrirApplication: () => void;
  fermer: () => void;
}

const helix = () => (typeof window === "undefined" ? undefined : (window as unknown as { helix?: { partout?: PontPartout; partoutReglage?: PontReglage } }).helix);

export const pontPartout = (): PontPartout | undefined => helix()?.partout;
export const pontPartoutReglage = (): PontReglage | undefined => helix()?.partoutReglage;

/** La page est-elle la petite fenêtre du raccourci (`?vue=partout`) ? */
export const estVuePartout = (): boolean => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("vue") === "partout";

/**
 * La fenêtre principale reçoit l'échange et en fait un Chat ordinaire, au nom
 * de la personne connectée. Rend de quoi se désabonner.
 */
export function surChatPartout(ouvrir: (id: string) => void): () => void {
  const pont = pontPartoutReglage();
  if (!pont) return () => undefined;
  return pont.surChat((recu) => {
    const c = recu as Partial<ChatPartout> | null;
    if (!c || typeof c.question !== "string" || typeof c.reponse !== "string" || !isSignedIn()) return;
    const modele = typeof c.modele === "string" ? c.modele : undefined;
    const session = createSession({
      owner: currentUser(),
      title: deriveTitle(c.question),
      origin: c.enLigne ? "cloud" : "local",
      ...(modele ? { modelUid: modele } : {}),
    });
    const createdAt = new Date().toISOString();
    updateSession(session.id, {
      messages: [
        { id: newId(), role: "user", content: c.question, createdAt },
        { id: newId(), role: "assistant", content: c.reponse, createdAt },
      ],
    });
    notifySessionsChanged();
    if (getSession(session.id)) ouvrir(session.id);
  });
}

/* ------------------------------- raccourci -------------------------------- */

/** Le raccourci tapé, dans l'écriture d'Electron ; `null` tant qu'il manque la touche finale. */
export function raccourciTape(e: Pick<KeyboardEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "keyCode">, plateforme: string): string | null {
  /*
   * `keyCode`, pas `key` ni `code` : avec Option, macOS rend « Ì » pour H, et
   * `code` donne la place de la touche sur un clavier américain (A pour Q en
   * AZERTY). `keyCode` donne la lettre écrite sur la touche.
   */
  const k = e.keyCode;
  const touche = (k >= 65 && k <= 90) || (k >= 48 && k <= 57) ? String.fromCharCode(k) : k === 32 ? "Space" : k >= 112 && k <= 135 ? `F${k - 111}` : null;
  if (!touche) return null;
  return [e.ctrlKey && "Control", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && (plateforme === "darwin" ? "Command" : "Super"), touche].filter(Boolean).join("+");
}

/** Le raccourci comme on le lit sur le clavier : ⌃⌥H, ou Ctrl+Maj+Y. */
export function raccourciLisible(raccourci: string, plateforme: string): string {
  const mac: Record<string, string> = { Control: "⌃", Alt: "⌥", Shift: "⇧", Command: "⌘", Space: ` ${t("Espace")}` };
  const autres: Record<string, string> = { Control: "Ctrl", Shift: t("Maj"), Super: plateforme === "win32" ? "Win" : "Super", Space: t("Espace") };
  const morceaux = raccourci.split("+");
  return plateforme === "darwin" ? morceaux.map((m) => mac[m] ?? m).join("") : morceaux.map((m) => autres[m] ?? m).join("+");
}
