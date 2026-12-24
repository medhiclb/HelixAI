import { inflateRawSync } from "node:zlib";
import { crc32, texteXml, zipper } from "./ooxml.ts";

/**
 * Documents types remplis (15/12/2026) : lire un modèle Word déposé par
 * quelqu'un, en relever les champs, et écrire une copie remplie, mise en forme
 * gardée. Module pur : ni disque, ni réseau, ni modèle ; la bibliothèque et
 * les routes sont dans documentsTypes.ts. SECURITE.md, section « Documents
 * types remplis » ; essais : scripts/essai-documents-types.mjs.
 *
 * ── Les champs reconnus ────────────────────────────────────────────────────
 *
 *  - `{{nom_client}}` : la convention d'Helix, documentée dans l'aide. Lettres
 *    (toutes langues), chiffres, espace, `_`, `-`, `.` ; 60 caractères au plus.
 *    Word coupe souvent ce texte en plusieurs « runs » (correcteur, mise en
 *    forme d'une partie, historique de saisie) : `{{nom_` dans un run,
 *    `client}}` dans le suivant. Les champs sont donc cherchés dans le texte
 *    du paragraphe entier, puis rapportés aux runs : la valeur prend la place
 *    du premier morceau, avec sa mise en forme, et le reste du champ est
 *    retiré des runs suivants, sans toucher à ce qui les entoure.
 *  - Les champs déjà présents dans un modèle fait avec Word : contrôles de
 *    contenu (titre ou balise), champs de fusion (MERGEFIELD, simple ou
 *    complexe) et champs de formulaire texte hérités (FORMTEXT, par leur nom
 *    de signet).
 *
 * ── Fichier non fiable ─────────────────────────────────────────────────────
 *
 * Un .docx est une archive zip de XML : tout ce qui suit le traite comme
 * venant de n'importe qui.
 *  - Archive : 10 Mo au plus, 1 000 entrées, noms sûrs (ni absolu, ni `..`,
 *    ni barre oblique inverse, ni caractère de contrôle, ni doublon), méthodes
 *    0 et 8 seulement, ni chiffrement ni ZIP64, entrées qui ne se chevauchent
 *    pas, taille annoncée respectée (la décompression s'arrête à elle),
 *    32 Mo par entrée et 64 Mo en tout une fois décompressé, CRC vérifié.
 *  - XML : aucune déclaration de type (`<!DOCTYPE`, `<!ENTITY`) dans aucune
 *    partie, donc ni entité externe ni « milliard de rires » ; aucun
 *    analyseur XML n'est employé, seulement un découpage en balises et texte
 *    qui ne connaît que les cinq entités prédéfinies et les références
 *    numériques ; profondeur bornée à 256 ; une balise mal formée refuse le
 *    fichier.
 *  - Contenu : macros refusées (`vbaProject.bin`, type « macroEnabled ») ;
 *    relations externes qui chargent quelque chose à l'ouverture (modèle
 *    attaché, objet OLE, cadre, sous-document) refusées ; un lien hypertexte
 *    externe reste un lien.
 *  - Valeurs écrites : échappées pour XML (`&`, `<`, `>`), caractères
 *    interdits en XML retirés ; un retour à la ligne devient un saut de ligne
 *    Word, une tabulation une tabulation. Une valeur ne peut donc jamais
 *    ajouter de balise.
 */

export const BORNES_DOCX = {
  octets: 10 * 1024 * 1024,
  entrees: 1000,
  nomEntree: 255,
  entree: 32 * 1024 * 1024,
  total: 64 * 1024 * 1024,
  profondeur: 256,
  champs: 200,
  nomChamp: 60,
  valeur: 20_000,
  /** Le texte du document rendu pour aider le modèle à remplir. */
  apercu: 8_000,
} as const;

/** Une erreur dont le message peut être montré (il ne dit rien du contenu du fichier). */
export class DocxRefuse extends Error {}

/* ----------------------------------- zip --------------------------------------- */

export interface Entree {
  nom: string;
  contenu: Buffer;
  /** Les octets tels que rangés dans l'archive : une entrée inchangée se recopie sans être recompressée. */
  stocke: { methode: number; crc: number; donnees: Buffer };
}

/** Ce qu'une archive peut peser. La traduction (traductionOoxml.ts) accepte des présentations plus lourdes qu'un modèle Word. */
export type BornesArchive = Pick<{ [K in keyof typeof BORNES_DOCX]: number }, "octets" | "entrees" | "entree" | "total">;

const NOM_SUR = (nom: string) =>
  nom.length > 0 &&
  nom.length <= BORNES_DOCX.nomEntree &&
  !nom.startsWith("/") &&
  !nom.includes("\\") &&
  !/[\u0000-\u001f\u007f]/.test(nom) &&
  !/^[A-Za-z]:/.test(nom) &&
  !nom.split("/").some((s) => s === ".." || s === ".");

/**
 * Toutes les entrées d'une archive, ou une exception `DocxRefuse`. Les
 * tailles et positions viennent du répertoire central ; chaque en-tête local
 * est relu et doit concorder.
 */
export function lireArchive(buf: Buffer, bornes: BornesArchive = BORNES_DOCX): Entree[] {
  if (buf.length > bornes.octets) throw new DocxRefuse("trop gros");
  if (buf.length < 22) throw new DocxRefuse("pas une archive");
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new DocxRefuse("pas une archive");
  const nombre = buf.readUInt16LE(fin + 10);
  const tailleRep = buf.readUInt32LE(fin + 12);
  let p = buf.readUInt32LE(fin + 16);
  if (nombre === 0xffff || p === 0xffffffff || tailleRep === 0xffffffff) throw new DocxRefuse("zip64");
  if (buf.readUInt16LE(fin + 4) !== 0 || buf.readUInt16LE(fin + 6) !== 0 || buf.readUInt16LE(fin + 8) !== nombre) throw new DocxRefuse("archive en plusieurs morceaux");
  if (nombre > bornes.entrees) throw new DocxRefuse("trop d'entrées");
  if (p + tailleRep > fin) throw new DocxRefuse("répertoire hors de l'archive");
  const noms = new Set<string>();
  const plages: [number, number][] = [];
  const entrees: Entree[] = [];
  let total = 0;
  for (let n = 0; n < nombre; n++) {
    if (p + 46 > fin || buf.readUInt32LE(p) !== 0x02014b50) throw new DocxRefuse("répertoire illisible");
    const drapeaux = buf.readUInt16LE(p + 8);
    const methode = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compresse = buf.readUInt32LE(p + 20);
    const taille = buf.readUInt32LE(p + 24);
    const lNom = buf.readUInt16LE(p + 28);
    const lExtra = buf.readUInt16LE(p + 30);
    const lCommentaire = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    if (p + 46 + lNom > fin) throw new DocxRefuse("répertoire illisible");
    const nom = buf.toString("utf8", p + 46, p + 46 + lNom);
    p += 46 + lNom + lExtra + lCommentaire;
    if (drapeaux & 0x0001) throw new DocxRefuse("entrée chiffrée");
    if (methode !== 0 && methode !== 8) throw new DocxRefuse("méthode de compression inconnue");
    if (compresse === 0xffffffff || taille === 0xffffffff || local === 0xffffffff) throw new DocxRefuse("zip64");
    if (!NOM_SUR(nom)) throw new DocxRefuse("nom d'entrée refusé");
    if (noms.has(nom)) throw new DocxRefuse("entrée en double");
    noms.add(nom);
    if (taille > bornes.entree) throw new DocxRefuse("entrée trop grosse");
    total += taille;
    if (total > bornes.total) throw new DocxRefuse("archive trop grosse une fois décompressée");
    if (local + 30 > fin || buf.readUInt32LE(local) !== 0x04034b50) throw new DocxRefuse("en-tête local illisible");
    if (buf.readUInt16LE(local + 8) !== methode) throw new DocxRefuse("en-tête local discordant");
    const lNomLocal = buf.readUInt16LE(local + 26);
    if (buf.toString("utf8", local + 30, local + 30 + lNomLocal) !== nom) throw new DocxRefuse("en-tête local discordant");
    const debut = local + 30 + lNomLocal + buf.readUInt16LE(local + 28);
    const finDonnees = debut + compresse;
    if (finDonnees > fin) throw new DocxRefuse("données hors de l'archive");
    // Deux entrées qui partagent les mêmes octets : la forme des bombes à chevauchement.
    for (const [a, b] of plages) if (local < b && finDonnees > a) throw new DocxRefuse("entrées qui se chevauchent");
    plages.push([local, finDonnees]);
    const donnees = buf.subarray(debut, finDonnees);
    let clair: Buffer;
    if (methode === 0) {
      if (compresse !== taille) throw new DocxRefuse("taille discordante");
      clair = Buffer.from(donnees);
    } else {
      try {
        // La taille annoncée est la borne : une entrée qui gonfle au-delà fait lever.
        clair = inflateRawSync(donnees, { maxOutputLength: Math.max(1, taille) });
      } catch {
        throw new DocxRefuse("entrée illisible ou plus grosse qu'annoncé");
      }
      if (clair.length !== taille) throw new DocxRefuse("taille discordante");
    }
    if (crc32(clair) !== crc) throw new DocxRefuse("somme de contrôle fausse");
    entrees.push({ nom, contenu: clair, stocke: { methode, crc, donnees } });
  }
  return entrees;
}

/* ------------------------------- XML en jetons ---------------------------------- */

export interface Jeton {
  brut: string;
  /** Nom de l'élément pour une balise (`w:t`), absent pour du texte ou un commentaire. */
  nom?: string;
  ouvrante?: boolean;
  fermante?: boolean;
}

const MOTIF_JETON =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|[^<]+/gy;

/** Découpe sans interpréter ; refuse ce qui n'est pas du XML ordinaire de Word. */
export function enJetons(xml: string): Jeton[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new DocxRefuse("déclaration de type dans le XML");
  const jetons: Jeton[] = [];
  MOTIF_JETON.lastIndex = 0;
  let pos = 0;
  let profondeur = 0;
  while (pos < xml.length) {
    MOTIF_JETON.lastIndex = pos;
    const m = MOTIF_JETON.exec(xml);
    if (!m || m.index !== pos || m[0].length === 0) throw new DocxRefuse("XML mal formé");
    pos += m[0].length;
    if (m[2]) {
      const fermante = m[1] === "/";
      const auto = m[4] === "/";
      if (fermante && auto) throw new DocxRefuse("XML mal formé");
      jetons.push({ brut: m[0], nom: m[2], ouvrante: !fermante, fermante: fermante || auto });
      if (!fermante && !auto && ++profondeur > BORNES_DOCX.profondeur) throw new DocxRefuse("XML trop profond");
      if (fermante && --profondeur < 0) throw new DocxRefuse("XML mal formé");
    } else {
      if (m[0].startsWith("<") && !/^<(!--|!\[CDATA\[|\?)/.test(m[0])) throw new DocxRefuse("XML mal formé");
      jetons.push({ brut: m[0] });
    }
  }
  return jetons;
}

export const decoder = (s: string) =>
  s.replace(/&(lt|gt|amp|quot|apos|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g, (_, e: string) => {
    if (e === "lt") return "<";
    if (e === "gt") return ">";
    if (e === "amp") return "&";
    if (e === "quot") return '"';
    if (e === "apos") return "'";
    const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

export const attribut = (balise: string, nom: string): string | null => {
  const m = new RegExp(`\\s${nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(balise);
  return m ? decoder(m[2] ?? m[3] ?? "") : null;
};

/* ------------------------------ relevé des champs ------------------------------- */

export type GenreChamp = "accolades" | "controle" | "fusion" | "formulaire";

export interface Champ {
  nom: string;
  genres: GenreChamp[];
  occurrences: number;
}

/** Un emplacement de texte : `<w:t>` (ou `<w:instrText>`), le jeton de texte qui suit, sa fermeture. */
interface Emplacement {
  ouv: number;
  /** Indice du jeton de texte, ou -1 si l'élément est vide. */
  txt: number;
  ferm: number;
  instr: boolean;
}

interface Occurrence {
  genre: GenreChamp;
  nom: string;
  /** Pour les accolades : les emplacements du paragraphe et les bornes dans leur texte mis bout à bout. */
  emplacements: Emplacement[];
  debut?: number;
  fin?: number;
  /** Jetons à vider (marqueurs de champ, « texte d'exemple »), par plages [de, à]. */
  aVider: [number, number][];
  /** Pour un champ de fusion sans résultat ni code lisible : le jeton à remplacer par un run. */
  remplacerParRun?: number;
}

interface Partie {
  jetons: Jeton[];
  occurrences: Occurrence[];
  /** Le texte, paragraphe par paragraphe, pour l'aperçu. */
  paragraphes: string[];
}

const NOM_CHAMP = /^[\p{L}\p{N}_.\- ]{1,60}$/u;
const ACCOLADES = /\{\{\s*([^{}]{1,80}?)\s*\}\}/g;
const nomPropre = (brut: string): string | null => {
  const n = brut.replace(/\s+/g, " ").trim();
  return n.length > 0 && n.length <= BORNES_DOCX.nomChamp && NOM_CHAMP.test(n) ? n : null;
};

/** Les parties de Word où des champs peuvent se trouver. */
export const partieEditable = (nom: string) =>
  nom === "word/document.xml" || /^word\/(header|footer)\d*\.xml$/.test(nom) || nom === "word/footnotes.xml" || nom === "word/endnotes.xml";

const EXCLUS_SDT = new Set(["w:docPartObj", "w:docPartList", "w:picture", "w14:checkbox", "w:citation", "w:bibliography", "w:group", "w:equation", "w15:repeatingSection", "w15:repeatingSectionItem"]);

function analyserPartie(xml: string): Partie {
  const jetons = enJetons(xml);
  const occurrences: Occurrence[] = [];
  const paragraphes: string[] = [];
  // Paragraphes ouverts (le plus intérieur en dernier) : leurs emplacements de texte.
  const pile: Emplacement[][] = [];
  // Contrôles de contenu ouverts.
  interface Sdt { nom: string | null; exclu: boolean; contenu: boolean; emplacements: Emplacement[]; vider: [number, number][]; enfants: boolean }
  const sdts: Sdt[] = [];
  // Champs complexes ouverts (fldChar begin … end).
  interface Champ_ { instr: Emplacement[]; resultat: Emplacement[]; marqueurs: [number, number][]; phase: "code" | "resultat"; nomFormulaire: string | null }
  const champs: Champ_[] = [];
  let dansFfData = false;
  // Champ simple ouvert (w:fldSimple).
  let simple: { ouv: number; instr: string; emplacements: Emplacement[] } | null = null;
  let courant: Emplacement | null = null;

  for (let i = 0; i < jetons.length; i++) {
    const j = jetons[i]!;
    if (!j.nom) {
      if (courant && courant.txt === -1 && !j.brut.startsWith("<")) courant.txt = i;
      continue;
    }
    const nom = j.nom;
    if (nom === "w:p") {
      if (j.ouvrante && !j.fermante) pile.push([]);
      else if (!j.ouvrante && j.fermante) {
        const empl = pile.pop() ?? [];
        const textes = empl.map((e) => (e.txt >= 0 ? decoder(jetons[e.txt]!.brut) : ""));
        const plat = textes.join("");
        paragraphes.push(plat);
        for (const m of plat.matchAll(ACCOLADES)) {
          const n = nomPropre(m[1]!);
          if (n) occurrences.push({ genre: "accolades", nom: n, emplacements: empl, debut: m.index!, fin: m.index! + m[0].length, aVider: [] });
        }
      }
      continue;
    }
    if (nom === "w:t" || nom === "w:instrText") {
      if (j.ouvrante && !j.fermante) {
        courant = { ouv: i, txt: -1, ferm: -1, instr: nom === "w:instrText" };
      } else if (!j.ouvrante && courant) {
        courant.ferm = i;
        const e = courant;
        courant = null;
        if (e.instr) {
          if (champs.length === 1 && champs[0]!.phase === "code") champs[0]!.instr.push(e);
        } else {
          pile.at(-1)?.push(e);
          if (champs.length === 1 && champs[0]!.phase === "resultat") champs[0]!.resultat.push(e);
          const s = sdts.at(-1);
          if (s?.contenu) s.emplacements.push(e);
          if (simple) simple.emplacements.push(e);
        }
      }
      continue;
    }
    if (nom === "w:fldChar") {
      const type = attribut(j.brut, "w:fldCharType");
      // La plage du marqueur : la balise seule, ou jusqu'à sa fermeture (données de formulaire).
      let finMarqueur = i;
      if (j.ouvrante && !j.fermante) {
        let k = i + 1;
        while (k < jetons.length && !(jetons[k]!.nom === "w:fldChar" && !jetons[k]!.ouvrante)) k++;
        finMarqueur = k;
      }
      if (type === "begin") {
        champs.push({ instr: [], resultat: [], marqueurs: [[i, finMarqueur]], phase: "code", nomFormulaire: null });
        dansFfData = j.ouvrante === true && !j.fermante;
      } else if (type === "separate") {
        const c = champs.at(-1);
        if (c) {
          c.phase = "resultat";
          c.marqueurs.push([i, finMarqueur]);
        }
      } else if (type === "end") {
        const c = champs.pop();
        if (c && champs.length === 0) {
          c.marqueurs.push([i, finMarqueur]);
          const code = c.instr.map((e) => (e.txt >= 0 ? decoder(jetons[e.txt]!.brut) : "")).join("");
          const fusion = /^\s*MERGEFIELD\s+(?:"([^"]+)"|([^\s\\"]+))/i.exec(code);
          if (fusion) {
            const n = nomPropre(fusion[1] ?? fusion[2] ?? "");
            if (n && c.instr.length > 0)
              occurrences.push({ genre: "fusion", nom: n, emplacements: [c.instr[0]!, ...c.resultat], aVider: [...c.marqueurs, ...c.instr.slice(1).map((e) => [e.ouv, e.ferm] as [number, number])] });
          } else if (/^\s*FORMTEXT\b/i.test(code) && c.nomFormulaire && c.resultat.length > 0) {
            const n = nomPropre(c.nomFormulaire);
            if (n) occurrences.push({ genre: "formulaire", nom: n, emplacements: c.resultat, aVider: [] });
          }
        }
      }
      if (!(j.ouvrante && !j.fermante)) dansFfData = false;
      continue;
    }
    if (dansFfData && nom === "w:name" && j.ouvrante) {
      const c = champs.at(-1);
      if (c) c.nomFormulaire = attribut(j.brut, "w:val");
      continue;
    }
    if (nom === "w:fldSimple") {
      if (j.ouvrante && j.fermante) {
        const fusion = /^\s*MERGEFIELD\s+(?:"([^"]+)"|([^\s\\"]+))/i.exec(attribut(j.brut, "w:instr") ?? "");
        const n = fusion ? nomPropre(fusion[1] ?? fusion[2] ?? "") : null;
        if (n) occurrences.push({ genre: "fusion", nom: n, emplacements: [], aVider: [], remplacerParRun: i });
      } else if (j.ouvrante) {
        simple = { ouv: i, instr: attribut(j.brut, "w:instr") ?? "", emplacements: [] };
      } else if (simple) {
        const fusion = /^\s*MERGEFIELD\s+(?:"([^"]+)"|([^\s\\"]+))/i.exec(simple.instr);
        const n = fusion ? nomPropre(fusion[1] ?? fusion[2] ?? "") : null;
        if (n && simple.emplacements.length > 0) occurrences.push({ genre: "fusion", nom: n, emplacements: simple.emplacements, aVider: [[simple.ouv, simple.ouv], [i, i]] });
        simple = null;
      }
      continue;
    }
    if (nom === "w:sdt") {
      if (j.ouvrante && !j.fermante) {
        const parent = sdts.at(-1);
        if (parent) parent.enfants = true;
        sdts.push({ nom: null, exclu: false, contenu: false, emplacements: [], vider: [], enfants: false });
      } else if (!j.ouvrante) {
        const s = sdts.pop();
        if (s && s.nom && !s.exclu && !s.enfants && s.emplacements.length > 0) {
          const n = nomPropre(s.nom);
          if (n) occurrences.push({ genre: "controle", nom: n, emplacements: s.emplacements, aVider: s.vider });
        }
        // Un contrôle intérieur qui a un nom : le contrôle qui l'englobe n'est pas un champ.
      }
      continue;
    }
    const s = sdts.at(-1);
    if (s && !s.contenu) {
      if (nom === "w:sdtContent" && j.ouvrante) s.contenu = true;
      else if ((nom === "w:tag" || nom === "w:alias") && j.ouvrante) {
        const v = attribut(j.brut, "w:val");
        // La balise (nom technique) l'emporte sur le titre affiché.
        if (v && (nom === "w:tag" || !s.nom)) s.nom = v;
      } else if (nom === "w:showingPlcHdr" && j.ouvrante && j.fermante) s.vider.push([i, i]);
      // Les listes et les dates gardent leurs valeurs à elles : on ne les remplit pas avec du texte libre.
      else if (EXCLUS_SDT.has(nom) || nom === "w:date" || nom === "w:dropDownList" || nom === "w:comboBox") s.exclu = true;
    } else if (s && s.contenu && nom === "w:rStyle" && j.ouvrante && j.fermante && attribut(j.brut, "w:val") === "PlaceholderText") {
      s.vider.push([i, i]);
    }
  }
  return { jetons, occurrences, paragraphes };
}

/* ------------------------------- ouvrir un modèle -------------------------------- */

export interface Modele {
  entrees: Entree[];
  parties: Map<string, Partie>;
  champs: Champ[];
  /** Le texte du document (corps), tronqué : pour aider le modèle à remplir. */
  apercu: string;
}

const TYPE_DOCUMENT = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
const TYPE_GABARIT = "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml";

/** Ouvre un .docx (ou .dotx) non fiable ; lève `DocxRefuse` avec une raison courte. */
export function ouvrirModele(buf: Buffer): Modele {
  const entrees = lireArchive(buf);
  const parNom = new Map(entrees.map((e) => [e.nom, e]));
  const types = parNom.get("[Content_Types].xml")?.contenu.toString("utf8");
  if (!types || !parNom.has("word/document.xml")) throw new DocxRefuse("pas un document Word");
  if (/macroEnabled/i.test(types) || entrees.some((e) => /(^|\/)vbaProject\.bin$/i.test(e.nom) || /vbaData\.xml$/i.test(e.nom))) throw new DocxRefuse("document avec macros");
  if (!types.includes(TYPE_DOCUMENT) && !types.includes(TYPE_GABARIT)) throw new DocxRefuse("pas un document Word");
  for (const e of entrees) {
    if (!/\.(xml|rels)$/i.test(e.nom)) continue;
    const xml = e.contenu.toString("utf8");
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new DocxRefuse("déclaration de type dans le XML");
    if (e.nom.endsWith(".rels")) {
      for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
        if (!/TargetMode\s*=\s*["']External["']/.test(m[0])) continue;
        if (/\/(attachedTemplate|oleObject|frame|subDocument|package)["']/.test(m[0])) throw new DocxRefuse("relation externe chargée à l'ouverture");
      }
    }
  }
  const parties = new Map<string, Partie>();
  for (const e of entrees) if (partieEditable(e.nom)) parties.set(e.nom, analyserPartie(e.contenu.toString("utf8")));
  const parNomChamp = new Map<string, Champ>();
  for (const p of parties.values()) {
    for (const o of p.occurrences) {
      const c = parNomChamp.get(o.nom) ?? { nom: o.nom, genres: [], occurrences: 0 };
      if (!c.genres.includes(o.genre)) c.genres.push(o.genre);
      c.occurrences += 1;
      parNomChamp.set(o.nom, c);
    }
  }
  if (parNomChamp.size > BORNES_DOCX.champs) throw new DocxRefuse("trop de champs");
  const corps = parties.get("word/document.xml")!;
  const apercu = corps.paragraphes.filter((x) => x.trim()).join("\n").slice(0, BORNES_DOCX.apercu);
  return { entrees, parties, champs: [...parNomChamp.values()], apercu };
}

/* ----------------------------------- remplir ------------------------------------- */

/** La valeur en XML de texte de run : échappée, sauts de ligne et tabulations à la manière de Word. */
function valeurEnXml(v: string): string {
  return v
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((ligne) => ligne.split("\t").map(texteXml).join('</w:t><w:tab/><w:t xml:space="preserve">'))
    .join('</w:t><w:br/><w:t xml:space="preserve">');
}

const avecEspace = (balise: string) => (/xml:space=/.test(balise) ? balise : balise.replace(/^<w:t\b/, '<w:t xml:space="preserve"'));

/** Écrit un texte (déjà en XML) dans un emplacement ; une instruction de champ devient du texte. */
function ecrire(jetons: Jeton[], e: Emplacement, xml: string): void {
  if (e.instr) {
    jetons[e.ouv]!.brut = '<w:t xml:space="preserve">';
    jetons[e.ferm]!.brut = "</w:t>";
  } else {
    jetons[e.ouv]!.brut = avecEspace(jetons[e.ouv]!.brut);
  }
  if (e.txt >= 0) jetons[e.txt]!.brut = xml;
  else jetons[e.ouv]!.brut += xml;
}

function remplirPartie(p: Partie, valeurs: Map<string, string>): number {
  const jetons = p.jetons.map((j) => ({ ...j }));
  let remplis = 0;
  const vider = (de: number, a: number) => {
    for (let k = de; k <= a; k++) jetons[k]!.brut = "";
  };
  // Les accolades, regroupées par paragraphe (même liste d'emplacements).
  const parParagraphe = new Map<Emplacement[], Occurrence[]>();
  for (const o of p.occurrences) {
    const v = valeurs.get(o.nom);
    if (v === undefined) continue;
    remplis += 1;
    if (o.genre === "accolades") {
      parParagraphe.set(o.emplacements, [...(parParagraphe.get(o.emplacements) ?? []), o]);
      continue;
    }
    if (o.remplacerParRun !== undefined) {
      jetons[o.remplacerParRun]!.brut = `<w:r><w:t xml:space="preserve">${valeurEnXml(v)}</w:t></w:r>`;
      continue;
    }
    for (const [de, a] of o.aVider) vider(de, a);
    const [premier, ...reste] = o.emplacements;
    if (premier) ecrire(jetons, premier, valeurEnXml(v));
    for (const e of reste) if (e.txt >= 0) jetons[e.txt]!.brut = "";
  }
  /*
   * Un paragraphe à la fois : son texte mis bout à bout, chaque emplacement
   * en tient une tranche. Chaque emplacement est réécrit en gardant ce qui
   * n'est pas un champ rempli ; la valeur va dans celui où le champ commence
   * (« Madame {{no » + « m}}, » donne « Madame Durand » + « , »), avec la
   * mise en forme de ce run.
   */
  for (const [emplacements, liste] of parParagraphe) {
    const champs = liste.sort((x, y) => x.debut! - y.debut!);
    let a = 0;
    for (const e of emplacements) {
      const tx = e.txt >= 0 ? decoder(jetons[e.txt]!.brut) : "";
      const b = a + tx.length;
      if (!champs.some((o) => o.debut! < b && o.fin! > a)) {
        a = b;
        continue;
      }
      let xml = "";
      let curseur = a;
      for (const o of champs) {
        if (o.fin! <= a || o.debut! >= b) continue;
        if (o.debut! > curseur) xml += texteXml(tx.slice(curseur - a, o.debut! - a));
        if (o.debut! >= a) xml += valeurEnXml(valeurs.get(o.nom)!);
        curseur = Math.max(curseur, Math.min(b, o.fin!));
      }
      if (curseur < b) xml += texteXml(tx.slice(curseur - a));
      ecrire(jetons, e, xml);
      a = b;
    }
  }
  p.jetons.splice(0, p.jetons.length, ...jetons);
  return remplis;
}

/**
 * Le document rempli. Les valeurs absentes laissent leur champ tel quel. Les
 * parties sans champ et les fichiers joints (images…) sont repris octet pour
 * octet ; un gabarit (.dotx) devient un document.
 */
export function remplirModele(buf: Buffer, valeursBrutes: Record<string, string>): { docx: Buffer; remplis: number } {
  const modele = ouvrirModele(buf);
  const valeurs = new Map<string, string>();
  for (const [k, v] of Object.entries(valeursBrutes)) {
    if (typeof v !== "string") continue;
    if (!modele.champs.some((c) => c.nom === k)) continue;
    valeurs.set(k, v.slice(0, BORNES_DOCX.valeur));
  }
  let remplis = 0;
  const sorties = modele.entrees.map((e) => {
    const p = modele.parties.get(e.nom);
    if (p && p.occurrences.length > 0) {
      remplis += remplirPartie(p, valeurs);
      return { nom: e.nom, contenu: p.jetons.map((j) => j.brut).join("") };
    }
    if (e.nom === "[Content_Types].xml") return { nom: e.nom, contenu: e.contenu.toString("utf8").split(TYPE_GABARIT).join(TYPE_DOCUMENT) };
    return { nom: e.nom, contenu: e.contenu };
  });
  return { docx: zipper(sorties), remplis };
}
