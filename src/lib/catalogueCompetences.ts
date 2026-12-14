import { apiFetch } from "@/lib/endpoint";
import { langue, locale, t } from "@/lib/i18n";
import { problemeCompetence, type Competence, type DonneesCompetence } from "@/lib/store/competences";

/**
 * Catalogue de compétences de la communauté, côté écran (14/12/2026).
 *
 * L'instance lit l'index et les fichiers dans le dépôt du projet, à la
 * révision de la version installée, et vérifie chaque empreinte
 * (gateway/src/catalogueCompetences.ts). Ici : demander la liste quand la
 * personne ouvre le catalogue (jamais d'elle-même : aucune visite n'est
 * envoyée à GitHub sans qu'on l'ait demandée), montrer le texte entier, puis
 * installer **comme une compétence locale ordinaire** : personnelle, aux
 * bornes de toutes les autres, sans droit en plus. Partager à l'organisation
 * reste un geste à part, dans l'éditeur, comme pour une compétence écrite ici.
 */

export interface EntreeCatalogue {
  id: string;
  nom: Record<string, string>;
  description: Record<string, string>;
  auteur: string;
  licence: string;
  langues: string[];
  version: string;
  joints: number;
}

export interface ListeCatalogue {
  revision: string;
  page: string;
  competences: EntreeCatalogue[];
}

export interface CompetenceCatalogue {
  id: string;
  version: string;
  auteur: string;
  licence: string;
  langues: string[];
  revision: string;
  page: string;
  variantes: Record<string, { nom: string; quand: string; instructions: string }>;
  fichiers: { nom: string; contenu: string }[];
}

export type Lecture<T> = { ok: true; valeur: T } | { ok: false; message: string };

async function demander<T>(chemin: string, init?: RequestInit): Promise<Lecture<T>> {
  try {
    const r = await apiFetch(chemin, init);
    const corps = await r.json().catch(() => null);
    if (!r.ok) return { ok: false, message: corps?.error?.message ?? t("Le catalogue de la communauté n'a pas pu être lu. Vos compétences installées ne changent pas.") };
    return { ok: true, valeur: corps as T };
  } catch {
    return { ok: false, message: t("Le catalogue de la communauté n'a pas pu être lu. Vos compétences installées ne changent pas.") };
  }
}

export const lireCatalogue = () => demander<ListeCatalogue>("/helix/competences/catalogue");

export const lireCompetenceCatalogue = (id: string) =>
  demander<CompetenceCatalogue>("/helix/competences/catalogue/lire", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });

/** La langue montrée d'abord : celle de l'interface si la compétence l'a, sinon sa première. */
export function langueParDefaut(langues: string[], courante: string = langue()): string {
  return langues.includes(courante) ? courante : (langues[0] ?? "fr");
}

/** « fr » → « français », dans la langue de l'interface ; le code tel quel si le navigateur ne sait pas. */
export function nomDeLangue(code: string): string {
  try {
    return new Intl.DisplayNames([locale()], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Le texte d'une entrée de la liste, dans la langue de l'interface si elle y est. */
export function texteDe(valeurs: Record<string, string>, langues: string[]): string {
  return valeurs[langueParDefaut(langues)] ?? "";
}

/**
 * Ce qui est enregistré : une compétence personnelle ordinaire, allumée (la
 * personne vient de lire son texte entier), avec l'étiquette du catalogue.
 * `null` si elle ne tient pas dans les bornes d'une compétence locale :
 * l'instance la refuserait de toute façon (authz.ts).
 */
export function donneesInstallation(c: CompetenceCatalogue, langueChoisie: string): DonneesCompetence | null {
  const v = c.variantes[langueChoisie];
  if (!v) return null;
  const donnees: DonneesCompetence = {
    nom: v.nom,
    quand: v.quand,
    instructions: v.instructions,
    fichiers: c.fichiers.map((f) => ({ nom: f.nom, contenu: f.contenu })),
    visibilite: "personnel",
    active: true,
    origine: "catalogue",
    catalogue: { id: c.id, version: c.version, auteur: c.auteur, licence: c.licence, revision: c.revision, langue: langueChoisie },
  };
  return problemeCompetence({ ...donnees, fichiers: donnees.fichiers }) ? null : donnees;
}

/** La compétence du catalogue que cette personne a déjà installée, s'il y en a une. */
export function installee(competences: Competence[], moi: string, id: string): Competence | undefined {
  return competences.find((c) => c.ownerId === moi && c.origine === "catalogue" && c.catalogue?.id === id);
}
