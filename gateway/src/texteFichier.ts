import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { lireArchive } from "./docxChamps.ts";
import { t } from "./langue.ts";
import { decrireImage, IMAGE_MAX, lire as lireScan } from "./ocr.ts";
import { parcourirBalises } from "./texteBrut.ts";

/**
 * Le texte d'un fichier, lu par l'instance elle-même (24/12/2026).
 *
 * Jusqu'ici, c'est l'interface qui lisait un document déposé (src/lib/documents.ts)
 * et l'instance n'en recevait que le texte. Une automatisation, elle, lit la pièce
 * jointe d'un mail à trois heures du matin, sans fenêtre ouverte.
 *
 * Les PDF passent par pdf.js, la même version que l'interface, dans un fil à part
 * et avec un délai : un fichier reçu par mail est hostile par principe, et il ne
 * doit ni bloquer la passerelle ni garder sa mémoire. Word, Excel et PowerPoint
 * passent par le lecteur d'archives déjà durci de docxChamps.ts. Un scan ou une
 * photo passe par ocr.ts.
 */

const DELAI_PDF_MS = 60_000;
const PAGES_MAX = 100;
const SCANS_MAX = 10;
const TEXTE_MAX = 400_000;
export const FICHIER_MAX = 15 * 1024 * 1024;

/** `coupe` : la fin n'a pas été lue. `pagesSansTexte` : des pages d'un PDF ne sont qu'une image, et ne sont pas dans le texte (28/12/2026, pour comparer deux documents sans taire un manque). */
export type Lu = { ok: true; texte: string; coupe?: boolean; pagesSansTexte?: number } | { ok: false; message: string };

/** pdf.js : à côté de la passerelle construite, ou dans node_modules en développement. */
function cheminPdf(): { dossier: string; tables: string } | null {
  const candidats = [
    ...(typeof __dirname === "string" ? [{ dossier: join(__dirname, "pdf"), tables: join(__dirname, "pdf", "cmaps") }] : []),
    { dossier: join(process.cwd(), "node_modules/pdfjs-dist/legacy/build"), tables: join(process.cwd(), "node_modules/pdfjs-dist/cmaps") },
  ];
  return candidats.find((c) => existsSync(join(c.dossier, "pdf.min.mjs"))) ?? null;
}

const FIL_PDF = `
const { parentPort, workerData } = require("node:worker_threads");
(async () => {
  const { WorkerMessageHandler } = await import(workerData.dossier + "/pdf.worker.min.mjs");
  globalThis.pdfjsWorker = { WorkerMessageHandler };
  const pdfjs = await import(workerData.dossier + "/pdf.min.mjs");
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(workerData.octets), disableFontFace: true, useSystemFonts: false, isEvalSupported: false, useWasm: false, cMapUrl: workerData.tables + "/", cMapPacked: true, verbosity: 0 }).promise;
  } catch (e) {
    return parentPort.postMessage({ refus: e && e.name === "PasswordException" ? "passe" : "illisible" });
  }
  const pages = [];
  let total = 0;
  for (let n = 1; n <= Math.min(doc.numPages, workerData.pages) && total < workerData.max; n++) {
    const contenu = await (await doc.getPage(n)).getTextContent();
    const texte = contenu.items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\\n" : " ") : "")).join("").replace(/[ \\t]+\\n/g, "\\n").trim();
    total += texte.length;
    pages.push(texte);
  }
  parentPort.postMessage({ pages, total: doc.numPages });
})().catch(() => parentPort.postMessage({ refus: "illisible" }));
`;

function lirePagesPdf(octets: Buffer): Promise<{ pages?: string[]; total?: number; refus?: string }> {
  const ou = cheminPdf();
  if (!ou) return Promise.resolve({ refus: "absent" });
  return new Promise((ok) => {
    const fil = new Worker(FIL_PDF, {
      eval: true, env: {},
      workerData: { dossier: pathToFileURL(ou.dossier).href, tables: ou.tables, octets, pages: PAGES_MAX, max: TEXTE_MAX },
      resourceLimits: { maxOldGenerationSizeMb: 384 },
    });
    const finir = (r: { pages?: string[]; total?: number; refus?: string }) => {
      clearTimeout(minuterie);
      ok(r);
      void fil.terminate();
    };
    const minuterie = setTimeout(() => finir({ refus: "illisible" }), DELAI_PDF_MS);
    fil.once("message", finir);
    fil.once("error", () => finir({ refus: "illisible" }));
    fil.once("exit", () => finir({ refus: "illisible" }));
  });
}

/**
 * Les pages d'un PDF scanné : un scanner ou un téléphone y range une image JPEG
 * par page, telle quelle. On les reprend sans dessiner la page, ce que Node ne
 * sait pas faire seul. Un scan en fax (CCITT, JBIG2) n'est pas lu, et se dit.
 */
export function imagesJpegDuPdf(octets: Buffer): Buffer[] {
  const images: Buffer[] = [];
  for (let p = octets.indexOf("/DCTDecode"); p >= 0 && images.length < SCANS_MAX; p = octets.indexOf("/DCTDecode", p + 10)) {
    const flux = octets.indexOf("stream", p);
    if (flux < 0) break;
    if (flux - p > 2000) continue;
    const debut = flux + 6 + (octets[flux + 6] === 0x0d ? 2 : 1);
    const fin = octets.indexOf("endstream", debut);
    if (fin < 0) break;
    const image = octets.subarray(debut, fin);
    const d = image.length <= IMAGE_MAX ? decrireImage(image) : null;
    // Un logo ou une signature n'est pas une page.
    if (d && d.largeur >= 600 && d.hauteur >= 400) images.push(image);
  }
  return images;
}

const ENTITES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const decoder = (s: string) =>
  s.replace(/&(lt|gt|amp|quot|apos|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g, (tout, e: string) => {
    if (!e.startsWith("#")) return ENTITES[e] ?? tout;
    const n = e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : "";
  });

function texteOffice(octets: Buffer, ext: string): string {
  const entrees = new Map(lireArchive(octets).map((e) => [e.nom, e.contenu]));
  const xml = (nom: string) => entrees.get(nom)?.toString("utf8") ?? "";
  const numero = (nom: string) => Number(/(\d+)\.xml$/.exec(nom)?.[1] ?? 0);
  const parties = (motif: RegExp) => [...entrees.keys()].filter((n) => motif.test(n)).sort((a, b) => numero(a) - numero(b));
  if (ext === "docx" || ext === "pptx") {
    const p = ext === "docx" ? "w" : "a";
    const noms = ext === "docx" ? ["word/document.xml", ...parties(/^word\/(?:header|footer|footnotes|endnotes)\d*\.xml$/)] : parties(/^ppt\/slides\/slide\d+\.xml$/);
    return noms
      .map((n) =>
        parcourirBalises(xml(n), (nom) => (nom === `/${p}:p` || nom === `${p}:br` || nom === `${p}:br/` ? "\n" : nom === `/${p}:tc` || nom === `${p}:tab` || nom === `${p}:tab/` ? "\t" : ""), {
          ignores: new Set(["w:deltext", "w:instrtext"]),
          surTexte: decoder,
        }),
      )
      .join("\n\n");
  }
  // Excel : les textes sont rangés à part, chaque cellule y renvoie par un numéro.
  const partages: string[] = [];
  parcourirBalises(xml("xl/sharedStrings.xml"), (nom) => { if (nom === "si") partages.push(""); return ""; }, {
    surTexte: (s) => { if (partages.length) partages[partages.length - 1] += decoder(s); return ""; },
  });
  return parties(/^xl\/worksheets\/sheet\d+\.xml$/)
    .map((n) => {
      let genre = "";
      let dedans = false;
      return parcourirBalises(
        xml(n),
        (nom, interieur) => {
          if (nom === "c") genre = /\bt="([a-zA-Z]+)"/.exec(interieur)?.[1] ?? "";
          if (nom === "v" || nom === "t") dedans = true;
          if (nom === "/v" || nom === "/t") dedans = false;
          return nom === "/c" ? "\t" : nom === "/row" ? "\n" : "";
        },
        { surTexte: (s) => (!dedans ? "" : genre === "s" ? (partages[Number(s)] ?? "") : decoder(s)) },
      );
    })
    .join("\n\n");
}

export const extension = (nom: string): string => /\.([a-z0-9]{1,5})$/i.exec(nom)?.[1]?.toLowerCase() ?? "";

/** Ce que cette lecture sait ouvrir : le reste se range, mais ne se lit pas. */
export const lisible = (nom: string): boolean => ["pdf", "docx", "xlsx", "pptx", "txt", "md", "csv", "png", "jpg", "jpeg"].includes(extension(nom));

export async function texteDuFichier(nom: string, octets: Buffer, langue: string): Promise<Lu> {
  const ext = extension(nom);
  if (octets.length > FICHIER_MAX) return { ok: false, message: t("Fichier trop lourd pour être lu.") };
  const rendre = (brut: string, manque: { coupe?: boolean; pagesSansTexte?: number } = {}): Lu => {
    const entier = brut.replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    const texte = entier.slice(0, TEXTE_MAX);
    return texte ? { ok: true, texte, ...manque, ...(entier.length > TEXTE_MAX ? { coupe: true } : {}) } : { ok: false, message: t("Aucun texte lisible dans ce fichier.") };
  };
  try {
    if (ext === "txt" || ext === "md" || ext === "csv") return rendre(octets.toString("utf8"));
    if (ext === "docx" || ext === "xlsx" || ext === "pptx") return rendre(texteOffice(octets, ext));
    if (ext === "png" || ext === "jpg" || ext === "jpeg") return rendre((await lireScan(octets, langue)).texte);
    if (ext === "pdf") {
      if (octets.subarray(0, 1024).indexOf("%PDF") < 0) return { ok: false, message: t("PDF illisible ou endommagé") };
      const r = await lirePagesPdf(octets);
      if (r.refus === "passe") return { ok: false, message: t("PDF protégé par un mot de passe") };
      if (r.refus === "absent") return { ok: false, message: t("La lecture des PDF manque à cette installation.") };
      if (r.refus || !r.pages) return { ok: false, message: t("PDF illisible ou endommagé") };
      const texte = r.pages.join("\n\n");
      const total = r.total ?? r.pages.length;
      const coupe = total > r.pages.length ? { coupe: true } : {};
      const vides = r.pages.filter((p) => !p.trim()).length;
      if (texte.replace(/\s/g, "").length >= 20) return rendre(texte, { ...coupe, ...(vides ? { pagesSansTexte: vides } : {}) });
      const pages: string[] = [];
      for (const image of imagesJpegDuPdf(octets)) pages.push((await lireScan(image, langue)).texte);
      const illisibles = Math.max(0, total - pages.filter((p) => p.trim()).length);
      return rendre([texte, ...pages].join("\n\n"), illisibles ? { pagesSansTexte: illisibles } : {});
    }
  } catch (err) {
    console.error("[helix] lecture d'un fichier :", err instanceof Error ? err.message : err);
    return { ok: false, message: t("Ce fichier n'a pas pu être lu.") };
  }
  return { ok: false, message: t("Ce type de fichier n'est pas lu.") };
}
