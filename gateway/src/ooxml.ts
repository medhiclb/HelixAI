import { deflateRawSync } from "node:zlib";

/**
 * Documents Word (.docx) et PowerPoint (.pptx) écrits par l'IA, sans l'atelier
 * Python (08/12/2026).
 *
 * Comme pour le PDF (pdf.ts) : l'atelier, qui porte python-docx et
 * python-pptx, n'est installé que chez très peu de personnes, et sans lui le
 * modèle répondait qu'il ne savait pas faire de Word ni de PowerPoint. Ces
 * deux formats ne sont que du XML dans une archive zip : la passerelle les
 * écrit elle-même, sans dépendance (elle n'en a aucune), le zip avec
 * `node:zlib` et un CRC32 calculé ici.
 *
 * Le texte vient d'un modèle : il n'entre jamais dans le XML que par
 * `texteXml` / `attributXml`, qui échappent tout et retirent les caractères
 * que XML 1.0 interdit (un seul suffisait à rendre le fichier illisible).
 * Les liens ne sont gardés que vers http, https et mailto.
 *
 * Les couleurs sont écrites en hexadécimal parce que le format l'exige
 * (`w:color`, `a:srgbClr`) ; elles ne touchent pas l'écran (tokens.css).
 */

/** Texte d'un document Word au plus, comme un PDF : plusieurs centaines de pages. */
export const TEXTE_DOCX_MAX = 1_000_000;
/** Diapositives d'une présentation au plus, et caractères en tout. */
export const DIAPOS_MAX = 200;
export const TEXTE_PPTX_MAX = 300_000;

/* ----------------------------------- XML -------------------------------------- */

/** Ce que XML 1.0 n'accepte pas : caractères de contrôle, demi-paires UTF-16, U+FFFE et U+FFFF. */
const INTERDITS = /[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu;

export const texteXml = (s: string): string =>
  s.replace(INTERDITS, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const attributXml = (s: string): string => texteXml(s).replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const ENTETE_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/* ----------------------------------- zip -------------------------------------- */

const TABLE_CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(donnees: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < donnees.length; i++) c = TABLE_CRC[(c ^ donnees[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Une archive zip (méthodes 0 et 8, sans zip64 : les documents restent loin des
 * 4 Go). Les entrées gardent l'ordre donné : `[Content_Types].xml` en tête, comme
 * le font Word et PowerPoint. Date fixe (1980-01-01) : même texte, même fichier.
 */
export function zipper(entrees: { nom: string; contenu: string | Buffer; stocke?: { methode: number; crc: number; donnees: Buffer } }[]): Buffer {
  const locaux: Buffer[] = [];
  const central: Buffer[] = [];
  let decalage = 0;
  for (const e of entrees) {
    const nom = Buffer.from(e.nom, "utf8");
    const brut = typeof e.contenu === "string" ? Buffer.from(e.contenu, "utf8") : e.contenu;
    // Déjà compressée ailleurs (les images d'un document traduit) : recopiée telle quelle.
    const compresse = e.stocke ? null : deflateRawSync(brut, { level: 9 });
    const methode = e.stocke?.methode ?? (compresse!.length < brut.length ? 8 : 0);
    const donnees = e.stocke?.donnees ?? (methode === 8 ? compresse! : brut);
    const crc = e.stocke?.crc ?? crc32(brut);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version nécessaire
    local.writeUInt16LE(0x0800, 6); // noms en UTF-8
    local.writeUInt16LE(methode, 8);
    local.writeUInt16LE(0, 10); // heure
    local.writeUInt16LE(33, 12); // 1980-01-01
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(donnees.length, 18);
    local.writeUInt32LE(brut.length, 22);
    local.writeUInt16LE(nom.length, 26);
    local.writeUInt16LE(0, 28);
    locaux.push(local, nom, donnees);

    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(methode, 10);
    c.writeUInt16LE(0, 12);
    c.writeUInt16LE(33, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(donnees.length, 20);
    c.writeUInt32LE(brut.length, 24);
    c.writeUInt16LE(nom.length, 28);
    // extra, commentaire, disque, attributs internes et externes : zéro.
    c.writeUInt32LE(decalage, 42);
    central.push(c, nom);
    decalage += 30 + nom.length + donnees.length;
  }
  const repertoire = Buffer.concat(central);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entrees.length, 8);
  fin.writeUInt16LE(entrees.length, 10);
  fin.writeUInt32LE(repertoire.length, 12);
  fin.writeUInt32LE(decalage, 16);
  return Buffer.concat([...locaux, repertoire, fin]);
}

/* ------------------------------ langue et sens -------------------------------- */

const ETIQUETTES: Record<string, string> = {
  fr: "fr-FR", en: "en-US", zh: "zh-CN", ja: "ja-JP", es: "es-ES", de: "de-DE", ar: "ar-SA",
};

/** Une étiquette de langue sûre pour le format (« fr » donne « fr-FR ») ; « fr-FR » sinon. */
function etiquette(langue: string): string {
  if (!/^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(langue)) return "fr-FR";
  return langue.includes("-") ? langue : (ETIQUETTES[langue] ?? langue);
}

const LETTRE_RTL = /[֐-ࣿיִ-﷿ﹰ-\ufeff]/u;

/**
 * Le sens d'un paragraphe d'après sa première lettre, comme `dir="auto"` en
 * HTML : un paragraphe arabe va de droite à gauche même dans un document
 * français, et une ligne latine reste à gauche dans un document arabe. Sans
 * lettre (chiffres, ponctuation), la langue du document décide.
 */
function deDroiteAGauche(texte: string, langue: string): boolean {
  const premiere = /\p{L}/u.exec(texte)?.[0];
  return premiere ? LETTRE_RTL.test(premiere) : langue.startsWith("ar");
}

/* ------------------------------ Markdown en ligne ------------------------------ */

interface Morceau {
  texte: string;
  gras?: boolean;
  italique?: boolean;
  barre?: boolean;
  code?: boolean;
  lien?: string;
}

type Style = Omit<Morceau, "texte">;

const MOTIFS_EN_LIGNE: { motif: RegExp; genre: "code" | "lien" | "gras" | "barre" | "italique" }[] = [
  { motif: /`([^`\n]+)`/u, genre: "code" },
  { motif: /\[([^\]\n]+)\]\(([^)\s]+)\)/u, genre: "lien" },
  { motif: /\*\*([^*\n]+?)\*\*/u, genre: "gras" },
  { motif: /__([^_\n]+?)__/u, genre: "gras" },
  { motif: /~~([^~\n]+)~~/u, genre: "barre" },
  { motif: /(?<![*\p{L}\p{N}])\*([^*\n]+)\*(?![*\p{L}\p{N}])/u, genre: "italique" },
  { motif: /(?<![_\p{L}\p{N}])_([^_\n]+)_(?![_\p{L}\p{N}])/u, genre: "italique" },
];

/** Gras, italique, barré, code et liens d'une ligne de Markdown, en morceaux de texte simple. */
export function enMorceaux(ligne: string, style: Style = {}): Morceau[] {
  const sortie: Morceau[] = [];
  let reste = ligne;
  while (reste) {
    let premier: { m: RegExpExecArray; genre: (typeof MOTIFS_EN_LIGNE)[number]["genre"] } | null = null;
    for (const { motif, genre } of MOTIFS_EN_LIGNE) {
      const m = motif.exec(reste);
      if (m && (!premier || m.index < premier.m.index)) premier = { m, genre };
    }
    if (!premier) {
      sortie.push({ ...style, texte: reste });
      break;
    }
    const { m, genre } = premier;
    if (m.index > 0) sortie.push({ ...style, texte: reste.slice(0, m.index) });
    if (genre === "code") sortie.push({ ...style, code: true, texte: m[1]! });
    else if (genre === "lien") {
      const adresse = m[2]!;
      if (/^(https?:\/\/|mailto:)/i.test(adresse)) sortie.push(...enMorceaux(m[1]!, { ...style, lien: adresse }));
      else sortie.push({ ...style, texte: m[0] }); // Un lien `javascript:` ou `file:` reste du texte.
    } else sortie.push(...enMorceaux(m[1]!, { ...style, [genre]: true }));
    reste = reste.slice(m.index + m[0].length);
  }
  return sortie.filter((x) => x.texte);
}

/** Le texte nu d'une ligne de Markdown (sans ses marques), pour décider du sens. */
const texteNu = (ligne: string): string => enMorceaux(ligne).map((m) => m.texte).join("");

/* -------------------------------- Markdown en blocs ---------------------------- */

type Bloc =
  | { genre: "titre"; niveau: number; texte: string }
  | { genre: "paragraphe"; lignes: string[] }
  | { genre: "code"; lignes: string[] }
  | { genre: "citation"; lignes: string[] }
  | { genre: "separateur" }
  | { genre: "tableau"; entete: string[]; corps: string[][] }
  | { genre: "liste"; elements: { niveau: number; ordonne: boolean; texte: string }[] };

const cellules = (ligne: string): string[] =>
  ligne.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

const ELEMENT = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const SEPARATEUR = /^\s*([-*_])(\s*\1){2,}\s*$/;

/** Largeur d'un retrait : une tabulation vaut quatre espaces. */
const retrait = (s: string): number => s.replace(/\t/g, "    ").length;

/** Le Markdown courant découpé en blocs, comme pdf.ts le lit (listes imbriquées en plus). */
export function blocsMarkdown(markdown: string): Bloc[] {
  const lignes = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocs: Bloc[] = [];
  const estSpecial = (l: string) => /^\s*(#{1,6}\s|```|>|[-*+]\s|\d+[.)]\s|\|)/.test(l) || SEPARATEUR.test(l);
  let i = 0;
  while (i < lignes.length) {
    const l = lignes[i]!;
    if (!l.trim()) {
      i++;
      continue;
    }
    if (/^\s*```/.test(l)) {
      const code: string[] = [];
      i++;
      while (i < lignes.length && !/^\s*```/.test(lignes[i]!)) code.push(lignes[i++]!);
      i++;
      blocs.push({ genre: "code", lignes: code });
      continue;
    }
    const titre = /^\s*(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (titre) {
      blocs.push({ genre: "titre", niveau: titre[1]!.length, texte: titre[2]! });
      i++;
      continue;
    }
    if (SEPARATEUR.test(l)) {
      blocs.push({ genre: "separateur" });
      i++;
      continue;
    }
    if (/^\s*\|/.test(l) && i + 1 < lignes.length && /^\s*\|?\s*:?-{2,}/.test(lignes[i + 1]!)) {
      const entete = cellules(l);
      i += 2;
      const corps: string[][] = [];
      while (i < lignes.length && /^\s*\|/.test(lignes[i]!)) corps.push(cellules(lignes[i++]!));
      blocs.push({ genre: "tableau", entete, corps });
      continue;
    }
    if (/^\s*>/.test(l)) {
      const cite: string[] = [];
      while (i < lignes.length && /^\s*>/.test(lignes[i]!)) cite.push(lignes[i++]!.replace(/^\s*>\s?/, ""));
      blocs.push({ genre: "citation", lignes: cite });
      continue;
    }
    if (ELEMENT.test(l)) {
      const elements: { niveau: number; ordonne: boolean; texte: string }[] = [];
      const retraits: number[] = []; // retrait de chaque niveau ouvert
      while (i < lignes.length) {
        const e = ELEMENT.exec(lignes[i]!);
        if (e) {
          const r = retrait(e[1]!);
          while (retraits.length && r < retraits[retraits.length - 1]!) retraits.pop();
          if (!retraits.length || r > retraits[retraits.length - 1]!) retraits.push(r);
          elements.push({ niveau: Math.min(8, retraits.length - 1), ordonne: /\d/.test(e[2]!), texte: e[3]! });
          i++;
        } else if (elements.length && /^\s{2,}\S/.test(lignes[i]!)) {
          // Une ligne de suite, indentée, appartient à l'élément précédent.
          elements[elements.length - 1]!.texte += " " + lignes[i++]!.trim();
        } else break;
      }
      blocs.push({ genre: "liste", elements });
      continue;
    }
    const paragraphe: string[] = [];
    while (i < lignes.length && lignes[i]!.trim() && !(paragraphe.length && estSpecial(lignes[i]!))) paragraphe.push(lignes[i++]!.trim());
    blocs.push({ genre: "paragraphe", lignes: paragraphe });
  }
  return blocs;
}

/* ------------------------------------ Word ------------------------------------ */

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL_PAQUET = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT = "application/vnd.openxmlformats-officedocument";

/** A4 en vingtièmes de point, marges de 2 cm : la largeur utile sert aux colonnes des tableaux. */
const PAGE_LARGEUR = 11906;
const PAGE_HAUTEUR = 16838;
const MARGE = 1134;
const LARGEUR_UTILE = PAGE_LARGEUR - 2 * MARGE;

/** Ce qu'un document en cours d'écriture accumule : liens externes et listes numérotées. */
class Redaction {
  liens: string[] = [];
  /** Une numérotation par liste ordonnée, pour que chacune reparte de 1. */
  numerotations: number[] = [];
  readonly langue: string;
  constructor(langue: string) {
    this.langue = langue;
  }

  idLien(adresse: string): string {
    let i = this.liens.indexOf(adresse);
    if (i < 0) i = this.liens.push(adresse) - 1;
    return `rIdLien${i + 1}`;
  }

  /**
   * Une numérotation à elle pour chaque liste ordonnée, qui repart donc de 1 ;
   * le `w:num` 1 est celui des puces. Une définition (`w:abstractNum`) par liste
   * plutôt qu'un `w:startOverride` : l'aperçu de macOS ignorait ce dernier et
   * continuait 2, 3, 4 d'une liste à l'autre (vu le 08/12/2026).
   */
  nouvelleNumerotation(): number {
    this.numerotations.push(this.numerotations.length);
    return this.numerotations.length + 1;
  }
}

function runsWord(morceaux: Morceau[], r: Redaction): string {
  return morceaux
    .map((m) => {
      const proprietes =
        (m.code ? '<w:rStyle w:val="CodeEnLigne"/>' : m.lien ? '<w:rStyle w:val="Hyperlink"/>' : "") +
        (m.gras ? "<w:b/><w:bCs/>" : "") +
        (m.italique ? "<w:i/><w:iCs/>" : "") +
        (m.barre ? "<w:strike/>" : "");
      const contenu = m.texte
        .split("\t")
        .map((s) => (s ? `<w:t xml:space="preserve">${texteXml(s)}</w:t>` : ""))
        .join("<w:tab/>");
      const run = `<w:r>${proprietes ? `<w:rPr>${proprietes}</w:rPr>` : ""}${contenu}</w:r>`;
      return m.lien ? `<w:hyperlink r:id="${r.idLien(m.lien)}" w:history="1">${run}</w:hyperlink>` : run;
    })
    .join("");
}

/** Un paragraphe Word ; ses lignes sont séparées par des retours à la ligne. */
function paragrapheWord(
  lignes: string[],
  r: Redaction,
  options: { style?: string; numero?: { niveau: number; id: number }; style0?: Style; brut?: boolean } = {},
): string {
  const texte = lignes.join(" ");
  const rtl = !options.brut && deDroiteAGauche(texteNu(texte), r.langue);
  const pPr =
    (options.style ? `<w:pStyle w:val="${options.style}"/>` : "") +
    (options.numero ? `<w:numPr><w:ilvl w:val="${options.numero.niveau}"/><w:numId w:val="${options.numero.id}"/></w:numPr>` : "") +
    (rtl ? "<w:bidi/>" : "");
  const runs = lignes
    .map((l) => runsWord(options.brut ? [{ texte: l }] : enMorceaux(l, options.style0), r))
    .join("<w:r><w:br/></w:r>");
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${runs}</w:p>`;
}

const BORDURES = ["top", "left", "bottom", "right", "insideH", "insideV"]
  .map((c) => `<w:${c} w:val="single" w:sz="4" w:space="0" w:color="D4D4D8"/>`)
  .join("");

function tableauWord(entete: string[], corps: string[][], r: Redaction): string {
  const colonnes = Math.max(1, entete.length);
  const largeur = Math.floor(LARGEUR_UTILE / colonnes);
  const rtl = deDroiteAGauche(texteNu(entete.join(" ")), r.langue);
  const cellule = (texte: string, enTete: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${largeur}" w:type="dxa"/>${enTete ? '<w:shd w:val="clear" w:color="auto" w:fill="F4F4F5"/>' : ""}</w:tcPr>` +
    paragrapheWord([texte], r, { style0: enTete ? { gras: true } : {} }) +
    "</w:tc>";
  const ligne = (valeurs: string[], enTete: boolean) =>
    `<w:tr>${enTete ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${Array.from({ length: colonnes }, (_v, k) => cellule(valeurs[k] ?? "", enTete)).join("")}</w:tr>`;
  return (
    // Bordures et largeur écrites aussi sur le tableau : l'aperçu de macOS ignorait celles du style.
    `<w:tbl><w:tblPr><w:tblStyle w:val="Tableau"/>${rtl ? "<w:bidiVisual/>" : ""}<w:tblW w:w="${largeur * colonnes}" w:type="dxa"/>` +
    `<w:tblBorders>${BORDURES}</w:tblBorders><w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar>` +
    `<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr>` +
    `<w:tblGrid>${`<w:gridCol w:w="${largeur}"/>`.repeat(colonnes)}</w:tblGrid>` +
    ligne(entete, true) +
    corps.map((c) => ligne(c, false)).join("") +
    "</w:tbl>" +
    // Un paragraphe vide après le tableau : deux tableaux de suite ne se collent pas.
    "<w:p/>"
  );
}

function corpsWord(blocs: Bloc[], r: Redaction): string {
  const sortie: string[] = [];
  for (const b of blocs) {
    switch (b.genre) {
      case "titre":
        sortie.push(paragrapheWord([b.texte], r, { style: `Heading${b.niveau}` }));
        break;
      case "paragraphe":
        sortie.push(paragrapheWord(b.lignes, r));
        break;
      case "code":
        // Une ligne de code, un paragraphe : les espaces de tête sont gardés, rien n'est interprété.
        for (const l of b.lignes.length ? b.lignes : [""]) sortie.push(paragrapheWord([l], r, { style: "Code", brut: true }));
        break;
      case "citation":
        for (const l of b.lignes.filter((x) => x.trim())) sortie.push(paragrapheWord([l], r, { style: "Quote" }));
        break;
      case "separateur":
        sortie.push('<w:p><w:pPr><w:pStyle w:val="Separateur"/></w:pPr></w:p>');
        break;
      case "tableau":
        sortie.push(tableauWord(b.entete, b.corps, r));
        break;
      case "liste": {
        // Le numéro de chaque niveau ordonné ouvert ; une liste interrompue repart de 1.
        const ouvertes: (number | undefined)[] = [];
        for (const e of b.elements) {
          ouvertes.length = e.niveau + 1;
          let id = 1;
          if (e.ordonne) id = ouvertes[e.niveau] ??= r.nouvelleNumerotation();
          else ouvertes[e.niveau] = undefined;
          const tache = /^\[( |x|X)\]\s+/.exec(e.texte);
          const texte = tache ? (tache[1] === " " ? "☐ " : "☑ ") + e.texte.slice(tache[0].length) : e.texte;
          sortie.push(paragrapheWord([texte], r, { style: "ListParagraph", numero: { niveau: e.niveau, id } }));
        }
        break;
      }
    }
  }
  return sortie.join("");
}

function stylesWord(langue: string): string {
  const lang = etiquette(langue);
  const asie = lang.startsWith("ja") ? ' w:eastAsia="ja-JP"' : lang.startsWith("zh") ? ' w:eastAsia="zh-CN"' : "";
  const policeAsie = lang.startsWith("ja") ? ' w:eastAsia="Yu Gothic"' : lang.startsWith("zh") ? ' w:eastAsia="Microsoft YaHei"' : "";
  const titre = (n: number, taille: number, avant: number) =>
    `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>` +
    `<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${avant}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr>` +
    `<w:rPr><w:b/><w:bCs/><w:color w:val="18181B"/><w:sz w:val="${taille}"/><w:szCs w:val="${taille}"/></w:rPr></w:style>`;
  return (
    ENTETE_XML +
    `<w:styles xmlns:w="${W}">` +
    `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"${policeAsie} w:cs="Arial"/>` +
    `<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="${attributXml(lang)}"${asie} w:bidi="ar-SA"/></w:rPr></w:rPrDefault>` +
    `<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:rPr><w:color w:val="18181B"/></w:rPr></w:style>` +
    `<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
    `<w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>` +
    titre(1, 32, 360) + titre(2, 28, 280) + titre(3, 25, 240) + titre(4, 22, 200) + titre(5, 22, 200) + titre(6, 22, 200) +
    `<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/></w:pPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/>` +
    `<w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="D4D4D8"/></w:pBdr><w:ind w:left="284"/></w:pPr><w:rPr><w:color w:val="3F3F46"/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/>` +
    `<w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F4F4F5"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Separateur"><w:name w:val="Separateur"/><w:basedOn w:val="Normal"/>` +
    `<w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="D4D4D8"/></w:pBdr></w:pPr></w:style>` +
    `<w:style w:type="character" w:styleId="CodeEnLigne"><w:name w:val="Code en ligne"/><w:basedOn w:val="DefaultParagraphFont"/>` +
    `<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/><w:szCs w:val="19"/><w:shd w:val="clear" w:color="auto" w:fill="F4F4F5"/></w:rPr></w:style>` +
    `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:uiPriority w:val="99"/>` +
    `<w:rPr><w:color w:val="2563EB"/><w:u w:val="single"/></w:rPr></w:style>` +
    `<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/>` +
    `<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
    `<w:style w:type="table" w:styleId="Tableau"><w:name w:val="Tableau"/><w:basedOn w:val="TableNormal"/>` +
    `<w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:tblPr><w:tblBorders>${BORDURES}</w:tblBorders>` +
    `<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
    `</w:styles>`
  );
}

function numerotationWord(r: Redaction): string {
  const puces = ["•", "◦", "▪"];
  const formats = ["decimal", "lowerLetter", "lowerRoman"];
  const niveau = (l: number, format: string, texte: string) =>
    `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${attributXml(texte)}"/><w:lvlJc w:val="left"/>` +
    `<w:pPr><w:ind w:left="${360 * (l + 1) + 360}" w:hanging="360"/></w:pPr></w:lvl>`;
  const niveaux = (f: (l: number) => string) => Array.from({ length: 9 }, (_v, l) => f(l)).join("");
  const nsid = (k: number) => (0x48454c00 + k).toString(16).toUpperCase().padStart(8, "0");
  return (
    ENTETE_XML +
    `<w:numbering xmlns:w="${W}">` +
    `<w:abstractNum w:abstractNumId="0"><w:nsid w:val="${nsid(0)}"/><w:multiLevelType w:val="hybridMultilevel"/>${niveaux((l) => niveau(l, "bullet", puces[l % 3]!))}</w:abstractNum>` +
    r.numerotations
      .map(
        (k) =>
          `<w:abstractNum w:abstractNumId="${k + 1}"><w:nsid w:val="${nsid(k + 1)}"/><w:multiLevelType w:val="hybridMultilevel"/>` +
          `${niveaux((l) => niveau(l, formats[l % 3]!, `%${l + 1}.`))}</w:abstractNum>`,
      )
      .join("") +
    `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>` +
    r.numerotations.map((k) => `<w:num w:numId="${k + 2}"><w:abstractNumId w:val="${k + 1}"/></w:num>`).join("") +
    `</w:numbering>`
  );
}

function proprietesCoeur(titre: string, langue: string): string {
  const maintenant = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  return (
    ENTETE_XML +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" ` +
    `xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    (titre ? `<dc:title>${texteXml(titre)}</dc:title>` : "") +
    `<dc:language>${texteXml(etiquette(langue))}</dc:language>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${maintenant}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${maintenant}</dcterms:modified>` +
    `</cp:coreProperties>`
  );
}

const relations = (liste: { id: string; type: string; cible: string; externe?: boolean }[]): string =>
  ENTETE_XML +
  `<Relationships xmlns="${REL_PAQUET}">` +
  liste
    .map((x) => `<Relationship Id="${x.id}" Type="${x.type}" Target="${attributXml(x.cible)}"${x.externe ? ' TargetMode="External"' : ""}/>`)
    .join("") +
  `</Relationships>`;

/**
 * Un document Word d'un texte Markdown : titres (styles « Titre 1 » à « Titre 6 »
 * de Word, donc le volet de navigation et la table des matières marchent),
 * paragraphes, gras, italique, barré, listes à puces et numérotées imbriquées,
 * tableaux, code, citations, liens. A4, marges de 2 cm.
 */
export function markdownVersDocx(titre: string, markdown: string, langue = "fr"): Buffer {
  const r = new Redaction(langue);
  const blocs = blocsMarkdown(markdown);
  // Un titre déjà en tête du texte n'est pas répété (comme pdf.ts).
  const premier = blocs[0]?.genre === "titre" && blocs[0].niveau === 1 ? blocs[0].texte.trim() : "";
  const t = titre.trim();
  const entete = t && premier !== t ? paragrapheWord([t], r, { style: "Title" }) : "";
  const corps = corpsWord(blocs, r);
  const document =
    ENTETE_XML +
    `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${entete}${corps}` +
    `<w:sectPr><w:pgSz w:w="${PAGE_LARGEUR}" w:h="${PAGE_HAUTEUR}"/>` +
    `<w:pgMar w:top="${MARGE}" w:right="${MARGE}" w:bottom="${MARGE}" w:left="${MARGE}" w:header="567" w:footer="567" w:gutter="0"/>` +
    (langue.startsWith("ar") ? "<w:bidi/>" : "") +
    `</w:sectPr></w:body></w:document>`;
  const parametres =
    ENTETE_XML +
    `<w:settings xmlns:w="${W}"><w:defaultTabStop w:val="708"/>` +
    `<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  return zipper([
    {
      nom: "[Content_Types].xml",
      contenu:
        ENTETE_XML +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/word/document.xml" ContentType="${CT}.wordprocessingml.document.main+xml"/>` +
        `<Override PartName="/word/styles.xml" ContentType="${CT}.wordprocessingml.styles+xml"/>` +
        `<Override PartName="/word/numbering.xml" ContentType="${CT}.wordprocessingml.numbering+xml"/>` +
        `<Override PartName="/word/settings.xml" ContentType="${CT}.wordprocessingml.settings+xml"/>` +
        `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
        `</Types>`,
    },
    {
      nom: "_rels/.rels",
      contenu: relations([
        { id: "rId1", type: `${REL}/officeDocument`, cible: "word/document.xml" },
        { id: "rId2", type: `${REL_PAQUET}/metadata/core-properties`, cible: "docProps/core.xml" },
      ]),
    },
    { nom: "docProps/core.xml", contenu: proprietesCoeur(t || premier, langue) },
    { nom: "word/document.xml", contenu: document },
    {
      nom: "word/_rels/document.xml.rels",
      contenu: relations([
        { id: "rId1", type: `${REL}/styles`, cible: "styles.xml" },
        { id: "rId2", type: `${REL}/numbering`, cible: "numbering.xml" },
        { id: "rId3", type: `${REL}/settings`, cible: "settings.xml" },
        ...r.liens.map((adresse, i) => ({ id: `rIdLien${i + 1}`, type: `${REL}/hyperlink`, cible: adresse, externe: true })),
      ]),
    },
    { nom: "word/styles.xml", contenu: stylesWord(langue) },
    { nom: "word/numbering.xml", contenu: numerotationWord(r) },
    { nom: "word/settings.xml", contenu: parametres },
  ]);
}

/* --------------------------------- PowerPoint --------------------------------- */

export interface Diapositive {
  titre: string;
  points: string[];
  notes?: string;
}

const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const NS_P = `xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"`;

/** 16:9 en EMU (914 400 par pouce) ; les zones de texte, mesurées pour 13,33 × 7,5 pouces. */
const EMU = 914_400;
const DIAPO_L = 12_192_000;
const DIAPO_H = 6_858_000;
const pouces = (x: number) => Math.round(x * EMU);
const ZONE_TITRE = { x: pouces(0.6), y: pouces(0.35), cx: pouces(12.13), cy: pouces(1.0) };
const ZONE_CORPS = { x: pouces(0.6), y: pouces(1.65), cx: pouces(12.13), cy: pouces(5.4) };

const xfrm = (z: { x: number; y: number; cx: number; cy: number }) =>
  `<a:xfrm><a:off x="${z.x}" y="${z.y}"/><a:ext cx="${z.cx}" cy="${z.cy}"/></a:xfrm>`;

const ARBRE_VIDE =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
  '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

/** Une zone réservée (titre, corps…) : `zone` pour le masque et les dispositions, rien sur les diapositives. */
function espaceReserve(
  id: number,
  nom: string,
  ph: string,
  options: { zone?: { x: number; y: number; cx: number; cy: number }; corps?: string; ancre?: string } = {},
): string {
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${attributXml(nom)}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>${ph}</p:nvPr></p:nvSpPr>` +
    `<p:spPr>${options.zone ? xfrm(options.zone) + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' : ""}</p:spPr>` +
    `<p:txBody><a:bodyPr${options.ancre ? ` anchor="${options.ancre}"` : ""}><a:normAutofit/></a:bodyPr><a:lstStyle/>` +
    (options.corps ?? '<a:p><a:endParaRPr lang="fr-FR"/></a:p>') +
    `</p:txBody></p:sp>`
  );
}

/** Le trait d'accent sous le titre : seul ornement, sobre. */
const trait = (id: number, x: number, y: number) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Accent"/><p:cNvSpPr/><p:nvPr userDrawn="1"/></p:nvSpPr>` +
  `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${pouces(0.9)}" cy="${pouces(0.05)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
  `<a:solidFill><a:schemeClr val="accent1"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr>` +
  `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="fr-FR"/></a:p></p:txBody></p:sp>`;

const CARTE_COULEURS =
  'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"';

function theme(nom: string): string {
  const c = (n: string, v: string) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  const polices = (latin: string) =>
    `<a:latin typeface="${latin}"/><a:ea typeface=""/><a:cs typeface=""/>` +
    `<a:font script="Jpan" typeface="Yu Gothic"/><a:font script="Hans" typeface="Microsoft YaHei"/><a:font script="Arab" typeface="Arial"/>`;
  const remplissage = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  return (
    ENTETE_XML +
    `<a:theme xmlns:a="${A}" name="${attributXml(nom)}"><a:themeElements>` +
    `<a:clrScheme name="Sobre">${c("dk1", "18181B")}${c("lt1", "FFFFFF")}${c("dk2", "27272A")}${c("lt2", "F4F4F5")}` +
    `${c("accent1", "2563EB")}${c("accent2", "0D9488")}${c("accent3", "D97706")}${c("accent4", "7C3AED")}${c("accent5", "DB2777")}${c("accent6", "16A34A")}` +
    `${c("hlink", "2563EB")}${c("folHlink", "7C3AED")}</a:clrScheme>` +
    `<a:fontScheme name="Sobre"><a:majorFont>${polices("Calibri")}</a:majorFont><a:minorFont>${polices("Calibri")}</a:minorFont></a:fontScheme>` +
    `<a:fmtScheme name="Sobre"><a:fillStyleLst>${remplissage.repeat(3)}</a:fillStyleLst>` +
    `<a:lnStyleLst>${`<a:ln w="6350">${remplissage}</a:ln>`.repeat(3)}</a:lnStyleLst>` +
    `<a:effectStyleLst>${"<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3)}</a:effectStyleLst>` +
    `<a:bgFillStyleLst>${remplissage.repeat(3)}</a:bgFillStyleLst></a:fmtScheme>` +
    `</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`
  );
}

const niveauTexte = (n: number, marge: number, taille: number, puce: string | null, avant = 1000) =>
  `<a:lvl${n}pPr marL="${marge}" indent="${puce ? -285750 : 0}" algn="l">` +
  `<a:spcBef><a:spcPts val="${avant}"/></a:spcBef>` +
  (puce ? `<a:buFont typeface="Arial"/><a:buChar char="${puce}"/>` : "<a:buNone/>") +
  `<a:defRPr sz="${taille}"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${n}pPr>`;

function masque(): string {
  return (
    ENTETE_XML +
    `<p:sldMaster ${NS_P}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${ARBRE_VIDE}` +
    espaceReserve(2, "Titre", '<p:ph type="title"/>', { zone: ZONE_TITRE, ancre: "b" }) +
    espaceReserve(3, "Texte", '<p:ph type="body" idx="1"/>', { zone: ZONE_CORPS, ancre: "t" }) +
    trait(4, ZONE_TITRE.x, pouces(1.42)) +
    `</p:spTree></p:cSld><p:clrMap ${CARTE_COULEURS}/>` +
    `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/><p:sldLayoutId id="2147483650" r:id="rId2"/></p:sldLayoutIdLst>` +
    `<p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="3600" b="1"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill>` +
    `<a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr></p:titleStyle>` +
    `<p:bodyStyle>${niveauTexte(1, 285750, 2400, "•")}${niveauTexte(2, 742950, 2000, "◦", 500)}${niveauTexte(3, 1200150, 1800, "▪", 500)}</p:bodyStyle>` +
    `<p:otherStyle>${niveauTexte(1, 0, 1800, null, 0)}</p:otherStyle></p:txStyles></p:sldMaster>`
  );
}

function disposition(genre: "title" | "obj", nom: string): string {
  const arbre =
    genre === "title"
      ? espaceReserve(2, "Titre", '<p:ph type="ctrTitle"/>', { zone: { x: pouces(0.9), y: pouces(2.3), cx: pouces(11.5), cy: pouces(1.7) }, ancre: "b" }) +
        espaceReserve(3, "Sous-titre", '<p:ph type="subTitle" idx="1"/>', { zone: { x: pouces(0.9), y: pouces(4.3), cx: pouces(11.5), cy: pouces(1.0) }, ancre: "t" }) +
        trait(4, pouces(0.9), pouces(4.12))
      : espaceReserve(2, "Titre", '<p:ph type="title"/>') + espaceReserve(3, "Contenu", '<p:ph idx="1"/>');
  return (
    ENTETE_XML +
    `<p:sldLayout ${NS_P} type="${genre}" preserve="1"${genre === "title" ? ' showMasterSp="0"' : ""}>` +
    `<p:cSld name="${attributXml(nom)}"><p:spTree>${ARBRE_VIDE}${arbre}</p:spTree></p:cSld>` +
    `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`
  );
}

/** Caractères larges (chinois, japonais, coréen, pleine chasse) : deux fois la place d'une lettre latine. */
const LARGE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/u;
const largeurTexte = (s: string): number => [...s].reduce((n, c) => n + (LARGE.test(c) ? 2 : 1), 0);

/**
 * La taille des puces pour que tout tienne dans la zone : PowerPoint ne réduit
 * le texte (`normAutofit`) qu'une fois la diapositive retouchée, et une
 * diapositive trop pleine débordait à l'ouverture. Estimation prudente : une
 * lettre latine vaut 0,55 de la taille, une ligne 1,2 plus l'espace avant.
 */
function taillePuces(points: { niveau: number; texte: string }[]): number {
  const largeurPt = (ZONE_CORPS.cx / EMU) * 72 - 30;
  const hauteurPt = (ZONE_CORPS.cy / EMU) * 72 - 10;
  for (let s = 28; s > 12; s -= 2) {
    const parLigne = largeurPt / (s * 0.55);
    let hauteur = 0;
    for (const p of points) {
      const lignes = Math.max(1, Math.ceil(largeurTexte(p.texte) / (parLigne - p.niveau * 4)));
      hauteur += lignes * s * 1.2 + (p.niveau ? 5 : 10);
    }
    if (hauteur <= hauteurPt) return s;
  }
  return 12;
}

function runsDiapo(texte: string, lang: string, taille: number | null): string {
  const runs = enMorceaux(texte)
    .map((m) => {
      const attributs =
        `lang="${attributXml(lang)}"` +
        (taille ? ` sz="${taille * 100}"` : "") +
        (m.gras ? ' b="1"' : "") +
        (m.italique ? ' i="1"' : "") +
        (m.barre ? ' strike="sngStrike"' : "") +
        ' dirty="0"';
      const police = m.code ? '<a:latin typeface="Consolas"/><a:cs typeface="Consolas"/>' : "";
      return `<a:r><a:rPr ${attributs}${police ? `>${police}</a:rPr>` : "/>"}<a:t>${texteXml(m.texte)}</a:t></a:r>`;
    })
    .join("");
  return runs || `<a:endParaRPr lang="${attributXml(lang)}"${taille ? ` sz="${taille * 100}"` : ""}/>`;
}

function paragrapheDiapo(texte: string, lang: string, langue: string, options: { niveau?: number; taille?: number | null } = {}): string {
  const rtl = deDroiteAGauche(texteNu(texte), langue);
  const attributs = (options.niveau ? ` lvl="${options.niveau}"` : "") + (rtl ? ' algn="r" rtl="1"' : "");
  return `<a:p>${attributs ? `<a:pPr${attributs}/>` : ""}${runsDiapo(texte, lang, options.taille ?? null)}</a:p>`;
}

/** Une puce donnée « - texte » ou « 1. texte » perd sa marque ; un retrait de deux espaces fait un sous-point. */
function point(brut: string): { niveau: number; texte: string } {
  const m = /^(\s*)(?:(?:[-*+•]|\d+[.)])\s+)?(.*)$/su.exec(brut.replace(/\r?\n/g, " "))!;
  return { niveau: Math.min(2, Math.floor(retrait(m[1]!) / 2)), texte: m[2]!.trim() };
}

function diapo(d: Diapositive, lang: string, langue: string): string {
  const titre = d.titre.trim();
  const tailleTitre = largeurTexte(titre) > 90 ? 24 : largeurTexte(titre) > 55 ? 28 : null;
  const points = d.points.map(point).filter((p) => p.texte);
  const taille = points.length ? taillePuces(points) : 24;
  return (
    ENTETE_XML +
    `<p:sld ${NS_P}><p:cSld><p:spTree>${ARBRE_VIDE}` +
    espaceReserve(2, "Titre", '<p:ph type="title"/>', { corps: paragrapheDiapo(titre, lang, langue, { taille: tailleTitre }) }) +
    (points.length
      ? espaceReserve(3, "Contenu", '<p:ph idx="1"/>', {
          corps: points.map((p) => paragrapheDiapo(p.texte, lang, langue, { niveau: p.niveau, taille })).join(""),
        })
      : "") +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  );
}

function diapoDeTitre(titre: string, lang: string, langue: string): string {
  return (
    ENTETE_XML +
    `<p:sld ${NS_P}><p:cSld><p:spTree>${ARBRE_VIDE}` +
    espaceReserve(2, "Titre", '<p:ph type="ctrTitle"/>', { corps: paragrapheDiapo(titre, lang, langue, { taille: largeurTexte(titre) > 60 ? 36 : 44 }) }) +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  );
}

/** Le masque des commentaires : PowerPoint en exige un dès qu'une diapositive a des notes. */
function masqueNotes(): string {
  return (
    ENTETE_XML +
    `<p:notesMaster ${NS_P}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${ARBRE_VIDE}` +
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Image de la diapositive"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr>` +
    `<p:spPr>${xfrm({ x: 381000, y: 685800, cx: 6096000, cy: 3429000 })}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp>` +
    espaceReserve(3, "Commentaires", '<p:ph type="body" sz="quarter" idx="3"/>', { zone: { x: 685800, y: 4343400, cx: 5486400, cy: 4114800 } }) +
    `</p:spTree></p:cSld><p:clrMap ${CARTE_COULEURS}/>` +
    `<p:notesStyle>${niveauTexte(1, 0, 1200, null, 0)}</p:notesStyle></p:notesMaster>`
  );
}

function notes(texte: string, lang: string, langue: string): string {
  const paragraphes = texte.replace(/\r\n?/g, "\n").split("\n").map((l) => paragrapheDiapo(l, lang, langue)).join("");
  return (
    ENTETE_XML +
    `<p:notes ${NS_P}><p:cSld><p:spTree>${ARBRE_VIDE}` +
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Image de la diapositive"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>` +
    espaceReserve(3, "Commentaires", '<p:ph type="body" idx="1"/>', { corps: paragraphes }) +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`
  );
}

/**
 * Une présentation PowerPoint 16:9 : une diapositive de titre si `titre` est
 * donné, puis une diapositive par entrée (titre, puces, commentaires de
 * l'orateur s'il y en a). Fond blanc, texte sombre, un trait d'accent sous le
 * titre ; la taille des puces s'ajuste pour que tout tienne.
 */
export function diapositivesVersPptx(titre: string, diapos: Diapositive[], langue = "fr"): Buffer {
  const lang = etiquette(langue);
  const t = titre.trim();
  type Entree = { xml: string; notes?: string; disposition: 1 | 2 };
  const toutes: Entree[] = [
    ...(t ? [{ xml: diapoDeTitre(t, lang, langue), disposition: 1 as const }] : []),
    ...diapos.map((d) => ({ xml: diapo(d, lang, langue), notes: d.notes?.trim() || undefined, disposition: 2 as const })),
  ];
  const avecNotes = toutes.some((d) => d.notes);
  const n = toutes.length;
  // Relations de la présentation : le masque, les diapositives, puis le reste.
  const idDiapo = (k: number) => `rId${k + 2}`;
  const idNotesMasque = `rId${n + 2}`;
  const fichiers: { nom: string; contenu: string }[] = [];
  const types: string[] = [];
  const ct = (partie: string, type: string) => types.push(`<Override PartName="${partie}" ContentType="${type}"/>`);

  ct("/ppt/presentation.xml", `${CT}.presentationml.presentation.main+xml`);
  ct("/ppt/slideMasters/slideMaster1.xml", `${CT}.presentationml.slideMaster+xml`);
  ct("/ppt/slideLayouts/slideLayout1.xml", `${CT}.presentationml.slideLayout+xml`);
  ct("/ppt/slideLayouts/slideLayout2.xml", `${CT}.presentationml.slideLayout+xml`);
  ct("/ppt/theme/theme1.xml", `${CT}.theme+xml`);
  ct("/ppt/presProps.xml", `${CT}.presentationml.presProps+xml`);
  ct("/ppt/viewProps.xml", `${CT}.presentationml.viewProps+xml`);
  ct("/ppt/tableStyles.xml", `${CT}.presentationml.tableStyles+xml`);
  ct("/docProps/core.xml", "application/vnd.openxmlformats-package.core-properties+xml");

  toutes.forEach((d, k) => {
    const i = k + 1;
    ct(`/ppt/slides/slide${i}.xml`, `${CT}.presentationml.slide+xml`);
    fichiers.push({ nom: `ppt/slides/slide${i}.xml`, contenu: d.xml });
    fichiers.push({
      nom: `ppt/slides/_rels/slide${i}.xml.rels`,
      contenu: relations([
        { id: "rId1", type: `${REL}/slideLayout`, cible: `../slideLayouts/slideLayout${d.disposition}.xml` },
        ...(d.notes ? [{ id: "rId2", type: `${REL}/notesSlide`, cible: `../notesSlides/notesSlide${i}.xml` }] : []),
      ]),
    });
    if (d.notes) {
      ct(`/ppt/notesSlides/notesSlide${i}.xml`, `${CT}.presentationml.notesSlide+xml`);
      fichiers.push({ nom: `ppt/notesSlides/notesSlide${i}.xml`, contenu: notes(d.notes, lang, langue) });
      fichiers.push({
        nom: `ppt/notesSlides/_rels/notesSlide${i}.xml.rels`,
        contenu: relations([
          { id: "rId1", type: `${REL}/notesMaster`, cible: "../notesMasters/notesMaster1.xml" },
          { id: "rId2", type: `${REL}/slide`, cible: `../slides/slide${i}.xml` },
        ]),
      });
    }
  });
  if (avecNotes) {
    ct("/ppt/notesMasters/notesMaster1.xml", `${CT}.presentationml.notesMaster+xml`);
    ct("/ppt/theme/theme2.xml", `${CT}.theme+xml`);
    fichiers.push({ nom: "ppt/notesMasters/notesMaster1.xml", contenu: masqueNotes() });
    fichiers.push({
      nom: "ppt/notesMasters/_rels/notesMaster1.xml.rels",
      contenu: relations([{ id: "rId1", type: `${REL}/theme`, cible: "../theme/theme2.xml" }]),
    });
    fichiers.push({ nom: "ppt/theme/theme2.xml", contenu: theme("Commentaires") });
  }

  const presentation =
    ENTETE_XML +
    `<p:presentation ${NS_P} saveSubsetFonts="1">` +
    `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
    (avecNotes ? `<p:notesMasterIdLst><p:notesMasterId r:id="${idNotesMasque}"/></p:notesMasterIdLst>` : "") +
    `<p:sldIdLst>${toutes.map((_d, k) => `<p:sldId id="${256 + k}" r:id="${idDiapo(k)}"/>`).join("")}</p:sldIdLst>` +
    `<p:sldSz cx="${DIAPO_L}" cy="${DIAPO_H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;

  return zipper([
    {
      nom: "[Content_Types].xml",
      contenu:
        ENTETE_XML +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>${types.join("")}</Types>`,
    },
    {
      nom: "_rels/.rels",
      contenu: relations([
        { id: "rId1", type: `${REL}/officeDocument`, cible: "ppt/presentation.xml" },
        { id: "rId2", type: `${REL_PAQUET}/metadata/core-properties`, cible: "docProps/core.xml" },
      ]),
    },
    { nom: "docProps/core.xml", contenu: proprietesCoeur(t || diapos[0]?.titre || "", langue) },
    { nom: "ppt/presentation.xml", contenu: presentation },
    {
      nom: "ppt/_rels/presentation.xml.rels",
      contenu: relations([
        { id: "rId1", type: `${REL}/slideMaster`, cible: "slideMasters/slideMaster1.xml" },
        ...toutes.map((_d, k) => ({ id: idDiapo(k), type: `${REL}/slide`, cible: `slides/slide${k + 1}.xml` })),
        ...(avecNotes ? [{ id: idNotesMasque, type: `${REL}/notesMaster`, cible: "notesMasters/notesMaster1.xml" }] : []),
        { id: `rId${n + 3}`, type: `${REL}/presProps`, cible: "presProps.xml" },
        { id: `rId${n + 4}`, type: `${REL}/viewProps`, cible: "viewProps.xml" },
        { id: `rId${n + 5}`, type: `${REL}/theme`, cible: "theme/theme1.xml" },
        { id: `rId${n + 6}`, type: `${REL}/tableStyles`, cible: "tableStyles.xml" },
      ]),
    },
    { nom: "ppt/presProps.xml", contenu: ENTETE_XML + `<p:presentationPr ${NS_P}/>` },
    {
      nom: "ppt/viewProps.xml",
      contenu:
        ENTETE_XML +
        `<p:viewPr ${NS_P}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr>` +
        `<p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`,
    },
    { nom: "ppt/tableStyles.xml", contenu: ENTETE_XML + `<a:tblStyleLst xmlns:a="${A}" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>` },
    { nom: "ppt/theme/theme1.xml", contenu: theme("Sobre") },
    { nom: "ppt/slideMasters/slideMaster1.xml", contenu: masque() },
    {
      nom: "ppt/slideMasters/_rels/slideMaster1.xml.rels",
      contenu: relations([
        { id: "rId1", type: `${REL}/slideLayout`, cible: "../slideLayouts/slideLayout1.xml" },
        { id: "rId2", type: `${REL}/slideLayout`, cible: "../slideLayouts/slideLayout2.xml" },
        { id: "rId3", type: `${REL}/theme`, cible: "../theme/theme1.xml" },
      ]),
    },
    { nom: "ppt/slideLayouts/slideLayout1.xml", contenu: disposition("title", "Titre") },
    { nom: "ppt/slideLayouts/slideLayout2.xml", contenu: disposition("obj", "Titre et contenu") },
    ...["1", "2"].map((k) => ({
      nom: `ppt/slideLayouts/_rels/slideLayout${k}.xml.rels`,
      contenu: relations([{ id: "rId1", type: `${REL}/slideMaster`, cible: "../slideMasters/slideMaster1.xml" }]),
    })),
    ...fichiers,
  ]);
}
