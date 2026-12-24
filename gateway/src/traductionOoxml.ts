import { DocxRefuse, decoder, enJetons, attribut, lireArchive, type BornesArchive, type Entree } from "./docxChamps.ts";
import { attributXml, texteXml, zipper } from "./ooxml.ts";

/**
 * Traduire un document Word ou PowerPoint sans toucher à sa mise en page
 * (24/12/2026) : relever les passages à traduire, puis écrire une copie où
 * seuls ces passages ont changé. Module pur : ni disque, ni réseau, ni modèle ;
 * les demandes au modèle et les travaux en cours sont dans traductions.ts.
 *
 * ── Un passage ──────────────────────────────────────────────────────────────
 *
 * Le texte d'un paragraphe, tabulations exclues (« Nom : [tab] Date : » en fait
 * deux : le modèle n'a pas à porter les tabulations). Sa mise en forme la plus
 * fréquente ne se dit pas ; ce qui s'en écarte est balisé :
 *
 *   Le contrat <g1>doit</g1> être signé, voir <g2>notre site</g2><x3/>.
 *
 * `g` : du texte d'une autre mise en forme, ou un lien. `x` : ce qui n'est pas du
 * texte (appel de note, image, champ, équation, saut de ligne) et doit rester
 * à sa place dans la phrase. Les repères peuvent changer d'ordre, jamais de
 * nombre : c'est vérifié avant d'écrire (`examinerReperes`).
 *
 * ── Ce qui n'est pas traduit ────────────────────────────────────────────────
 *
 * Codes et résultats de champs (numéro de page, table des matières, renvois ; le
 * texte d'un lien, lui, l'est), équations, texte supprimé en suivi des
 * modifications, texte caché, code (style « Code », police Consolas ou
 * parente), listes à choix et dates, nombres, adresses.
 *
 * Fichier non fiable : lireArchive et enJetons (docxChamps.ts) refusent les
 * archives piégées et toute déclaration de type. Un texte traduit n'entre dans
 * le XML que par `texteXml`.
 */

export const BORNES_TRADUCTION = {
  octets: 30 * 1024 * 1024,
  entrees: 4000,
  entree: 48 * 1024 * 1024,
  total: 120 * 1024 * 1024,
  /** XML découpé en arbre, toutes parties ensemble : au-delà, c'est la mémoire de l'instance qu'on vise. */
  xml: 24 * 1024 * 1024,
  /** Environ deux cents pages : plusieurs heures de travail pour un modèle local. */
  caracteres: 600_000,
} as const satisfies BornesArchive & Record<string, number>;

export type Genre = "docx" | "pptx";

export interface Cible {
  /** « fr », « zh »… */
  code: string;
  /** L'étiquette écrite dans le document : « fr-FR ». */
  etiquette: string;
}

/** Une traduction reçue : avec ses repères, ou en texte simple quand le modèle les a perdus. */
export type Rendu = { reperes: true; texte: string } | { reperes: false; texte: string };

/* ----------------------------------- arbre -------------------------------------- */

interface Noeud {
  nom: string;
  ouv: string;
  enfants: (Noeud | string)[];
  ferm: string;
}

const estNoeud = (e: Noeud | string): e is Noeud => typeof e !== "string";

function enArbre(xml: string): Noeud {
  const racine: Noeud = { nom: "", ouv: "", enfants: [], ferm: "" };
  const pile = [racine];
  for (const j of enJetons(xml)) {
    const ici = pile[pile.length - 1]!;
    if (!j.nom) ici.enfants.push(j.brut);
    else if (j.ouvrante) {
      const n: Noeud = { nom: j.nom, ouv: j.brut, enfants: [], ferm: "" };
      ici.enfants.push(n);
      if (!j.fermante) pile.push(n);
    } else {
      if (pile.length < 2 || ici.nom !== j.nom) throw new DocxRefuse("XML mal formé");
      ici.ferm = j.brut;
      pile.pop();
    }
  }
  if (pile.length !== 1) throw new DocxRefuse("XML mal formé");
  return racine;
}

function enXml(n: Noeud): string {
  const morceaux: string[] = [];
  const ecrire = (x: Noeud) => {
    morceaux.push(x.ouv);
    for (const e of x.enfants) {
      if (estNoeud(e)) ecrire(e);
      else morceaux.push(e);
    }
    morceaux.push(x.ferm);
  };
  ecrire(n);
  return morceaux.join("");
}

const enfant = (n: Noeud, nom: string) => n.enfants.find((e): e is Noeud => estNoeud(e) && e.nom === nom);
const vide = (nom: string, attributs = ""): Noeud => ({ nom, ouv: `<${nom}${attributs}/>`, enfants: [], ferm: "" });

/** `<a/>` devient `<a></a>` avant de recevoir des enfants. */
function deplier(n: Noeud): Noeud {
  if (!n.ferm) {
    n.ouv = n.ouv.replace(/\s*\/>$/, ">");
    n.ferm = `</${n.nom}>`;
  }
  return n;
}

function poserAttribut(n: Noeud, nom: string, valeur: string | null): void {
  const motif = new RegExp(`\\s${nom}\\s*=\\s*("[^"]*"|'[^']*')`);
  if (valeur === null) n.ouv = n.ouv.replace(motif, "");
  else if (motif.test(n.ouv)) n.ouv = n.ouv.replace(motif, () => ` ${nom}="${attributXml(valeur)}"`);
  else n.ouv = n.ouv.replace(/\s*(\/?)>$/, (_, f: string) => ` ${nom}="${attributXml(valeur)}"${f}>`);
}

/** Pose un enfant avant ceux que le format veut après lui : Word tient à l'ordre. */
function inserer(n: Noeud, e: Noeud, suivants: ReadonlySet<string>): void {
  deplier(n);
  const i = n.enfants.findIndex((x) => estNoeud(x) && suivants.has(x.nom));
  n.enfants.splice(i < 0 ? n.enfants.length : i, 0, e);
}

const retirer = (n: Noeud, ...noms: string[]) => {
  n.enfants = n.enfants.filter((e) => !estNoeud(e) || !noms.includes(e.nom));
};

function parcourir(n: Noeud, faire: (x: Noeud) => void): void {
  for (const e of n.enfants) {
    if (!estNoeud(e)) continue;
    faire(e);
    parcourir(e, faire);
  }
}

/* --------------------------------- relevé ---------------------------------------- */

interface Place {
  parent: Noeud;
  noeud: Noeud;
}

/** Un lien fait d'un champ (HYPERLINK) : ses marques entourent son texte sans balise commune. */
interface Champ {
  code: string;
  opaque: boolean;
  places: Place[];
}

interface Item {
  type: "texte" | "atome" | "coupe";
  places: Place[];
  texte: string;
  /** Mise en forme : deux textes de même clé et de même contenant n'en font qu'un. */
  cle: string;
  contenant: Noeud | Champ;
  /** Les balises entre le paragraphe et le texte (lien, insertion…), de la plus large à la plus proche. */
  chaine: Noeud[];
  /** Le run dont le texte traduit reprend la mise en forme : le plus long, jamais une espace en gras devant une phrase qui ne l'est pas. */
  modele?: { run: Noeud; longueur: number };
}

interface Segment {
  p: Noeud;
  items: Item[];
  /** Mise en forme dominante : celle qui n'est pas balisée. */
  base: Item;
  reperes: Item[];
  avant: string;
  apres: string;
  texte: string;
  deplacable: boolean;
}

const MONO = /^(consolas|menlo|monaco|cascadia|source code pro|fira code|fira mono|jetbrains mono|lucida console|dejavu sans mono|sf mono|roboto mono|ubuntu mono)/i;
const STYLE_CODE = /code|^source|preformat|préformat|listing/i;

/** Ce qui change sans que l'œil le voie : Word coupe une phrase en dix pour un correcteur ou une révision. */
const SANS_EFFET = new Set(["w:lang", "w:noProof", "w:spacing", "w:kern", "w:w", "w:szCs", "w:bCs", "w:iCs", "w:rtl", "w:cs", "w:rPrChange", "w:webHidden", "w:snapToGrid"]);

function cleDeMiseEnForme(rPr: Noeud | undefined): string {
  if (!rPr) return "";
  if (rPr.nom === "a:rPr") {
    const attributs = rPr.ouv.replace(/^<a:rPr/, "").replace(/\s*\/?>$/, "").replace(/\s(lang|altLang|dirty|err|smtClean|noProof|bmk|kern|spc)\s*=\s*("[^"]*"|'[^']*')/g, "");
    return attributs.trim() + rPr.enfants.map((e) => (estNoeud(e) ? enXml(e) : e)).join("");
  }
  return rPr.enfants
    .filter((e): e is Noeud => estNoeud(e) && !SANS_EFFET.has(e.nom))
    .map((e) => enXml(e).replace(/\sw:hint="[^"]*"/, ""))
    .filter((x) => x !== "<w:rFonts/>")
    .sort()
    .join("");
}

function estDuCode(rPr: Noeud | undefined): boolean {
  if (!rPr) return false;
  const style = enfant(rPr, "w:rStyle");
  if (style && STYLE_CODE.test(attribut(style.ouv, "w:val") ?? "")) return true;
  const police = enfant(rPr, "w:rFonts") ?? enfant(rPr, "a:latin");
  return Boolean(police && MONO.test(attribut(police.ouv, police.nom === "a:latin" ? "typeface" : "w:ascii") ?? ""));
}

const actif = (n: Noeud | undefined) => Boolean(n && !/^(0|false|off)$/.test(attribut(n.ouv, "w:val") ?? "1"));

/** Contrôles de contenu qui portent une valeur à eux, pas une phrase. */
const SDT_FERMES = ["w:date", "w:dropDownList", "w:comboBox", "w14:checkbox", "w:picture", "w:citation", "w:bibliography", "w:equation"];
const sdtFerme = (sdt: Noeud) => {
  const pr = enfant(sdt, "w:sdtPr");
  return Boolean(pr && SDT_FERMES.some((nom) => enfant(pr, nom)));
};

const TRANSPARENTS = new Set(["w:hyperlink", "w:ins", "w:moveTo", "w:smartTag", "w:sdt", "w:sdtContent", "w:customXml", "w:dir", "w:bdo", "w:fldSimple"]);
const LIEN = /^\s*HYPERLINK\b/i;

const ADRESSE = /\b(?:https?:\/\/|www\.)[^\s<>"'»”)\]]*[^\s<>"'»”)\].,;:!?…]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\{\{[^{}]{1,80}\}\}/gu;
export const adressesDe = (texte: string): string[] => texte.match(ADRESSE) ?? [];

/** Y a-t-il de quoi traduire ? Un nombre, une adresse, une référence ou une lettre seule se gardent tels quels. */
function aTraduire(texte: string): boolean {
  const reste = texte.replace(/<\/?[gx]\d+\/?>/g, " ").replace(ADRESSE, " ");
  if (!/\p{L}/u.test(reste)) return false;
  return reste.split(/\s+/).some((mot) => {
    const lettres = mot.match(/\p{L}/gu) ?? [];
    if (lettres.length === 0) return false;
    if (lettres.length === 1 && /[A-Za-zÀ-ÿ]/.test(lettres[0]!)) return false;
    return !/^\P{L}*[A-Z]{1,6}[-_/.]?\d[\w\-/.]*\P{L}*$/u.test(mot);
  });
}

const REPERE = /<\/?[gx]\d+\s*\/?>/i;

/**
 * Relève les passages d'une partie. Un run qui porte plusieurs choses (texte,
 * tabulation, texte) est scindé en runs d'une seule, de même mise en forme :
 * même rendu, et chaque morceau peut alors être remplacé ou déplacé seul.
 */
class Releve {
  segments: Segment[] = [];
  paragraphes = 0;
  /** Passages gardés tels quels parce qu'ils contiennent nos propres repères. */
  ambigus = 0;
  /** Paragraphes laissés dans leur langue alors qu'ils portent du texte. */
  laisses = new Set<Noeud>();
  table = false;
  private sansGabarits: boolean;

  constructor(racine: Noeud, sansGabarits: boolean) {
    this.sansGabarits = sansGabarits;
    this.visiter(racine, []);
  }

  private visiter(n: Noeud, champs: Champ[]): void {
    for (const e of n.enfants) {
      if (!estNoeud(e)) continue;
      if (e.nom === "w:p" || e.nom === "a:p") {
        this.paragraphes++;
        this.paragraphe(e, champs);
        // Une zone de texte est une histoire à part : les champs du dehors ne la concernent pas.
        this.visiter(e, []);
      } else if (e.nom === "w:sdt" && sdtFerme(e)) continue;
      // Un masque ou une disposition : ce que porte un emplacement (« Cliquez pour modifier ») ne se voit sur aucune diapositive.
      else if (this.sansGabarits && e.nom === "p:sp" && /<p:ph[\s/>]/.test(enXml(enfant(e, "p:nvSpPr") ?? vide("x")))) continue;
      else this.visiter(e, e.nom === "w:txbxContent" ? [] : champs);
    }
  }

  private paragraphe(p: Noeud, champs: Champ[]): void {
    const items: Item[] = [];
    const remis: [Noeud, (Noeud | string)[]][] = [];
    const style = enfant(enfant(p, "w:pPr") ?? p, "w:pStyle");
    const toutCode = Boolean(style && STYLE_CODE.test(attribut(style.ouv, "w:val") ?? ""));

    const ajouter = (type: Item["type"], place: Place | null, chaine: Noeud[], texte = "", cle = "") => {
      // Dans un lien fait d'un champ, tout lui appartient, un autre champ compris.
      const champ = champs.filter((c) => !c.opaque).at(-1) ?? null;
      if (champ && place) champ.places.push(place);
      items.push({ type, places: place ? [place] : [], texte, cle, contenant: champ ?? chaine[chaine.length - 1] ?? p, chaine });
    };

    const run = (parent: Noeud, r: Noeud, chaine: Noeud[]) => {
      const rPr = enfant(r, "w:rPr") ?? enfant(r, "a:rPr");
      const place = { parent, noeud: r };
      const contenu = r.enfants.find((e): e is Noeud => estNoeud(e) && e !== rPr);
      if (!contenu) return;
      const type = contenu.nom === "w:fldChar" ? attribut(contenu.ouv, "w:fldCharType") : null;
      if (type === "begin") {
        champs.push({ code: "", opaque: true, places: [] });
        champs[champs.length - 1]!.places.push(place);
        ajouter("atome", place, chaine);
        return;
      }
      const dernier = champs[champs.length - 1];
      if (type === "separate" && dernier) {
        if (/^\s*TOC\b/i.test(dernier.code)) this.table = true;
        const lien = LIEN.test(dernier.code) && !champs.slice(0, -1).some((c) => c.opaque);
        dernier.places.push(place);
        if (!lien) return ajouter("atome", place, chaine);
        // Le texte d'un lien se traduit : ce qui le précède (la marque, l'adresse) redevient invisible, il reste autour.
        dernier.opaque = false;
        while (items.length > 0 && dernier.places.includes(items[items.length - 1]!.places[0]!)) items.pop();
        return;
      }
      if (type === "end" && dernier) {
        dernier.places.push(place);
        if (dernier.opaque) ajouter("atome", place, chaine);
        champs.pop();
        return;
      }
      if (contenu.nom === "w:instrText" && dernier) {
        dernier.code += contenu.enfants.map((e) => (estNoeud(e) ? "" : decoder(e))).join("");
        dernier.places.push(place);
        return ajouter("atome", place, chaine);
      }
      if (champs.some((c) => c.opaque)) return ajouter("atome", place, chaine);
      if (contenu.nom === "w:commentReference" || contenu.nom === "w:annotationRef" || contenu.nom === "w:delText" || contenu.nom === "w:delInstrText") return;
      if (rPr && (actif(enfant(rPr, "w:vanish")) || actif(enfant(rPr, "w:specVanish")))) return;
      if (contenu.nom === "w:t" || contenu.nom === "a:t") {
        const texte = contenu.enfants.map((e) => (estNoeud(e) ? "" : /^<!\[CDATA\[/.test(e) ? e.slice(9, -3) : e.startsWith("<") ? "" : decoder(e))).join("");
        if (contenu.nom === "a:t" && /^\t+$/.test(texte)) return ajouter("coupe", null, chaine);
        if (estDuCode(rPr)) return ajouter("atome", place, chaine);
        return ajouter("texte", place, chaine, texte.replace(/[\r\n\t]+/g, " "), cleDeMiseEnForme(rPr));
      }
      if (contenu.nom === "w:noBreakHyphen") return ajouter("texte", place, chaine, "\u2011", cleDeMiseEnForme(rPr));
      // Une césure possible, ou l'endroit où la page tournait : sans objet dans une autre langue.
      if (contenu.nom === "w:softHyphen" || contenu.nom === "w:lastRenderedPageBreak") return ajouter("texte", place, chaine);
      if (contenu.nom === "w:tab" || contenu.nom === "w:ptab" || (contenu.nom === "w:br" && /page|column/.test(attribut(contenu.ouv, "w:type") ?? ""))) return ajouter("coupe", null, chaine);
      ajouter("atome", place, chaine);
    };

    const descendre = (n: Noeud, chaine: Noeud[]) => {
      if (n.enfants.some((e) => estNoeud(e) && (e.nom === "w:r" || e.nom === "a:r") && scinder(e).length > 1)) {
        remis.push([n, n.enfants]);
        n.enfants = n.enfants.flatMap((e) => (estNoeud(e) && (e.nom === "w:r" || e.nom === "a:r") ? scinder(e) : [e]));
      }
      for (const e of n.enfants) {
        if (!estNoeud(e)) continue;
        if (e.nom === "w:r" || e.nom === "a:r") run(n, e, chaine);
        else if (e.nom === "w:sdt" && sdtFerme(e)) ajouter("atome", { parent: n, noeud: e }, chaine);
        else if (e.nom === "w:fldSimple" && !LIEN.test(attribut(e.ouv, "w:instr") ?? "")) ajouter("atome", { parent: n, noeud: e }, chaine);
        else if (TRANSPARENTS.has(e.nom)) descendre(e, [...chaine, e]);
        else if (["m:oMath", "m:oMathPara", "a:br", "a:fld", "mc:AlternateContent", "a14:m"].includes(e.nom)) ajouter("atome", { parent: n, noeud: e }, chaine);
        // Le reste (propriétés, signets, texte supprimé, bornes de commentaire) ne bouge pas.
      }
    };
    descendre(p, []);

    const segments: Segment[] = [];
    if (!toutCode) {
      let courant: Item[] = [];
      for (const i of [...items, null]) {
        if (i && i.type !== "coupe") {
          courant.push(i);
          continue;
        }
        const s = segment(p, courant);
        if (s === "ambigu") this.ambigus++;
        else if (s) segments.push(s);
        courant = [];
      }
    }
    if (segments.length > 0) this.segments.push(...segments);
    else {
      // Rien à traduire : le paragraphe repart comme il était, à l'octet près.
      for (const [n, enfants] of remis) n.enfants = enfants;
      if (items.some((i) => /\p{L}{2}/u.test(i.texte)) || (toutCode && items.length > 0) || champs.some((c) => c.opaque)) this.laisses.add(p);
    }
  }
}

/** Un run par contenu ; lui-même s'il n'en porte qu'un. */
function scinder(r: Noeud): Noeud[] {
  const rPr = r.enfants.find((e): e is Noeud => estNoeud(e) && (e.nom === "w:rPr" || e.nom === "a:rPr"));
  const contenus = r.enfants.filter((e): e is Noeud => estNoeud(e) && e !== rPr);
  const avecTab = contenus.length === 1 && contenus[0]!.nom === "a:t" && contenus[0]!.enfants.some((e) => !estNoeud(e) && e.includes("\t") && e.trim() !== "");
  if (avecTab) {
    const brut = contenus[0]!.enfants.filter((e): e is string => !estNoeud(e)).join("");
    return brut.split(/(\t+)/).filter(Boolean).map((x) => ({ ...r, enfants: [...(rPr ? [rPr] : []), { ...contenus[0]!, enfants: [x] }] }));
  }
  if (contenus.length < 2) return [r];
  return contenus.map((c) => ({ ...r, enfants: [...(rPr ? [rPr] : []), c] }));
}

function segment(p: Noeud, bruts: Item[]): Segment | "ambigu" | null {
  // Un texte vide (césure retirée) suit son voisin ; il ne compte pas seul.
  let items: Item[] = [];
  for (const i of bruts) {
    const avant = items[items.length - 1];
    if (i.type === "texte" && i.texte === "") {
      if (avant?.type === "texte" && avant.contenant === i.contenant) avant.places.push(...i.places);
      continue;
    }
    items.push({ ...i, places: [...i.places], ...(i.type === "texte" ? { modele: { run: i.places[0]!.noeud, longueur: i.texte.trim().length } } : {}) });
  }
  // Les bords qui ne sont pas du texte restent où ils sont, sans que le modèle les voie.
  const blanc = (i: Item | undefined) => i !== undefined && (i.type !== "texte" || i.texte.trim() === "");
  while (blanc(items[0])) items.shift();
  while (blanc(items[items.length - 1])) items.pop();
  if (items.length === 0) return null;

  const poids = new Map<string, number>();
  const libres = items.some((i) => i.type === "texte" && i.contenant === p && i.texte.trim() !== "");
  for (const i of items) if (i.type === "texte" && (!libres || i.contenant === p)) poids.set(i.cle, (poids.get(i.cle) ?? 0) + i.texte.trim().length);
  const cleBase = [...poids].sort((a, b) => b[1] - a[1])[0]![0];
  const contenantBase = libres ? p : items.find((i) => i.type === "texte" && i.cle === cleBase && i.texte.trim() !== "")!.contenant;
  // Une espace en gras n'est pas une mise en forme.
  for (const i of items) if (i.type === "texte" && i.contenant === contenantBase && i.texte.trim() === "") i.cle = cleBase;

  const reunis: Item[] = [];
  for (const i of items) {
    const avant = reunis[reunis.length - 1];
    if (avant && avant.type === i.type && avant.contenant === i.contenant && (i.type === "atome" || avant.cle === i.cle)) {
      avant.texte += i.texte;
      avant.places.push(...i.places);
      if (i.modele && i.modele.longueur > avant.modele!.longueur) avant.modele = i.modele;
    } else reunis.push(i);
  }
  items = reunis;

  const estBase = (i: Item) => i.type === "texte" && i.cle === cleBase && i.contenant === contenantBase;
  const reperes = items.filter((i) => !estBase(i));
  const premier = items[0]!;
  const dernier = items[items.length - 1]!;
  const avant = /^\s*/.exec(premier.texte)![0];
  premier.texte = premier.texte.slice(avant.length);
  const apres = /\s*$/.exec(dernier.texte)![0];
  if (apres) dernier.texte = dernier.texte.slice(0, -apres.length);
  // Un document qui contient nos repères en toutes lettres : on ne saurait plus les distinguer des nôtres.
  if (items.some((i) => REPERE.test(i.texte) || /\[\[\d+\]\]/.test(i.texte))) return "ambigu";
  const texte = items
    .map((i) => {
      if (estBase(i)) return i.texte;
      const n = reperes.indexOf(i) + 1;
      return i.type === "atome" ? `<x${n}/>` : `<g${n}>${i.texte}</g${n}>`;
    })
    .join("");
  if (!aTraduire(texte)) return null;
  const s: Segment = { p, items, base: items.find((i) => estBase(i) && i.texte.trim() !== "")!, reperes, avant, apres, texte, deplacable: false };
  s.deplacable = reperes.length > 0 && contenantBase === p && items.every((i) => exterieur(s, i) !== null);
  return s;
}

/** Ce qu'il faut déplacer, au niveau du paragraphe, pour déplacer un morceau entier ; `null` s'il partage sa balise. */
function exterieur(s: Segment, i: Item): Place[] | null {
  if (!("nom" in i.contenant)) {
    const c = i.contenant;
    return s.items.every((x) => x === i || x.contenant !== c) && c.places.every((l) => l.parent === s.p) ? c.places : null;
  }
  if (i.chaine.length === 0) return i.places.every((l) => l.parent === s.p) ? i.places : null;
  const haut = i.chaine[0]!;
  return s.items.every((x) => x === i || x.chaine[0] !== haut) ? [{ parent: s.p, noeud: haut }] : null;
}

/* --------------------------------- repères --------------------------------------- */

type Morceau = { n: 0; texte: string } | { n: number; texte: string | null };

/** Découpe un texte balisé ; `null` si une balise est mal fermée, imbriquée ou répétée. */
function enMorceaux(texte: string): Morceau[] | null {
  const morceaux: Morceau[] = [];
  const vus = new Set<number>();
  let ouvert: { n: number; texte: string } | null = null;
  let pos = 0;
  const dire = (x: string) => {
    if (!x) return;
    if (ouvert) ouvert.texte += x;
    else morceaux.push({ n: 0, texte: x });
  };
  for (const m of texte.matchAll(/<(\/?)([gx])(\d{1,4})\s*(\/?)>/gi)) {
    dire(texte.slice(pos, m.index));
    pos = m.index + m[0].length;
    const n = Number(m[3]);
    const g = m[2]!.toLowerCase() === "g";
    if (m[1]) {
      if (!g) continue; // « <x2></x2> » : la même chose que « <x2/> »
      if (ouvert?.n !== n) return null;
      morceaux.push(ouvert);
      ouvert = null;
      continue;
    }
    if (ouvert || vus.has(n) || (g && m[4])) return null;
    vus.add(n);
    if (g) ouvert = { n, texte: "" };
    else morceaux.push({ n, texte: null });
  }
  if (ouvert) return null;
  dire(texte.slice(pos));
  return morceaux;
}

export const sansReperes = (texte: string): string => texte.replace(/<\/?[gx]\d{1,4}\s*\/?>/gi, " ").replace(/\s{2,}/g, " ").trim();

/** Les repères de la traduction sont-ils ceux du passage : tous, une seule fois, et dans un ordre que le document accepte ? */
export function examinerReperes(source: string, traduit: string, deplacable: boolean): boolean {
  const a = enMorceaux(source);
  const b = enMorceaux(traduit);
  if (!a || !b) return false;
  const suite = (l: Morceau[]) => l.filter((m) => m.n > 0).map((m) => `${m.texte === null ? "x" : "g"}${m.n}`);
  const [sa, sb] = [suite(a), suite(b)];
  if (sa.length !== sb.length) return false;
  if (b.some((m) => m.n > 0 && m.texte !== null && !m.texte.trim() && a.some((x) => x.n === m.n && x.texte?.trim()))) return false;
  return deplacable ? [...sa].sort().join() === [...sb].sort().join() : sa.join() === sb.join();
}

/* --------------------------------- écriture -------------------------------------- */

/** Les écritures complexes suivent leurs propres réglages (`bCs`, `szCs`…) : sans eux, le gras se perdrait en arabe. */
const COMPLEXES = new Set(["ar", "hi"]);
const APRES_LANGUE = new Set(["w:eastAsianLayout", "w:specVanish", "w:oMath", "w:rPrChange"]);
const APRES_RTL = new Set(["w:cs", "w:em", "w:lang", ...APRES_LANGUE]);
const SUITE_RPR = [
  "w:rStyle", "w:rFonts", "w:b", "w:bCs", "w:i", "w:iCs", "w:caps", "w:smallCaps", "w:strike", "w:dstrike", "w:outline", "w:shadow", "w:emboss", "w:imprint", "w:noProof", "w:snapToGrid",
  "w:vanish", "w:webHidden", "w:color", "w:spacing", "w:w", "w:kern", "w:position", "w:sz", "w:szCs", "w:highlight", "w:u", "w:effect", "w:bdr", "w:shd", "w:fitText", "w:vertAlign",
  "w:rtl", "w:cs", "w:em", "w:lang", "w:eastAsianLayout", "w:specVanish", "w:oMath", "w:rPrChange",
];
const apresDans = (nom: string) => new Set(SUITE_RPR.slice(SUITE_RPR.indexOf(nom) + 1));

function completerComplexe(rPr: Noeud): void {
  for (const [nom, cs] of [["w:b", "w:bCs"], ["w:i", "w:iCs"], ["w:sz", "w:szCs"]] as const) {
    const n = enfant(rPr, nom);
    if (n && !enfant(rPr, cs)) inserer(rPr, { ...n, nom: cs, ouv: n.ouv.replace(nom, cs), ferm: n.ferm.replace(nom, cs) }, apresDans(cs));
  }
}

function poserLangue(rPr: Noeud, cible: Cible): void {
  const place = cible.code === "zh" || cible.code === "ja" || cible.code === "ko" ? "w:eastAsia" : COMPLEXES.has(cible.code) ? "w:bidi" : "w:val";
  const l = enfant(rPr, "w:lang");
  if (l) poserAttribut(l, place, cible.etiquette);
  else inserer(rPr, vide("w:lang", ` ${place}="${attributXml(cible.etiquette)}"`), APRES_LANGUE);
}

function runTraduit(modele: Noeud, texte: string, cible: Cible): Noeud {
  const w = modele.nom === "w:r";
  const ancien = enfant(modele, w ? "w:rPr" : "a:rPr");
  const rPr: Noeud = ancien ? { ...ancien, enfants: ancien.enfants.map((e) => (estNoeud(e) ? { ...e } : e)) } : vide(w ? "w:rPr" : "a:rPr");
  if (w) {
    retirer(rPr, "w:rtl");
    if (cible.code === "ar") inserer(rPr, vide("w:rtl"), APRES_RTL);
    if (COMPLEXES.has(cible.code)) completerComplexe(rPr);
    poserLangue(rPr, cible);
  } else {
    poserAttribut(rPr, "lang", cible.etiquette);
    for (const a of ["altLang", "dirty", "err"]) poserAttribut(rPr, a, null);
  }
  const contenu: Noeud = w
    ? { nom: "w:t", ouv: '<w:t xml:space="preserve">', enfants: [texteXml(texte)], ferm: "</w:t>" }
    : { nom: "a:t", ouv: "<a:t>", enfants: [texteXml(texte)], ferm: "</a:t>" };
  return { ...modele, enfants: [rPr, contenu] };
}

/** Remplace le texte d'un morceau : tout dans son premier run, les autres partent. */
function ecrireTexte(i: Item, texte: string, cible: Cible, modele = i.modele!.run): void {
  i.places.forEach((l, k) => {
    const ou = l.parent.enfants.indexOf(l.noeud);
    if (ou < 0) return;
    if (k > 0 || !texte) return void l.parent.enfants.splice(ou, 1);
    const neuf = runTraduit(modele, texte, cible);
    l.parent.enfants[ou] = neuf;
    l.noeud = neuf;
  });
}

function appliquer(s: Segment, rendu: Rendu, cible: Cible): void {
  const estBase = (i: Item) => !s.reperes.includes(i);
  if (!rendu.reperes) {
    // Les repères sont perdus : tout le texte dans la mise en forme dominante, rien de ce qui n'est pas du texte ne part.
    for (const i of s.items) if (i.type === "texte") ecrireTexte(i, i === s.base ? s.avant + rendu.texte + s.apres : "", cible);
    return;
  }
  const morceaux = enMorceaux(rendu.texte)!;
  const premier = morceaux[0]!;
  if (premier.texte === null) morceaux.unshift({ n: 0, texte: s.avant });
  else premier.texte = s.avant + premier.texte;
  const dernier = morceaux[morceaux.length - 1]!;
  if (dernier.texte === null) morceaux.push({ n: 0, texte: s.apres });
  else dernier.texte += s.apres;

  const modele = s.base.modele!.run;
  const ordre = morceaux.filter((m) => m.n > 0).map((m) => m.n);
  if (ordre.every((n, k) => n === k + 1)) {
    /* Même ordre : chaque texte reprend la place du sien, les signets et les bornes de commentaire autour ne bougent pas. */
    let k = 0;
    let precedent: Item | null = null;
    for (const m of [...morceaux, null]) {
      // Le texte de base attendu avant le prochain repère.
      if (m && m.n === 0) {
        if (k < s.items.length && estBase(s.items[k]!)) {
          precedent = s.items[k]!;
          ecrireTexte(precedent, m.texte!, cible, modele);
          k++;
        } else if (m.texte) glisser(s, precedent, s.items[k] ?? null, runTraduit(modele, m.texte, cible));
        continue;
      }
      // La langue n'a pas eu besoin de mots ici.
      if (k < s.items.length && estBase(s.items[k]!)) ecrireTexte(s.items[k++]!, "", cible);
      if (!m) break;
      precedent = s.items[k++]!;
      if (m.texte !== null) ecrireTexte(precedent, m.texte, cible);
    }
    return;
  }

  /* Ordre changé (verbe en fin de phrase…) : les morceaux entiers sont replacés à partir du premier. */
  const blocs = new Map(s.reperes.map((i) => [i, exterieur(s, i)!]));
  let ici = Infinity;
  for (const i of s.items) {
    for (const l of blocs.get(i) ?? i.places) {
      const ou = s.p.enfants.indexOf(l.noeud);
      if (ou >= 0) ici = Math.min(ici, ou);
    }
  }
  const neufs: Noeud[] = [];
  for (const m of morceaux) {
    if (m.n === 0) {
      if (m.texte) neufs.push(runTraduit(modele, m.texte, cible));
      continue;
    }
    const i = s.reperes[m.n - 1]!;
    if (m.texte !== null) {
      // Tout tient désormais dans la première place, que le lien partage : les autres ne reviennent pas.
      const reste = new Set(i.places.slice(1));
      ecrireTexte(i, m.texte, cible);
      if (!("nom" in i.contenant)) i.contenant.places = i.contenant.places.filter((l) => !reste.has(l));
      if (blocs.get(i) === i.places) blocs.set(i, i.places.slice(0, 1));
    }
    neufs.push(...(("nom" in i.contenant ? blocs.get(i) : i.contenant.places) ?? []).map((l) => l.noeud));
  }
  const partis = new Set<Noeud | string>([...neufs, ...s.items.filter(estBase).flatMap((i) => i.places.map((l) => l.noeud))]);
  const devant = s.p.enfants.slice(0, ici).filter((e) => !partis.has(e));
  const derriere = s.p.enfants.slice(ici).filter((e) => !partis.has(e));
  s.p.enfants = [...devant, ...neufs, ...derriere];
}

/** Un texte là où l'original n'en avait pas, entre deux repères voisins. */
function glisser(s: Segment, avant: Item | null, apres: Item | null, run: Noeud): void {
  const poser = (parent: Noeud, repere: Noeud, decalage: number) => {
    const ou = parent.enfants.indexOf(repere);
    parent.enfants.splice(ou < 0 ? parent.enfants.length : ou + decalage, 0, run);
  };
  const bord = (i: Item, fin: boolean) => {
    if (i.chaine.length > 0) return i.chaine[0]!;
    const l = "nom" in i.contenant ? i.places : i.contenant.places;
    return l[fin ? l.length - 1 : 0]!.noeud;
  };
  if (avant && apres && avant.contenant === apres.contenant && avant.contenant !== s.p) poser(apres.places[0]!.parent, apres.places[0]!.noeud, 0);
  else if (apres) poser(s.p, bord(apres, false), 0);
  else if (avant) poser(s.p, bord(avant, true), 1);
}

/* ----------------------------- langue et sens d'écriture -------------------------- */

const APRES_BIDI = new Set(["w:adjustRightInd", "w:snapToGrid", "w:spacing", "w:ind", "w:contextualSpacing", "w:mirrorIndents", "w:suppressOverlap", "w:jc", "w:textDirection", "w:textAlignment", "w:textboxTightWrap", "w:outlineLvl", "w:divId", "w:cnfStyle", "w:rPr", "w:sectPr", "w:pPrChange"]);
const APRES_VISUEL = new Set(["w:tblStyleRowBandSize", "w:tblStyleColBandSize", "w:tblW", "w:jc", "w:tblCellSpacing", "w:tblInd", "w:tblBorders", "w:shd", "w:tblLayout", "w:tblCellMar", "w:tblLook", "w:tblCaption", "w:tblDescription", "w:tblPrChange"]);

/** PowerPoint aligne en absolu : « à gauche » doit devenir « à droite » en arabe, et l'inverse au retour. */
function sensPptx(n: Noeud, rtl: boolean, parDefaut: boolean): void {
  if ((attribut(n.ouv, "rtl") === "1") === rtl) return;
  const algn = attribut(n.ouv, "algn");
  if (algn === "l" || algn === "r") poserAttribut(n, "algn", algn === "l" ? "r" : "l");
  else if (algn === null && parDefaut) poserAttribut(n, "algn", rtl ? "r" : "l");
  poserAttribut(n, "rtl", rtl ? "1" : "0");
}

function orienter(racine: Noeud, laisses: Set<Noeud>, cible: Cible): void {
  const rtl = cible.code === "ar";
  parcourir(racine, (n) => {
    if (n.nom === "w:p" && !laisses.has(n)) {
      let pPr = enfant(n, "w:pPr");
      if (!pPr && rtl) deplier(n).enfants.unshift((pPr = vide("w:pPr")));
      if (pPr) {
        retirer(pPr, "w:bidi");
        if (rtl) inserer(pPr, vide("w:bidi"), APRES_BIDI);
      }
    } else if (n.nom === "w:tblPr") {
      retirer(n, "w:bidiVisual");
      if (rtl) inserer(n, vide("w:bidiVisual"), APRES_VISUEL);
    } else if (n.nom === "w:sectPr") {
      retirer(n, "w:bidi");
      if (rtl) inserer(n, vide("w:bidi"), new Set(["w:rtlGutter", "w:docGrid", "w:printerSettings", "w:sectPrChange"]));
    } else if (n.nom === "a:p" && !laisses.has(n)) {
      let pPr = enfant(n, "a:pPr");
      if (!pPr && rtl) deplier(n).enfants.unshift((pPr = vide("a:pPr")));
      if (pPr) sensPptx(pPr, rtl, false);
      const fin = enfant(n, "a:endParaRPr");
      if (fin) poserAttribut(fin, "lang", cible.etiquette);
    } else if (/^a:(lvl\dpPr|defPPr)$/.test(n.nom)) sensPptx(n, rtl, false);
    else if (n.nom === "a:tblPr" && (rtl || attribut(n.ouv, "rtl") === "1")) poserAttribut(n, "rtl", rtl ? "1" : "0");
  });
}

function stylesWord(racine: Noeud, cible: Cible): void {
  const rtl = cible.code === "ar";
  parcourir(racine, (n) => {
    if (n.nom === "w:rPrDefault") {
      deplier(n);
      if (!enfant(n, "w:rPr")) n.enfants.push(vide("w:rPr"));
      poserLangue(enfant(n, "w:rPr")!, cible);
    }
    if (n.nom === "w:rPr") {
      if (enfant(n, "w:lang")) poserLangue(n, cible);
      if (COMPLEXES.has(cible.code)) completerComplexe(n);
      if (!rtl) retirer(n, "w:rtl");
    }
    if (n.nom === "w:pPr" && !rtl) retirer(n, "w:bidi");
    // Police des titres et du corps d'un thème : Word la choisit par cette langue.
    if (n.nom === "w:themeFontLang") poserAttribut(n, ["zh", "ja", "ko"].includes(cible.code) ? "w:eastAsia" : COMPLEXES.has(cible.code) ? "w:bidi" : "w:val", cible.etiquette);
  });
}

/** Les réglages par défaut d'une présentation : ce dont héritent les paragraphes qui ne disent rien. */
function stylesPptx(racine: Noeud, cible: Cible, parDefaut: boolean): void {
  parcourir(racine, (n) => {
    if (/^a:(lvl\dpPr|defPPr)$/.test(n.nom)) sensPptx(n, cible.code === "ar", parDefaut);
  });
}

/* --------------------------------- le document ------------------------------------ */

const TYPES: Record<Genre, RegExp> = {
  docx: /application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document\.main\+xml/,
  pptx: /application\/vnd\.openxmlformats-officedocument\.presentationml\.(presentation|slideshow)\.main\+xml/,
};
const PARTIES: Record<Genre, RegExp> = {
  docx: /^word\/(document|header|footer|footnotes|endnotes)\d*\.xml$/,
  pptx: /^ppt\/(slides\/slide|notesSlides\/notesSlide|slideLayouts\/slideLayout|slideMasters\/slideMaster)\d+\.xml$/,
};
/** Titres de graphiques et textes de SmartArt ; les étiquettes de données suivent leur classeur, elles ne changent pas. */
const DESSINS = /^(word|ppt)\/(charts\/chart(Ex)?\d+|diagrams\/(data|drawing)\d+)\.xml$/;
const GABARITS = /^ppt\/slide(Layouts|Masters)\//;

const rang = (nom: string) => {
  const ordre = nom.startsWith("word/document") || nom.startsWith("ppt/slides/") ? 0 : nom.startsWith("ppt/notes") ? 1 : 2;
  return [ordre, Number(/(\d+)\.xml$/.exec(nom)?.[1] ?? 0)] as const;
};

function ouvrir(buf: Buffer, marge = 1): { genre: Genre; entrees: Entree[]; parties: Entree[] } {
  const entrees = lireArchive(buf, { octets: BORNES_TRADUCTION.octets * marge, entrees: BORNES_TRADUCTION.entrees, entree: BORNES_TRADUCTION.entree * marge, total: BORNES_TRADUCTION.total * marge });
  const types = entrees.find((e) => e.nom === "[Content_Types].xml")?.contenu.toString("utf8") ?? "";
  const genre = (Object.keys(TYPES) as Genre[]).find((g) => TYPES[g].test(types));
  if (/macroEnabled/i.test(types) || entrees.some((e) => /vbaProject\.bin$/i.test(e.nom))) throw new DocxRefuse("document avec macros");
  if (!genre) throw new DocxRefuse("ni Word ni PowerPoint");
  for (const e of entrees) {
    // Aucune partie n'a de raison d'en déclarer : ni entité externe, ni « milliard de rires », même dans ce qu'on ne lit pas.
    if (/\.(xml|rels)$/i.test(e.nom) && /<!DOCTYPE|<!ENTITY/i.test(e.contenu.toString("utf8"))) throw new DocxRefuse("déclaration de type dans le XML");
  }
  const parties = entrees
    .filter((e) => PARTIES[genre].test(e.nom) || DESSINS.test(e.nom))
    .sort((a, b) => rang(a.nom)[0] - rang(b.nom)[0] || rang(a.nom)[1] - rang(b.nom)[1] || a.nom.localeCompare(b.nom));
  if (parties.reduce((n, e) => n + e.contenu.length, 0) > BORNES_TRADUCTION.xml * marge) throw new DocxRefuse("trop gros");
  return { genre, entrees, parties };
}

export interface PassageReleve {
  texte: string;
  /** Les repères peuvent changer d'ordre. */
  deplacable: boolean;
}

export interface Extrait {
  genre: Genre;
  /** Un paragraphe à traduire, et ses passages, dans l'ordre de lecture. */
  paragraphes: PassageReleve[][];
  caracteres: number;
  ambigus: number;
  /** Une table des matières : ses lignes viennent des titres, Word les refait quand on met ses champs à jour. */
  table: boolean;
}

const parParagraphe = (segments: Segment[]): Segment[][] => {
  const groupes = new Map<Noeud, Segment[]>();
  for (const s of segments) groupes.set(s.p, [...(groupes.get(s.p) ?? []), s]);
  return [...groupes.values()];
};

/** Les passages à traduire d'un document non fiable ; lève `DocxRefuse` avec une raison courte. */
export function extraire(buf: Buffer): Extrait {
  const { genre, parties } = ouvrir(buf);
  const sortie: Extrait = { genre, paragraphes: [], caracteres: 0, ambigus: 0, table: false };
  for (const e of parties) {
    const r = new Releve(enArbre(e.contenu.toString("utf8")), GABARITS.test(e.nom));
    sortie.table ||= r.table;
    sortie.ambigus += r.ambigus;
    for (const groupe of parParagraphe(r.segments)) sortie.paragraphes.push(groupe.map(({ texte, deplacable }) => ({ texte, deplacable })));
  }
  sortie.caracteres = sortie.paragraphes.flat().reduce((n, s) => n + s.texte.length, 0);
  if (sortie.caracteres > BORNES_TRADUCTION.caracteres) throw new DocxRefuse("trop de texte");
  return sortie;
}

/**
 * La copie traduite. `traduction` rend la traduction d'un passage, ou `null`
 * pour garder l'original. Le résultat est relu avant d'être rendu : il doit
 * s'ouvrir, avec autant de paragraphes que l'original dans chaque partie.
 */
export function assembler(buf: Buffer, traduction: (s: PassageReleve) => Rendu | null, cible: Cible): Buffer {
  const { genre, entrees, parties } = ouvrir(buf);
  const neuves = new Map<string, string>();
  const comptes = new Map<string, number>();
  for (const e of parties) {
    const racine = enArbre(e.contenu.toString("utf8"));
    const r = new Releve(racine, GABARITS.test(e.nom));
    comptes.set(e.nom, r.paragraphes);
    let change = false;
    for (const groupe of parParagraphe(r.segments)) {
      const rendus = groupe.map((s) => traduction(s));
      if (rendus.every((x) => x === null)) r.laisses.add(groupe[0]!.p);
      groupe.forEach((s, k) => {
        const x = rendus[k];
        if (!x) return;
        if (x.reperes && !examinerReperes(s.texte, x.texte, s.deplacable)) throw new Error("repères perdus à l'écriture");
        appliquer(s, x, cible);
        change = true;
      });
    }
    if (!change && !GABARITS.test(e.nom) && cible.code !== "ar") continue;
    if (genre === "docx" && change) {
      // Un contrôle relié à une donnée du document (titre, société) reprendrait l'ancien texte à l'ouverture.
      parcourir(racine, (n) => {
        if (n.nom === "w:sdtPr" && !SDT_FERMES.some((nom) => enfant(n, nom))) retirer(n, "w:dataBinding", "w15:dataBinding");
      });
    }
    if (GABARITS.test(e.nom)) stylesPptx(racine, cible, e.nom.startsWith("ppt/slideMasters/"));
    else if (!DESSINS.test(e.nom)) orienter(racine, r.laisses, cible);
    neuves.set(e.nom, enXml(racine));
  }
  for (const e of entrees) {
    if (e.nom === "word/styles.xml" || e.nom === "word/settings.xml") {
      const racine = enArbre(e.contenu.toString("utf8"));
      stylesWord(racine, cible);
      neuves.set(e.nom, enXml(racine));
    } else if (e.nom === "ppt/presentation.xml") {
      const racine = enArbre(e.contenu.toString("utf8"));
      stylesPptx(racine, cible, true);
      neuves.set(e.nom, enXml(racine));
    }
  }
  const fichier = zipper(entrees.map((e) => (neuves.has(e.nom) ? { nom: e.nom, contenu: neuves.get(e.nom)! } : e)));
  for (const e of ouvrir(fichier, 2).parties) {
    if (new Releve(enArbre(e.contenu.toString("utf8")), GABARITS.test(e.nom)).paragraphes !== comptes.get(e.nom)) throw new Error("paragraphes perdus à l'écriture");
  }
  return fichier;
}
