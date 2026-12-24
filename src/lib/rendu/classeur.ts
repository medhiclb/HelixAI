import { commenceCommeFormule, texteNu, type Tableau } from "./tableau";

/**
 * Un tableau d'une réponse en vrai classeur Excel (.xlsx), écrit sur le poste
 * (24/12/2026). La passerelle sait écrire du Word et du PowerPoint sans
 * dépendance (gateway/src/ooxml.ts), mais ses classeurs passent par l'atelier
 * Python, que bien des postes n'ont pas ; et un tableau déjà à l'écran n'a pas
 * à repartir vers l'instance. Un .xlsx d'une feuille n'est que du XML dans un
 * zip : il s'écrit ici, chargé au premier clic.
 */

/* ------------------------------- nombres -------------------------------- */

/** La virgule décimale (« 1 234,5 ») ou le point (« 1,234.5 »). */
type Usage = "virgule" | "point";
interface Nombre {
  valeur: number;
  format: string;
}

const GROUPE_ESPACE = /^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:([.,])\d+)?$/;
const GROUPE_VIRGULE = /^\d{1,3}(?:(?:,\d{3})+\.\d+|(?:,\d{3}){2,})$/;
const GROUPE_POINT = /^\d{1,3}(?:(?:\.\d{3})+,\d+|(?:\.\d{3}){2,})$/;
const UN_SEUL = /^(\d+)([.,])(\d+)$/;

/** Signe, chiffres et pourcent d'une cellule ; `null` si elle contient autre chose (une date, une devise, un mot). */
function parties(texte: string): { signe: string; corps: string; pourcent: boolean } | null {
  // Une ligne arabe peut porter des marques de sens, invisibles.
  const m = /^([+\-\u2212]?)\s?(\d(?:[\d.,\u0020\u00a0\u202f]*\d)?)\s?(%?)$/.exec(texte.replace(/[\u200e\u200f\u2066-\u2069]/g, "").trim());
  return m ? { signe: m[1] ?? "", corps: m[2] ?? "", pourcent: m[3] === "%" } : null;
}

/** « 1,234 » : mille deux cent trente-quatre en anglais, un et des poussières en français. */
const ambigu = (corps: string): boolean => /^[1-9]\d{0,2}[.,]\d{3}$/.test(corps);

/** Ce que l'écriture d'un nombre dit de l'usage du tableau, quand elle ne laisse pas de doute. */
function usageDe(corps: string): Usage | null {
  if (GROUPE_VIRGULE.test(corps)) return "point";
  if (GROUPE_POINT.test(corps)) return "virgule";
  const separateur = GROUPE_ESPACE.exec(corps)?.[1] ?? (ambigu(corps) ? undefined : UN_SEUL.exec(corps)?.[2]);
  return separateur === "," ? "virgule" : separateur === "." ? "point" : null;
}

/** L'usage du tableau entier : `null` si rien ne le dit, ou si ses cellules se contredisent. */
export function usageDuTableau(cellules: string[]): Usage | null {
  const vus = new Set(cellules.map((c) => usageDe(parties(c)?.corps ?? "")).filter((u) => u !== null));
  return vus.size === 1 ? ([...vus][0] ?? null) : null;
}

/**
 * Le nombre d'une cellule, ou `null` : dans le doute elle reste du texte, une
 * valeur juste en texte vaut mieux qu'un nombre faux. Restent donc du texte un
 * code postal ou un téléphone (zéro de tête), un numéro plus long que les
 * quinze chiffres d'Excel, et « 1,234 » quand rien d'autre ne tranche.
 */
export function lireNombre(texte: string, usage: Usage | null): Nombre | null {
  const p = parties(texte);
  if (!p) return null;
  const { corps } = p;
  let decimale: string | undefined;
  if (/^\d+$/.test(corps)) decimale = undefined;
  else if (GROUPE_ESPACE.test(corps)) decimale = GROUPE_ESPACE.exec(corps)?.[1];
  else if (GROUPE_VIRGULE.test(corps)) decimale = ".";
  else if (GROUPE_POINT.test(corps)) decimale = ",";
  else if (UN_SEUL.test(corps)) {
    const separateur = UN_SEUL.exec(corps)?.[2];
    if (ambigu(corps)) {
      if (!usage) return null;
      decimale = usage === "virgule" ? "," : ".";
      if (separateur !== decimale) decimale = undefined;
    } else decimale = separateur;
  } else return null;

  const coupe = decimale ? corps.lastIndexOf(decimale) : -1;
  const entier = (coupe < 0 ? corps : corps.slice(0, coupe)).replace(/\D/g, "");
  const fraction = coupe < 0 ? "" : corps.slice(coupe + 1);
  if (/^0\d/.test(entier) || entier.length + fraction.length > 15) return null;
  // « +33612345678 » : un téléphone, pas une hausse.
  if (p.signe === "+" && !fraction && entier.length >= 8) return null;
  const brut = Number(`${p.signe && p.signe !== "+" ? "-" : ""}${entier}.${fraction || "0"}`);
  const groupe = coupe < 0 ? /\D/.test(corps) : /\D/.test(corps.slice(0, coupe));
  const base = `${groupe ? "#,##0" : "0"}${fraction ? `.${"0".repeat(fraction.length)}` : ""}`;
  return {
    // Le pourcentage est rangé en fraction, comme Excel ; arrondi pour que 12,3 % ne devienne pas 0,12300000000000001.
    valeur: p.pourcent ? Number((brut / 100).toPrecision(15)) : brut,
    format: p.pourcent ? `${base}%` : groupe || fraction ? base : "General",
  };
}

/* -------------------------------- XML ----------------------------------- */

/** Caractères qu'un document XML refuse. */
// eslint-disable-next-line no-control-regex
const INTERDITS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
const xml = (s: string): string =>
  s.replace(INTERDITS, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    // « _x000D_ » écrit dans un texte serait lu par Excel comme un caractère.
    .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, "_x005F_");

/** Bornes d'une feuille Excel. */
const LIGNES_MAX = 1_048_576;
const COLONNES_MAX = 16_384;
const CELLULE_MAX = 32_767;

function colonne(i: number): string {
  let nom = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) nom = String.fromCharCode(65 + ((n - 1) % 26)) + nom;
  return nom;
}

const ENTETE = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_LIENS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PAQUET = "http://schemas.openxmlformats.org/package/2006";
const TYPES = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** Le classeur : une feuille, l'en-tête en gras et figé, les nombres en nombres, tout le reste en texte. */
export function classeurXlsx(tableau: Tableau, nomFeuille: string): Uint8Array {
  const lignes = [tableau.entete, ...tableau.rangees].slice(0, LIGNES_MAX).map((r) => r.slice(0, COLONNES_MAX).map(texteNu));
  const usage = usageDuTableau(lignes.slice(1).flat());

  // Styles : 0 ordinaire, 1 en-tête, 2 texte à ne jamais relire comme une formule ; puis un par format de nombre.
  const formats: string[] = [];
  const styleDe = (format: string): number => {
    if (format === "General") return 0;
    if (!formats.includes(format)) formats.push(format);
    return 3 + formats.indexOf(format);
  };
  const largeurs: number[] = [];
  const rangees = lignes.map((r, i) => {
    const cellules = r.map((c, j) => {
      largeurs[j] = Math.min(60, Math.max(largeurs[j] ?? 8, c.length + 2));
      if (!c) return "";
      const ref = `${colonne(j)}${i + 1}`;
      const nombre = i > 0 ? lireNombre(c, usage) : null;
      if (nombre) return `<c r="${ref}" s="${styleDe(nombre.format)}"><v>${nombre.valeur}</v></c>`;
      // Texte en toutes lettres (`inlineStr`), jamais dans une balise de formule.
      return `<c r="${ref}" s="${i === 0 ? 1 : commenceCommeFormule(c) ? 2 : 0}" t="inlineStr"><is><t xml:space="preserve">${xml(c.slice(0, CELLULE_MAX))}</t></is></c>`;
    });
    return `<row r="${i + 1}">${cellules.join("")}</row>`;
  });
  const deDroite = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(lignes[0]?.join(" ") ?? "");
  const feuille =
    `${ENTETE}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"${deDroite ? ' rightToLeft="1"' : ""}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${largeurs.map((l, j) => `<col min="${j + 1}" max="${j + 1}" width="${l}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData>${rangees.join("")}</sheetData></worksheet>`;
  const styles =
    `${ENTETE}<styleSheet xmlns="${NS}">` +
    (formats.length ? `<numFmts count="${formats.length}">${formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`).join("")}</numFmts>` : "") +
    `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
    `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="${3 + formats.length}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" quotePrefix="1" applyFont="1"/>` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" quotePrefix="1"/>` +
    formats.map((_, i) => `<xf numFmtId="${164 + i}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join("") +
    `</cellXfs></styleSheet>`;
  // Excel refuse ces signes dans un nom de feuille, et plus de 31 caractères.
  const nom = nomFeuille.replace(/[[\]:*?/\\']/g, " ").trim().slice(0, 31) || "1";
  return archive([
    [
      "[Content_Types].xml",
      `${ENTETE}<Types xmlns="${NS_PAQUET}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="${TYPES}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPES}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPES}.styles+xml"/></Types>`,
    ],
    ["_rels/.rels", `${ENTETE}<Relationships xmlns="${NS_PAQUET}/relationships"><Relationship Id="rId1" Type="${NS_LIENS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${ENTETE}<workbook xmlns="${NS}" xmlns:r="${NS_LIENS}"><sheets><sheet name="${xml(nom)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    [
      "xl/_rels/workbook.xml.rels",
      `${ENTETE}<Relationships xmlns="${NS_PAQUET}/relationships"><Relationship Id="rId1" Type="${NS_LIENS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NS_LIENS}/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", styles],
    ["xl/worksheets/sheet1.xml", feuille],
  ]);
}

/* -------------------------------- zip ----------------------------------- */

const TABLE_CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(donnees: Uint8Array): number {
  let c = 0xffffffff;
  for (const octet of donnees) c = (TABLE_CRC[(c ^ octet) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Une archive zip sans compression : un tableau de Chat pèse quelques kilo-octets. Même structure que `zipper` (gateway/src/ooxml.ts). */
function archive(fichiers: [nom: string, contenu: string][]): Uint8Array {
  const encodeur = new TextEncoder();
  const morceaux: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let decalage = 0;
  // Champs communs aux deux en-têtes : version, noms en UTF-8, sans compression, 1980-01-01, somme, tailles, longueur du nom.
  const communs = (v: DataView, a: number, crc: number, taille: number, nom: number) => {
    v.setUint16(a, 20, true);
    v.setUint16(a + 2, 0x0800, true);
    v.setUint16(a + 8, 33, true);
    v.setUint32(a + 10, crc, true);
    v.setUint32(a + 14, taille, true);
    v.setUint32(a + 18, taille, true);
    v.setUint16(a + 22, nom, true);
  };
  for (const [n, contenu] of fichiers) {
    const nom = encodeur.encode(n);
    const donnees = encodeur.encode(contenu);
    const crc = crc32(donnees);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    communs(local, 4, crc, donnees.length, nom.length);
    morceaux.push(new Uint8Array(local.buffer), nom, donnees);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    communs(c, 6, crc, donnees.length, nom.length);
    c.setUint32(42, decalage, true);
    central.push(new Uint8Array(c.buffer), nom);
    decalage += 30 + nom.length + donnees.length;
  }
  const taille = central.reduce((s, m) => s + m.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, fichiers.length, true);
  fin.setUint16(10, fichiers.length, true);
  fin.setUint32(12, taille, true);
  fin.setUint32(16, decalage, true);
  const tout = [...morceaux, ...central, new Uint8Array(fin.buffer)];
  const sortie = new Uint8Array(decalage + taille + 22);
  let ici = 0;
  for (const m of tout) {
    sortie.set(m, ici);
    ici += m.length;
  }
  return sortie;
}
