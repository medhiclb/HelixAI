import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { t } from "./langue.ts";

/**
 * Lire le texte d'une image : un document scanné, la photo d'une facture
 * (24/12/2026). Une base de connaissances refusait jusqu'ici tout PDF scanné.
 *
 * Tesseract (Apache 2.0), compilé en WebAssembly, livré avec la passerelle
 * (scripts/preparer-ocr.mjs). L'image ne quitte pas l'instance. Seul le modèle
 * de la langue se télécharge, une fois (1 à 4 Mo) : dépôt officiel, révision et
 * empreinte figées ici.
 *
 * Pourquoi dans la passerelle et pas dans la page : la politique de contenu de
 * l'interface interdit le WebAssembly, et le téléphone s'en sert aussi.
 *
 * Pourquoi un fil séparé : une page prend jusqu'à quelques secondes de calcul,
 * qui bloqueraient toute l'instance ; et une image piégée ne fait tomber que ce
 * fil, enfermé dans la mémoire de WebAssembly. Une image à la fois.
 */

const REVISION = "87416418657359cb625c412a48b6e1d6d41c29bd";
const MODELES: Record<string, { sha256: string; octets: number }> = {
  fra: { sha256: "ced037562e8c80c13122dece28dd477d399af80911a28791a66a63ac1e3445ca", octets: 1_130_365 },
  eng: { sha256: "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2", octets: 4_113_088 },
  spa: { sha256: "6f2e04d02774a18f01bed44b1111f2cd7f3ba7ac9dc4373cd3f898a40ea6b464", octets: 2_294_433 },
  deu: { sha256: "19d219bbb6672c869d20a9636c6816a81eb9a71796cb93ebe0cb1530e2cdb22d", octets: 1_525_436 },
  chi_sim: { sha256: "a5fcb6f0db1e1d6d8522f39db4e848f05984669172e584e8d76b6b3141e1f730", octets: 2_469_156 },
  jpn: { sha256: "1f5de9236d2e85f5fdf4b3c500f2d4926f8d9449f28f5394472d9e8d83b91b4d", octets: 2_471_260 },
  ara: { sha256: "e3206d3dc87fd50c24a0fb9f01838615911d25168f4e64415244b67d2bb3e729", octets: 1_432_056 },
  rus: { sha256: "e16e5e036cce1d9ec2b00063cf8b54472625b9e14d893a169e2b0dedeb4df225", octets: 3_861_738 },
  hin: { sha256: "4c73ffc59d497c186b19d1e90f5d721d678ea6b2e277b719bee4e2af12271825", octets: 1_122_751 },
};
const DE_L_INTERFACE: Record<string, string> = { fr: "fra", en: "eng", es: "spa", de: "deu", zh: "chi_sim", ja: "jpn", ar: "ara", ru: "rus", hi: "hin" };

export const IMAGE_MAX = 20 * 1024 * 1024;
/** Une page A3 à 300 points par pouce en fait 17 millions. Au-delà de 40, c'est la mémoire qu'on vise. */
const PIXELS_MAX = 40_000_000;
const DELAI_MS = Number(process.env.HELIX_OCR_DELAI_MS) || 90_000;
const REPOS_MS = 2 * 60_000;
const FILE_MAX = 40;

export class ErreurOcr extends Error {
  statut: number;
  constructor(statut: number, message: string) {
    super(message);
    this.statut = statut;
  }
}

const dossier = () => join(process.env.HELIX_DATA_DIR ?? join(homedir(), ".helix", "data"), "ocr");

/** Le moteur : à côté de la passerelle construite, ou dans node_modules en développement. */
function cheminMoteur(): string | null {
  const ici = typeof __dirname === "string" ? [join(__dirname, "moteur-ocr.cjs")] : [];
  return [process.env.HELIX_OCR_MOTEUR ?? "", ...ici, join(process.cwd(), "node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js")].find((c) => c && existsSync(c)) ?? null;
}

/** La langue de la personne, et l'anglais : les documents d'affaires mêlent souvent les deux. */
export function languesPour(langue: string | undefined): string[] {
  return [...new Set([DE_L_INTERFACE[langue ?? "fr"] ?? "fra", "eng"])];
}

/* ------------------------------ les modèles ------------------------------- */

const telechargements = new Map<string, Promise<Buffer>>();

/** Le modèle d'une langue, vérifié à chaque lecture ; téléchargé s'il manque. Deux demandes, un seul téléchargement. */
function modele(langue: string): Promise<Buffer> {
  const enCours = telechargements.get(langue);
  if (enCours) return enCours;
  const p = lireModele(langue).finally(() => telechargements.delete(langue));
  telechargements.set(langue, p);
  return p;
}

async function lireModele(langue: string): Promise<Buffer> {
  const attendu = MODELES[langue]!;
  const bon = (b: Buffer) => b.length === attendu.octets && createHash("sha256").update(b).digest("hex") === attendu.sha256;
  const chemin = join(dossier(), `${langue}.traineddata`);
  const surDisque = await readFile(chemin).catch(() => null);
  if (surDisque && bon(surDisque)) return surDisque;

  const base = process.env.HELIX_OCR_URL ?? `https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/${REVISION}`;
  const telecharger = async (): Promise<Buffer> => {
    const r = await fetch(`${base}/${langue}.traineddata`, { redirect: "error", signal: AbortSignal.timeout(120_000) });
    if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
    const morceaux: Buffer[] = [];
    let total = 0;
    for await (const m of r.body as unknown as AsyncIterable<Uint8Array>) {
      total += m.length;
      if (total > attendu.octets) throw new Error("trop gros");
      morceaux.push(Buffer.from(m));
    }
    return Buffer.concat(morceaux);
  };
  let recu: Buffer;
  try {
    // Une coupure passagère ne doit pas faire perdre un document entier : une seconde tentative, pas plus.
    recu = await telecharger().catch(async () => {
      await new Promise((r) => setTimeout(r, 1000));
      return telecharger();
    });
  } catch (err) {
    console.error(`[helix] lecture des scans, modèle « ${langue} » :`, err instanceof Error ? err.message : err);
    throw new ErreurOcr(503, t("Lire un scan demande un petit fichier de langue, téléchargé une seule fois, et il n'a pas pu l'être. Vérifiez l'accès à internet de l'ordinateur, puis réessayez."));
  }
  if (!bon(recu)) throw new ErreurOcr(503, t("Le fichier de langue reçu ne correspond pas à celui attendu : il n'a pas été gardé."));
  await mkdir(dossier(), { recursive: true, mode: 0o700 });
  // À côté, puis renommé : un arrêt au milieu ne laisse pas un modèle tronqué.
  const partiel = `${chemin}.${randomBytes(4).toString("hex")}.partiel`;
  try {
    await writeFile(partiel, recu, { mode: 0o600 });
    await rename(partiel, chemin);
  } catch (err) {
    // Disque plein ou fichier tenu : la lecture se fait quand même, le téléchargement recommencera.
    console.error("[helix] lecture des scans, modèle non gardé :", err instanceof Error ? err.message : err);
    await rm(partiel, { force: true }).catch(() => undefined);
  }
  return recu;
}

/* ------------------------------ les images ------------------------------- */

/**
 * Dimensions et orientation, lues dans l'en-tête avant de rien décoder. PNG et
 * JPEG seulement : ce que produisent l'interface et le téléphone. `null` : autre
 * chose, ou un en-tête incohérent.
 */
export function decrireImage(b: Buffer): { largeur: number; hauteur: number; orientation: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString("latin1", 12, 16) === "IHDR") {
    return { largeur: b.readUInt32BE(16), hauteur: b.readUInt32BE(20), orientation: 1 };
  }
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null;
  let orientation = 1;
  for (let i = 2; i + 4 <= b.length; ) {
    if (b[i] !== 0xff) return null;
    const type = b[i + 1]!;
    // Octets de remplissage, et marqueurs sans longueur.
    if (type === 0xff) { i++; continue; }
    if (type === 0x01 || (type >= 0xd0 && type <= 0xd8)) { i += 2; continue; }
    const longueur = b.readUInt16BE(i + 2);
    if (longueur < 2) return null;
    if (type >= 0xc0 && type <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(type)) {
      if (i + 9 > b.length) return null;
      return { hauteur: b.readUInt16BE(i + 5), largeur: b.readUInt16BE(i + 7), orientation };
    }
    if (type === 0xe1) orientation = orientationExif(b.subarray(i + 4, i + 2 + longueur)) ?? orientation;
    if (type === 0xda || type === 0xd9) return null;
    i += 2 + longueur;
  }
  return null;
}

/** Un téléphone tenu debout enregistre l'image couchée, avec cette note : sans elle, rien ne se lit. */
function orientationExif(s: Buffer): number | null {
  try {
    if (s.toString("latin1", 0, 6) !== "Exif\0\0") return null;
    const x = s.subarray(6);
    const petit = x.toString("latin1", 0, 2) === "II";
    const u16 = (o: number) => (petit ? x.readUInt16LE(o) : x.readUInt16BE(o));
    const ifd = petit ? x.readUInt32LE(4) : x.readUInt32BE(4);
    for (let n = u16(ifd), k = 0; k < n; k++) {
      const o = ifd + 2 + k * 12;
      if (u16(o) === 0x0112) {
        const v = u16(o + 8);
        return v >= 1 && v <= 8 ? v : null;
      }
    }
  } catch {
    /* note tronquée : l'image se lit telle quelle */
  }
  return null;
}

/* ------------------------------- le moteur -------------------------------- */

/** Exécuté dans le fil : charge le moteur et les langues, puis lit les images reçues, une par une. */
const FIL = `
const { parentPort, workerData } = require("node:worker_threads");
(async () => {
  const C = await require(workerData.moteur)({ print() {}, printErr() {} });
  for (const [nom, octets] of workerData.modeles) C.FS.writeFile(nom + ".traineddata", octets);
  const api = new C.TessBaseAPI();
  if (api.Init(".", workerData.modeles.map((m) => m[0]).join("+"), 1)) throw new Error("langues refusées");
  parentPort.on("message", ({ image, orientation, positions }) => {
    C.FS.writeFile("/input", image); // le seul nom que SetImageFile ouvre
    api.SetVariable("user_defined_dpi", "200");
    if (api.SetImageFile(orientation, 0) === 1) return parentPort.postMessage({ illisible: true });
    api.Recognize(null);
    parentPort.postMessage({ texte: api.GetUTF8Text(), confiance: api.MeanTextConf(), tableau: positions ? api.GetTSVText(0) : undefined });
    api.Clear();
    C.FS.unlink("/input");
  });
  parentPort.postMessage({ pret: true });
})();
`;

export interface Lecture {
  texte: string;
  /** De 0 à 100, telle que le moteur l'estime. */
  confiance: number;
  /** Demandés à part (caviardage, 28/12/2026) : chaque mot, sa boîte en pixels de l'image reçue, et sa ligne. */
  mots?: MotLu[];
}
export interface MotLu {
  texte: string;
  x: number;
  y: number;
  l: number;
  h: number;
  ligne: string;
}

/** Le tableau du moteur (TSV) : niveau, page, bloc, paragraphe, ligne, mot, x, y, largeur, hauteur, confiance, texte. */
export function motsDuTableau(tableau: string): MotLu[] {
  const mots: MotLu[] = [];
  for (const rangee of tableau.split("\n")) {
    const c = rangee.split("\t");
    if (c[0] !== "5" || c.length < 12) continue;
    const texte = c.slice(11).join(" ").trim();
    const [x, y, l, h] = c.slice(6, 10).map(Number) as [number, number, number, number];
    if (texte && [x, y, l, h].every(Number.isFinite) && l > 0 && h > 0) mots.push({ texte, x, y, l, h, ligne: c.slice(2, 5).join(".") });
  }
  return mots;
}

let fil: { worker: Worker; langues: string; repos?: NodeJS.Timeout } | null = null;
let file: Promise<unknown> = Promise.resolve();
let enAttente = 0;

function arreterFil(): void {
  if (!fil) return;
  clearTimeout(fil.repos);
  void fil.worker.terminate();
  fil = null;
}

/** Le prochain message du fil, ou l'échec : délai passé, fil tombé. */
function reponseDu(worker: Worker): Promise<{ pret?: true; illisible?: true; texte?: string; confiance?: number; tableau?: string }> {
  return new Promise((ok, non) => {
    const fini = () => {
      clearTimeout(minuterie);
      worker.removeListener("message", surMessage);
      worker.removeListener("error", surErreur);
      worker.removeListener("exit", surErreur);
    };
    const surMessage = (m: { pret?: true }) => { fini(); ok(m); };
    const surErreur = (e: unknown) => { fini(); non(e instanceof Error ? e : new Error("fil arrêté")); };
    const minuterie = setTimeout(() => surErreur(new Error("délai dépassé")), DELAI_MS);
    worker.once("message", surMessage);
    worker.once("error", surErreur);
    worker.once("exit", surErreur);
  });
}

async function filPour(langues: string[]): Promise<Worker> {
  const cle = langues.join("+");
  if (fil?.langues === cle) {
    clearTimeout(fil.repos);
    return fil.worker;
  }
  const moteur = cheminMoteur();
  if (!moteur) throw new ErreurOcr(501, t("La lecture des scans manque à cette installation."));
  const modeles = await Promise.all(langues.map(async (l) => [l, await modele(l)] as const));
  arreterFil();
  const worker = new Worker(FIL, { eval: true, workerData: { moteur, modeles }, env: {}, resourceLimits: { maxOldGenerationSizeMb: 512 } });
  // Une erreur entre deux lectures ne doit pas faire tomber la passerelle.
  worker.on("error", () => { if (fil?.worker === worker) arreterFil(); });
  fil = { worker, langues: cle };
  await reponseDu(worker);
  return worker;
}

/** Lit une image. Les demandes attendent leur tour : une page à la fois, pour toute l'instance. */
export function lire(image: Buffer, langue: string | undefined, positions = false): Promise<Lecture> {
  const d = image.length <= IMAGE_MAX ? decrireImage(image) : null;
  if (!d || d.largeur < 1 || d.hauteur < 1) return Promise.reject(new ErreurOcr(415, t("Image illisible : envoyez une image PNG ou JPEG de 20 Mo au plus.")));
  if (d.largeur * d.hauteur > PIXELS_MAX) return Promise.reject(new ErreurOcr(413, t("Image trop grande pour être lue.")));
  if (enAttente >= FILE_MAX) return Promise.reject(new ErreurOcr(429, t("Trop de pages attendent déjà d'être lues. Réessayez dans un moment.")));
  enAttente++;
  const tour = file.then(async (): Promise<Lecture> => {
    try {
      const worker = await filPour(languesPour(langue));
      const attendue = reponseDu(worker);
      worker.postMessage({ image, orientation: d.orientation, positions });
      const r = await attendue;
      if (r.illisible) throw new ErreurOcr(415, t("Image illisible : envoyez une image PNG ou JPEG de 20 Mo au plus."));
      return {
        texte: (r.texte ?? "").trim(),
        confiance: Math.max(0, Math.min(100, Math.round(r.confiance ?? 0))),
        ...(positions ? { mots: motsDuTableau(r.tableau ?? "") } : {}),
      };
    } catch (err) {
      // Le fil a pu rester sur une image piégée : on repart d'un neuf.
      arreterFil();
      if (err instanceof ErreurOcr) throw err;
      console.error("[helix] lecture d'un scan :", err instanceof Error ? err.message : err);
      throw new ErreurOcr(422, t("Cette page n'a pas pu être lue."));
    } finally {
      enAttente--;
      if (fil) {
        clearTimeout(fil.repos);
        // Le moteur garde une centaine de mégaoctets : rendus quand plus personne ne lit.
        fil.repos = setTimeout(arreterFil, REPOS_MS);
        fil.repos.unref();
      }
    }
  });
  file = tour.catch(() => undefined);
  return tour;
}
