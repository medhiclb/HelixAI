import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "./endpoint";
import type { Visibilite } from "./bibliotheque";
import { t } from "@/lib/i18n";

/**
 * Consignes enregistrées (gateway/src/consignes.ts, 14/12/2026) : des textes
 * réutilisables, appelés dans le Chat par « / » au début du champ. L'instance
 * les garde, chiffrés, et ne rend à chacun que ceux qu'il a le droit de voir ;
 * c'est elle qui décide qui peut les modifier (`modifiable`).
 */

export interface Consigne {
  id: string;
  titre: string;
  texte: string;
  ownerId: string;
  visibilite: Visibilite;
  groupes: string[];
  exemple?: string;
  createdAt: string;
  updatedAt: string;
  estAuteur: boolean;
  modifiable: boolean;
}

export interface DonneesConsigne {
  titre: string;
  texte: string;
  visibilite: Visibilite;
  groupes: string[];
  exemple?: string;
}

/** Mêmes bornes que l'instance, pour le dire à l'écran avant l'envoi. Celles de l'instance font foi. */
export const BORNES = { titre: 80, texte: 8000, parCompte: 200 } as const;

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}

const poster = (chemin: string, corps: unknown) =>
  apiFetch(chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

export async function chargerConsignes(): Promise<Consigne[]> {
  return (await lire<{ consignes: Consigne[] }>(await apiFetch("/helix/consignes"))).consignes;
}

export async function creerConsigne(d: DonneesConsigne): Promise<Consigne> {
  return (await lire<{ consigne: Consigne }>(await poster("/helix/consignes", d))).consigne;
}

export async function modifierConsigne(id: string, d: Partial<DonneesConsigne>): Promise<Consigne> {
  return (await lire<{ consigne: Consigne }>(await poster(`/helix/consignes/${encodeURIComponent(id)}`, d))).consigne;
}

export async function supprimerConsigne(id: string): Promise<void> {
  await lire(await poster(`/helix/consignes/${encodeURIComponent(id)}/supprimer`, {}));
}

/* ------------------------------- variables -------------------------------- */

/**
 * Une variable s'écrit `{{sujet}}` : lettres de toute langue, chiffres,
 * espaces, tiret, apostrophe, 40 caractères au plus. Rien d'autre n'est
 * interprété : une accolade seule reste une accolade.
 */
const VARIABLE = /\{\{\s*([\p{L}\p{N}_' -]{1,40}?)\s*\}\}/gu;

export interface PlaceVariable {
  debut: number;
  fin: number;
  nom: string;
}

/** Les variables encore présentes dans un texte, dans l'ordre. */
export function variablesDe(texte: string): PlaceVariable[] {
  return [...texte.matchAll(VARIABLE)].map((m) => ({ debut: m.index!, fin: m.index! + m[0].length, nom: m[1]!.trim() }));
}

/** Noms des variables, sans doublon, pour les montrer dans la liste. */
export function nomsDesVariables(texte: string): string[] {
  return [...new Set(variablesDe(texte).map((v) => v.nom))];
}

/**
 * La variable à sélectionner ensuite : la première qui commence à partir du
 * curseur, sinon la première du texte (on repart du début). `null` quand il
 * n'y en a plus.
 */
export function variableSuivante(texte: string, curseur: number): PlaceVariable | null {
  const toutes = variablesDe(texte);
  return toutes.find((v) => v.debut >= curseur) ?? toutes[0] ?? null;
}

/* ------------------------------- recherche -------------------------------- */

/** « Résumé » et « resume » se trouvent l'un l'autre. */
export const plier = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Consignes dont le titre (ou, à défaut, le texte) contient la recherche. */
export function filtrerConsignes(liste: Consigne[], recherche: string): Consigne[] {
  const r = plier(recherche.trim());
  if (!r) return liste;
  const parTitre = liste.filter((c) => plier(c.titre).includes(r));
  const parTexte = liste.filter((c) => !parTitre.includes(c) && plier(c.texte).includes(r));
  return [...parTitre, ...parTexte];
}

/* -------------------------------- exemples -------------------------------- */

/**
 * Exemples proposés, jamais imposés : l'écran « Consignes » les montre, et
 * chacun n'est ajouté que si la personne clique. Écrits dans sa langue au
 * moment de l'ajout ; ensuite, la consigne est la sienne et ne change plus.
 */
export function exemplesDeConsignes(): { cle: string; titre: string; texte: string }[] {
  return [
    {
      cle: "resumer",
      titre: t("Résumer un document"),
      texte: t("Résume le document joint en {{nombre}} points clés, pour {{public}}. Termine par les décisions à prendre et les questions restées ouvertes."),
    },
    {
      cle: "repondre-mail",
      titre: t("Répondre à un mail"),
      texte: t("Rédige une réponse au mail ci-dessous, sur un ton {{ton}}. Points à faire passer : {{points}}. Reste bref et termine par une proposition concrète.\n\nMail reçu :\n{{mail}}"),
    },
    {
      cle: "traduire",
      titre: t("Traduire en gardant le ton"),
      texte: t("Traduis le texte suivant en {{langue}}, en gardant le ton, la mise en forme et les termes techniques. Signale les passages ambigus plutôt que de deviner.\n\n{{texte}}"),
    },
    {
      cle: "compte-rendu",
      titre: t("Compte rendu de réunion"),
      texte: t("À partir des notes ci-dessous, rédige le compte rendu de la réunion du {{date}} : ce qui a été dit, ce qui a été décidé, ce qui reste à faire (avec un responsable et une date pour chaque point). N'invente rien : écris « à confirmer » quand une information manque.\n\nNotes :\n{{notes}}"),
    },
    {
      cle: "expliquer",
      titre: t("Expliquer simplement"),
      texte: t("Explique {{sujet}} simplement, comme à quelqu'un qui découvre le domaine, en moins de 200 mots, avec un exemple concret tiré de la vie de bureau."),
    },
  ];
}

/* ---------------------------------- hook ---------------------------------- */

const CHANGE = "helix:consignes-changed";

/** Prévient les écrans ouverts (menu « / » du Chat, Réglages) qu'une consigne a changé. */
export function prevenirConsignes(): void {
  window.dispatchEvent(new Event(CHANGE));
}

/**
 * Les consignes visibles. `null` tant que rien n'est arrivé ; une erreur de
 * lecture laisse la liste d'avant en place, jamais une liste vide à sa place
 * (règle du projet : on n'écrit pas « rien » par-dessus ce qu'on n'a pas lu).
 * `actif` à faux : rien n'est demandé (le menu « / » ne charge qu'à son
 * ouverture).
 */
export function useConsignes(actif = true) {
  const [liste, setListe] = useState<Consigne[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const recharger = useCallback(async () => {
    try {
      setListe(await chargerConsignes());
      setErreur(null);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => {
    if (!actif) return;
    void recharger();
    const relire = () => void recharger();
    window.addEventListener(CHANGE, relire);
    return () => window.removeEventListener(CHANGE, relire);
  }, [actif, recharger]);
  return { liste, erreur, recharger };
}
