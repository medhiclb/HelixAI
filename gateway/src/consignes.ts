import { randomBytes } from "node:crypto";
import { db, enFileDeCollection } from "./db.ts";
import { journaliser } from "./audit.ts";
import { listerGroupes } from "./groupes.ts";
import { t, tf } from "./langue.ts";

/**
 * Bibliothèque de consignes (14/12/2026) : des textes qu'une personne réutilise
 * dans le Chat (« Résume ce document en cinq points pour {{public}} »),
 * appelés en tapant « / » au début du champ.
 *
 * Tenue par l'instance, pas par les postes : une consigne partagée à un
 * groupe ou à toute l'équipe doit se lire de partout, et c'est l'instance qui
 * décide qui la voit et qui la change. Collection interne (db.ts) : elle ne
 * part jamais par la synchronisation, seulement par ces routes, filtrées pour
 * la personne qui demande. Chiffrée comme le reste, par le magasin.
 *
 * Visibilité, la même que la Bibliothèque (bibliotheque.ts) :
 *  - `prive` : son autrice seule ;
 *  - `groupes` : les membres des groupes choisis (groupes.ts) ;
 *  - `organisation` : toute l'instance.
 * Voir n'est pas modifier : seule l'autrice modifie, partage ou supprime. Un
 * administrateur peut aussi corriger ou retirer une consigne **partagée**
 * (pas son partage, et jamais une consigne privée, qu'il ne voit pas) :
 * extension du rôle pesée dans roles.ts.
 *
 * Une consigne n'est que du texte, inséré dans le champ du Chat sous les yeux
 * de la personne, qui le relit avant d'envoyer : rien ne s'envoie, rien ne
 * s'exécute à sa place.
 */

export type Visibilite = "prive" | "groupes" | "organisation";
const VISIBILITES: Visibilite[] = ["prive", "groupes", "organisation"];

export interface Consigne {
  id: string;
  titre: string;
  texte: string;
  ownerId: string;
  visibilite: Visibilite;
  groupes: string[];
  /** Clé de l'exemple d'où elle vient, pour que l'écran ne le repropose pas. */
  exemple?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Qui {
  userId: string;
  groupes: string[];
  admin: boolean;
}

type Resultat<T> = { ok: true; valeur: T } | { ok: false; statut: number; message: string };

const COLLECTION = "consignes";
/*
 * Bornes : un titre se lit dans un menu, un texte se relit avant d'être
 * envoyé. 8 000 caractères laissent un long gabarit (une lettre type, une
 * grille d'analyse) ; 200 par compte, bien plus qu'on n'en retient, et la
 * collection entière reste de l'ordre du mégaoctet pour une équipe.
 */
export const BORNES = { titre: 80, texte: 8000, parCompte: 200, groupes: 50 } as const;

async function charger(): Promise<Consigne[]> {
  const v = await db().read(COLLECTION);
  return Array.isArray(v) ? (v as Consigne[]) : [];
}

async function enregistrer(liste: Consigne[]): Promise<void> {
  await db().write(COLLECTION, liste);
}

const enFile = <T>(travail: () => Promise<T>) => enFileDeCollection(COLLECTION, travail);

/** Ce qu'une personne a le droit de voir. */
export function peutVoir(c: Consigne, qui: Pick<Qui, "userId" | "groupes">): boolean {
  if (c.ownerId === qui.userId) return true;
  if (c.visibilite === "organisation") return true;
  return c.visibilite === "groupes" && c.groupes.some((g) => qui.groupes.includes(g));
}

/** Modifier ou supprimer : l'autrice, ou un administrateur pour une consigne partagée qu'il voit. */
function peutModifier(c: Consigne, qui: Qui): boolean {
  if (c.ownerId === qui.userId) return true;
  return qui.admin && c.visibilite !== "prive" && peutVoir(c, qui);
}

/** Titre sur une ligne, sans caractère de contrôle. */
function titreSur(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

/** Texte : les retours à la ligne et les tabulations restent, le reste des caractères de contrôle part. */
function texteSur(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
}

function visibilite(v: unknown): Visibilite {
  return VISIBILITES.includes(v as Visibilite) ? (v as Visibilite) : "prive";
}

/** Groupes existants parmi ceux demandés, et seulement ceux dont la personne est membre. */
async function groupesAdmis(v: unknown, qui: Qui): Promise<string[]> {
  if (!Array.isArray(v)) return [];
  const existants = new Set((await listerGroupes()).map((g) => g.id));
  return [...new Set(v.filter((x): x is string => typeof x === "string" && existants.has(x) && qui.groupes.includes(x)))].slice(0, BORNES.groupes);
}

/**
 * Titre et texte vérifiés. Trop long : refusé (413), jamais coupé en silence
 * (un gabarit coupé au milieu perdrait sa fin sans que personne le voie).
 */
function lireContenu(brut: Record<string, unknown>, avant?: Consigne): Resultat<{ titre: string; texte: string }> {
  const titre = brut.titre === undefined && avant ? avant.titre : titreSur(brut.titre);
  const texte = brut.texte === undefined && avant ? avant.texte : texteSur(brut.texte);
  if (!titre) return { ok: false, statut: 400, message: t("Donnez un titre à la consigne.") };
  if (!texte) return { ok: false, statut: 400, message: t("La consigne est vide.") };
  if ([...titre].length > BORNES.titre) return { ok: false, statut: 413, message: tf("Le titre dépasse {0} caractères.", BORNES.titre) };
  if (texte.length > BORNES.texte) return { ok: false, statut: 413, message: tf("La consigne dépasse {0} caractères.", BORNES.texte) };
  return { ok: true, valeur: { titre, texte } };
}

/** Vue d'une consigne pour la personne qui demande : ce qu'elle peut en faire, et rien d'autre en plus. */
export function vue(c: Consigne, qui: Qui) {
  return { ...c, estAuteur: c.ownerId === qui.userId, modifiable: peutModifier(c, qui) };
}
export type VueConsigne = ReturnType<typeof vue>;

/** Consignes visibles, les siennes d'abord, puis par titre. */
export async function lister(qui: Qui): Promise<VueConsigne[]> {
  return (await charger())
    .filter((c) => peutVoir(c, qui))
    .map((c) => vue(c, qui))
    .sort((a, b) => Number(b.estAuteur) - Number(a.estAuteur) || a.titre.localeCompare(b.titre, "fr"));
}

export function creer(brut: Record<string, unknown>, qui: Qui): Promise<Resultat<Consigne>> {
  return enFile(async () => {
    const contenu = lireContenu(brut);
    if (!contenu.ok) return contenu;
    const vis = visibilite(brut.visibilite);
    const groupes = vis === "groupes" ? await groupesAdmis(brut.groupes, qui) : [];
    if (vis === "groupes" && groupes.length === 0) {
      return { ok: false, statut: 400, message: t("Choisissez au moins un groupe dont vous êtes membre.") };
    }
    const liste = await charger();
    if (liste.filter((c) => c.ownerId === qui.userId).length >= BORNES.parCompte) {
      return { ok: false, statut: 409, message: tf("Vous avez déjà {0} consignes : supprimez-en une avant d'en ajouter.", BORNES.parCompte) };
    }
    const maintenant = new Date().toISOString();
    const exemple = typeof brut.exemple === "string" && /^[a-z0-9-]{1,40}$/.test(brut.exemple) ? brut.exemple : undefined;
    const c: Consigne = {
      id: `csg_${randomBytes(9).toString("base64url")}`,
      ...contenu.valeur,
      ownerId: qui.userId,
      visibilite: vis,
      groupes,
      ...(exemple ? { exemple } : {}),
      createdAt: maintenant,
      updatedAt: maintenant,
    };
    await enregistrer([...liste, c]);
    // Des faits, jamais le texte : une consigne peut nommer un client ou un dossier.
    journaliser("consigne.creee", qui.userId, { consigne: c.id, visibilite: vis, groupes: groupes.length });
    return { ok: true, valeur: c };
  });
}

/**
 * Modifie titre, texte, et (autrice seule) visibilité et groupes. Une
 * consigne invisible pour la personne répond 404, comme si elle n'existait
 * pas : son existence même ne regarde que ceux qui la voient.
 */
export function modifier(id: string, brut: Record<string, unknown>, qui: Qui): Promise<Resultat<Consigne>> {
  return enFile(async () => {
    const liste = await charger();
    const c = liste.find((x) => x.id === id);
    if (!c || !peutVoir(c, qui)) return { ok: false, statut: 404, message: t("Consigne introuvable.") };
    if (!peutModifier(c, qui)) return { ok: false, statut: 403, message: t("Seule la personne qui a écrit cette consigne peut la modifier.") };
    const auteur = c.ownerId === qui.userId;
    const changePartage =
      (brut.visibilite !== undefined && brut.visibilite !== c.visibilite) ||
      (brut.groupes !== undefined && JSON.stringify(brut.groupes) !== JSON.stringify(c.groupes));
    if (!auteur && changePartage) {
      return { ok: false, statut: 403, message: t("Seule la personne qui a écrit cette consigne peut changer son partage.") };
    }
    const contenu = lireContenu(brut, c);
    if (!contenu.ok) return contenu;
    let vis = c.visibilite;
    let groupes = c.groupes;
    if (auteur && brut.visibilite !== undefined) {
      vis = visibilite(brut.visibilite);
      groupes = vis === "groupes" ? await groupesAdmis(brut.groupes ?? c.groupes, qui) : [];
      if (vis === "groupes" && groupes.length === 0) {
        return { ok: false, statut: 400, message: t("Choisissez au moins un groupe dont vous êtes membre.") };
      }
    }
    Object.assign(c, contenu.valeur, { visibilite: vis, groupes, updatedAt: new Date().toISOString() });
    await enregistrer(liste);
    journaliser("consigne.modifiee", qui.userId, { consigne: id, visibilite: vis, groupes: groupes.length, ...(auteur ? {} : { parAdministrateur: true, autrice: c.ownerId }) });
    return { ok: true, valeur: c };
  });
}

export function supprimer(id: string, qui: Qui): Promise<Resultat<null>> {
  return enFile(async () => {
    const liste = await charger();
    const c = liste.find((x) => x.id === id);
    if (!c || !peutVoir(c, qui)) return { ok: false, statut: 404, message: t("Consigne introuvable.") };
    if (!peutModifier(c, qui)) return { ok: false, statut: 403, message: t("Seule la personne qui a écrit cette consigne peut la supprimer.") };
    await enregistrer(liste.filter((x) => x.id !== id));
    journaliser("consigne.supprimee", qui.userId, { consigne: id, ...(c.ownerId === qui.userId ? {} : { parAdministrateur: true, autrice: c.ownerId }) });
    return { ok: true, valeur: null };
  });
}

/**
 * Une consigne telle qu'elle est gardée, sans filtre : pour les outils métier
 * (modelesMetier.ts), qui savent quelle consigne ils ont posée et vérifient
 * qu'elle n'a pas changé avant de la retirer. Jamais rendue telle quelle à
 * un poste.
 */
export async function consigneParId(id: string): Promise<Consigne | undefined> {
  return (await charger()).find((c) => c.id === id);
}

/** Les consignes d'une personne, pour l'export de ses données. */
export async function consignesDe(userId: string): Promise<Consigne[]> {
  return (await charger()).filter((c) => c.ownerId === userId);
}

/** Effacement d'un compte : ses consignes partent, partagées comprises (elles sont à elle). */
export function oublierConsignesDe(userId: string): Promise<number> {
  return enFile(async () => {
    const liste = await charger();
    const reste = liste.filter((c) => c.ownerId !== userId);
    if (reste.length !== liste.length) await enregistrer(reste);
    return liste.length - reste.length;
  });
}
