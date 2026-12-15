/**
 * Commandes rapides de l'assistant de bureau (15/12/2026, demande de Medhi,
 * idée vue dans Opensky, MIT : des ordres courts exécutés tout de suite, sans
 * passer par le modèle). Rien de son code n'est repris.
 *
 * Module pur, sans import : `scripts/essai-gaspard.mjs` l'exécute tel quel.
 * Il ne fait que reconnaître ; l'exécution est dans `pages/VueAssistant.tsx`,
 * et ce qui touche l'ordinateur passe par le contrôle de l'écran de
 * l'instance (`/helix/computer/action`), avec son mode et ses accords :
 * rien de plus permis qu'à Cowork.
 *
 * Règles :
 *  - la phrase **entière** doit être la commande (« descends », « ouvre
 *    Mail ») : une demande plus longue (« ouvre le contrat et résume-le »)
 *    part au modèle, comme avant ;
 *  - « ouvre X » n'est une commande que si X est un nom d'application court
 *    (trois mots au plus), sans article ni possessif : « ouvre le dossier »,
 *    « open my report » vont au modèle ;
 *  - en français et en anglais seulement pour l'instant ; ailleurs, rien ne
 *    change (la demande part au modèle).
 */

export type CommandeRapide =
  | { type: "defiler"; direction: "haut" | "bas" }
  | { type: "ouvrir_app"; nom: string }
  | { type: "ouvrir_helix" }
  | { type: "nouveau_chat" }
  | { type: "reduire" };

/** Minuscules, sans accent, apostrophes et tirets en espaces, ponctuation retirée. */
export function normaliserPhrase(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’'\-]/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Formules de politesse retirées au début et à la fin : « peux-tu descendre stp » → « descendre ». */
const AVANT = [
  "est ce que tu peux",
  "est ce que tu pourrais",
  "tu peux",
  "tu pourrais",
  "peux tu",
  "pourrais tu",
  "please",
  "can you",
  "could you",
  "merci de",
  "s il te plait",
  "s il vous plait",
  "stp",
  "svp",
];
const APRES = ["s il te plait", "s il vous plait", "stp", "svp", "please", "merci", "thanks", "thank you"];

function sansPolitesse(phrase: string): string {
  let p = phrase;
  for (let encore = true; encore; ) {
    encore = false;
    for (const f of AVANT) {
      if (p === f || p.startsWith(f + " ")) {
        p = p.slice(f.length).trim();
        encore = true;
      }
    }
    for (const f of APRES) {
      if (p === f || p.endsWith(" " + f)) {
        p = p.slice(0, p.length - f.length).trim();
        encore = true;
      }
    }
  }
  return p;
}

const BAS = new Set([
  "descends",
  "descend",
  "descendre",
  "defile",
  "defiler",
  "fais defiler",
  "defile vers le bas",
  "defiler vers le bas",
  "fais defiler vers le bas",
  "va en bas",
  "vers le bas",
  "plus bas",
  "scroll",
  "scroll down",
  "go down",
  "page down",
]);
const HAUT = new Set([
  "monte",
  "monter",
  "remonte",
  "remonter",
  "defile vers le haut",
  "defiler vers le haut",
  "fais defiler vers le haut",
  "va en haut",
  "vers le haut",
  "plus haut",
  "scroll up",
  "go up",
  "page up",
]);
const NOUVEAU = new Set(["nouveau chat", "nouvelle conversation", "nouvelle discussion", "new chat", "new conversation"]);
const REDUIRE = new Set(["reduis toi", "cache toi", "minimise toi", "reduire", "minimize", "hide"]);

const VERBES_OUVRIR = ["ouvre", "ouvrir", "lance", "lancer", "demarre", "open", "launch", "start"];
/** Un premier mot qui annonce une chose, pas une application : « ouvre le contrat ». */
const DETERMINANTS = new Set([
  "le", "la", "les", "l", "un", "une", "des", "du", "de", "d", "mon", "ma", "mes", "ton", "ta", "tes", "son", "sa", "ses",
  "notre", "nos", "votre", "vos", "leur", "leurs", "ce", "cet", "cette", "ces", "moi", "nous",
  "the", "a", "an", "my", "your", "our", "his", "her", "their", "this", "that", "these", "those", "me", "up",
]);

/**
 * La commande dite ou écrite, ou `null` : la demande part alors au modèle.
 * `nomProduit` : le nom de l'application (« ouvre Helix » la montre).
 */
export function reconnaitreCommande(texte: string, nomProduit = ""): CommandeRapide | null {
  if (typeof texte !== "string" || texte.length > 80) return null;
  const p = sansPolitesse(normaliserPhrase(texte));
  if (!p) return null;
  if (BAS.has(p)) return { type: "defiler", direction: "bas" };
  if (HAUT.has(p)) return { type: "defiler", direction: "haut" };
  if (NOUVEAU.has(p)) return { type: "nouveau_chat" };
  if (REDUIRE.has(p)) return { type: "reduire" };

  const verbe = VERBES_OUVRIR.find((v) => p.startsWith(v + " "));
  if (!verbe) return null;
  const cible = p.slice(verbe.length).trim().split(" ");
  if (cible.length === 0 || cible.length > 3 || DETERMINANTS.has(cible[0])) return null;
  if (nomProduit && cible.join(" ") === normaliserPhrase(nomProduit)) return { type: "ouvrir_helix" };
  // Le nom tel qu'il a été écrit ou transcrit (« Mail », « Google Chrome »), ponctuation de fin retirée.
  const mots = texte.trim().split(/\s+/u);
  const iVerbe = mots.findIndex((m) => normaliserPhrase(m) === verbe);
  const brut =
    iVerbe < 0
      ? ""
      : mots
          .slice(iVerbe + 1, iVerbe + 1 + cible.length)
          .join(" ")
          .replace(/[.!?…,;:]+$/u, "");
  // Ni guillemet, ni barre oblique, ni caractère de contrôle : un nom d'application, rien d'autre.
  // eslint-disable-next-line no-control-regex
  if (!brut || brut.length > 40 || /["'`\\/$;|&<>\u0000-\u001f]/u.test(brut)) return null;
  return { type: "ouvrir_app", nom: brut };
}
