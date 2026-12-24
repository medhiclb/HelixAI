/** Un tableau d'une réponse, tel que l'écran l'a découpé (TexteRiche.tsx), en texte pour un tableur (24/12/2026). */
export interface Tableau {
  entete: string[];
  rangees: string[][];
}

/** Une cellule sans sa mise en forme Markdown : « **120** » se colle « 120 ». */
export function texteNu(cellule: string): string {
  return cellule
    .replace(/`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\s][^*\n]*)\*/g, (_, a, b, c, d) => a ?? b ?? c ?? d ?? "")
    .replace(/[\t\r\n]+/g, " ")
    .trim();
}

/** « -5 », « +12,5 % » : un signe devant un nombre n'est pas une formule. */
const NOMBRE_SIGNE = /^[+-]\s?\d[\d.,' \u00a0\u202f]*%?$/;

/** Excel, Numbers et LibreOffice calculent ce qui commence ainsi : du texte de modèle ne doit jamais y devenir une formule. */
export const commenceCommeFormule = (texte: string): boolean => /^[=+\-@]/.test(texte) && !NOMBRE_SIGNE.test(texte);

/**
 * Le tableau en lignes séparées par des tabulations : collé dans un tableur, il
 * retrouve ses cellules. L'apostrophe devant « =… » est le signe des tableurs
 * pour « ceci est du texte ».
 */
export function enTabulations({ entete, rangees }: Tableau): string {
  return [entete, ...rangees]
    .map((r) => r.map((c) => texteNu(c)).map((c) => (commenceCommeFormule(c) ? `'${c}` : c)).join("\t"))
    .join("\n");
}
