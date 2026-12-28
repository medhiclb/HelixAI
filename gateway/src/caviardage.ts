import { setImmediate as souffler } from "node:timers/promises";
import { journaliser } from "./audit.ts";
import { nomsConnusDe, releverNomsParModeleLocal } from "./anonymisation.ts";
import { nomsAnnonces, reperer, variantes, type Repere } from "./caviardageRegles.ts";
import { t } from "./langue.ts";

/**
 * Caviarder un document (28/12/2026), côté instance : trouver ce qu'il faut
 * proposer de masquer. Le PDF lui-même n'arrive jamais ici. L'écran
 * (src/lib/caviardage) en lit le texte sur le poste, l'envoie, reçoit des
 * positions, puis fabrique le nouveau PDF sur le poste.
 *
 * Le texte reçu n'est ni gardé, ni journalisé, ni envoyé ailleurs : le journal
 * n'a que des nombres. Un modèle ne lit ce texte que si la personne le demande,
 * et seulement un modèle de l'instance déjà en mémoire.
 */

export const BORNES = {
  pages: 200,
  /** Vues d'une page : dans l'ordre du fichier, dans l'ordre de lecture, et de droite à gauche. */
  vues: 4,
  page: 100_000,
  total: 4_000_000,
  corps: 16 * 1024 * 1024,
  noms: 2000,
  /** Un morceau de texte donné au modèle : la borne de `releverNomsParModeleLocal`. */
  modele: 12_000,
} as const;

type Resultat<T> = { ok: true; valeur: T } | { ok: false; statut: number; message: string };
export interface ElementRepere extends Repere {
  /** Rang de la page et de la vue dans la demande, à partir de zéro. */
  page: number;
  vue: number;
}

const listeDeTextes = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Ce que les règles et les listes de noms trouvent, page par page. */
export async function trouver(brut: Record<string, unknown>, qui: string): Promise<Resultat<{ elements: ElementRepere[] }>> {
  const illisible = { ok: false as const, statut: 400, message: t("Demande illisible.") };
  const trop = { ok: false as const, statut: 413, message: t("Ce document contient trop de texte pour être caviardé en une fois.") };
  const pages = brut.pages;
  if (!Array.isArray(pages) || !pages.every(listeDeTextes)) return illisible;
  const plus = brut.noms ?? [];
  if (!listeDeTextes(plus)) return illisible;
  if (pages.length > BORNES.pages || pages.some((p) => p.length > BORNES.vues || p.some((v) => v.length > BORNES.page))) return trop;
  if (plus.length > BORNES.noms || plus.some((n) => n.length > 200)) return trop;
  if (pages.reduce((s, p) => s + p.reduce((x, v) => x + v.length, 0), 0) > BORNES.total) return trop;

  const noms = variantes([...(await nomsConnusDe(qui)), ...plus, ...nomsAnnonces(pages.flat())]);
  const elements: ElementRepere[] = [];
  for (const [page, vues] of pages.entries()) {
    for (const [vue, texte] of vues.entries()) for (const r of reperer(texte, noms)) elements.push({ page, vue, ...r });
    // Un long document ne doit pas faire attendre les autres demandes de l'instance.
    await souffler();
  }
  journaliser("caviardage.repere", qui, { pages: pages.length, elements: elements.length });
  return { ok: true, valeur: { elements } };
}

/** Les noms d'un morceau de texte, relevés par un modèle de l'instance déjà en mémoire. */
export async function nomsParModele(brut: Record<string, unknown>): Promise<Resultat<{ modele: "lu" | "absent" | "echec"; noms: string[] }>> {
  if (typeof brut.texte !== "string" || brut.texte.length > BORNES.modele) return { ok: false, statut: 400, message: t("Demande illisible.") };
  const r = await releverNomsParModeleLocal(brut.texte);
  return { ok: true, valeur: typeof r === "string" ? { modele: r, noms: [] } : { modele: "lu", noms: r } };
}
