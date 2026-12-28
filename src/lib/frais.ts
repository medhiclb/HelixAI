import { apiFetch } from "@/lib/endpoint";
import { extraireTexteDetaille, pagesEnImages } from "@/lib/documents";
import { imprimerPage } from "@/lib/factures";
import { nomDeFichier, telecharger } from "@/lib/fichierLocal";
import { t, taille, tf } from "@/lib/i18n";
import { lireImageDetaillee } from "@/lib/ocr";
import { envoyerEnFlux } from "@/lib/televersement";

/**
 * Notes de frais (28/12/2026), côté écran. Le poste prépare le ticket (photo
 * redressée et réduite, pages d'un PDF, texte) ; l'instance lit l'image,
 * relève les valeurs, contrôle et additionne (gateway/src/frais.ts).
 */

export type Categorie = "repas" | "transport" | "hebergement" | "fournitures" | "autre";
export const CATEGORIES: Categorie[] = ["repas", "transport", "hebergement", "fournitures", "autre"];
export type Champ = "commercant" | "date" | "total" | "devise" | "tva" | "categorie";

export interface Releve {
  etat: "lu" | "modele" | "douteux" | "absent";
  extrait?: string;
  propositions?: (string | number)[];
  raison?: "ambigu" | "abime" | "incoherent" | "date";
}

export interface LigneTva {
  taux: number | null;
  base: number | null;
  tva: number;
}

export type Alerte = { quoi: "somme"; ecart: number } | { quoi: "taux"; taux: number } | { quoi: "tva" };

export interface Depense {
  id: string;
  noteId: string;
  genre: "ticket" | "km";
  relue: boolean;
  commercant: string;
  date: string;
  devise: string;
  total: number | null;
  tva: LigneTva[];
  categorie: Categorie | "";
  motif: string;
  converti?: { montant: number; devise: string };
  km?: { distance: number; taux: number };
  releves?: Partial<Record<Champ, Releve>>;
  modele?: string;
  piece?: { nom: string; type: "pdf" | "image"; pages: number; confiance: number | null };
  alertes: Alerte[];
  doublons: { id: string; commercant: string; date: string; memeFichier: boolean }[];
}

export interface Note {
  id: string;
  titre: string;
  personne: string;
  devise: string;
  totaux: {
    total: number;
    parCategorie: { categorie: Categorie | ""; total: number }[];
    parDevise: { devise: string; total: number; tva: number; parTaux: { taux: number | null; tva: number }[] }[];
    nombre: number;
    aRelire: number;
    nonConverties: number;
  };
}

export interface Frais {
  notes: Note[];
  depenses: Depense[];
  bornes: { octets: number; pages: number };
}

export const nomCategorie = (c: Categorie | ""): string =>
  c === "repas" ? t("Repas") : c === "transport" ? t("Transport") : c === "hebergement" ? t("Hébergement") : c === "fournitures" ? t("Fournitures") : c === "autre" ? t("Autre") : t("À choisir");

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}
const poster = async <T,>(chemin: string, corps: unknown = {}) =>
  lire<T>(await apiFetch(`/helix/frais/${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }));
const e = encodeURIComponent;

export const chargerFrais = async () => lire<Frais>(await apiFetch("/helix/frais"));
export const enregistrerNote = async (id: string | null, corps: { titre: string; personne: string; devise: string }) => (await poster<{ note: Note }>(id ? `notes/${e(id)}` : "notes", corps)).note;
export const supprimerNote = (id: string, depenses: boolean) => poster(`notes/${e(id)}/supprimer`, { depenses });
export const saisirDepense = async (corps: unknown) => (await poster<{ depense: Depense }>("depenses", corps)).depense;
export const enregistrerDepense = async (id: string, corps: unknown) => (await poster<{ depense: Depense }>(`depenses/${e(id)}`, corps)).depense;
export const controlerDepense = async (id: string, corps: unknown) => (await poster<{ depense: Depense }>(`depenses/${e(id)}/controler`, corps)).depense;
export const rangerDepense = async (id: string, note: string) => (await poster<{ depense: Depense }>(`depenses/${e(id)}/ranger`, { note })).depense;
export const supprimerDepense = (id: string) => poster(`depenses/${e(id)}/supprimer`);

export async function pieceDe(id: string, quoi: string): Promise<Blob> {
  const res = await apiFetch(`/helix/frais/depenses/${e(id)}/${quoi}`);
  if (!res.ok) await lire(res);
  return res.blob();
}

/** « aucune » : les dépenses pas encore rangées dans une note. */
export async function exporterNote(note: Note | null, format: "pdf" | "csv" | "archive"): Promise<void> {
  const res = await apiFetch(`/helix/frais/notes/${note ? e(note.id) : "aucune"}/${format}`);
  if (!res.ok) await lire(res);
  // Sans l'application pour mettre en page (instance sur un serveur), la même page s'ouvre à l'impression.
  if (format === "pdf" && !res.headers.get("Content-Type")?.startsWith("application/pdf")) return imprimerPage((await lire<{ html: string }>(res)).html);
  telecharger(await res.blob(), nomDeFichier(note?.titre ?? t("À ranger"), format === "archive" ? ".zip" : `.${format}`));
}

/* ---- Préparer un ticket ------------------------------------------------------------ */

/** Ce que le sélecteur de fichiers propose. Demander du JPEG fait convertir le HEIC par l'iPhone lui-même. */
export const ACCEPTES = "image/jpeg,image/png,image/webp,application/pdf";
/** Côté lu par l'instance, et côté gardé : assez pour relire un ticket, léger à ranger. */
const COTE_LECTURE = 3500;
const COTE_GARDE = 1800;

async function dessiner(image: CanvasImageSource & { width: number; height: number }, cote: number, qualite: number): Promise<Blob> {
  const echelle = Math.min(1, cote / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * echelle));
  canvas.height = Math.max(1, Math.round(image.height * echelle));
  const c = canvas.getContext("2d");
  if (!c) throw new Error(t("image illisible"));
  // Un PNG transparent deviendrait noir en JPEG, texte compris.
  c.fillStyle = "white";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.drawImage(image, 0, 0, canvas.width, canvas.height);
  const jpeg = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", qualite));
  canvas.width = canvas.height = 0;
  if (!jpeg) throw new Error(t("image illisible"));
  return jpeg;
}

/** Redressée d'après sa note d'appareil. Le HEIC ne s'ouvre que là où le navigateur le connaît (Safari). */
async function ouvrirImage(fichier: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(fichier, { imageOrientation: "from-image" });
  } catch {
    const adresse = URL.createObjectURL(fichier);
    try {
      const img = new Image();
      img.src = adresse;
      await img.decode();
      return await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(adresse);
    }
  }
}

/**
 * Dépose un ticket et rend la dépense lue. Si le texte n'a pas pu l'être
 * (langue pas téléchargée, photo floue), le justificatif est gardé quand même,
 * champs vides : `avertissement` dit pourquoi.
 */
export async function deposerTicket(fichier: File, note: string, bornes: Frais["bornes"]): Promise<{ depense: Depense; avertissement?: string }> {
  if (fichier.size > bornes.octets) throw new Error(tf("trop volumineux ({0}, maximum {1})", taille(fichier.size), taille(bornes.octets)));
  let pages: Blob[];
  let texte = "";
  let confiance: number | null = null;
  let avertissement: string | undefined;
  const raison = (err: unknown) => (err instanceof Error ? err.message : String(err));
  if (fichier.type === "application/pdf" || /\.pdf$/i.test(fichier.name)) {
    const dessin = await pagesEnImages(fichier, bornes.pages, COTE_GARDE);
    pages = dessin.pages;
    if (dessin.total > pages.length) avertissement = tf("Seules les {0} premières pages sont montrées ; le PDF est gardé en entier.", pages.length);
    try {
      texte = (await extraireTexteDetaille(fichier, "pdf")).texte;
    } catch (err) {
      avertissement = raison(err);
    }
  } else {
    let image: ImageBitmap;
    try {
      image = await ouvrirImage(fichier);
    } catch {
      throw new Error(
        /hei[cf]/i.test(`${fichier.type} ${fichier.name}`)
          ? t("Ce navigateur n'ouvre pas les photos HEIC : déposez-la depuis l'iPhone, ou convertissez-la en JPEG.")
          : t("Image illisible. Formats acceptés : JPEG, PNG, WebP et PDF."),
      );
    }
    try {
      pages = [await dessiner(image, COTE_GARDE, 0.8)];
      try {
        ({ texte, confiance } = await lireImageDetaillee(await dessiner(image, COTE_LECTURE, 0.92)));
      } catch (err) {
        avertissement = raison(err);
      }
    } finally {
      image.close();
    }
  }
  const entete = { nom: fichier.name, note, texte, confiance, tailles: [fichier.size, ...pages.map((p) => p.size)] };
  const { depense } = await envoyerEnFlux<{ depense: Depense }>("/helix/frais/tickets", entete, new Blob([fichier, ...pages]));
  return { depense, ...(avertissement ? { avertissement } : {}) };
}
