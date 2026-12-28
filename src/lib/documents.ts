import { t, tf } from "@/lib/i18n";
/**
 * Texte des documents de bureau, extrait sur le poste.
 *
 * Le « + » du composeur n'acceptait que du texte brut et des images : un PDF,
 * un devis Word ou un tableau Excel, c'est-à-dire l'essentiel des documents
 * d'une PME, étaient refusés. On en extrait ici le texte, dans la page, sans
 * rien envoyer ailleurs.
 *
 *  - **PDF** : pdf.js (Mozilla, Apache 2.0), chargé seulement quand un PDF est
 *    joint. Il tourne dans la page elle-même (pas de Worker), ce qui évite les
 *    restrictions des workers sous `file://` dans l'application livrée.
 *  - **Word, Excel, PowerPoint, OpenDocument** : ce sont des archives zip de
 *    XML. Le navigateur sait décompresser (`DecompressionStream`) et lire le
 *    XML (`DOMParser`) : aucune bibliothèque n'est nécessaire.
 *
 *  - **Scans** (24/12/2026) : une page de PDF sans texte, ou une image, est
 *    dessinée ici puis lue par l'instance (lib/ocr.ts, gateway/src/ocr.ts).
 *
 * Ce qui n'est pas lu, et le dit : les PDF protégés par mot de passe, les
 * anciens formats binaires (.doc, .xls, .ppt).
 */

/** Taille décompressée maximale d'un fichier d'une archive : borne les « bombes zip ». */
const DECOMPRESSE_MAX = 40 * 1024 * 1024;
/** Au-delà, on n'en lit pas plus : le texte serait de toute façon tronqué. */
const PAGES_PDF_MAX = 300;
const LIGNES_TABLEUR_MAX = 5000;
/** Pages scannées lues dans un même PDF : quelques secondes chacune sur un PC modeste. */
const PAGES_SCANNEES_MAX = 60;

/** Où en est une lecture longue : la page lue, sur combien. */
export type SuiviLecture = (page: number, total: number) => void;

export const EXTENSIONS_DOCUMENTS = ["pdf", "docx", "xlsx", "pptx", "odt", "ods", "odp"];
export const ANCIENS_FORMATS: Record<string, string> = {
  doc: "Word 97-2003",
  xls: "Excel 97-2003",
  ppt: "PowerPoint 97-2003",
};

export class DocumentIllisible extends Error {}

export async function extraireTexte(fichier: File, ext: string, suivi?: SuiviLecture): Promise<string> {
  return (await extraireTexteDetaille(fichier, ext, suivi)).texte;
}

/**
 * Le texte, et si la lecture s'est arrêtée avant la fin (plus de 300 pages,
 * plus de 5 000 lignes par feuille) : la pièce jointe le montre alors comme
 * « début seulement » au lieu de « lu en entier » (27/09/2026).
 */
export async function extraireTexteDetaille(fichier: File, ext: string, suivi?: SuiviLecture): Promise<{ texte: string; coupe: boolean }> {
  const etat = { coupe: false };
  const texte = await lireSelonFormat(fichier, ext, etat, suivi);
  return { texte, coupe: etat.coupe };
}

async function lireSelonFormat(fichier: File, ext: string, etat: { coupe: boolean }, suivi?: SuiviLecture): Promise<string> {
  const octets = new Uint8Array(await fichier.arrayBuffer());
  switch (ext) {
    case "pdf":
      return lirePdf(octets, etat, suivi);
    case "docx":
      return lireDocx(await ouvrirZip(octets));
    case "xlsx":
      return lireXlsx(await ouvrirZip(octets), etat);
    case "pptx":
      return lirePptx(await ouvrirZip(octets));
    case "odt":
    case "ods":
    case "odp":
      return lireOpenDocument(await ouvrirZip(octets));
    default:
      throw new DocumentIllisible(t("format non pris en charge"));
  }
}

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

/*
 * Chaque table devient un fichier de la construction, chargé seulement quand
 * un PDF le demande. Le chemin passe par l'adresse que Vite lui donne :
 * l'application livrée sert ses fichiers par `helix://`, où un chemin écrit
 * à la main ne résoudrait pas.
 */
let tablesPdf: Record<string, () => Promise<string>> | undefined;
// Évaluée au premier PDF qui en a besoin : hors de Vite (essais construits par esbuild), le module se charge sans elle.
const tablesDisponibles = () =>
  (tablesPdf ??= import.meta.glob("/node_modules/pdfjs-dist/cmaps/*.bcmap", {
    query: "?url",
    import: "default",
  }) as Record<string, () => Promise<string>>);

/** Fournit à pdf.js les tables demandées ; rien d'autre (ni polices ni wasm). */
class FabriqueTablesPdf {
  constructor(_: unknown) {}
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const charger = kind === "cMapUrl" ? tablesDisponibles()[`/node_modules/pdfjs-dist/cmaps/${filename}`] : undefined;
    if (!charger) throw new Error(`table absente : ${filename}`);
    const reponse = await fetch(await charger());
    if (!reponse.ok) throw new Error(`table illisible : ${filename}`);
    return new Uint8Array(await reponse.arrayBuffer());
  }
}

/**
 * Ouvre un PDF avec pdf.js, dans la page. Partagé avec le caviardage
 * (caviardage/document.ts, 28/12/2026), qui dessine pour l'œil : `dessin` prend
 * les polices du poste pour celles que le fichier nomme sans les contenir.
 */
export async function ouvrirPdf(octets: Uint8Array, { dessin = false } = {}) {
  const pdfjs = await import("pdfjs-dist");
  /*
   * Sans Worker : pdf.js se rabat sur un traitement dans la page s'il trouve
   * son module de travail déjà chargé. Plus lent de quelques instants sur un
   * gros document, mais sans dépendre des règles des workers sous `file://`.
   */
  const g = globalThis as { pdfjsWorker?: unknown };
  if (!g.pdfjsWorker) g.pdfjsWorker = await import("pdfjs-dist/build/pdf.worker.min.mjs");

  const chargement = pdfjs.getDocument({
    data: octets,
    disableFontFace: true,
    useSystemFonts: dessin,
    stopAtErrors: false,
    /*
     * Tables de caractères d'Adobe (08/12/2026) : sans elles, un PDF dont les
     * polices japonaises, chinoises ou coréennes ne sont pas en Unicode rendait
     * zéro caractère, et l'écran le refusait comme « scanné » (mesuré sur le
     * contrat de licence japonais de macOS : 19 pages, aucun texte). Elles
     * viennent de pdfjs-dist, livrées avec l'application, jamais téléchargées.
     */
    cMapUrl: "cmaps/",
    cMapPacked: true,
    useWorkerFetch: false,
    BinaryDataFactory: FabriqueTablesPdf,
    // Images des pages scannées : les décodeurs en JavaScript livrés à côté (vite.config.ts), le WebAssembly étant interdit à la page.
    useWasm: false,
    wasmUrl: typeof location === "undefined" ? undefined : new URL("pdfjs/", location.href.replace(/[?#].*$/, "")).href,
  });
  let pdf;
  try {
    pdf = await chargement.promise;
  } catch (err) {
    const nom = (err as { name?: string }).name;
    if (nom === "PasswordException") throw new DocumentIllisible(t("PDF protégé par un mot de passe"));
    throw new DocumentIllisible(t("PDF illisible ou endommagé"));
  }
  return { pdfjs, pdf, fermer: () => chargement.destroy() };
}

/** Les premières pages d'un PDF en JPEG, pour les montrer (notes de frais, 28/12/2026). */
export async function pagesEnImages(fichier: Blob, max: number, cote: number): Promise<{ pages: Blob[]; total: number }> {
  const { pdf, fermer } = await ouvrirPdf(new Uint8Array(await fichier.arrayBuffer()));
  try {
    const pages: Blob[] = [];
    for (let n = 1; n <= Math.min(max, pdf.numPages); n++) pages.push(await dessinerPage(await pdf.getPage(n), cote, 0.8));
    return { pages, total: pdf.numPages };
  } finally {
    await fermer();
  }
}

async function lirePdf(octets: Uint8Array, etat: { coupe: boolean }, suivi?: SuiviLecture): Promise<string> {
  const { pdfjs, pdf, fermer } = await ouvrirPdf(octets);
  const pages: string[] = [];
  const scannees: number[] = [];
  const nombrePages = pdf.numPages;
  const total = Math.min(nombrePages, PAGES_PDF_MAX);
  for (let n = 1; n <= total; n++) {
    const page = await pdf.getPage(n);
    const contenu = await page.getTextContent();
    let texte = "";
    for (const item of contenu.items) {
      if (!("str" in item)) continue;
      texte += item.str;
      texte += item.hasEOL ? "\n" : " ";
    }
    pages.push(texte.replace(/[ \t]+\n/g, "\n").trim());
    // Une page presque sans texte qui porte une image est un scan : un en-tête tamponné ou un numéro de page n'en font pas une page lue.
    if (texte.replace(/\s/g, "").length < 20 && (await porteUneImage(pdfjs, page))) scannees.push(n);
  }

  /*
   * Les pages scannées, une par une (24/12/2026). Une seule page illisible ne
   * perd pas les autres ; une lecture impossible pour toutes se dit, avec la
   * raison donnée par l'instance.
   */
  let refus: unknown;
  let lues = 0;
  const aLire = scannees.slice(0, PAGES_SCANNEES_MAX);
  if (aLire.length > 0) {
    const { lireImage, LectureImpossible } = await import("./ocr");
    for (const [i, n] of aLire.entries()) {
      suivi?.(i + 1, aLire.length);
      try {
        const lu = await lireImage(await dessinerPage(await pdf.getPage(n)));
        lues++;
        if (lu) pages[n - 1] = [pages[n - 1], lu].filter(Boolean).join("\n");
      } catch (err) {
        refus = err;
        // L'instance ne sait pas lire (moteur ou langue manquants) : inutile d'essayer les autres pages.
        if (err instanceof LectureImpossible && err.definitive) break;
      }
    }
  }
  await fermer();

  if (pages.join("").replace(/\s/g, "").length === 0 || (scannees.length === total && lues === 0)) {
    if (refus instanceof Error && refus.message) throw new DocumentIllisible(refus.message);
    throw new DocumentIllisible(t("PDF sans texte lisible"));
  }
  if (lues < scannees.length) etat.coupe = true;
  pages.forEach((p, i) => (pages[i] = `## Page ${i + 1}\n${p}`));
  if (scannees.length > PAGES_SCANNEES_MAX) pages.push(tf("(Pages scannées lues : {0} sur {1}.)", PAGES_SCANNEES_MAX, scannees.length));
  if (nombrePages > PAGES_PDF_MAX) {
    etat.coupe = true;
    pages.push(tf("(Lecture arrêtée à la page {0} sur {1}.)", PAGES_PDF_MAX, nombrePages));
  }
  return pages.join("\n\n");
}

type PagePdf = Awaited<ReturnType<Awaited<ReturnType<typeof import("pdfjs-dist")["getDocument"]>["promise"]>["getPage"]>>;

async function porteUneImage(pdfjs: typeof import("pdfjs-dist"), page: PagePdf): Promise<boolean> {
  const { OPS } = pdfjs;
  const images = new Set<number>([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat]);
  return (await page.getOperatorList()).fnArray.some((f) => images.has(f));
}

/** La page en image, à environ 200 points par pouce : assez pour lire, sans dépasser ce que l'instance accepte. */
async function dessinerPage(page: PagePdf, cote = 3500, qualite = 0.92): Promise<Blob> {
  const base = page.getViewport({ scale: 1 });
  const echelle = Math.min(200 / 72, cote / Math.max(base.width, base.height));
  const vue = page.getViewport({ scale: echelle });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(vue.width);
  canvas.height = Math.ceil(vue.height);
  await page.render({ canvas, viewport: vue, background: "white" }).promise;
  const image = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", qualite));
  // Rend la mémoire tout de suite : soixante pages dessinées pèsent plus d'un gigaoctet.
  canvas.width = canvas.height = 0;
  page.cleanup();
  if (!image) throw new DocumentIllisible(t("page illisible"));
  return image;
}

/* ------------------------------------------------------------------ */
/* Archives zip                                                        */
/* ------------------------------------------------------------------ */

type Zip = Map<string, () => Promise<string>>;

/** Lit l'annuaire central d'une archive zip ; chaque entrée se décompresse à la demande. */
async function ouvrirZip(octets: Uint8Array): Promise<Zip> {
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  // Fin de l'annuaire central : signature 0x06054b50, dans les 64 Ko de fin.
  let fin = -1;
  for (let i = octets.length - 22; i >= Math.max(0, octets.length - 65_557); i--) {
    if (vue.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new DocumentIllisible(t("fichier endommagé ou qui n'est pas un document Office"));

  const nombre = vue.getUint16(fin + 10, true);
  let pos = vue.getUint32(fin + 16, true);
  const decodeur = new TextDecoder();
  const entrees: Zip = new Map();

  for (let i = 0; i < nombre && pos + 46 <= octets.length; i++) {
    if (vue.getUint32(pos, true) !== 0x02014b50) break;
    const methode = vue.getUint16(pos + 10, true);
    const tailleCompressee = vue.getUint32(pos + 20, true);
    const longueurNom = vue.getUint16(pos + 28, true);
    const longueurExtra = vue.getUint16(pos + 30, true);
    const longueurCommentaire = vue.getUint16(pos + 32, true);
    const decalageLocal = vue.getUint32(pos + 42, true);
    const nom = decodeur.decode(octets.subarray(pos + 46, pos + 46 + longueurNom));
    pos += 46 + longueurNom + longueurExtra + longueurCommentaire;

    entrees.set(nom, async () => {
      const nomLocal = vue.getUint16(decalageLocal + 26, true);
      const extraLocal = vue.getUint16(decalageLocal + 28, true);
      const debut = decalageLocal + 30 + nomLocal + extraLocal;
      const donnees = octets.subarray(debut, debut + tailleCompressee);
      if (methode === 0) return decodeur.decode(donnees);
      if (methode !== 8) throw new DocumentIllisible(t("compression non prise en charge"));
      return decodeur.decode(await inflate(donnees));
    });
  }
  return entrees;
}

async function inflate(donnees: Uint8Array): Promise<Uint8Array> {
  // `slice()` : une copie adossée à un ArrayBuffer ordinaire, ce qu'exige Blob.
  const flux = new Blob([donnees.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const lecteur = flux.getReader();
  const morceaux: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    total += value.length;
    if (total > DECOMPRESSE_MAX) {
      await lecteur.cancel();
      throw new DocumentIllisible(t("document trop volumineux une fois décompressé"));
    }
    morceaux.push(value);
  }
  const sortie = new Uint8Array(total);
  let i = 0;
  for (const m of morceaux) {
    sortie.set(m, i);
    i += m.length;
  }
  return sortie;
}

async function lireXml(zip: Zip, chemin: string): Promise<Document | null> {
  const entree = zip.get(chemin);
  if (!entree) return null;
  const doc = new DOMParser().parseFromString(await entree(), "application/xml");
  return doc.getElementsByTagName("parsererror").length > 0 ? null : doc;
}

/** Éléments par nom local, quel que soit le préfixe d'espace de noms (w:, a:, text:...). */
const parNom = (racine: Document | Element, nom: string): Element[] =>
  Array.from(racine.getElementsByTagNameNS("*", nom));

/* ------------------------------------------------------------------ */
/* Word                                                                */
/* ------------------------------------------------------------------ */

async function lireDocx(zip: Zip): Promise<string> {
  const doc = await lireXml(zip, "word/document.xml");
  if (!doc) throw new DocumentIllisible(t("ce fichier Word ne contient pas de texte lisible"));
  const corps = parNom(doc, "body")[0] ?? doc.documentElement;
  const lignes: string[] = [];

  const texteParagraphe = (p: Element) => {
    let t = "";
    const parcourir = (n: Node) => {
      if (n.nodeType !== 1) return;
      const e = n as Element;
      if (e.localName === "t") t += e.textContent ?? "";
      else if (e.localName === "tab") t += "\t";
      else if (e.localName === "br" || e.localName === "cr") t += "\n";
      else for (const enfant of Array.from(e.childNodes)) parcourir(enfant);
    };
    parcourir(p);
    return t;
  };

  /*
   * Les blocs, à toute profondeur (27/09/2026) : un document fait d'un modèle
   * range souvent son contenu dans des contrôles (`w:sdt`, page de garde,
   * table des matières, formulaires) ou des balises personnalisées. Seuls les
   * enfants directs du corps étaient lus : leur texte manquait, et un devis
   * fait d'un modèle pouvait arriver presque vide.
   */
  const lireBlocs = (parent: Element) => {
    for (const bloc of Array.from(parent.children)) {
      if (bloc.localName === "p") lignes.push(texteParagraphe(bloc));
      else if (bloc.localName === "tbl") {
        for (const ligne of parNom(bloc, "tr")) {
          const cellules = parNom(ligne, "tc").map((c) => parNom(c, "p").map(texteParagraphe).join(" ").trim());
          lignes.push(cellules.join(" | "));
        }
      } else if (bloc.localName !== "sectPr") lireBlocs(bloc);
    }
  };
  lireBlocs(corps);
  const texte = lignes.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!texte) throw new DocumentIllisible(t("ce fichier Word ne contient pas de texte lisible"));
  return texte;
}

/* ------------------------------------------------------------------ */
/* Excel                                                               */
/* ------------------------------------------------------------------ */

async function lireXlsx(zip: Zip, etat: { coupe: boolean }): Promise<string> {
  const partages: string[] = [];
  const ss = await lireXml(zip, "xl/sharedStrings.xml");
  if (ss) for (const si of parNom(ss, "si")) partages.push(parNom(si, "t").map((t) => t.textContent ?? "").join(""));

  // Noms des feuilles, dans l'ordre du classeur, reliés à leurs fichiers.
  const classeur = await lireXml(zip, "xl/workbook.xml");
  const liens = await lireXml(zip, "xl/_rels/workbook.xml.rels");
  const cibles = new Map<string, string>();
  if (liens) {
    for (const r of parNom(liens, "Relationship")) {
      cibles.set(r.getAttribute("Id") ?? "", r.getAttribute("Target") ?? "");
    }
  }
  const feuilles = classeur
    ? parNom(classeur, "sheet").map((s) => {
        const id = s.getAttribute("r:id") ?? s.getAttributeNS("*", "id") ?? "";
        const cible = (cibles.get(id) ?? "").replace(/^\/?xl\//, "");
        return { nom: s.getAttribute("name") ?? "Feuille", chemin: `xl/${cible}` };
      })
    : [];

  const sorties: string[] = [];
  for (const feuille of feuilles) {
    const doc = await lireXml(zip, feuille.chemin);
    if (!doc) continue;
    const lignes: string[] = [];
    const toutes = parNom(doc, "row");
    for (const ligne of toutes.slice(0, LIGNES_TABLEUR_MAX)) {
      /*
       * Chaque valeur à sa colonne (27/09/2026) : Excel n'écrit pas les
       * cellules vides, et les valeurs se tassaient à gauche. Une ligne
       * « Dupont ; ; 1 200 » devenait « Dupont ; 1 200 », le montant passait
       * dans la mauvaise colonne. La référence de la cellule (« C5 ») dit où
       * elle est.
       */
      const valeurs: string[] = [];
      for (const c of parNom(ligne, "c")) {
        const type = c.getAttribute("t");
        const valeur =
          type === "s"
            ? (partages[Number(parNom(c, "v")[0]?.textContent ?? -1)] ?? "")
            : type === "inlineStr"
              ? parNom(c, "t").map((t) => t.textContent ?? "").join("")
              : (parNom(c, "v")[0]?.textContent ?? "");
        const lettres = /^([A-Z]+)\d*$/.exec(c.getAttribute("r") ?? "")?.[1];
        const colonne = lettres ? [...lettres].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : valeurs.length;
        if (colonne > 16_384) continue;
        while (valeurs.length < colonne) valeurs.push("");
        valeurs[colonne] = valeur;
      }
      if (valeurs.some((v) => v !== "")) lignes.push(valeurs.join(" ; "));
    }
    if (toutes.length > LIGNES_TABLEUR_MAX) etat.coupe = true;
    if (toutes.length > LIGNES_TABLEUR_MAX) lignes.push(tf("(Lecture arrêtée à la ligne {0} sur {1}.)", LIGNES_TABLEUR_MAX, toutes.length));
    sorties.push(`## Feuille « ${feuille.nom} »\n${lignes.join("\n")}`);
  }
  if (sorties.length === 0) throw new DocumentIllisible(t("ce classeur Excel ne contient pas de feuille lisible"));
  return sorties.join("\n\n");
}

/* ------------------------------------------------------------------ */
/* PowerPoint                                                          */
/* ------------------------------------------------------------------ */

async function lirePptx(zip: Zip): Promise<string> {
  const diapositives = [...zip.keys()]
    .map((nom) => ({ nom, n: Number(/^ppt\/slides\/slide(\d+)\.xml$/.exec(nom)?.[1]) }))
    .filter((d) => Number.isFinite(d.n))
    .sort((a, b) => a.n - b.n);
  const sorties: string[] = [];
  for (const d of diapositives) {
    const doc = await lireXml(zip, d.nom);
    if (!doc) continue;
    const paragraphes = parNom(doc, "p")
      .map((p) => parNom(p, "t").map((t) => t.textContent ?? "").join(""))
      .filter((t) => t.trim());
    sorties.push(`## Diapositive ${d.n}\n${paragraphes.join("\n")}`);
  }
  if (sorties.length === 0) throw new DocumentIllisible(t("cette présentation ne contient pas de texte lisible"));
  return sorties.join("\n\n");
}

/* ------------------------------------------------------------------ */
/* OpenDocument (LibreOffice)                                          */
/* ------------------------------------------------------------------ */

async function lireOpenDocument(zip: Zip): Promise<string> {
  const doc = await lireXml(zip, "content.xml");
  if (!doc) throw new DocumentIllisible(t("ce document ne contient pas de texte lisible"));
  const lignes: string[] = [];
  const tableaux = parNom(doc, "table");
  if (tableaux.length > 0 && parNom(doc, "spreadsheet").length > 0) {
    for (const t of tableaux) {
      lignes.push(`## Feuille « ${t.getAttributeNS("*", "name") ?? t.getAttribute("table:name") ?? ""} »`);
      for (const r of parNom(t, "table-row").slice(0, LIGNES_TABLEUR_MAX)) {
        const v = parNom(r, "table-cell").map((c) => (c.textContent ?? "").trim());
        if (v.some((x) => x)) lignes.push(v.join(" ; "));
      }
    }
  } else {
    for (const p of [...parNom(doc, "h"), ...parNom(doc, "p")].sort((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )) {
      lignes.push(p.textContent ?? "");
    }
  }
  const texte = lignes.join("\n").trim();
  if (!texte) throw new DocumentIllisible(t("ce document ne contient pas de texte lisible"));
  return texte;
}
