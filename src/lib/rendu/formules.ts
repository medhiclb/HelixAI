/**
 * Reconnaître une formule dans le texte d'un modèle (24/12/2026), sans prendre
 * un prix pour une formule : « $5 and $10 » reste du texte. Ce fichier ne fait
 * que lire ; KaTeX, plus lourd, ne se charge qu'à la première formule
 * (formulesKatex.ts).
 */

/** Une formule plus longue s'affiche telle qu'elle est écrite. */
export const FORMULE_MAX = 5_000;
const LIGNES_MAX = 80;

/**
 * Les quatre écritures, dans une ligne : `\(…\)`, `\[…\]`, `$$…$$`, `$…$`.
 * Pour le dollar seul, les règles de Pandoc : collé au contenu des deux côtés,
 * et ni lettre ni chiffre à l'extérieur (« US$5 », « $PATH:$HOME », « ${a}${b} »).
 * Longueurs bornées : une ligne de dollars sans fin reste lue en un instant.
 */
export const MOTIF_FORMULE =
  /\\\((?:[^\n]{1,500}?)\\\)|\\\[(?:[^\n]{1,500}?)\\\]|(?<![\\$\w])\$\$(?!\$)[^$\n]{1,500}\$\$(?!\$)|(?<![\\$\w])\$(?![\s$])[^$\n]{0,500}(?<![\s\\])\$(?![\w${])/;

/** Le contenu est-il d'une formule, et non une phrase prise entre deux dollars ou deux crochets ? */
function estFormule(tex: string): boolean {
  if (!tex.trim()) return false;
  if (/[\\^_=<>{}]/.test(tex)) return true;
  // Accents, idéogrammes, arabe… : une phrase. Le grec et les signes mathématiques passent.
  if (/[^\x00-\x7f\u0370-\u03ff\u2190-\u22ff\u00b0\u00b1\u00b7\u00d7\u00f7]/.test(tex)) return false;
  // « 5 et 10 », « 5 per month » : un montant suivi de mots.
  if (/\d\s+[A-Za-z]{2,}/.test(tex)) return false;
  return !/[A-Za-z]{4,}/.test(tex);
}

/** Un morceau trouvé par `MOTIF_FORMULE`, sans ses signes ; `null` si c'est du texte. */
export function lireFormule(brut: string): { tex: string; affiche: boolean } | null {
  const double = brut.startsWith("$$");
  const tex = double || brut.startsWith("\\") ? brut.slice(2, -2) : brut.slice(1, -1);
  if (brut.startsWith("\\(") ? !tex.trim() : !estFormule(tex)) return null;
  return { tex, affiche: double || brut.startsWith("\\[") };
}

/**
 * Une formule seule sur ses lignes, à partir de la ligne `i` : `$$` ou `\[`
 * ouvrant la ligne, son pendant en fin de ligne. `null` tant qu'elle n'est pas
 * refermée : une réponse qui s'écrit, ou coupée, montre son texte.
 */
export function formuleEnBloc(lignes: string[], i: number): { tex: string; brut: string; fin: number } | null {
  const ouvrante = /^\s*(\$\$|\\\[)(.*)$/.exec(lignes[i] ?? "");
  if (!ouvrante) return null;
  const fermante = ouvrante[1] === "$$" ? /^(.*?)\$\$\s*([.,;:]?)\s*$/ : /^(.*?)\\\]\s*([.,;:]?)\s*$/;
  const corps: string[] = [];
  let longueur = 0;
  for (let j = i; j < lignes.length && j < i + LIGNES_MAX && longueur <= FORMULE_MAX; j++) {
    const ligne = j === i ? (ouvrante[2] ?? "") : (lignes[j] ?? "");
    if (/^\s*```/.test(ligne)) return null;
    const fin = fermante.exec(ligne);
    // « $$a$$ et $$b$$ » : deux formules dans une phrase, lues par le motif en ligne.
    if (!fin && ligne.includes(ouvrante[1] === "$$" ? "$$" : "\\]")) return null;
    corps.push(fin ? `${fin[1]}${fin[2]}` : ligne);
    if (fin) {
      const tex = corps.join("\n").trim();
      return tex.length <= FORMULE_MAX && !tex.includes("$$") && estFormule(tex) ? { tex, brut: lignes.slice(i, j + 1).join("\n"), fin: j } : null;
    }
    longueur += ligne.length;
  }
  return null;
}
