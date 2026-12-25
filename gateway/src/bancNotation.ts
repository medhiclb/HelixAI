import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from "quickjs-emscripten-core";
import varianteQuickJS from "@jitl/quickjs-singlefile-cjs-release-sync";
import { t, tf } from "./langue.ts";

/**
 * La correction du banc d'essai (25/12/2026) : une réponse, un critère, juste
 * ou faux. Rien n'est laissé à l'appréciation, sauf le critère « juge », que
 * banc.ts confie à un modèle choisi par la personne et que l'écran signale.
 *
 * ── Le code écrit par le modèle est exécuté ─────────────────────────────────
 *
 * C'est la seule façon de savoir s'il marche, et ce code n'est relu par
 * personne. Il tourne dans QuickJS compilé en WebAssembly (MIT) : une machine
 * à part, sans fichiers, sans réseau, sans minuterie ni accès à Node, à qui l'on
 * ne donne rien d'autre que la fonction à essayer. `node:vm` n'est pas une
 * cage (sa documentation le dit) et `sandbox-exec` n'existe que sur Mac
 * (essaisCode.ts). Mémoire, pile et durée sont bornées ; un moteur neuf sert
 * pour chaque réponse.
 */

export type ValeurAttendue = string | number | boolean | null | ValeurAttendue[] | { [cle: string]: ValeurAttendue };
type Regle =
  | { r: "motsMax" | "motsMin" | "motsExact" | "lignes" | "puces"; n: number }
  | { r: "sans" | "commence" | "finit"; texte: string }
  | { r: "majuscules" };

export type Critere =
  | { type: "nombre"; valeur: number }
  /** Le résultat annoncé en fin de réponse (« Réponse : … »). */
  | { type: "reponse"; valeurs: string[] }
  /** Toute la réponse, à la casse, aux accents et à la ponctuation finale près. */
  | { type: "exact"; valeurs: string[] }
  | { type: "choix"; lettre: string }
  /** Au moins un terme de chaque groupe de `tous`, et aucun de `aucun`. */
  | { type: "contient"; tous: string[][]; aucun?: string[] }
  | { type: "json"; attendu: ValeurAttendue }
  | { type: "forme"; regles: Regle[] }
  | { type: "code"; fonction: string; cas: [unknown[], unknown][]; intact?: boolean }
  | { type: "outils"; appels: { nom: string; args: Record<string, unknown> }[]; contient?: string[][] }
  /** Noté par un modèle, d'après la réponse attendue. */
  | { type: "juge"; attendu: string };

export interface Reponse {
  texte: string;
  appels: { name: string; args: string }[];
}

/* ------------------------------------ textes --------------------------------------- */

const normaliser = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[*_#«»"“”]/g, " ")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
/** Sans la ponctuation des bords : « Oui. » vaut « oui ». */
const nu = (s: string) => normaliser(s).replace(/^[^\p{L}\p{N}+-]+|[^\p{L}\p{N}%€$]+$/gu, "");
const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Le terme, au début d'un mot : « report » trouve « reportée », pas « export ». */
const trouve = (texte: string, terme: string) => new RegExp(`(?<![\\p{L}\\p{N}])${echapper(normaliser(terme))}`, "u").test(normaliser(texte));

/**
 * Ce qui suit la dernière annonce « Réponse : » (ou « Answer: »), sinon rien.
 * Le résultat est parfois à la ligne, ou dans un `\boxed{}` appris des jeux de
 * mathématiques.
 */
export function annonce(texte: string): string | null {
  const m = [...texte.matchAll(/(?:r[ée]ponse|answer)(?:\s+finale|\s+is)?[\s*_]*[:：][\s*_]*([^\n]+)/giu)].at(-1);
  const boite = [...texte.matchAll(/\\boxed\{([^{}]+)\}/g)].at(-1);
  return (m?.[1] ?? boite?.[1])?.replace(/\\boxed\{([^{}]+)\}/g, "$1").trim() || null;
}

const NOMBRE = /-?\d{1,3}(?:[ \u00a0\u202f'’]\d{3})+(?:[.,]\d+)?(?!\d)|-?\d+(?:[.,]\d+)*/g;
/** « 1,284 » est mille deux cents en anglais, un et quelque en français : les deux lectures sont rendues. */
export function lireNombre(ecrit: string): number[] {
  const s = ecrit.replace(/[ \u00a0\u202f'’]/g, "");
  const separateurs = s.match(/[.,]/g) ?? [];
  if (separateurs.length === 0) return [Number(s)];
  const dernier = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  const decimal = Number(`${s.slice(0, dernier).replace(/[.,]/g, "")}.${s.slice(dernier + 1)}`);
  const milliers = Number(s.replace(/[.,]/g, ""));
  const groupes = /^-?[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(s);
  if (separateurs.length > 1 && new Set(separateurs).size === 1) return groupes ? [milliers] : [];
  return groupes ? [milliers, decimal] : [decimal];
}

function nombreJuste(texte: string, valeur: number): boolean {
  const fin = annonce(texte);
  // Annoncé : le premier nombre de l'annonce (« 500 € (10 % de 5 000 €) »). Sinon le dernier de la réponse.
  const trouves = (fin ?? texte).replace(/(\d)[\s]*\\[,;]\s*(\d)/g, "$1$2").match(NOMBRE) ?? [];
  const retenu = fin ? trouves[0] : trouves.at(-1);
  return retenu !== undefined && lireNombre(retenu).some((n) => Math.abs(n - valeur) <= Math.max(1e-6, Math.abs(valeur) * 1e-6));
}

function lettreDe(texte: string): string | null {
  const t = (annonce(texte) ?? texte).replace(/[*_`"«»]/g, " ").trim();
  // La lettre d'abord (« B », « B. Vrai », « (B) »), sinon la dernière lettre seule de la réponse.
  return (/^\(?\s*([A-D])(?![\p{L}\p{N}])/u.exec(t) ?? [...t.matchAll(/(?<![\p{L}\p{N}'’])([A-D])(?![\p{L}\p{N}'’])/gu)].at(-1))?.[1] ?? null;
}

/* ------------------------------------ forme ---------------------------------------- */

const lignesDe = (texte: string) => texte.split(/\r?\n/).filter((l) => l.trim());
function respecte(texte: string, regle: Regle): boolean {
  const propre = texte.replace(/[*_]{1,2}(?=\S)|(?<=\S)[*_]{1,2}/g, "").trim();
  const mots = propre.split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length;
  switch (regle.r) {
    case "motsMax": return mots <= regle.n;
    case "motsMin": return mots >= regle.n;
    // « L'eau » compte pour un mot ou pour deux selon qui compte : les deux sont admis.
    case "motsExact": return mots === regle.n || propre.split(/[\s'’]+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length === regle.n;
    case "lignes": return lignesDe(propre).length === regle.n;
    case "puces": return lignesDe(texte).filter((l) => /^\s*- \S/.test(l)).length === regle.n;
    case "sans": return !trouve(propre, regle.texte);
    case "commence": return nu(propre).startsWith(nu(regle.texte));
    case "finit": return nu(propre).endsWith(nu(regle.texte));
    case "majuscules": return /\p{Lu}/u.test(propre) && !/\p{Ll}/u.test(propre);
  }
}

/* ------------------------------------- JSON ---------------------------------------- */

/** L'objet JSON d'une réponse : seul, dans un bloc de code, ou au milieu d'une phrase. */
export function lireJson(texte: string): unknown {
  const candidats = [...[...texte.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1]!), texte];
  const a = texte.indexOf("{");
  if (a >= 0) candidats.push(texte.slice(a, texte.lastIndexOf("}") + 1));
  for (const c of candidats) {
    try {
      const v: unknown = JSON.parse(c.trim());
      if (v && typeof v === "object") return v;
    } catch { /* le suivant */ }
  }
  return undefined;
}

/** `recu` porte-t-il tout ce qui est attendu ? Les clés en plus et l'ordre des listes ne comptent pas. */
export function correspond(recu: unknown, attendu: unknown): boolean {
  if (attendu === null) return recu === null;
  if (typeof attendu === "string") return typeof recu === "string" && nu(recu) === nu(attendu);
  if (typeof attendu === "number") return (typeof recu === "number" && Math.abs(recu - attendu) < 1e-6) || (typeof recu === "string" && /^-?\d+(?:\.\d+)?$/.test(recu.trim()) && Number(recu) === attendu);
  if (typeof attendu === "boolean") return recu === attendu;
  if (Array.isArray(attendu)) {
    if (!Array.isArray(recu) || recu.length !== attendu.length) return false;
    const restent = [...recu];
    return attendu.every((a) => {
      const i = restent.findIndex((r) => correspond(r, a));
      if (i >= 0) restent.splice(i, 1);
      return i >= 0;
    });
  }
  const o = attendu as Record<string, unknown>;
  // Une valeur parmi plusieurs, ou qui contient un mot.
  if (Array.isArray(o.un) && Object.keys(o).length === 1) return o.un.some((a) => correspond(recu, a));
  if (typeof o.contient === "string" && Object.keys(o).length === 1) return typeof recu === "string" && trouve(recu, o.contient);
  if (!recu || typeof recu !== "object" || Array.isArray(recu)) return false;
  return Object.entries(o).every(([k, v]) => Object.hasOwn(recu, k) && correspond((recu as Record<string, unknown>)[k], v));
}

/* ------------------------------------- code ---------------------------------------- */

let moteur: Promise<QuickJSWASMModule> | null = null;
const MEMOIRE_OCTETS = 32 * 1024 * 1024;
const PILE_OCTETS = 512 * 1024;
/** Court : l'exécution occupe la passerelle. Les essais demandés prennent moins d'une milliseconde. */
const DUREE_MS = 300;

/** Le bloc de code qui porte la fonction, sinon la réponse entière. */
export function extraireCode(texte: string, fonction: string): string {
  const blocs = [...texte.matchAll(/```[\w-]*\s*\n([\s\S]*?)(?:```|$)/g)].map((m) => m[1]!);
  const code = blocs.find((b) => b.includes(fonction)) ?? blocs[0] ?? texte;
  return code.replace(/^\s*export\s+(?:default\s+)?(?=(?:async\s+)?(?:function|const|let|class)\b)/gm, "");
}

const memeJson = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-9;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [Object.entries(a), Object.entries(b)];
  return x.length === y.length && x.every(([k, v]) => Object.hasOwn(b, k) && memeJson(v, (b as Record<string, unknown>)[k]));
};

/** Exécute la fonction sur chaque cas. Rend combien passent, et la première erreur. */
export async function essayerCode(texte: string, c: Extract<Critere, { type: "code" }>): Promise<{ reussis: number; total: number; erreur?: string }> {
  const total = c.cas.length;
  const module = await (moteur ??= newQuickJSWASMModuleFromVariant(varianteQuickJS));
  const execution = module.newRuntime();
  try {
    execution.setMemoryLimit(MEMOIRE_OCTETS);
    execution.setMaxStackSize(PILE_OCTETS);
    const echeance = Date.now() + DUREE_MS;
    execution.setInterruptHandler(() => Date.now() > echeance);
    const contexte = execution.newContext();
    try {
      const evaluer = (source: string): { valeur: unknown } | { erreur: string } => {
        const r = contexte.evalCode(source);
        if (r.error) {
          const e: unknown = contexte.dump(r.error);
          r.error.dispose();
          return { erreur: (e && typeof e === "object" && "message" in e ? String(e.message) : String(e)).slice(0, 200) };
        }
        const valeur: unknown = contexte.dump(r.value);
        r.value.dispose();
        return { valeur };
      };
      const pose = evaluer(extraireCode(texte, c.fonction));
      if ("erreur" in pose) return { reussis: 0, total, erreur: pose.erreur };
      let reussis = 0;
      let erreur: string | undefined;
      for (const [args, attendu] of c.cas) {
        // Les arguments passent par du JSON : rien de l'extérieur n'entre dans la machine.
        const json = JSON.stringify(JSON.stringify(args));
        const r = evaluer(`(() => { const a = JSON.parse(${json}); const v = ${c.fonction}(...a); return JSON.stringify([v === undefined ? "__undefined__" : v, a]); })()`);
        if ("erreur" in r) {
          erreur ??= r.erreur;
          continue;
        }
        let rendu: unknown[] = [];
        try {
          rendu = JSON.parse(String(r.valeur)) as unknown[];
        } catch { /* rien d'exploitable : le cas est raté */ }
        const juste = memeJson(rendu[0], attendu);
        // Vu à l'essai (qwen3-8b, 25/12/2026) : bon résultat, mais la liste reçue triée sur place. Le dire, sinon la note paraît fausse.
        if (juste && c.intact && !memeJson(rendu[1], args)) erreur ??= t("Le résultat est juste, mais le code a modifié la liste reçue.");
        else if (juste) reussis++;
        else erreur ??= `${c.fonction}(${JSON.stringify(args).slice(1, -1)}) → ${JSON.stringify(rendu[0])}`.slice(0, 200);
      }
      return { reussis, total, ...(erreur ? { erreur } : {}) };
    } finally {
      contexte.dispose();
    }
  } catch (e) {
    // Mémoire ou pile épuisée au point de casser la machine : on en refera une.
    moteur = null;
    return { reussis: 0, total, erreur: e instanceof Error ? e.message.slice(0, 200) : "?" };
  } finally {
    try {
      execution.dispose();
    } catch {
      moteur = null;
    }
  }
}

/* ------------------------------------ outils ---------------------------------------- */

function appelsJustes(r: Reponse, c: Extract<Critere, { type: "outils" }>): boolean {
  if (r.appels.length !== c.appels.length) return false;
  const recus = r.appels.map((a) => {
    let args: unknown;
    try {
      args = JSON.parse(a.args || "{}");
    } catch {
      args = undefined;
    }
    return { nom: a.name, args };
  });
  return c.appels.every((attendu) => {
    const i = recus.findIndex((x) => x.nom === attendu.nom && correspond(x.args, attendu.args));
    if (i >= 0) recus.splice(i, 1);
    return i >= 0;
  });
}

/* ------------------------------------- note ------------------------------------------ */

const contientTout = (texte: string, groupes: string[][]) => groupes.every((g) => g.some((terme) => trouve(texte, terme)));

/** Juste ou faux ; `null` : à noter par un modèle. `detail` : ce qui a échoué, pour le code. */
export async function noter(r: Reponse, c: Critere): Promise<{ juste: boolean | null; detail?: string }> {
  const texte = r.texte.trim();
  if (c.type === "outils") return { juste: appelsJustes(r, c) && contientTout(texte, c.contient ?? []) };
  // Une réponse vide n'est jamais juste, même quand il s'agissait de ne pas dire quelque chose.
  if (!texte) return { juste: false };
  switch (c.type) {
    case "nombre": return { juste: nombreJuste(texte, c.valeur) };
    case "reponse": {
      const fin = annonce(texte) ?? lignesDe(texte).at(-1) ?? "";
      return { juste: c.valeurs.some((v) => nu(fin) === nu(v) || (nu(fin).length <= nu(v).length + 40 && trouve(fin, v))) };
    }
    case "exact": return { juste: c.valeurs.some((v) => nu(texte) === nu(v)) };
    case "choix": return { juste: lettreDe(texte) === c.lettre };
    case "contient": return { juste: contientTout(texte, c.tous) && !(c.aucun ?? []).some((x) => normaliser(texte).replace(/[\s.-]/g, "").includes(normaliser(x))) };
    case "json": return { juste: correspond(lireJson(texte), c.attendu) };
    case "forme": return { juste: c.regles.every((regle) => respecte(texte, regle)) };
    case "code": {
      const e = await essayerCode(texte, c);
      return { juste: e.reussis === e.total, ...(e.erreur ? { detail: e.erreur } : {}) };
    }
    case "juge": return { juste: null };
  }
}

function regleLisible(x: Regle): string {
  switch (x.r) {
    case "motsMax": return tf("{0} mots au plus", x.n);
    case "motsMin": return tf("{0} mots au moins", x.n);
    case "motsExact": return tf("{0} mots exactement", x.n);
    case "lignes": return tf("{0} ligne(s)", x.n);
    case "puces": return tf("{0} lignes commençant par « - »", x.n);
    case "sans": return tf("sans « {0} »", x.texte);
    case "commence": return tf("commence par « {0} »", x.texte);
    case "finit": return tf("finit par « {0} »", x.texte);
    case "majuscules": return t("tout en majuscules");
  }
}

/** Ce qui était attendu, en une ligne, pour l'écran de détail. */
export function attenduLisible(c: Critere): string {
  switch (c.type) {
    case "nombre": return String(c.valeur);
    case "reponse":
    case "exact": return c.valeurs[0] ?? "";
    case "choix": return c.lettre;
    case "contient": return [...c.tous.map((g) => g.join(" / ")), ...(c.aucun ?? []).map((x) => `≠ ${x}`)].join(" + ");
    case "json": return JSON.stringify(c.attendu);
    case "forme": return c.regles.map(regleLisible).join(", ");
    case "code": return c.cas.map(([a, v]) => `${c.fonction}(${JSON.stringify(a).slice(1, -1)}) → ${JSON.stringify(v)}`).join("\n");
    case "outils": return c.appels.length ? c.appels.map((a) => `${a.nom}(${JSON.stringify(a.args)})`).join(" + ") : "∅";
    case "juge": return c.attendu;
  }
}
