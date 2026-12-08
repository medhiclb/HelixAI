/**
 * Texte d'une réponse du Chat, préparé pour être lu à voix haute (mode voix, 08/12/2026).
 *
 * Module pur, sans import : `scripts/essai-voix-chat.mjs` l'exécute tel quel
 * dans Node. Les mentions dites à la place d'un bloc de code, d'un tableau ou
 * d'un lien arrivent traduites par l'appelant.
 *
 * Deux règles le tiennent :
 *  - une voix ne lit ni `**`, ni `#`, ni une adresse web, ni vingt lignes de
 *    code : elle dit qu'il y en a, et l'écran les montre ;
 *  - une réponse s'écrit au fil de l'eau : pendant l'écriture, seules les
 *    phrases terminées partent à la voix (la dernière peut encore changer),
 *    pour commencer à lire sans attendre la fin.
 */

export interface MentionsParole {
  /** Dit à la place d'un bloc de code. */
  code: string;
  /** Dit à la place d'un tableau. */
  tableau: string;
  /** Dit à la place d'une adresse web écrite en toutes lettres. */
  lien: string;
  /** Dit à la place d'une image sans texte de remplacement. */
  image: string;
}

/** Ligne de tableau Markdown : commence par une barre verticale. */
const LIGNE_TABLEAU = /^\s*\|.*\|?\s*$/;

/**
 * Markdown d'une réponse vers du texte à prononcer. `enCours` : la réponse
 * s'écrit encore ; un bloc de code ouvert et non fermé est alors laissé de
 * côté (sa mention viendra quand il sera fermé) au lieu d'être lu ligne à ligne.
 */
export function texteAPrononcer(markdown: string, mentions: MentionsParole, enCours = false): string {
  let texte = markdown.replace(/\r\n?/g, "\n");

  // Raisonnement écrit dans la réponse par certains modèles : jamais lu.
  texte = texte.replace(/<think>[\s\S]*?<\/think>/gi, "\n");
  texte = texte.replace(/<think>[\s\S]*$/i, "\n");

  // Blocs de code fermés, puis celui qui reste ouvert.
  texte = texte.replace(/(^|\n)[ \t]*(```|~~~)[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g, `$1\n${mentions.code}\n`);
  texte = texte.replace(/(^|\n)[ \t]*(```|~~~)[\s\S]*$/, enCours ? "$1" : `$1\n${mentions.code}\n`);

  // Tableaux : une mention par tableau, quelle que soit sa taille.
  const lignes: string[] = [];
  let dansTableau = false;
  for (const ligne of texte.split("\n")) {
    if (LIGNE_TABLEAU.test(ligne)) {
      if (!dansTableau) lignes.push(mentions.tableau);
      dansTableau = true;
      continue;
    }
    dansTableau = false;
    lignes.push(ligne);
  }
  texte = lignes.join("\n");

  // Formules en bloc : le mot qui les remplace serait faux, on les tait.
  texte = texte.replace(/\$\$[\s\S]*?\$\$/g, "\n");

  // Images, puis liens par leur texte, puis adresses écrites en toutes lettres.
  texte = texte.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => (alt.trim() ? alt : mentions.image));
  texte = texte.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  texte = texte.replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1");
  texte = texte.replace(/^\s*\[[^\]]+\]:\s*\S+.*$/gm, "");
  texte = texte.replace(/<(https?:\/\/|mailto:)[^>\s]+>/gi, mentions.lien);
  texte = texte.replace(/\b(https?:\/\/|www\.)[^\s<>()]+[^\s<>().,;:!?'"»”]/gi, mentions.lien);

  // Balises HTML laissées par le modèle.
  texte = texte.replace(/<br\s*\/?>/gi, "\n").replace(/<\/?[a-z][^>]*>/gi, "");

  // Structure de ligne : titres, citations, listes, séparateurs.
  texte = texte.replace(/^[ \t]*#{1,6}[ \t]+(.*?)[ \t#]*$/gm, "$1");
  texte = texte.replace(/^[ \t]*(>[ \t]?)+/gm, "");
  texte = texte.replace(/^[ \t]*([-*_])([ \t]*\1){2,}[ \t]*$/gm, "");
  texte = texte.replace(/^[ \t]*[-*+•][ \t]+(\[[ xX]\][ \t]+)?/gm, "");
  texte = texte.replace(/^[ \t]*\d{1,3}[.)][ \t]+/gm, "");

  // Code en ligne : son contenu, sans les accents graves.
  texte = texte.replace(/`+([^`\n]+?)`+/g, "$1");

  // Emphase. Le soulignement n'est retiré qu'en bord de mot (snake_case intact).
  texte = texte.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2");
  texte = texte.replace(/~~(?=\S)([\s\S]*?\S)~~/g, "$1");
  texte = texte.replace(/(^|[^\p{L}\p{N}*])\*(?=\S)([^*\n]*?\S)\*(?![\p{L}\p{N}])/gu, "$1$2");
  texte = texte.replace(/(^|[^\p{L}\p{N}_])_(?=\S)([^_\n]*?\S)_(?![\p{L}\p{N}])/gu, "$1$2");
  // Restes d'une emphase pas encore fermée (réponse en cours) ou mal formée.
  texte = texte.replace(/\*\*|__|~~/g, "").replace(/`/g, "");

  // Espaces : une ligne vide sépare, les espaces multiples se fondent.
  texte = texte
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  return texte.trim();
}

/** Abréviations après lesquelles un point ne finit pas la phrase. */
const ABREVIATIONS = new Set([
  "m", "mme", "mmes", "mlle", "dr", "pr", "st", "ste", "cf", "ex", "p", "pp", "env", "vol", "chap", "fig",
  "mr", "mrs", "ms", "prof", "jr", "vs", "e.g", "i.e", "approx", "nº", "n°",
  "z.b", "bzw", "usw", "sr", "sra", "srta", "dra", "pág",
]);

/** Ponctuation qui finit une phrase sans espace après elle : chinois, japonais. */
const FIN_SANS_ESPACE = /[。！？]/;
/** Ponctuation qui finit une phrase quand un espace la suit : alphabet latin, arabe. */
const FIN_AVEC_ESPACE = /[.!?…؟۔]/;
/** Ce qui peut suivre la fin d'une phrase sans en faire partie d'une autre : guillemets, parenthèses. */
const FERMANTS = /[»"”’'）)\]」』】]/;

/** Le point en position `i` est-il celui d'une abréviation ou d'une initiale ? */
function pointAbreviation(ligne: string, i: number): boolean {
  if (ligne[i] !== ".") return false;
  const avant = /([\p{L}.°º]+)$/u.exec(ligne.slice(0, i))?.[1] ?? "";
  if (!avant) return false;
  const mot = avant.toLowerCase();
  if (ABREVIATIONS.has(mot)) return true;
  // Initiale : « J. Dupont ». Une seule lettre majuscule devant le point.
  return /^\p{Lu}$/u.test(avant);
}

/** Découpe une ligne en phrases. */
function phrasesDeLigne(ligne: string): string[] {
  const phrases: string[] = [];
  let debut = 0;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    let fin = -1;
    if (FIN_SANS_ESPACE.test(c)) {
      fin = i + 1;
    } else if (FIN_AVEC_ESPACE.test(c)) {
      let j = i + 1;
      for (;;) {
        while (j < ligne.length && (FIN_AVEC_ESPACE.test(ligne[j]) || FERMANTS.test(ligne[j]))) j++;
        // Guillemet français fermant, séparé par une espace : « Très bien. »
        const guillemet = /^[   ]+»/.exec(ligne.slice(j));
        if (!guillemet) break;
        j += guillemet[0].length;
      }
      // Un point suivi d'un chiffre ou d'une lettre collée (3.14, helix.fr) ne finit rien.
      if (j < ligne.length && !/\s/.test(ligne[j])) continue;
      if (pointAbreviation(ligne, i)) continue;
      i = j - 1;
      fin = j;
    }
    if (fin < 0) continue;
    while (fin < ligne.length && FERMANTS.test(ligne[fin])) fin++;
    phrases.push(ligne.slice(debut, fin));
    debut = fin;
    i = fin - 1;
  }
  phrases.push(ligne.slice(debut));
  return phrases;
}

/** Une phrase vaut d'être dite si elle porte une lettre ou un chiffre. */
const prononcable = (s: string) => /[\p{L}\p{N}]/u.test(s);

/**
 * Découpe un texte à prononcer en phrases. Une fin de ligne finit toujours
 * une phrase (titres, éléments de liste, mentions).
 *
 * `fini` faux : le texte s'écrit encore ; la dernière phrase est gardée en
 * réserve, sauf si une fin de ligne la clôt déjà. Les phrases rendues ne
 * changent donc plus quand la suite arrive, et l'appelant peut les compter.
 */
export function decouperPhrases(texte: string, fini = true): string[] {
  const lignes = texte.split("\n");
  const derniereOuverte = !fini && !texte.endsWith("\n");
  const phrases: string[] = [];
  lignes.forEach((ligne, n) => {
    const morceaux = phrasesDeLigne(ligne);
    if (derniereOuverte && n === lignes.length - 1) {
      // « Deux. » en fin de texte peut encore devenir « Deux.5 » ou « Deux. » suivi d'un guillemet : on attend.
      while (morceaux.length && morceaux[morceaux.length - 1] === "") morceaux.pop();
      morceaux.pop();
    }
    for (const m of morceaux) {
      const p = m.trim();
      if (p && prononcable(p)) phrases.push(p);
    }
  });
  return phrases;
}

/**
 * Regroupe des phrases en passages d'au plus `max` caractères : une voix
 * neuronale démarre un calcul par passage, une phrase par calcul serait lente.
 * Une phrase plus longue que `max` est coupée à un espace (ou net, en chinois
 * et en japonais, qui n'en ont pas).
 */
export function regrouperPhrases(phrases: string[], max = 280): string[] {
  const passages: string[] = [];
  let courant = "";
  const pousser = () => {
    if (courant) passages.push(courant);
    courant = "";
  };
  for (const phrase of phrases) {
    let reste = phrase;
    while (reste.length > max) {
      pousser();
      let coupe = reste.lastIndexOf(" ", max);
      if (coupe < max / 2) coupe = max;
      // Jamais au milieu d'un caractère écrit sur deux unités (émoji, idéogramme rare).
      if (/[\uD800-\uDBFF]/.test(reste.charAt(coupe - 1))) coupe--;
      passages.push(reste.slice(0, coupe).trim());
      reste = reste.slice(coupe).trim();
    }
    if (!reste) continue;
    const separateur = courant && !/[。！？]$/.test(courant) ? " " : "";
    if (courant && courant.length + separateur.length + reste.length > max) pousser();
    courant = courant ? courant + separateur + reste : reste;
  }
  pousser();
  return passages;
}

/**
 * Reprise de parole pendant la lecture : une voix plus forte que celle du
 * silence, tenue assez longtemps pour ne pas être un bruit (une porte, un
 * clic). Plus exigeante que `SilenceOral`, parce que l'écho de la lecture
 * elle-même arrive aussi au micro.
 */
export class RepriseParole {
  private debut: number | null = null;
  private dernier = 0;
  constructor(private seuil = 0.06, private dureeMs = 400, private trouMs = 120) {}
  observer(niveau: number, maintenant: number): boolean {
    if (niveau >= this.seuil) {
      if (this.debut === null || maintenant - this.dernier > this.trouMs) this.debut = maintenant;
      this.dernier = maintenant;
      return maintenant - this.debut >= this.dureeMs;
    }
    if (this.debut !== null && maintenant - this.dernier > this.trouMs) this.debut = null;
    return false;
  }
  remettre(): void {
    this.debut = null;
  }
}
