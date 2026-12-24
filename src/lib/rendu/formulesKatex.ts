import katex from "katex";

/**
 * Une formule dessinée par KaTeX (MIT), chargé à la première formule
 * (24/12/2026).
 *
 * Aucun HTML n'est interprété ici non plus : `katex.render` lit la formule et
 * crée lui-même ses éléments un à un (`createElement`, `createElementNS`), le
 * texte du modèle n'y entre que comme nœud texte. Les commandes qui poseraient
 * un lien, une image ou un attribut (`\href`, `\includegraphics`,
 * `\htmlData`…) font renoncer à la formule (`refuser`) : `trust: false` les
 * écartait aussi, mais en ne laissant à l'écran que leur nom. `maxExpand` arrête une macro qui se
 * recopie sans fin, `maxSize` une taille démesurée ; l'élément qui reçoit la
 * formule la contient (`contain: paint`, Formule.tsx).
 *
 * Sortie en MathML, que le navigateur dessine : les polices de KaTeX sont sous
 * SIL OFL, hors des licences admises par le projet, et n'ont pas à être
 * livrées. L'impression et les lecteurs d'écran y gagnent aussi.
 */
const refuser = (): never => {
  throw new Error("commande refusée");
};

export function dessinerFormule(element: HTMLElement, tex: string, affiche: boolean): boolean {
  try {
    katex.render(tex, element, {
      output: "mathml",
      displayMode: affiche,
      trust: refuser,
      strict: "ignore",
      throwOnError: true,
      errorColor: "currentColor",
      maxExpand: 300,
      maxSize: 10,
      macros: {},
    });
  } catch {
    // Formule inachevée ou inconnue de KaTeX : son texte s'affiche (Formule.tsx).
    return false;
  }
  /*
   * La flèche d'un vecteur est un signe qui se combine à la lettre d'avant ;
   * seule dans son élément, Chrome la posait à côté. La flèche ordinaire se
   * centre au-dessus, et s'étire.
   */
  element.querySelectorAll("mover > mo").forEach((mo) => {
    if (mo.textContent === "\u20d7") mo.textContent = "\u2192";
  });
  element.querySelectorAll("[mathvariant]").forEach(varianteEnUnicode);
  return true;
}

/** Début de l'alphabet de chaque style dans le bloc Unicode des lettres mathématiques : A, a, 0. */
const ALPHABETS: Record<string, [number, number, number?]> = {
  bold: [0x1d400, 0x1d41a, 0x1d7ce],
  italic: [0x1d434, 0x1d44e],
  "bold-italic": [0x1d468, 0x1d482],
  script: [0x1d49c, 0x1d4b6],
  "bold-script": [0x1d4d0, 0x1d4ea],
  fraktur: [0x1d504, 0x1d51e],
  "double-struck": [0x1d538, 0x1d552, 0x1d7d8],
  "bold-fraktur": [0x1d56c, 0x1d586],
  "sans-serif": [0x1d5a0, 0x1d5ba, 0x1d7e2],
  "bold-sans-serif": [0x1d5d4, 0x1d5ee, 0x1d7ec],
  "sans-serif-italic": [0x1d608, 0x1d622],
  monospace: [0x1d670, 0x1d68a, 0x1d7f6],
};
/** Les lettres qu'Unicode avait déjà ailleurs, et dont la place reste vide dans ce bloc. */
const AILLEURS: Record<string, string> = {
  "italic:h": "ℎ",
  "script:B": "ℬ", "script:E": "ℰ", "script:F": "ℱ", "script:H": "ℋ", "script:I": "ℐ", "script:L": "ℒ", "script:M": "ℳ", "script:R": "ℛ", "script:e": "ℯ", "script:g": "ℊ", "script:o": "ℴ",
  "fraktur:C": "ℭ", "fraktur:H": "ℌ", "fraktur:I": "ℑ", "fraktur:R": "ℜ", "fraktur:Z": "ℨ",
  "double-struck:C": "ℂ", "double-struck:H": "ℍ", "double-struck:N": "ℕ", "double-struck:P": "ℙ", "double-struck:Q": "ℚ", "double-struck:R": "ℝ", "double-struck:Z": "ℤ",
};

/**
 * Chrome ne lit pas `mathvariant="double-struck"` : ℝ s'affichait « R », un
 * vecteur gras restait maigre. La lettre est donc remplacée par celle
 * qu'Unicode prévoit pour ce style ; `normal` reste, il est lu.
 */
function varianteEnUnicode(element: Element): void {
  const style = element.getAttribute("mathvariant") ?? "";
  const alphabet = ALPHABETS[style];
  if (!alphabet || element.childElementCount > 0) return;
  let change = false;
  const texte = Array.from(element.textContent ?? "", (c) => {
    const [debut, base] = /[A-Z]/.test(c) ? [alphabet[0], 65] : /[a-z]/.test(c) ? [alphabet[1], 97] : /[0-9]/.test(c) ? [alphabet[2], 48] : [undefined, 0];
    if (debut === undefined) return c;
    change = true;
    return AILLEURS[`${style}:${c}`] ?? String.fromCodePoint(debut + c.charCodeAt(0) - base);
  }).join("");
  if (change) {
    element.textContent = texte;
    element.setAttribute("mathvariant", "normal");
  } else if (style.startsWith("bold")) {
    // Une lettre grecque grasse, par exemple : la graisse seule.
    (element as HTMLElement).style.fontWeight = "bold";
  }
}
