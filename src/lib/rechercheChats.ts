import type { Session } from "@/lib/store/sessions";

/**
 * Recherche dans les Chats de la barre latérale : le titre, puis les messages
 * (23/12/2026). Tout se passe sur le poste, sur les Chats que la personne voit
 * déjà ; rien n'est envoyé.
 */

export interface ChatTrouve {
  session: Session;
  /** Le passage trouvé dans un message. Absent si le titre suffit. */
  extrait?: string;
}

/** En dessous de trois lettres, presque chaque message répond : on s'en tient aux titres. */
const LETTRES_POUR_LES_MESSAGES = 3;
/** Le chinois et le japonais disent un mot en deux signes. */
const IDEOGRAMMES = /[\u3040-\u30ff\u3400-\u9fff]/;

/**
 * Minuscules et sans accents, **à longueur égale** : la position trouvée ici
 * est celle du texte d'origine, où l'on découpe l'extrait.
 */
export function plier(texte: string): string {
  const bas = texte.toLowerCase();
  // Une seule lettre change de longueur en minuscule (le « İ » turc) : on garde alors le texte tel quel.
  const base = bas.length === texte.length ? bas : texte;
  return base.replace(/[\u00c0-\u024f]/g, (c) => c.normalize("NFD")[0]!);
}

/** Textes déjà pliés : retaper une lettre ne relit pas tous les messages. Libérés avec les messages eux-mêmes. */
const plies = new WeakMap<object, { source: string; plie: string }>();

function texteDuMessage(message: { content: string }): string {
  const connu = plies.get(message);
  // Une réponse qui s'écrit encore garde parfois le même objet : on compare le texte.
  if (connu?.source === message.content) return connu.plie;
  const plie = plier(message.content);
  plies.set(message, { source: message.content, plie });
  return plie;
}

/** Une ligne autour du passage, sans les marques de mise en forme qui gêneraient la lecture. */
function extraire(contenu: string, position: number, longueur: number): string {
  const debut = Math.max(0, position - 24);
  const fin = Math.min(contenu.length, position + longueur + 60);
  const morceau = contenu.slice(debut, fin).replace(/[*_`#>|]+/g, "").replace(/\s+/g, " ").trim();
  return `${debut > 0 ? "…" : ""}${morceau}${fin < contenu.length ? "…" : ""}`;
}

/** Les Chats qui répondent à la recherche, dans l'ordre reçu. Sans recherche, tous. */
export function chercherDansLesChats(sessions: Session[], recherche: string): ChatTrouve[] {
  const terme = plier(recherche.trim());
  if (!terme) return sessions.map((session) => ({ session }));
  const dansLesMessages = terme.length >= (IDEOGRAMMES.test(terme) ? 2 : LETTRES_POUR_LES_MESSAGES);
  const trouves: ChatTrouve[] = [];
  for (const session of sessions) {
    if (plier(session.title).includes(terme)) {
      trouves.push({ session });
      continue;
    }
    if (!dansLesMessages) continue;
    for (const message of session.messages ?? []) {
      const position = texteDuMessage(message).indexOf(terme);
      if (position < 0) continue;
      trouves.push({ session, extrait: extraire(message.content, position, terme.length) });
      break;
    }
  }
  return trouves;
}
