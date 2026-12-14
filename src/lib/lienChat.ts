import { etatReseau } from "./reseau";
import { instance } from "./instance";

/**
 * Lien vers un Chat partagé, pour un collègue de la même instance (14/12/2026).
 *
 * Forme : `helix://chat#a=<adresse de l'instance>&c=<identifiant du Chat>`.
 * L'instance ne sert pas l'interface à un navigateur (`GET /` répond l'état de
 * santé) : c'est l'application du collègue, rattachée à la même instance, qui
 * ouvre le lien et va au Chat. Ce lien ne donne aucun droit et n'ouvre rien à
 * qui n'a pas de compte :
 *  - il ne porte ni jeton ni code, seulement l'adresse et l'identifiant ;
 *  - l'instance ne montre le Chat qu'aux comptes qui y ont droit
 *    (`voitConversation`, gateway/src/authz.ts), séance ouverte ;
 *  - ceux-là le lisent sans pouvoir y écrire (`lectureSeule`, même fichier).
 *
 * Les paramètres voyagent dans le fragment, comme l'invitation (SECURITE.md
 * § 19.3) : il ne quitte pas la machine qui ouvre le lien.
 */

/** Même forme que l'identifiant accepté par l'instance (`ID_CHAT`, gateway/src/index.ts). */
const ID_CHAT = /^[A-Za-z0-9._:-]{1,200}$/;

export interface LienChat {
  adresse: string;
  chat: string;
}

export function composerLienChat(adresse: string, chat: string): string {
  const champs = new URLSearchParams({ a: adresse, c: chat });
  return `helix://chat#${champs.toString()}`;
}

/** Un lien collé ou reçu, décomposé ; `null` s'il n'en est pas un. */
export function lireLienChat(texte: string): LienChat | null {
  try {
    const url = new URL(texte.trim());
    if (url.protocol !== "helix:" || url.host !== "chat") return null;
    const champs = new URLSearchParams(url.hash.replace(/^#/, ""));
    const adresse = (champs.get("a") ?? "").trim();
    const chat = (champs.get("c") ?? "").trim();
    if (!adresse || !ID_CHAT.test(chat)) return null;
    const cible = new URL(adresse);
    if (cible.protocol !== "http:" && cible.protocol !== "https:") return null;
    return { adresse: cible.origin, chat };
  } catch {
    return null;
  }
}

/**
 * L'adresse à mettre dans le lien : celle que les collègues utilisent.
 *
 * Instance ouverte au réseau : la meilleure adresse qu'elle propose (celle de
 * l'écran « Ouvrir l'instance à mes collègues »). Poste rattaché à une
 * instance distante : l'adresse de cette instance, que les collègues ont
 * aussi. Sinon, l'instance ne répond qu'à cette machine : le lien ne sert
 * qu'aux autres comptes de ce poste, et `ouverte: false` permet de le dire.
 */
export async function adressePourLeLien(): Promise<{ adresse: string; ouverte: boolean }> {
  const config = instance();
  const etat = await etatReseau();
  if (etat?.ouverte) {
    const adresse = etat.adresse ?? etat.adresses[0];
    if (adresse) return { adresse, ouverte: true };
  }
  let adresse = config.url;
  try {
    adresse = new URL(config.url).origin;
  } catch {
    /* adresse enregistrée telle quelle : elle reste lisible dans le lien */
  }
  return { adresse, ouverte: config.remote };
}

/**
 * S'abonne aux liens `helix://chat` ouverts depuis le système (application de
 * bureau). Hors application, il n'y a pas de pont : rien ne se passe.
 */
export function surLienChat(rappel: (lien: LienChat) => void): () => void {
  const pont = (
    window as unknown as {
      helix?: { surLienChat?: (r: (l: unknown) => void) => () => void };
    }
  ).helix?.surLienChat;
  if (!pont) return () => undefined;
  return pont((recu) => {
    const l = recu as Partial<LienChat> | null;
    if (l && typeof l.adresse === "string" && typeof l.chat === "string" && ID_CHAT.test(l.chat)) {
      rappel({ adresse: l.adresse, chat: l.chat });
    }
  });
}

/** Le lien reçu, retenu le temps que la personne se connecte. */
let lienEnAttente: LienChat | null = null;
export const retenirLienChat = (l: LienChat | null) => {
  lienEnAttente = l;
};
export const lienChatEnAttente = () => lienEnAttente;
