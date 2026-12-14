import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { detectHardware } from "./provision.ts";
import { tailleVisee } from "./backends.ts";
import type { ModelInfo } from "./types.ts";

/**
 * Deux modèles de la machine en même temps : tiennent-ils ? (14/12/2026)
 *
 * ── Pourquoi ────────────────────────────────────────────────────────────────
 *
 * Demande de Medhi : sur une machine puissante (Mac de 32, 64 ou 128 Go, PC
 * avec une grosse carte graphique, serveur), l'agent de code sur un modèle
 * local X et ses sous-agents sur un modèle local Y, ensemble. Jusqu'ici un
 * sous-agent ne prenait jamais un autre modèle de la machine, pour qu'un Mac
 * de 16 Go ne se fige pas (constaté le 30/09/2026 avec trop de travaux en
 * parallèle). La règle devient un calcul, chiffré à l'écran, refait au moment
 * de lancer le sous-agent (sousAgentsCode.ts, `placePourSousAgent`).
 *
 * ── La règle ───────────────────────────────────────────────────────────────
 *
 * Empreinte d'un modèle, en Go (Gio) :
 *     poids × 1,1  +  4,5 × (contexte / 32 768), contexte compté 32 768 au moins
 *  - les poids : la taille des fichiers que LM Studio annonce (`lms ls`,
 *    `sizeBytes`) ou celle du GGUF (llamaCpp.ts) ; 10 % de plus pour les
 *    tampons de calcul (`tientSur` compte 0,5 Go pour les 5 Go de Qwen3 8B :
 *    une estimation, pas une mesure ; les 30 % de `faireLaPlace` incluaient
 *    le cache, compté à part ici) ;
 *  - le cache de conversation : 4,5 Gio pour 32 768 jetons, mesuré pour
 *    Qwen3 4B (provision.ts, `tientSur`, 28/09/2026), et Qwen3 8B a la même
 *    forme (36 couches, 8 têtes de clés). Helix charge toujours avec 32 768
 *    jetons au moins sur 36 Go ou moins (`optionsDeChargement`) ; une taille
 *    plus grande choisie pour ce modèle (`tailleVisee`) compte en proportion.
 *    Un modèle bien plus gros a plus de couches, donc plus de cache : la part
 *    proportionnelle aux poids le couvre en partie, pas exactement.
 *  Qwen3 8B (5 Go de poids) : 9,7 Go. Seul, il tient sur un Mac de 16 Go
 *  (10 utilisables), comme le dit déjà `tientSur` ; deux tels modèles (19,3)
 *  non, sur un Mac de 32 Go (24) oui.
 *
 * Mémoire utilisable de la machine où tourne la passerelle :
 *  - Mac à puce Apple (mémoire unifiée) et machine sans carte graphique
 *    dédiée connue : le plus petit de « trois quarts de la mémoire » et
 *    « mémoire moins 6 Go ». Les 6 Go : macOS ou Windows, le navigateur, Helix
 *    lui-même (Electron, passerelle, OpenCode : 1,3 Go mesuré le 14/12/2026
 *    pour un `opencode serve`). Le quart : sur un Mac, la carte graphique ne
 *    peut prendre d'office qu'environ les trois quarts de la mémoire unifiée
 *    (ordre de grandeur publié par Apple pour Metal, pas mesuré ici). 16 Go
 *    donnent 10, 32 Go 24, 64 Go 48, 128 Go 96.
 *  - PC avec une carte graphique dédiée d'au moins 6 Go (NVIDIA par
 *    `nvidia-smi`, Radeon ou Arc par le pilote, provision.ts) : la mémoire de
 *    la carte moins 10 % (1 Go au moins) pour l'affichage et le moteur. Les
 *    deux modèles doivent y tenir entiers : un modèle qui déborde sur la
 *    mémoire vive répond lentement, et `tientSur` fait déjà ce choix pour un
 *    modèle dense. La mémoire vive n'est pas ajoutée.
 *
 * La mémoire libre du moment n'est pas lue : sur un Mac, `os.freemem()` compte
 * le cache du système comme occupé et ne dit rien d'utile. Les marges
 * ci-dessus en tiennent lieu.
 *
 * Une taille inconnue (service sans `sizeBytes`, par exemple exo) : rien ne
 * se calcule, donc refusé. Mieux vaut un « je ne sais pas » qu'une machine
 * figée.
 *
 * ── Essai ──────────────────────────────────────────────────────────────────
 *
 * `HELIX_ESSAI_MEMOIRE` (JSON `{ "totalGo": 16, "appleSilicon": true }`, ou
 * `"carteGo"`), `HELIX_ESSAI_TAILLES` (JSON `{ "<id>": octets }`) et
 * `HELIX_ESSAI_CHARGES` (chemin absolu d'un fichier JSON `["<id>", …]`, relu
 * à chaque fois : les modèles dits en mémoire) remplacent ce que disent la
 * machine et le moteur : pour `scripts/essai-sous-agents-code.mjs`, sans
 * charger aucun vrai modèle.
 */

const GIO = 1024 ** 3;
/** Cache de 32 768 jetons d'un modèle de 4 à 8 milliards (voir l'en-tête). */
const CACHE_32K_GO = 4.5;
const SURCOUT_POIDS = 1.1;
/** Marges de la mémoire unifiée ou vive. */
const PART_UTILISABLE = 0.75;
const RESERVE_SYSTEME_GO = 6;

export interface Machine {
  totalGo: number;
  appleSilicon: boolean;
  /** Mémoire d'une carte graphique dédiée, si elle est connue. */
  carteGo?: number;
}

export interface Utilisable {
  go: number;
  ou: "unifiee" | "carte" | "vive";
}

const arrondi = (n: number) => Math.round(n * 10) / 10;

function lireJson(nom: string): unknown {
  const v = process.env[nom];
  if (!v) return undefined;
  try {
    return JSON.parse(v);
  } catch {
    return undefined;
  }
}

/** La machine où tourne la passerelle (ou celle de l'essai). */
export function machine(): Machine {
  const essai = lireJson("HELIX_ESSAI_MEMOIRE") as Partial<Machine> | undefined;
  if (essai && typeof essai.totalGo === "number" && essai.totalGo > 0) {
    return { totalGo: essai.totalGo, appleSilicon: essai.appleSilicon === true, ...(typeof essai.carteGo === "number" ? { carteGo: essai.carteGo } : {}) };
  }
  const hw = detectHardware();
  return { totalGo: hw.totalMemoryGb, appleSilicon: hw.appleSilicon, ...(hw.gpuVramGb !== undefined ? { carteGo: hw.gpuVramGb } : {}) };
}

/** Pur : la mémoire que deux modèles peuvent se partager sur cette machine. */
export function memoireUtilisable(m: Machine): Utilisable {
  if (!m.appleSilicon && m.carteGo !== undefined && m.carteGo >= 6) {
    return { go: arrondi(Math.max(0, m.carteGo - Math.max(1, m.carteGo * 0.1))), ou: "carte" };
  }
  return { go: arrondi(Math.max(0, Math.min(m.totalGo * PART_UTILISABLE, m.totalGo - RESERVE_SYSTEME_GO))), ou: m.appleSilicon ? "unifiee" : "vive" };
}

/** Pur : l'empreinte d'un modèle chargé, en Go. */
export function empreinteGo(octets: number, contexte = 32_768): number {
  return (octets / GIO) * SURCOUT_POIDS + CACHE_32K_GO * Math.max(1, contexte / 32_768);
}

export interface Besoin {
  id: string;
  /** Taille des fichiers ; absente : inconnue. */
  octets?: number;
  contexte?: number;
}

export type Verdict =
  | { tient: true; demandeGo: number; disponibleGo: number; ou: Utilisable["ou"] }
  | { tient: false; raison: "memoire"; demandeGo: number; disponibleGo: number; ou: Utilisable["ou"] }
  | { tient: false; raison: "taille"; inconnu: string };

/**
 * Pur : ces modèles tiennent-ils ensemble ? Chacun compté une fois (même
 * identifiant : un seul chargement, `loadModel` n'en ouvre pas de copie).
 */
export function tiennentEnsemble(m: Machine, besoins: Besoin[]): Verdict {
  const uniques = new Map<string, Besoin>();
  for (const b of besoins) if (!uniques.has(b.id)) uniques.set(b.id, b);
  let demande = 0;
  for (const b of uniques.values()) {
    if (!b.octets || !Number.isFinite(b.octets) || b.octets <= 0) return { tient: false, raison: "taille", inconnu: b.id };
    demande += empreinteGo(b.octets, b.contexte);
  }
  const u = memoireUtilisable(m);
  const demandeGo = Math.ceil(demande * 10) / 10;
  return demandeGo <= u.go ? { tient: true, demandeGo, disponibleGo: u.go, ou: u.ou } : { tient: false, raison: "memoire", demandeGo, disponibleGo: u.go, ou: u.ou };
}

/** Un modèle de cette machine (ou de sa grappe exo) plutôt que d'un service distant. */
export const modeleLocal = (m: Pick<ModelInfo, "backendKind">): boolean => m.backendKind === "lmstudio" || m.backendKind === "llamacpp" || m.backendKind === "exo";

/** Un modèle d'embarquement : quelques dizaines de mégaoctets, jamais compté (comme `faireLaPlace`). */
const embarquement = (m: Pick<ModelInfo, "id" | "nature">) => m.nature === "embedding" || /embed/i.test(m.id);

/** Ce qu'il faut savoir d'un modèle pour le compter : sa taille (ou celle de l'essai), sa taille de conversation. */
export function besoinDe(m: Pick<ModelInfo, "id" | "sizeBytes">): Besoin {
  const essai = lireJson("HELIX_ESSAI_TAILLES") as Record<string, unknown> | undefined;
  const injecte = essai && typeof essai[m.id] === "number" ? (essai[m.id] as number) : undefined;
  let contexte = 32_768;
  try {
    contexte = tailleVisee(m.id);
  } catch {
    /* réglages illisibles : 32 768 */
  }
  return { id: m.id, octets: injecte ?? m.sizeBytes, contexte };
}

/** Les modèles de la machine en mémoire en ce moment, hors embarquement. */
export function modelesCharges(liste: ModelInfo[]): ModelInfo[] {
  const fichier = process.env.HELIX_ESSAI_CHARGES;
  if (fichier && isAbsolute(fichier)) {
    let essai: unknown = [];
    try {
      essai = JSON.parse(readFileSync(fichier, "utf8"));
    } catch {
      /* fichier absent : rien en mémoire */
    }
    const ids = Array.isArray(essai) ? essai : [];
    return liste.filter((m) => modeleLocal(m) && ids.includes(m.id));
  }
  return liste.filter((m) => modeleLocal(m) && m.loaded === true && !embarquement(m));
}
