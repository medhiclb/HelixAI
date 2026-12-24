import { creerOuvrier } from "./ouvrier";

/**
 * Les couleurs d'un bloc de code fini (24/12/2026). Prism (MIT) et ses
 * grammaires ne se lisent qu'au premier bloc de code, dans un ouvrier : ni
 * l'ouverture ni l'écriture d'une réponse n'en portent le poids.
 */
export type Teinte = "commentaire" | "chaine" | "motcle" | "nombre" | "fonction" | "type" | "propriete";
export type Morceau = [texte: string, teinte: Teinte | null];
export interface Demande {
  texte: string;
  langage: string;
}

/** Au-delà, le code reste sans couleurs : personne ne lit 60 000 caractères colorés. */
export const CODE_MAX = 60_000;

const ouvrier = creerOuvrier<Demande, Morceau[]>(() => new Worker(new URL("./couleurs.worker.ts", import.meta.url), { type: "module" }), 2_000);

/** `null` : langage inconnu, code trop long, ou analyse abandonnée. Le code s'affiche alors tel quel. */
export function colorer(texte: string, langage: string | undefined): Promise<Morceau[] | null> {
  if (!langage || !texte.trim() || texte.length > CODE_MAX) return Promise.resolve(null);
  return ouvrier.demander({ texte, langage });
}
