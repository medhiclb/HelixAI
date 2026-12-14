import { randomBytes } from "node:crypto";
import { db, enFileDeCollection } from "./db.ts";
import { t, tf } from "./langue.ts";

/**
 * Arène de modèles du Chat (14/12/2026) : une même question posée à deux
 * modèles, côte à côte, et la personne dit laquelle des deux réponses est
 * la meilleure. Ce module ne garde que le **vote** : quels modèles, qui a
 * gagné, quand. Jamais la question, jamais les réponses (elles restent dans
 * le Chat, comme toute réponse). Un classement s'en déduit, personnel, et
 * pour l'administrateur celui de toute l'instance, en nombres seulement.
 *
 * Tenu par l'instance, pas par les postes : le classement d'une personne doit
 * la suivre d'un poste à l'autre, et l'agrégat de l'instance ne peut se faire
 * que là. Collection interne (db.ts) : jamais distribuée par la
 * synchronisation, seulement par ces routes, filtrées pour qui demande.
 * Chiffrée comme le reste, par le magasin.
 *
 * L'instance ne voit pas les réponses comparées : elle ne peut pas vérifier
 * qu'un vote suit une vraie comparaison. Un vote ne pèse que sur le
 * classement de son auteur, et d'une voix parmi d'autres sur celui de
 * l'instance ; il est borné en taille et en nombre (BORNES).
 */

export type ResultatVote = "a" | "b" | "egalite";
const RESULTATS: ResultatVote[] = ["a", "b", "egalite"];

export interface Vote {
  id: string;
  userId: string;
  modeleA: string;
  modeleB: string;
  resultat: ResultatVote;
  /** Les noms étaient cachés jusqu'au vote. */
  aveugle: boolean;
  date: string;
}

/** Une ligne du classement : des nombres, rien d'autre. */
export interface LigneClassement {
  modele: string;
  parties: number;
  victoires: number;
  defaites: number;
  egalites: number;
  /** Victoires plus la moitié des égalités, sur les parties : de 0 à 1. */
  score: number;
}

type Resultat<T> = { ok: true; valeur: T; deja?: boolean } | { ok: false; statut: number; message: string };

const COLLECTION = "arene";
/*
 * Bornes : un identifiant de modèle tient en 200 caractères (le plus long
 * relevé le 14/12/2026 en fait une soixantaine, fournisseur compris). 5 000
 * votes par compte, des années de comparaisons à quelques-unes par jour ; la
 * collection entière reste de l'ordre du mégaoctet pour une équipe. Au-delà,
 * refusé (409) : rien n'est retiré en silence, la personne efface ses votes
 * si elle veut repartir.
 */
export const BORNES = { modele: 200, parCompte: 5000 } as const;

/** Lettres de toute langue, chiffres, et ce que portent les identifiants de modèles (`lmstudio/qwen/qwen3-8b`, `mistral:large@2`). */
const MODELE_SUR = /^[\p{L}\p{N}._:@+/ -]+$/u;
const ID_SUR = /^[A-Za-z0-9_-]{6,40}$/;

async function charger(): Promise<Vote[]> {
  const v = await db().read(COLLECTION);
  if (v === null || v === undefined) return [];
  /*
   * Illisible n'est pas vide : on n'écrit jamais une liste vide par-dessus des
   * votes qu'on n'a pas pu lire (pertes du 20/09 et du 24/09, PROJET.md).
   */
  if (!Array.isArray(v)) throw new Error(t("Les votes de l'arène sont illisibles : rien n'a été modifié."));
  return v as Vote[];
}

async function enregistrer(liste: Vote[]): Promise<void> {
  await db().write(COLLECTION, liste);
}

const enFile = <T>(travail: () => Promise<T>) => enFileDeCollection(COLLECTION, travail);

function modeleSur(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.trim();
  if (!m || [...m].length > BORNES.modele || !MODELE_SUR.test(m)) return null;
  return m;
}

/**
 * Lit un vote. Seuls les champs connus sont gardés : un corps qui porterait
 * la question ou les réponses (un poste ancien, un script) les voit jetés,
 * jamais enregistrés.
 */
function lireVote(brut: Record<string, unknown>, userId: string): Resultat<Vote> {
  const modeleA = modeleSur(brut.modeleA);
  const modeleB = modeleSur(brut.modeleB);
  if (!modeleA || !modeleB) return { ok: false, statut: 400, message: tf("Nommez les deux modèles comparés ({0} caractères au plus).", BORNES.modele) };
  if (modeleA === modeleB) return { ok: false, statut: 400, message: t("Comparez deux modèles différents.") };
  if (!RESULTATS.includes(brut.resultat as ResultatVote)) return { ok: false, statut: 400, message: t("Résultat du vote inconnu.") };
  const id = typeof brut.id === "string" && ID_SUR.test(brut.id) ? brut.id : `vot_${randomBytes(9).toString("base64url")}`;
  return {
    ok: true,
    valeur: {
      id,
      userId,
      modeleA,
      modeleB,
      resultat: brut.resultat as ResultatVote,
      aveugle: brut.aveugle === true,
      date: new Date().toISOString(),
    },
  };
}

/**
 * Enregistre un vote. Le même identifiant renvoyé par le même compte (un
 * double clic, une requête rejouée) rend le vote déjà enregistré, sans en
 * compter un second.
 */
export function voter(brut: Record<string, unknown>, userId: string): Promise<Resultat<Vote>> {
  return enFile(async () => {
    const lu = lireVote(brut, userId);
    if (!lu.ok) return lu;
    const liste = await charger();
    const deja = liste.find((v) => v.userId === userId && v.id === lu.valeur.id);
    if (deja) return { ok: true, valeur: deja, deja: true };
    if (liste.filter((v) => v.userId === userId).length >= BORNES.parCompte) {
      return { ok: false, statut: 409, message: tf("Vous avez déjà {0} votes : effacez-les avant d'en ajouter.", BORNES.parCompte) };
    }
    await enregistrer([...liste, lu.valeur]);
    return { ok: true, valeur: lu.valeur };
  });
}

/**
 * Le classement des modèles d'après des votes. Une égalité compte une
 * demi-victoire aux deux ; à score égal, le plus souvent comparé d'abord.
 * Pas d'Elo : avec quelques dizaines de votes, un chiffre simple qu'on peut
 * recompter à la main dit mieux ce qu'il sait.
 */
export function classement(votes: Pick<Vote, "modeleA" | "modeleB" | "resultat">[]): LigneClassement[] {
  const lignes = new Map<string, LigneClassement>();
  const ligne = (modele: string) => {
    let l = lignes.get(modele);
    if (!l) lignes.set(modele, (l = { modele, parties: 0, victoires: 0, defaites: 0, egalites: 0, score: 0 }));
    return l;
  };
  for (const v of votes) {
    const a = ligne(v.modeleA);
    const b = ligne(v.modeleB);
    a.parties++;
    b.parties++;
    if (v.resultat === "egalite") {
      a.egalites++;
      b.egalites++;
    } else {
      (v.resultat === "a" ? a : b).victoires++;
      (v.resultat === "a" ? b : a).defaites++;
    }
  }
  for (const l of lignes.values()) l.score = l.parties ? (l.victoires + l.egalites / 2) / l.parties : 0;
  return [...lignes.values()].sort((x, y) => y.score - x.score || y.parties - x.parties || x.modele.localeCompare(y.modele));
}

/** Un vote tel qu'on le rend : sans l'identifiant du compte, qui est celui de qui demande. */
const sansCompte = ({ userId: _u, ...reste }: Vote) => reste;

/**
 * Ce qu'une personne voit : ses votes récents, son classement ; et, pour un
 * administrateur, le classement de l'instance entière, en nombres (combien
 * de votes, combien de personnes), jamais qui a voté quoi.
 */
export async function etat(qui: { userId: string; admin: boolean }) {
  const tous = await charger();
  const miens = tous.filter((v) => v.userId === qui.userId);
  return {
    votes: miens.slice(-50).reverse().map(sansCompte),
    total: miens.length,
    classement: classement(miens),
    bornes: BORNES,
    ...(qui.admin
      ? { instance: { classement: classement(tous), votes: tous.length, personnes: new Set(tous.map((v) => v.userId)).size } }
      : {}),
  };
}

/** Les votes d'une personne, pour l'export de ses données. */
export async function votesDe(userId: string) {
  return (await charger()).filter((v) => v.userId === userId).map(sansCompte);
}

/** « Effacer mes votes », et l'effacement du compte : ses votes partent, l'agrégat de l'instance avec. */
export function oublierVotesDe(userId: string): Promise<number> {
  return enFile(async () => {
    const liste = await charger();
    const reste = liste.filter((v) => v.userId !== userId);
    if (reste.length !== liste.length) await enregistrer(reste);
    return liste.length - reste.length;
  });
}
