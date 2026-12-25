import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { LangueBanc, Question } from "./bancQuestions.ts";
import { langue, t, tf, type Langue } from "./langue.ts";

/**
 * Les jeux publics du banc d'essai (25/12/2026), pour situer un modèle face
 * aux chiffres que publient les éditeurs :
 *
 *  - GSM8K (OpenAI, licence MIT) : 1 319 problèmes de calcul en anglais.
 *    https://github.com/openai/grade-school-math
 *  - MMLU (Hendrycks et al., MIT), questions à choix multiple de 57 matières :
 *    en anglais dans le fichier de `openai/simple-evals` (MIT), et traduit par
 *    des professionnels dans MMMLU (OpenAI, MIT) pour le français, l'espagnol,
 *    l'allemand, l'arabe, le japonais, le chinois et le hindi. Il n'existe pas en
 *    russe : l'anglais sert alors, et l'écran dit la langue.
 *
 * Téléchargés à la première utilisation, une fois : révision figée, taille et
 * empreinte vérifiées à l'arrivée et à chaque lecture (relevées le 25/12/2026).
 * Le fichier anglais de MMLU n'a pas de révision dans son adresse : s'il
 * change un jour, l'empreinte le refuse.
 *
 * Ces jeux sont connus : un modèle a pu les voir à l'entraînement, et un
 * échantillon n'est pas le jeu entier. L'écran dit les deux.
 */

export type Jeu = "gsm8k" | "mmlu";
export const TAILLES_JEU = [50, 100, 200] as const;

interface Fichier {
  url: string;
  octets: number;
  sha256: string;
}
const GSM8K: Fichier = {
  url: "https://raw.githubusercontent.com/openai/grade-school-math/3101c7d5072418e28b9008a6636bde82a006892c/grade_school_math/data/test.jsonl",
  octets: 749_738,
  sha256: "3730d312f6e3440559ace48831e51066acaca737f6eabec99bccb9e4b3c39d14",
};
const mmmlu = (code: string, octets: number, sha256: string): Fichier => ({
  url: `https://huggingface.co/datasets/openai/MMMLU/resolve/325a01dc3e173cac1578df94120499aaca2e2504/test/mmlu_${code}.csv`,
  octets,
  sha256,
});
const MMLU: Partial<Record<Langue, Fichier>> & { en: Fichier } = {
  en: { url: "https://openaipublic.blob.core.windows.net/simple-evals/mmlu.csv", octets: 6_667_575, sha256: "15b6785d49e0012602e089558a7a0dfb916baf97e9295aa25b48062f13c6afbb" },
  fr: mmmlu("FR-FR", 8_110_686, "9e306e122e61513f2f0cdfae7eaceaaebac86e5bfa1ddbe63ec4e8562729ca50"),
  es: mmmlu("ES-LA", 7_638_282, "7026c2120f3a4b68641f725818e47f35529f61c094f280c52fa019fadb060071"),
  de: mmmlu("DE-DE", 7_813_137, "819cb422a3bcae4fabc302d3a938f1fd17be368770c8cb1d6cd299784a0f80c1"),
  ar: mmmlu("AR-XY", 9_829_263, "3c60bb57926cc33dc58d57f70884c8199142944b971659753edfab54b90e51d4"),
  ja: mmmlu("JA-JP", 8_019_567, "b2daf62034489b88411af91ad955e8ec513bd7d3129c9eb0319036160bd18032"),
  zh: mmmlu("ZH-CN", 5_582_888, "cb4354776463e0414597a4685588d72eb5cb6a1d79caf3efa0c9e0c2764786f1"),
  hi: mmmlu("HI-IN", 16_190_141, "2901b1633e80d66c47ea3fc5d38fcb5c545d00d741b7c7d7705a559227143109"),
};
/** La langue de MMLU pour cet écran : la sienne si elle existe, sinon l'anglais. */
export const langueMmlu = (l: Langue = langue()): Langue => (MMLU[l] ? l : "en");

export class JeuIndisponible extends Error {}

const dossier = () => join(process.env.HELIX_DATA_DIR ?? join(homedir(), ".helix", "data"), "jeux-banc");
const bon = (b: Buffer, f: Fichier) => b.length === f.octets && createHash("sha256").update(b).digest("hex") === f.sha256;

async function telecharger(f: Fichier, nom: string, signal?: AbortSignal): Promise<Buffer> {
  const chemin = join(dossier(), nom);
  if (existsSync(chemin)) {
    const garde = await readFile(chemin);
    if (bon(garde, f)) return garde;
  }
  let recu: Buffer;
  try {
    const delai = AbortSignal.timeout(180_000);
    const r = await fetch(process.env.HELIX_BANC_JEUX_URL ? `${process.env.HELIX_BANC_JEUX_URL}/${nom}` : f.url, { signal: signal ? AbortSignal.any([delai, signal]) : delai });
    if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
    const morceaux: Buffer[] = [];
    let total = 0;
    for await (const m of r.body as unknown as AsyncIterable<Uint8Array>) {
      total += m.length;
      if (total > f.octets) throw new Error("plus gros que prévu");
      morceaux.push(Buffer.from(m));
    }
    recu = Buffer.concat(morceaux);
  } catch (e) {
    signal?.throwIfAborted();
    console.error(`[banc] ${nom} :`, e instanceof Error ? e.message : e);
    throw new JeuIndisponible(tf("Le jeu de questions {0} n'a pas pu être téléchargé. Vérifiez l'accès à internet de l'ordinateur, puis réessayez.", nom.startsWith("gsm8k") ? "GSM8K" : "MMLU"));
  }
  if (!bon(recu, f)) throw new JeuIndisponible(t("Le jeu de questions reçu ne correspond pas à celui attendu : il n'a pas été gardé."));
  await mkdir(dossier(), { recursive: true, mode: 0o700 });
  // À côté, puis renommé : un arrêt au milieu ne laisse pas un fichier tronqué.
  const partiel = `${chemin}.${randomBytes(4).toString("hex")}.partiel`;
  try {
    await writeFile(partiel, recu, { mode: 0o600 });
    await rename(partiel, chemin);
  } catch (e) {
    console.error("[banc] jeu non gardé :", e instanceof Error ? e.message : e);
    await rm(partiel, { force: true }).catch(() => undefined);
  }
  return recu;
}

/** CSV avec guillemets et retours à la ligne dans les champs (RFC 4180). */
export function lireCsv(texte: string, separateur = ","): string[][] {
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let champ = "";
  let cite = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i]!;
    if (cite) {
      if (c !== '"') champ += c;
      else if (texte[i + 1] === '"') {
        champ += '"';
        i++;
      } else cite = false;
    } else if (c === '"' && champ === "") cite = true;
    else if (c === separateur) {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n") {
      ligne.push(champ.replace(/\r$/, ""));
      lignes.push(ligne);
      ligne = [];
      champ = "";
    } else champ += c;
  }
  if (champ || ligne.length > 0) lignes.push([...ligne, champ.replace(/\r$/, "")]);
  return lignes;
}

/**
 * Toujours le même tirage, réparti dans tout le jeu : les 50 premières des 200
 * sont celles du banc à 50, et deux modèles ont exactement les mêmes questions.
 */
export function tirer(total: number, n: number): number[] {
  const indices = Array.from({ length: total }, (_, i) => i);
  let graine = 20261225;
  for (let i = total - 1; i > 0; i--) {
    graine = (Math.imul(graine, 1103515245) + 12345) & 0x7fffffff;
    const j = graine % (i + 1);
    [indices[i], indices[j]] = [indices[j]!, indices[i]!];
  }
  return indices.slice(0, n);
}

const CONSIGNE_CHOIX: Record<LangueBanc, string> = {
  fr: "Réponds par la lettre de la bonne réponse, seule.",
  en: "Reply with the letter of the right answer only.",
};

export async function questionsJeu(jeu: Jeu, n: number, ecran: Langue, signal?: AbortSignal): Promise<Question[]> {
  if (jeu === "gsm8k") {
    const lignes = (await telecharger(GSM8K, "gsm8k.jsonl", signal)).toString("utf8").split("\n").filter(Boolean);
    return tirer(lignes.length, n).map((i) => {
      const { question, answer } = JSON.parse(lignes[i]!) as { question: string; answer: string };
      return {
        id: `gsm8k-${i}`,
        texte: `${question}\n\nReason step by step, briefly, then end with a line "Answer:" followed by the number alone.`,
        critere: { type: "nombre", valeur: Number(answer.split("####")[1]!.replace(/[,\s]/g, "")) },
        max: 900,
      };
    });
  }
  const l = langueMmlu(ecran);
  const lignes = lireCsv((await telecharger(MMLU[l]!, `mmlu-${l}.csv`, signal)).toString("utf8")).slice(1).filter((x) => x.length === 8 && /^[A-D]$/.test(x[6]!));
  return tirer(lignes.length, n).map((i) => {
    const [, question, a, b, c, d, lettre] = lignes[i]!;
    return {
      id: `mmlu-${l}-${i}`,
      texte: `${question}\n\nA. ${a}\nB. ${b}\nC. ${c}\nD. ${d}\n\n${CONSIGNE_CHOIX[l === "fr" ? "fr" : "en"]}`,
      critere: { type: "choix", lettre: lettre! },
      max: 64,
    };
  });
}
