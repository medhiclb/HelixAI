import { apiFetch } from "@/lib/endpoint";
import { DocumentIllisible, ouvrirPdf } from "@/lib/documents";
import { t, taille as tailleLisible, tf } from "@/lib/i18n";
import type { CategorieMasquee } from "@/lib/anonymisation";
import { chercherPassages, couvrir, lireSignes, PageTropChargee, policesDe, signesDesMots, signesDuPassage, texteUtilisable, vueDesMots, vuesDe, type Quad, type Signe, type Vue } from "./lecture";
import { ecrirePdf, type PageImage } from "./pdfImages";

/**
 * Caviarder un PDF (28/12/2026) : l'ouvrir, trouver, cacher, écrire un PDF neuf.
 *
 * Un rectangle noir posé sur un texte ne supprime rien : le texte se copie
 * encore. Ici chaque page est dessinée en image, les caches sont peints dans
 * l'image avant de la compresser, et le nouveau PDF ne contient que ces images
 * (pdfImages.ts). Le résultat est ensuite relu, et n'est proposé que s'il n'en
 * sort ni texte, ni annotation, ni métadonnée, et si chaque cache y est opaque.
 *
 * Le PDF reste sur le poste. Seul son texte passe par l'instance, qui répond
 * par des positions (gateway/src/caviardage.ts) ; une page scannée y est lue
 * aussi (gateway/src/ocr.ts). Rien n'y est gardé.
 */

export const BORNES = {
  octets: 100 * 1024 * 1024,
  pages: 200,
  /** Le nouveau PDF, en octets : au-delà, la mémoire du poste est en jeu. */
  sortie: 400 * 1024 * 1024,
  /** Pixels d'une page : une feuille A3 à 200 points par pouce en fait 7,7 millions. */
  pixels: 12_000_000,
  cote: 8000,
  modele: 12_000,
} as const;
/** Au-delà de ce nombre de pages, 150 points par pouce au lieu de 200 : la moitié du poids, et c'est encore net. */
const PAGES_FINES = 50;

export interface PageLue {
  numero: number;
  largeur: number;
  hauteur: number;
  signes: Signe[];
  vues: Vue[];
  /** La page porte au moins une image : ce qui y est écrit n'est pas du texte. */
  images: boolean;
  /** Sans texte utilisable : à lire comme un scan. */
  scan: boolean;
  /** Le scan a été lu par l'instance. */
  lue: boolean;
}

export type Categorie = CategorieMasquee | "MOT" | "RECTANGLE";
export interface Zone {
  id: string;
  /** Numéro de la page, à partir de 1. */
  page: number;
  quads: Quad[];
  categorie: Categorie;
  /** Le passage caché, pour la liste à l'écran ; vide pour un rectangle. */
  texte: string;
  actif: boolean;
}

type Pdf = Awaited<ReturnType<typeof ouvrirPdf>>;
type PagePdf = Awaited<ReturnType<Pdf["pdf"]["getPage"]>>;
export interface DocumentOuvert {
  nom: string;
  nombre: number;
  source: Pdf;
}

export const verifierArret = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException("arrêt", "AbortError");
};

export async function ouvrir(fichier: File): Promise<DocumentOuvert> {
  if (fichier.size > BORNES.octets) throw new DocumentIllisible(tf("Ce fichier est trop volumineux ({0} au plus).", tailleLisible(BORNES.octets)));
  const source = await ouvrirPdf(new Uint8Array(await fichier.arrayBuffer()), { dessin: true });
  if (source.pdf.numPages > BORNES.pages) {
    await source.fermer();
    throw new DocumentIllisible(tf("Ce PDF a {0} pages : {1} au plus. Coupez-le en plusieurs fichiers.", source.pdf.numPages, BORNES.pages));
  }
  return { nom: fichier.name, nombre: source.pdf.numPages, source };
}

/** Le texte d'une page et la place de chaque signe, annotations et champs remplis compris. */
export async function lirePage(doc: DocumentOuvert, numero: number): Promise<PageLue> {
  const { pdfjs, pdf } = doc.source;
  const page = await pdf.getPage(numero);
  const vue = page.getViewport({ scale: 1 });
  const ordres = await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.ENABLE });
  // Les polices arrivent après les ordres : sans les attendre, tout un texte passerait inaperçu.
  const polices = new Map<string, unknown>();
  await Promise.all(policesDe(ordres, pdfjs.OPS as unknown as Record<string, number>).map((nom) => new Promise<void>((ok, non) => {
    const trop = setTimeout(() => non(new DocumentIllisible(tf("La page {0} n'a pas pu être lue.", numero))), 20_000);
    page.commonObjs.get(nom, (police: unknown) => {
      clearTimeout(trop);
      polices.set(nom, police);
      ok();
    });
  })));
  let signes: Signe[];
  try {
    signes = lireSignes(ordres, pdfjs.OPS as unknown as Record<string, number>, (nom) => (polices.get(nom) as never) ?? null, vue.transform, vue.width, vue.height);
  } catch (err) {
    if (err instanceof PageTropChargee) throw new DocumentIllisible(tf("La page {0} est trop chargée pour être caviardée ici.", numero));
    throw err;
  }
  const { OPS } = pdfjs;
  const dessins = new Set<number>([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintInlineImageXObjectGroup, OPS.paintImageMaskXObject, OPS.paintImageMaskXObjectGroup, OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObjectRepeat]);
  const images = Array.from(ordres.fnArray).some((f) => dessins.has(f));
  page.cleanup();
  const utilisable = texteUtilisable(signes);
  // Un texte illisible (police sans table) est laissé de côté : ses signes ne diraient rien de juste.
  const gardes = utilisable || signes.length < 20 ? signes : [];
  return { numero, largeur: vue.width, hauteur: vue.height, signes: gardes, vues: vuesDe(gardes), images, scan: !utilisable && (images || signes.length > 0), lue: false };
}

/* -------------------------------- dessiner -------------------------------- */

function echelleDe(largeur: number, hauteur: number, voulue: number): number {
  return Math.min(voulue, Math.sqrt(BORNES.pixels / (largeur * hauteur)), BORNES.cote / Math.max(largeur, hauteur));
}

/** Dessine une page dans un canevas neuf. La même image sert à l'aperçu et au résultat : ce qu'on relit est ce qui part. */
export async function dessiner(doc: DocumentOuvert, numero: number, voulue: number, signal?: AbortSignal): Promise<{ canvas: HTMLCanvasElement; echelle: number }> {
  const { pdfjs, pdf } = doc.source;
  const page: PagePdf = await pdf.getPage(numero);
  verifierArret(signal);
  const base = page.getViewport({ scale: 1 });
  const echelle = echelleDe(base.width, base.height, voulue);
  const vue = page.getViewport({ scale: echelle });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(vue.width));
  canvas.height = Math.max(1, Math.round(vue.height));
  const tache = page.render({ canvas, viewport: vue, background: "white", annotationMode: pdfjs.AnnotationMode.ENABLE });
  const arreter = () => tache.cancel();
  signal?.addEventListener("abort", arreter);
  try {
    await tache.promise;
  } catch (err) {
    canvas.width = canvas.height = 0;
    verifierArret(signal);
    throw err;
  } finally {
    signal?.removeEventListener("abort", arreter);
    page.cleanup();
  }
  return { canvas, echelle };
}

const enJpeg = (canvas: HTMLCanvasElement, qualite: number) => new Promise<Blob>((ok, non) => canvas.toBlob((b) => (b ? ok(b) : non(new Error("jpeg"))), "image/jpeg", qualite));

/** Peint les caches dans l'image elle-même : ce qui était dessous n'existe plus. */
function peindre(canvas: HTMLCanvasElement, quads: Quad[], echelle: number): void {
  const c = canvas.getContext("2d");
  if (!c) throw new Error("canvas");
  // pdf.js rend le contexte comme il veut : on repart de zéro, sans transparence ni mélange.
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-over";
  c.filter = "none";
  c.shadowColor = "transparent";
  c.setLineDash([]);
  c.fillStyle = c.strokeStyle = "black";
  c.lineJoin = "miter";
  c.lineWidth = 2;
  for (const q of quads) {
    c.beginPath();
    q.forEach(([x, y], i) => (i === 0 ? c.moveTo(x * echelle, y * echelle) : c.lineTo(x * echelle, y * echelle)));
    c.closePath();
    c.fill();
    // Le contour couvre les pixels de bord, que le lissage laisserait à moitié transparents.
    c.stroke();
  }
}

/** Chaque cache est-il noir dans l'image compressée, celle qui part ? */
async function cachesOpaques(jpeg: Blob, quads: Quad[], echelle: number): Promise<boolean> {
  if (quads.length === 0) return true;
  const image = await createImageBitmap(jpeg);
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) return false;
  c.drawImage(image, 0, 0);
  image.close();
  const { data, width, height } = c.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = canvas.height = 0;
  const PAS = 24;
  for (const [a, b, , d] of quads) {
    // Deux pixels en retrait du bord : la compression y mêle un peu du blanc voisin.
    const retrait = (p: number[], q: number[]) => Math.min(0.3, 2 / Math.max(1, Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!) * echelle));
    const [ru, rv] = [retrait(a, b), retrait(a, d)];
    for (let i = 0; i <= PAS; i++) {
      for (let j = 0; j <= 6; j++) {
        const u = ru + ((1 - 2 * ru) * i) / PAS;
        const v = rv + ((1 - 2 * rv) * j) / 6;
        const x = Math.floor((a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v) * echelle);
        const y = Math.floor((a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v) * echelle);
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const o = (y * width + x) * 4;
        if (data[o]! > 60 || data[o + 1]! > 60 || data[o + 2]! > 60) return false;
      }
    }
  }
  return true;
}

const REFUS = () => new Error(t("Le contrôle du nouveau PDF a échoué : il n'est pas proposé. Réessayez, ou signalez-le."));

/**
 * Le nouveau PDF. `caches` : les rectangles à peindre, par numéro de page.
 * Une page à la fois en mémoire ; chaque image est contrôlée, puis le fichier
 * entier est relu.
 */
export async function produire(doc: DocumentOuvert, caches: Map<number, Quad[]>, suivi?: (page: number) => void, signal?: AbortSignal): Promise<Blob> {
  const ppp = doc.nombre <= PAGES_FINES ? 200 : 150;
  const pages: PageImage[] = [];
  let poids = 0;
  for (let n = 1; n <= doc.nombre; n++) {
    verifierArret(signal);
    suivi?.(n);
    const { canvas, echelle } = await dessiner(doc, n, ppp / 72, signal);
    const quads = caches.get(n) ?? [];
    peindre(canvas, quads, echelle);
    const jpeg = await enJpeg(canvas, 0.88);
    const pixels = { largeur: canvas.width, hauteur: canvas.height };
    // La mémoire rendue tout de suite : une page dessinée pèse quinze mégaoctets.
    canvas.width = canvas.height = 0;
    if (!(await cachesOpaques(jpeg, quads, echelle))) throw REFUS();
    poids += jpeg.size;
    if (poids > BORNES.sortie) throw new Error(tf("Le nouveau PDF dépasserait {0}. Coupez le document en plusieurs fichiers.", tailleLisible(BORNES.sortie)));
    pages.push({ jpeg, pixels, points: { largeur: pixels.largeur / echelle, hauteur: pixels.hauteur / echelle } });
  }
  const sortie = ecrirePdf(pages);
  if (!(await relire(sortie, doc.nombre, signal))) throw REFUS();
  return sortie;
}

/** Relit le fichier produit : le bon nombre de pages, et rien d'autre que des images. */
export async function relire(pdf: Blob, nombre: number, signal?: AbortSignal): Promise<boolean> {
  const { pdf: lu, fermer } = await ouvrirPdf(new Uint8Array(await pdf.arrayBuffer()));
  try {
    if (lu.numPages !== nombre) return false;
    const [infos, jointes, signets, champs] = await Promise.all([lu.getMetadata(), lu.getAttachments(), lu.getOutline(), lu.getFieldObjects()]);
    const cles = infos.info as Record<string, unknown>;
    if (infos.metadata || jointes || signets || champs) return false;
    if (["Title", "Author", "Subject", "Keywords", "Creator", "Producer", "Custom"].some((k) => cles[k])) return false;
    for (let n = 1; n <= nombre; n++) {
      verifierArret(signal);
      const page = await lu.getPage(n);
      const [texte, annotations] = await Promise.all([page.getTextContent(), page.getAnnotations()]);
      if (texte.items.length > 0 || annotations.length > 0) return false;
      page.cleanup();
    }
    return true;
  } finally {
    await fermer();
  }
}

/* --------------------------------- repérer -------------------------------- */

async function demander<T>(chemin: string, init: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await apiFetch(chemin, { method: "POST", ...init });
  } catch (err) {
    if ((err as { name?: string }).name === "AbortError") throw err;
    throw new Error(t("L'instance n'a pas répondu."));
  }
  const corps = (await r.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!r.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}
const enJson = (corps: unknown, signal?: AbortSignal): RequestInit => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps), signal });

let compteur = 0;
export const nouvelId = () => `z${++compteur}`;

/** Les passages d'une page en zones, sans répéter celui qu'une autre vue a déjà donné. */
export function enZones(page: PageLue, passages: { vue: number; debut: number; fin: number; categorie: Categorie }[]): Zone[] {
  const retenus: { signes: Set<number>; zone: Zone }[] = [];
  for (const p of passages) {
    const vue = page.vues[p.vue];
    if (!vue) continue;
    const liste = signesDuPassage(vue, p.debut, p.fin);
    if (liste.length === 0) continue;
    const signes = new Set(liste);
    if (retenus.some((r) => liste.every((i) => r.signes.has(i)))) continue;
    // Plus large que ce qu'une autre vue avait donné, et de même sorte : il le remplace.
    for (let k = retenus.length - 1; k >= 0; k--) {
      if (retenus[k]!.zone.categorie === p.categorie && [...retenus[k]!.signes].every((i) => signes.has(i))) retenus.splice(k, 1);
    }
    const texte = vue.texte.slice(p.debut, p.fin).replace(/\s+/g, " ").trim();
    retenus.push({ signes, zone: { id: nouvelId(), page: page.numero, quads: couvrir(page.signes, liste), categorie: p.categorie, texte, actif: true } });
  }
  return retenus.map((r) => r.zone);
}

/** Ce que l'instance propose de masquer dans ces pages. `noms` : relevés par un modèle, en plus des listes. */
export async function reperer(pages: PageLue[], noms: string[], signal?: AbortSignal): Promise<Zone[]> {
  const utiles = pages.filter((p) => p.vues.some((v) => v.texte.trim()));
  if (utiles.length === 0) return [];
  const { elements } = await demander<{ elements: { page: number; vue: number; debut: number; fin: number; categorie: CategorieMasquee }[] }>(
    "/helix/caviardage/reperer",
    enJson({ pages: utiles.map((p) => p.vues.map((v) => v.texte)), noms }, signal),
  );
  return utiles.flatMap((p, i) => enZones(p, elements.filter((e) => e.page === i)));
}

/** Un mot ou une phrase de la personne, partout où il figure. */
export const chercherPartout = (pages: PageLue[], cherche: string): Zone[] =>
  pages.flatMap((p) => enZones(p, p.vues.flatMap((v, vue) => chercherPassages(v, cherche).map((x) => ({ ...x, vue, categorie: "MOT" as const })))));

/** Les noms relevés par un modèle de l'instance déjà en mémoire, morceau par morceau. */
export async function nomsParModele(pages: PageLue[], suivi: (fait: number, total: number) => void, signal?: AbortSignal): Promise<{ etat: "lu" | "absent" | "partiel"; noms: string[] }> {
  const morceaux: string[] = [];
  for (const p of pages) {
    const texte = p.vues[0]?.texte ?? "";
    for (let i = 0; i < texte.length; i += BORNES.modele) {
      const m = texte.slice(i, i + BORNES.modele);
      const d = morceaux.length - 1;
      if (d >= 0 && morceaux[d]!.length + m.length + 1 <= BORNES.modele) morceaux[d] += `\n${m}`;
      else morceaux.push(m);
    }
  }
  const noms = new Set<string>();
  let rates = 0;
  for (const [i, texte] of morceaux.entries()) {
    suivi(i + 1, morceaux.length);
    const r = await demander<{ modele: "lu" | "absent" | "echec"; noms: string[] }>("/helix/caviardage/noms", enJson({ texte }, signal));
    if (r.modele === "absent") return { etat: i === 0 ? "absent" : "partiel", noms: [...noms] };
    if (r.modele === "echec") rates++;
    for (const n of r.noms) noms.add(n);
  }
  return { etat: rates > 0 ? "partiel" : "lu", noms: [...noms].slice(0, 2000) };
}

/**
 * Lit ce qui est écrit dans l'image de la page, et l'ajoute à ce qu'on en sait.
 * Un mot déjà connu comme texte n'est pas repris. Rend `null` si rien n'a été lu.
 */
export async function lireLeScan(doc: DocumentOuvert, page: PageLue, signal?: AbortSignal): Promise<PageLue | null> {
  const { canvas, echelle } = await dessiner(doc, page.numero, 200 / 72, signal);
  const image = await enJpeg(canvas, 0.92);
  canvas.width = canvas.height = 0;
  const { mots = [] } = await demander<{ mots?: { texte: string; x: number; y: number; l: number; h: number; ligne: string }[] }>("/helix/ocr?positions=1", { headers: { "Content-Type": "application/octet-stream" }, body: image, signal });
  const connus = page.signes.filter((s) => s.texte.trim()).map((s) => {
    const p = s.quads.flat();
    return [Math.min(...p.map((c) => c[0])), Math.min(...p.map((c) => c[1])), Math.max(...p.map((c) => c[0])), Math.max(...p.map((c) => c[1]))] as const;
  });
  const neufs = mots.filter((m) => {
    const x = (m.x + m.l / 2) / echelle;
    const y = (m.y + m.h / 2) / echelle;
    return !connus.some((b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
  });
  if (neufs.length === 0) return null;
  const signes = signesDesMots(neufs, echelle);
  return {
    ...page,
    signes: [...page.signes, ...signes],
    vues: [...page.vues, vueDesMots(signes, neufs.map((m) => m.ligne), page.signes.length)].slice(-4),
    lue: true,
  };
}

/** Le nom proposé pour le nouveau fichier : celui de l'original, sans les mots qu'on vient de masquer. */
export function nomPropose(nom: string, masques: string[]): string {
  const plier = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const caches = new Set(masques.flatMap((m) => plier(m).split(/[^\p{L}\p{N}]+/u)).filter((m) => m.length >= 3));
  const base = nom
    .replace(/\.pdf$/i, "")
    .split(/([^\p{L}\p{N}\p{M}]+)/u)
    .filter((m) => !caches.has(plier(m)))
    .join("")
    .replace(/([\s._-])[\s._-]+/g, "$1")
    .replace(/^[\s._-]+|[\s._-]+$/g, "");
  return tf("{0} (caviardé).pdf", base || t("document"));
}
