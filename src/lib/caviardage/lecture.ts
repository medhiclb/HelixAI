/**
 * Où est chaque caractère d'une page de PDF (28/12/2026), pour le caviardage.
 *
 * Pourquoi ne pas prendre `getTextContent` de pdf.js : il ne donne qu'une
 * largeur par fragment. Deviner la place d'un nom au milieu d'une ligne, au
 * prorata des lettres, laisserait parfois une lettre dépasser du cache ; et il
 * ignore le texte des annotations et des champs de formulaire, que la page
 * montre pourtant. On relit donc les ordres de dessin, comme le fait pdf.js
 * quand il peint (`showText`, `showType3Text` dans pdf.mjs) : chaque signe a
 * sa place exacte, ligatures, pages tournées et textes en diagonale compris.
 *
 * Ce fichier ne touche ni à l'écran ni au réseau.
 */

export type Point = [number, number];
/** Quatre coins, dans l'ordre du tour. Unités de la page affichée à l'échelle 1, y vers le bas. */
export type Quad = [Point, Point, Point, Point];
type Matrice = [number, number, number, number, number, number];

export interface Signe {
  texte: string;
  quads: Quad[];
  /** Début et fin sur la ligne de base, espacement des lettres compris. */
  debut: Point;
  fin: Point;
  /** Sens d'écriture, vecteur unité. */
  sens: Point;
  /** Hauteur du corps. */
  taille: number;
  vertical: boolean;
}

/** Le texte d'une page lu dans un certain ordre ; `signes[i]` est le signe dessiné du caractère i, ou -1. */
export interface Vue {
  texte: string;
  signes: number[];
}

interface Police {
  vertical?: boolean;
  isType3Font?: boolean;
  fontMatrix?: number[];
  ascent?: number;
  descent?: number;
  bbox?: number[];
  charProcOperatorList?: { get?: (id: string) => ListeOrdres | undefined } & Record<string, unknown>;
}
interface Glyphe {
  unicode?: string;
  width?: number;
  isSpace?: boolean;
  vmetric?: number[] | null;
  operatorListId?: string;
}
interface ListeOrdres {
  fnArray: ArrayLike<number>;
  argsArray: ArrayLike<unknown>;
}
type Ordres = Record<string, number>;

const IDENTITE: Matrice = [1, 0, 0, 1, 0, 0];
const produit = (a: Matrice, b: Matrice): Matrice => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const placer = (m: Matrice, x: number, y: number): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const matrice = (v: unknown): Matrice | null => {
  const l = v && typeof v === "object" ? Array.from(v as ArrayLike<number>) : [];
  return l.length === 6 && l.every(Number.isFinite) ? (l as Matrice) : null;
};
const vecteur = (a: Point, b: Point): Point => [b[0] - a[0], b[1] - a[1]];
const scalaire = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];

/** Un document hostile peut dessiner des millions de signes : au-delà, la page est dite trop chargée. */
export const SIGNES_MAX = 60_000;
export class PageTropChargee extends Error {}

/** Le texte d'un signe, tel qu'on l'écrirait : « ﬁ » devient « fi », les formes arabes leurs lettres. Vide : rien à lire. */
function lisible(brut: string): string {
  const net = brut.replace(/[\u0000-\u0008\u000e-\u001f\u007f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "");
  const n = net.normalize("NFKC");
  // « ´ » seul se décompose en espace et accent : on garde l'original.
  return /^\s\p{M}/u.test(n) ? net : n.replace(/[\t\n\r\v\f]/g, " ");
}

/** Les polices dont une page a besoin : à charger avant de la lire. */
export function policesDe(liste: ListeOrdres, OPS: Ordres): string[] {
  const noms = new Set<string>();
  for (let i = 0; i < liste.fnArray.length; i++) {
    const a = liste.argsArray[i] as unknown[] | null;
    if (liste.fnArray[i] === OPS.setFont) noms.add(String(a?.[0]));
    if (liste.fnArray[i] === OPS.setGState && Array.isArray(a?.[0])) {
      for (const [cle, v] of a[0] as [string, unknown][]) if (cle === "Font" && Array.isArray(v)) noms.add(String(v[0]));
    }
  }
  return [...noms];
}

/** Les ordres de dessin d'une page, lus comme pdf.js les peint. `vue` : la matrice de la page affichée à l'échelle 1. */
export function lireSignes(liste: ListeOrdres, OPS: Ordres, police: (nom: string) => Police | null, vue: number[], largeur: number, hauteur: number): Signe[] {
  const base = matrice(vue) ?? IDENTITE;
  const signes: Signe[] = [];
  const neuf = () => ({
    ctm: base, texte: IDENTITE, x: 0, y: 0, ligneX: 0, ligneY: 0, police: null as Police | null, corps: 0, sensPolice: 1,
    lettres: 0, mots: 0, largeurs: 1, interligne: 0, elevation: 0,
  });
  let e = neuf();
  const pile: (typeof e)[] = [];

  const poser = (m: Matrice, x0: number, x1: number, bas: number, haut: number, xFin: number, texte: string, vertical: boolean, y = 0) => {
    const quad: Quad = [placer(m, x0, y + haut), placer(m, x1, y + haut), placer(m, x1, y + bas), placer(m, x0, y + bas)];
    const xs = quad.map((p) => p[0]);
    const ys = quad.map((p) => p[1]);
    if (![...xs, ...ys].every(Number.isFinite)) return;
    // Hors de la page : jamais dessiné, donc rien à masquer.
    if (Math.max(...xs) < 0 || Math.max(...ys) < 0 || Math.min(...xs) > largeur || Math.min(...ys) > hauteur) return;
    const debut = vertical ? placer(m, 0, y) : placer(m, x0, 0);
    const fin = vertical ? placer(m, 0, xFin) : placer(m, xFin, 0);
    // Le sens vient de l'axe, pas de l'avance : un signe de largeur nulle en a un aussi.
    const axe = vertical ? vecteur(placer(m, 0, 0), placer(m, 0, -1)) : vecteur(placer(m, 0, 0), placer(m, 1, 0));
    const n = Math.hypot(...axe) || 1;
    const cote = vecteur(quad[3], quad[0]);
    const taille = vertical ? Math.hypot(...vecteur(quad[0], quad[1])) : Math.hypot(...cote) / 1.23;
    if (signes.length >= SIGNES_MAX) throw new PageTropChargee();
    signes.push({ texte, quads: [quad], debut, fin, sens: [axe[0] / n, axe[1] / n], taille: Math.max(taille, 0.01), vertical });
  };

  const montrer = (glyphes: unknown) => {
    const p = e.police;
    if (!p || !e.corps || !Array.isArray(glyphes)) return;
    const mp = p.fontMatrix ?? [0.001, 0, 0, 0.001, 0, 0];
    const vertical = p.vertical === true && !p.isType3Font;
    const h = e.largeurs * e.sensPolice;
    const m = produit(produit(e.ctm, e.texte), [h, 0, 0, e.sensPolice, e.x, e.y + e.elevation]);
    const echelle = e.corps * (mp[0] || 0.001);
    let x = 0;
    for (const g of glyphes as (number | Glyphe | null)[]) {
      if (typeof g === "number") {
        x += ((vertical ? 1 : -1) * g * e.corps) / 1000;
        continue;
      }
      if (!g) continue;
      const espace = (g.isSpace ? e.mots : 0) + e.lettres;
      const texte = lisible(g.unicode ?? "");
      const l = (g.width ?? 0) * echelle;
      if (vertical) {
        const v = g.vmetric ?? [-1000, (g.width ?? 1000) / 2, 880];
        const avance = -v[0]! * echelle - espace * e.sensPolice;
        const x0 = -v[1]! * echelle;
        const y = -(x + v[2]! * echelle);
        if (texte) poser(m, x0, x0 + l, -0.28 * e.corps, 0.95 * e.corps, -(x + avance), texte, true, y);
        x += avance;
        continue;
      }
      const avance = l + espace * e.sensPolice;
      if (texte) {
        const [bas, haut, plusLarge] = etendue(p, g, e.corps, texte, mp);
        poser(m, x, x + Math.max(l, plusLarge), bas, haut, x + avance, texte, false);
      }
      x += avance;
    }
    if (vertical) e.y -= x;
    else e.x += x * h;
  };

  for (let i = 0; i < liste.fnArray.length; i++) {
    const a = (liste.argsArray[i] ?? []) as unknown[];
    const nb = (k: number) => Number(a[k]) || 0;
    const deplacer = (x: number, y: number) => {
      e.x = e.ligneX += x;
      e.y = e.ligneY += y;
    };
    switch (liste.fnArray[i]) {
      case OPS.save: case OPS.beginGroup: pile.push({ ...e }); break;
      case OPS.restore: case OPS.endGroup: case OPS.paintFormXObjectEnd: e = pile.pop() ?? e; break;
      case OPS.transform: { const m = matrice(a); if (m) e.ctm = produit(e.ctm, m); break; }
      case OPS.paintFormXObjectBegin: {
        pile.push({ ...e });
        const m = matrice(a[0]);
        if (m) e.ctm = produit(e.ctm, m);
        break;
      }
      case OPS.beginAnnotation: {
        // Une annotation repart de la page nue : son rectangle, puis sa propre matrice.
        pile.push({ ...e });
        e = neuf();
        for (const m of [matrice(a[2]), matrice(a[3])]) if (m) e.ctm = produit(e.ctm, m);
        break;
      }
      case OPS.endAnnotation: e = pile.pop() ?? e; break;
      case OPS.beginText: e.texte = IDENTITE; e.x = e.y = e.ligneX = e.ligneY = 0; break;
      case OPS.setTextMatrix: e.texte = matrice(a[0]) ?? matrice(a) ?? IDENTITE; e.x = e.y = e.ligneX = e.ligneY = 0; break;
      case OPS.moveText: deplacer(nb(0), nb(1)); break;
      case OPS.setLeadingMoveText: e.interligne = nb(1); deplacer(nb(0), nb(1)); break;
      case OPS.setLeading: e.interligne = -nb(0); break;
      case OPS.nextLine: deplacer(0, e.interligne); break;
      case OPS.setCharSpacing: e.lettres = nb(0); break;
      case OPS.setWordSpacing: e.mots = nb(0); break;
      case OPS.setHScale: e.largeurs = nb(0) / 100; break;
      case OPS.setTextRise: e.elevation = nb(0); break;
      case OPS.setFont: e.police = police(String(a[0])); e.sensPolice = nb(1) < 0 ? -1 : 1; e.corps = Math.abs(nb(1)); break;
      case OPS.setGState:
        for (const [cle, v] of (Array.isArray(a[0]) ? a[0] : []) as [string, unknown][]) {
          if (cle !== "Font" || !Array.isArray(v)) continue;
          e.police = police(String(v[0]));
          e.sensPolice = Number(v[1]) < 0 ? -1 : 1;
          e.corps = Math.abs(Number(v[1]) || 0);
        }
        break;
      case OPS.showText: montrer(a[0]); break;
    }
  }
  return fusionner(signes);

  /** Sous et au-dessus de la ligne de base, et la largeur dessinée quand elle dépasse l'avance. */
  function etendue(p: Police, g: Glyphe, corps: number, texte: string, mp: number[]): [number, number, number] {
    if (p.isType3Font) {
      const ordres = p.charProcOperatorList?.get?.(g.operatorListId ?? "") ?? (p.charProcOperatorList?.[g.operatorListId ?? ""] as ListeOrdres | undefined);
      const d1 = ordres && ordres.fnArray[0] === OPS.setCharWidthAndBounds ? (ordres.argsArray[0] as number[]) : null;
      const boites = [d1 ? d1.slice(2, 6) : null, p.bbox ?? null];
      for (const b of boites) {
        if (!b || b.length < 4 || !(b[3]! > b[1]!)) continue;
        const f = Math.abs(mp[3] || mp[0] || 0.001) * corps;
        // La boîte du signe seul (« - ») serait trop mince pour juger de la ligne : au moins la moitié de la largeur.
        const l = Math.max(0, b[2]!) * Math.abs(mp[0] || 0.001) * corps;
        return [Math.min(b[1]! * f, -0.2 * b[3]! * f), Math.max(b[3]! * f, l * 0.5), l];
      }
      const large = Math.max(1, (g.width ?? 0) * Math.abs(mp[0] || 0.001) * corps);
      return [-0.6 * large, 2 * large, 0];
    }
    // Les accents, les jambages et les écritures hautes ; bornés, pour ne pas manger la ligne voisine.
    const haute = /[\u0590-\u109f\u1780-\u17ff]/.test(texte);
    const haut = Math.max(0.95, Math.min(haute ? 1.2 : 1.05, p.ascent || 0));
    const bas = Math.min(-0.28, Math.max(haute ? -0.5 : -0.35, p.descent || 0));
    return [bas * corps, haut * corps, 0];
  }
}

/**
 * Deux choses à recoller. Un faux gras dessine le même signe deux fois, à un
 * cheveu près : le texte lu serait « MartinMartin », sans limite de mot. Un
 * accent dessiné à part (« e » puis « ◌́ ») ferait un nom que rien ne trouve.
 */
function fusionner(signes: Signe[]): Signe[] {
  const sortie: Signe[] = [];
  const vus = new Map<string, Signe[]>();
  for (const s of signes) {
    if (/^\p{M}$/u.test(s.texte)) {
      const p = sortie[sortie.length - 1];
      const compose = p ? (p.texte + s.texte).normalize("NFC") : "";
      if (p && compose.length === p.texte.length && Math.hypot(...vecteur(p.debut, s.debut)) < 1.5 * p.taille) {
        p.texte = compose;
        p.quads.push(...s.quads);
        continue;
      }
    }
    if (s.texte.trim()) {
      const pas = Math.max(0.2, s.taille * 0.15);
      const cx = Math.round(s.debut[0] / pas);
      const cy = Math.round(s.debut[1] / pas);
      const nom = `${s.texte}|${pas.toFixed(2)}|`;
      let jumeau: Signe | undefined;
      for (let dx = -1; dx <= 1 && !jumeau; dx++) {
        for (let dy = -1; dy <= 1 && !jumeau; dy++) {
          jumeau = vus.get(`${nom}${cx + dx}|${cy + dy}`)?.find((v) => Math.hypot(...vecteur(v.debut, s.debut)) < pas && scalaire(v.sens, s.sens) > 0.98);
        }
      }
      if (jumeau) {
        // Autant de caches que de couches serait sans fin sur un document hostile : au-delà, la place est déjà couverte.
        if (jumeau.quads.length < 8) jumeau.quads.push(...s.quads);
        continue;
      }
      const cle = `${nom}${cx}|${cy}`;
      vus.set(cle, [...(vus.get(cle) ?? []), s]);
    }
    sortie.push(s);
  }
  return sortie;
}

/* ------------------------------- les vues -------------------------------- */

/** Ce qui sépare deux signes qui se suivent sur une ligne : rien, une espace, ou une colonne. */
const ecartEnTexte = (ecart: number, taille: number, seuil: number) => (ecart < seuil * taille ? "" : ecart < 3 * taille ? " " : "\t");

/**
 * À partir de quel écart (en part du corps) une ligne passe-t-elle au mot
 * suivant ? D'ordinaire 0,18. Une ligne aux lettres espacées, ou une lettre par
 * case, écarte toutes ses lettres : c'est alors ce qui dépasse l'écart courant.
 */
function seuilDe(ecarts: number[]): number {
  if (ecarts.length < 5) return 0.18;
  const milieu = [...ecarts].sort((a, b) => a - b)[Math.floor(ecarts.length / 2)]!;
  return milieu > 0.08 && milieu < 2 ? Math.max(0.18, milieu * 1.4 + 0.05) : 0.18;
}

function composer(signes: Signe[], ordre: { i: number; avant: string }[]): Vue {
  let texte = "";
  const places: number[] = [];
  const ecrire = (s: string, i: number) => {
    texte += s;
    for (let k = 0; k < s.length; k++) places.push(i);
  };
  for (const { i, avant } of ordre) {
    const s = signes[i]!;
    const blanc = !s.texte.trim();
    const dernier = texte[texte.length - 1];
    if (avant === "\n" || avant === "\t") {
      // Une espace en fin de ligne ferait un double blanc, que les règles ne franchissent pas.
      while (/[ \t]$/.test(texte)) {
        texte = texte.slice(0, -1);
        places.pop();
      }
      if (texte && !texte.endsWith("\n")) ecrire(avant, -1);
    } else if (avant && !blanc && dernier !== undefined && !/\s/.test(dernier)) ecrire(avant, -1);
    if (blanc) {
      if (texte && !/\s$/.test(texte)) ecrire(" ", i);
    } else ecrire(s.texte, i);
  }
  return { texte, signes: places };
}

/** Dans l'ordre où le fichier dessine : l'ordre de lecture de presque tous les documents, colonnes comprises. */
function vueDuFichier(signes: Signe[]): Vue {
  const ordre: { i: number; avant: string }[] = [];
  let ligne: { i: number; ecart: number; taille: number }[] = [];
  const finir = () => {
    const seuil = seuilDe(ligne.slice(1).map((c) => c.ecart / c.taille));
    ligne.forEach((c, k) => ordre.push({ i: c.i, avant: k === 0 ? "\n" : ecartEnTexte(c.ecart, c.taille, seuil) }));
    ligne = [];
  };
  signes.forEach((s, i) => {
    const p = signes[i - 1];
    const d = p ? vecteur(p.fin, s.debut) : [0, 0] as Point;
    const ecart = p ? scalaire(d, p.sens) : 0;
    const taille = p ? Math.max(p.taille, s.taille) : s.taille;
    const suite = p && scalaire(p.sens, s.sens) > 0.98 && Math.abs(d[0] * p.sens[1] - d[1] * p.sens[0]) < 0.35 * taille && ecart > -0.4 * taille;
    if (!suite) finir();
    ligne.push({ i, ecart, taille });
  });
  finir();
  return composer(signes, ordre);
}

const DE_DROITE = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;

/** Dans l'ordre où l'œil lit : de haut en bas, le long de chaque ligne, quel que soit l'ordre du fichier. */
function vuesDeLOeil(signes: Signe[]): Vue[] {
  const groupes = new Map<number, { i: number; s: number; f: number; b: number; t: number }[]>();
  signes.forEach((sg, i) => {
    if (!sg.texte.trim()) return;
    const angle = Math.round((Math.atan2(sg.sens[1], sg.sens[0]) * 180) / Math.PI / 2) * 2;
    const a = ((angle === -180 ? 180 : angle) * Math.PI) / 180;
    const u: Point = [Math.cos(a), Math.sin(a)];
    const v: Point = [-u[1], u[0]];
    const cle = Math.round((a * 180) / Math.PI);
    const g = groupes.get(cle) ?? [];
    g.push({ i, s: scalaire(sg.debut, u), f: scalaire(sg.fin, u), b: scalaire(sg.debut, v), t: sg.taille });
    groupes.set(cle, g);
  });
  const ordre: { i: number; avant: string }[] = [];
  const inverse: { i: number; avant: string }[] = [];
  let deDroite = false;
  for (const g of groupes.values()) {
    g.sort((x, y) => x.b - y.b);
    let ligne: typeof g = [];
    const finir = () => {
      if (ligne.length === 0) return;
      ligne.sort((x, y) => x.s - y.s);
      const seuil = seuilDe(ligne.slice(1).map((c, k) => (c.s - ligne[k]!.f) / Math.max(c.t, ligne[k]!.t)));
      ligne.forEach((c, k) => ordre.push({ i: c.i, avant: k === 0 ? "\n" : ecartEnTexte(c.s - ligne[k - 1]!.f, Math.max(c.t, ligne[k - 1]!.t), seuil) }));
      if (ligne.some((c) => DE_DROITE.test(signes[c.i]!.texte))) {
        deDroite = true;
        // De droite à gauche, sauf les nombres et les mots latins, qui gardent leur sens.
        const suite: typeof g = [];
        let latin: typeof g = [];
        const vider = () => {
          suite.push(...latin.reverse());
          latin = [];
        };
        for (const c of [...ligne].reverse()) {
          const texte = signes[c.i]!.texte;
          if (/[\p{Script=Latin}\p{N}]/u.test(texte) || (latin.length > 0 && /[@._%+\-/:]/.test(texte))) latin.push(c);
          else {
            vider();
            suite.push(c);
          }
        }
        vider();
        suite.forEach((c, k) => {
          const p = suite[k - 1];
          // L'écart entre deux signes voisins, dans un sens ou dans l'autre ; d'un bout à l'autre d'un mot latin, il vaut une espace.
          const ecart = p ? Math.max(c.s - p.f, p.s - c.f) : 0;
          inverse.push({ i: c.i, avant: k === 0 ? "\n" : ecartEnTexte(ecart, Math.max(c.t, p!.t), seuil) });
        });
      }
      ligne = [];
    };
    for (const c of g) {
      const p = ligne[ligne.length - 1];
      if (p && c.b - p.b > 0.35 * Math.max(c.t, p.t)) finir();
      ligne.push(c);
    }
    finir();
  }
  return [composer(signes, ordre), ...(deDroite ? [composer(signes, inverse)] : [])];
}

/** Les façons de lire une page. Deux vues au même texte n'en font qu'une. */
export function vuesDe(signes: Signe[]): Vue[] {
  if (signes.length === 0) return [];
  const vues = [vueDuFichier(signes)];
  for (const v of vuesDeLOeil(signes)) if (!vues.some((x) => x.texte.trim() === v.texte.trim())) vues.push(v);
  return vues;
}

/** La page a-t-elle un texte utilisable ? Des polices sans table de caractères ne rendent que des signes privés. */
export function texteUtilisable(signes: Signe[]): boolean {
  let bons = 0;
  let mauvais = 0;
  for (const s of signes) {
    if (!s.texte.trim()) continue;
    if (/[\p{L}\p{N}\p{P}\p{S}\p{M}]/u.test(s.texte) && !/[\ue000-\uf8ff\ufffd]/.test(s.texte)) bons++;
    else mauvais++;
  }
  return bons >= 20 && mauvais < bons / 3;
}

/** Les mots d'un scan, lus par l'instance, en signes : un mot est caché en entier. `echelle` : pixels par unité de page. */
export function signesDesMots(mots: { texte: string; x: number; y: number; l: number; h: number }[], echelle: number): Signe[] {
  return mots.map(({ texte, x, y, l, h }) => {
    const [a, b, c, d] = [x / echelle, y / echelle, (x + l) / echelle, (y + h) / echelle];
    return { texte: lisible(texte), quads: [[[a, b], [c, b], [c, d], [a, d]]], debut: [a, d], fin: [c, d], sens: [1, 0], taille: d - b, vertical: false };
  });
}
/** Le texte d'un scan : l'ordre et les lignes viennent du moteur, qui coupe déjà en mots. */
export function vueDesMots(signes: Signe[], lignes: string[], decalage: number): Vue {
  const v = composer(signes, signes.map((_, i) => ({ i, avant: i === 0 ? "" : lignes[i] === lignes[i - 1] ? " " : "\n" })));
  return { texte: v.texte, signes: v.signes.map((i) => (i < 0 ? i : i + decalage)) };
}

/* ------------------------------ les caches ------------------------------- */

/** Les signes d'un passage, sans doublon, dans l'ordre du texte. */
export function signesDuPassage(vue: Vue, debut: number, fin: number): number[] {
  return [...new Set(vue.signes.slice(debut, fin).filter((i) => i >= 0))];
}

/** Les caches d'un passage : un rectangle orienté par morceau de ligne, avec une petite marge. */
export function couvrir(signes: Signe[], passage: number[]): Quad[] {
  const sortie: Quad[] = [];
  let bloc: Signe[] = [];
  const finir = () => {
    if (bloc.length === 0) return;
    const u = bloc[0]!.sens;
    const v: Point = [-u[1], u[0]];
    const coins = bloc.flatMap((s) => s.quads.flat());
    const us = coins.map((p) => scalaire(p, u));
    const vs = coins.map((p) => scalaire(p, v));
    const marge = Math.max(0.5, 0.06 * Math.max(...bloc.map((s) => s.taille)));
    const [u0, u1, v0, v1] = [Math.min(...us) - marge, Math.max(...us) + marge, Math.min(...vs) - marge * 0.6, Math.max(...vs) + marge * 0.6];
    const coin = (a: number, b: number): Point => [a * u[0] + b * v[0], a * u[1] + b * v[1]];
    sortie.push([coin(u0, v0), coin(u1, v0), coin(u1, v1), coin(u0, v1)]);
    bloc = [];
  };
  for (const i of passage) {
    const s = signes[i];
    if (!s) continue;
    const p = bloc[bloc.length - 1];
    if (p) {
      const d = vecteur(p.debut, s.debut);
      const taille = Math.max(p.taille, s.taille);
      const travers = Math.abs(d[0] * p.sens[1] - d[1] * p.sens[0]);
      // Dans les deux sens : l'arabe avance vers la gauche.
      const vide = Math.max(scalaire(vecteur(p.fin, s.debut), p.sens), -scalaire(vecteur(p.debut, s.fin), p.sens));
      if (scalaire(p.sens, s.sens) < 0.98 || travers > 0.35 * taille || vide > 5 * taille) finir();
    }
    bloc.push(s);
  }
  finir();
  return sortie;
}

/* ------------------------------ un mot à soi ------------------------------ */

const plier = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Les passages d'une vue où figure un mot ou une phrase écrits par la
 * personne : sans égard aux accents, à la casse, aux espaces ni aux coupures
 * de ligne ; mots entiers seulement (« Li » ne cache pas « livre »).
 */
export function chercherPassages(vue: Vue, cherche: string): { debut: number; fin: number }[] {
  const aiguille = plier(cherche).replace(/[\s\u2010-\u2015-]/g, "");
  if (!aiguille) return [];
  let foin = "";
  const places: number[] = [];
  for (let i = 0; i < vue.texte.length; i++) {
    const c = plier(vue.texte[i]!);
    if (/^[\s\u2010-\u2015-]*$/.test(c)) continue;
    foin += c;
    for (let k = 0; k < c.length; k++) places.push(i);
  }
  const lettre = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  const sortie: { debut: number; fin: number }[] = [];
  for (let i = foin.indexOf(aiguille); i >= 0; i = foin.indexOf(aiguille, i + 1)) {
    const debut = places[i]!;
    const fin = places[i + aiguille.length - 1]! + 1;
    if (lettre(aiguille[0]) && lettre(vue.texte[debut - 1])) continue;
    if (lettre(aiguille[aiguille.length - 1]) && lettre(vue.texte[fin])) continue;
    sortie.push({ debut, fin });
  }
  return sortie;
}
