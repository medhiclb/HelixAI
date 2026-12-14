import { execFileSync } from "node:child_process";
import { closeSync, openSync, readdirSync, readSync, statSync, type Dirent } from "node:fs";
import { totalmem } from "node:os";
import { basename, dirname, join } from "node:path";

/**
 * Lire un modèle en partie depuis le disque (14/12/2026).
 *
 * Demandé par Medhi : « pouvoir faire tourner un modèle plus gros que la
 * mémoire en le lisant en partie depuis le SSD ; un choix, désactivé par
 * défaut ; utilise le meilleur ». Étude : docs/etude-moteur-ssd.md.
 *
 * ── Ce que fait llama.cpp, et pourquoi seulement les modèles à experts ─────
 *
 * Un modèle à experts (MoE) n'utilise à chaque jeton qu'une petite part de
 * ses poids : 4 experts sur 32 pour gpt-oss 20B, 8 sur 128 pour Qwen3 30B
 * A3B. llama.cpp (MIT) sait laisser les experts dans le fichier (`-cmoe`,
 * lus par mmap) et n'en garder en mémoire graphique que les plus servis
 * (`--moe-cache-mib N`, cache fusionné entre octobre et décembre 2026) ;
 * quand les experts dépassent 1,2 fois la mémoire disponible, il lit ceux qui
 * manquent en lecture directe (`F_NOCACHE` sur macOS depuis la PR 34226, le
 * 10/12/2026, construction b13267), au lieu des défauts de page du mmap.
 * Code lu à b13267 : `src/llama-moe-cache.cpp`, `common/arg.cpp`,
 * `docs/moe-cache.md`. Le calcul reste exact : aucun expert n'est sauté.
 * Un modèle dense relirait tous ses poids à chaque jeton : rien à gagner.
 *
 * ── Ce module ───────────────────────────────────────────────────────────────
 *
 * Sans rien importer de la passerelle (comme llamaCppBase.ts), pour que
 * l'essai (`scripts/essai-moteur-disque.mjs`) le prenne seul :
 *  - `lireGguf` : l'en-tête d'un fichier GGUF, borné (nombre d'experts,
 *    taille des experts, de quoi estimer le cache de conversation) ;
 *  - `tropGrosPourLaMemoire` : la règle de `tientSur` (provision.ts) pour un
 *    Mac à puce Apple, recopiée ici (l'essai vérifie qu'elles disent pareil) ;
 *  - `planDisque` : la taille du cache des experts, d'après la mémoire libre ;
 *  - `argumentsDisque` : la ligne de `llama-server` ;
 *  - `modelesSurLeDisque` : les fichiers GGUF de la machine qui s'y prêtent.
 */

const Gio = 1024 ** 3;
const Mio = 1024 ** 2;

/* ── L'en-tête GGUF ────────────────────────────────────────────────────── */

export interface InfoGguf {
  architecture: string;
  /** Experts par couche (`<arch>.expert_count`) ; 0 pour un modèle dense. */
  experts: number;
  /** Experts servis à chaque jeton (`<arch>.expert_used_count`). */
  expertsUtilises: number;
  /** Taille totale sur le disque, toutes parties comprises. */
  octets: number;
  /** Octets des tenseurs d'experts (`ffn_*_exps`), ceux que `-cmoe` laisse dans le fichier. */
  octetsExperts: number;
  /** Octets du cache de conversation par jeton (clés et valeurs en f16), estimé d'après l'en-tête. */
  kvParJeton: number;
  /** Nombre de fichiers (un modèle découpé en parties). */
  parties: number;
  nom?: string;
  /** La taille annoncée par l'en-tête (`general.size_label`, « 20B »). */
  etiquette?: string;
}

/*
 * Bornes de lecture : le fichier vient du disque de la machine (dossier de LM
 * Studio, dossier des modèles), pas d'internet, mais un fichier abîmé ou
 * fabriqué ne doit ni faire lire des gigaoctets d'en-tête ni boucler. Le plus
 * gros en-tête rencontré (vocabulaire de 200 000 jetons de gpt-oss) fait
 * quelques Mo.
 */
const MAX_ENTETE = 128 * Mio;
const MAX_CLES = 100_000;
const MAX_TENSEURS = 100_000;
const MAX_CHAINE = 64 * Mio;
const MAX_TABLEAU = 20_000_000;

/** Lecteur séquentiel borné d'un fichier, par morceaux. */
class Lecteur {
  private tampon = Buffer.alloc(0);
  private debut = 0; // position du tampon dans le fichier
  pos = 0;
  private fd: number;
  private taille: number;
  constructor(fd: number, taille: number) {
    this.fd = fd;
    this.taille = taille;
  }

  private assurer(n: number): void {
    if (this.pos + n > this.taille) throw new Error("fin de fichier");
    if (this.pos + n > MAX_ENTETE) throw new Error("en-tête trop long");
    const fin = this.debut + this.tampon.length;
    if (this.pos >= this.debut && this.pos + n <= fin) return;
    const longueur = Math.max(n, 4 * Mio);
    const b = Buffer.alloc(Math.min(longueur, this.taille - this.pos));
    const lus = readSync(this.fd, b, 0, b.length, this.pos);
    if (lus < n) throw new Error("lecture courte");
    this.tampon = b.subarray(0, lus);
    this.debut = this.pos;
  }
  private vue(n: number): Buffer {
    this.assurer(n);
    const off = this.pos - this.debut;
    this.pos += n;
    return this.tampon.subarray(off, off + n);
  }
  u32 = () => this.vue(4).readUInt32LE(0);
  u64 = (): number => {
    const v = this.vue(8).readBigUInt64LE(0);
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("entier trop grand");
    return Number(v);
  };
  chaine = (): string => {
    const n = this.u64();
    if (n > MAX_CHAINE) throw new Error("chaîne trop longue");
    return this.vue(n).toString("utf8");
  };
  sauter = (n: number): void => {
    if (this.pos + n > this.taille || this.pos + n > MAX_ENTETE) throw new Error("fin de fichier");
    this.pos += n;
  };
}

// Types de valeurs GGUF (ggml/include/gguf.h) : taille fixe en octets, ou null.
const TAILLES: Record<number, number | null> = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 8: null, 9: null, 10: 8, 11: 8, 12: 8 };

type Valeur = number | string | boolean | number[] | null;

function lireValeur(l: Lecteur, type: number, profondeur = 0): Valeur {
  if (type === 8) return l.chaine();
  if (type === 9) {
    if (profondeur > 2) throw new Error("tableaux trop imbriqués");
    const sous = l.u32();
    const n = l.u64();
    if (n > MAX_TABLEAU) throw new Error("tableau trop long");
    const fixe = TAILLES[sous];
    if (fixe === undefined) throw new Error("type inconnu");
    // Les petits tableaux d'entiers sont gardés (nombre de têtes par couche) ; le reste est sauté.
    if (fixe !== null && (sous === 4 || sous === 5) && n <= 4096) {
      const v: number[] = [];
      for (let i = 0; i < n; i++) v.push(l.u32());
      return v;
    }
    if (fixe !== null) {
      l.sauter(fixe * n);
      return null;
    }
    for (let i = 0; i < n; i++) lireValeur(l, sous, profondeur + 1);
    return null;
  }
  const fixe = TAILLES[type];
  if (fixe === undefined || fixe === null) throw new Error("type inconnu");
  // Les entiers non signés (nombre d'experts, de couches, de têtes) ; le reste est sauté.
  if (type === 4 || type === 5) return l.u32();
  if (type === 10) return l.u64();
  l.sauter(fixe);
  return null;
}

/** Ce qu'une partie de fichier GGUF apporte : ses métadonnées utiles et la taille de ses experts. */
function lirePartie(chemin: string): { meta: Map<string, Valeur>; octets: number; octetsExperts: number } {
  const fd = openSync(chemin, "r");
  try {
    const taille = statSync(chemin).size;
    const l = new Lecteur(fd, taille);
    if (l.u32() !== 0x46554747) throw new Error("pas un fichier GGUF"); // « GGUF »
    const version = l.u32();
    if (version < 2 || version > 3) throw new Error("version GGUF inconnue");
    const nTenseurs = l.u64();
    const nCles = l.u64();
    if (nTenseurs > MAX_TENSEURS || nCles > MAX_CLES) throw new Error("en-tête démesuré");
    const meta = new Map<string, Valeur>();
    for (let i = 0; i < nCles; i++) {
      const cle = l.chaine();
      const type = l.u32();
      const v = lireValeur(l, type);
      if (cle.length <= 200) meta.set(cle, v);
    }
    const tenseurs: { nom: string; decalage: number }[] = [];
    for (let i = 0; i < nTenseurs; i++) {
      const nom = l.chaine();
      const dims = l.u32();
      if (dims > 8) throw new Error("tenseur invalide");
      l.sauter(8 * dims);
      l.u32(); // type
      tenseurs.push({ nom, decalage: l.u64() });
    }
    const alignement = typeof meta.get("general.alignment") === "number" ? (meta.get("general.alignment") as number) : 32;
    if (alignement <= 0 || alignement > 65536) throw new Error("alignement invalide");
    const donnees = Math.ceil(l.pos / alignement) * alignement;
    /*
     * La taille d'un tenseur, sans table des types de ggml : l'écart jusqu'au
     * suivant dans le fichier (le dernier va jusqu'à la fin). Bourrage
     * d'alignement compris, quelques octets par tenseur.
     */
    const tries = [...tenseurs].sort((a, b) => a.decalage - b.decalage);
    let octetsExperts = 0;
    for (let i = 0; i < tries.length; i++) {
      const fin = i + 1 < tries.length ? tries[i + 1]!.decalage : taille - donnees;
      const t = tries[i]!;
      if (fin < t.decalage || donnees + fin > taille) throw new Error("tenseurs incohérents");
      // Le motif de llama.cpp pour `-cmoe` (LLM_FFN_EXPS_REGEX, common/common.h).
      if (/\.ffn_(up|down|gate|gate_up)_(ch)?exps/.test(t.nom)) octetsExperts += fin - t.decalage;
    }
    return { meta, octets: taille, octetsExperts };
  } finally {
    closeSync(fd);
  }
}

const entier = (v: Valeur | undefined): number => {
  if (typeof v === "number") return v;
  if (Array.isArray(v) && v.length) return Math.max(...v);
  return 0;
};

/** Les parties d'un modèle découpé (`…-00001-of-00003.gguf`), ou le fichier seul. Null s'il en manque. */
function partiesDe(chemin: string): string[] | null {
  const m = /^(.*)-(\d{5})-of-(\d{5})\.gguf$/i.exec(basename(chemin));
  if (!m) return [chemin];
  const n = Number(m[3]);
  if (n < 1 || n > 512) return null;
  const parties: string[] = [];
  for (let i = 1; i <= n; i++) {
    const p = join(dirname(chemin), `${m[1]}-${String(i).padStart(5, "0")}-of-${m[3]}.gguf`);
    try {
      if (!statSync(p).isFile()) return null;
    } catch {
      return null;
    }
    parties.push(p);
  }
  return parties;
}

/** Lit l'en-tête d'un modèle GGUF (toutes ses parties). Null si le fichier n'est pas un GGUF lisible. */
export function lireGguf(chemin: string): InfoGguf | null {
  try {
    const parties = partiesDe(chemin);
    if (!parties) return null;
    let octets = 0;
    let octetsExperts = 0;
    let meta: Map<string, Valeur> | null = null;
    for (const p of parties) {
      const lu = lirePartie(p);
      octets += lu.octets;
      octetsExperts += lu.octetsExperts;
      meta ??= lu.meta;
    }
    if (!meta) return null;
    const arch = typeof meta.get("general.architecture") === "string" ? (meta.get("general.architecture") as string) : "";
    if (!/^[a-z0-9_.-]{1,64}$/i.test(arch)) return null;
    const v = (cle: string) => meta!.get(`${arch}.${cle}`);
    const couches = entier(v("block_count"));
    const tetes = entier(v("attention.head_count"));
    const tetesKv = entier(v("attention.head_count_kv")) || tetes;
    const largeur = entier(v("embedding_length"));
    const dimCle = entier(v("attention.key_length")) || (tetes ? Math.floor(largeur / tetes) : 0);
    const dimValeur = entier(v("attention.value_length")) || dimCle;
    const nom = meta.get("general.name");
    const etiquette = meta.get("general.size_label");
    return {
      architecture: arch,
      experts: entier(v("expert_count")),
      expertsUtilises: entier(v("expert_used_count")),
      octets,
      octetsExperts,
      // f16 : 2 octets par valeur, clés et valeurs. Les couches à fenêtre glissante (gpt-oss) sont comptées pleines : estimation haute.
      kvParJeton: couches * tetesKv * (dimCle + dimValeur) * 2,
      parties: parties.length,
      ...(typeof nom === "string" && nom.length <= 200 ? { nom } : {}),
      ...(typeof etiquette === "string" && /^[A-Za-z0-9.x-]{1,16}$/.test(etiquette) ? { etiquette } : {}),
    };
  } catch {
    return null;
  }
}

/** Un modèle à experts, d'après son en-tête (au moins deux experts, dont une partie seulement sert à chaque jeton). */
export const estMoe = (i: InfoGguf): boolean => i.experts >= 2 && i.expertsUtilises >= 1 && i.expertsUtilises < i.experts && i.octetsExperts > 0;

/* ── La mémoire ────────────────────────────────────────────────────────── */

/**
 * Le modèle tient-il dans la mémoire d'un Mac à puce Apple ? La règle de
 * `tientSur` (provision.ts) pour `appleSilicon`, sans cache de conversation
 * connu : poids + 30 %, plus une réserve de 30 % de la mémoire (3 à 8 Go).
 * Recopiée pour garder ce module sans import de la passerelle ;
 * `essai-moteur-disque.mjs` compare les deux sur une gamme de tailles.
 */
export function tropGrosPourLaMemoire(octets: number, memoireTotale = totalmem()): boolean {
  const totalGo = Math.round((memoireTotale / Gio) * 10) / 10;
  const besoin = (octets / 1e9) * 1.3;
  const reserve = Math.min(8, Math.max(3, totalGo * 0.3));
  return besoin + reserve > totalGo;
}

/**
 * La mémoire que macOS tient pour disponible : `kern.memorystatus_level`, le
 * pourcentage que montre `memory_pressure` (« System-wide memory free
 * percentage ») et sur lequel macOS règle sa pression mémoire, rapporté à la
 * mémoire totale. Null si elle ne se lit pas (hors macOS).
 *
 * Choisi d'après les mesures du 14/12/2026 sur le Mac de 16 Go (gpt-oss 20B,
 * PROJET.md) : compter comme llama.cpp (pages libres, spéculatives,
 * purgeables et de fichiers) donnait 2,3 Gio, et les pages libres et
 * inactives 6,3 Gio, quand macOS en annonçait 79 % (12,6 Gio). Avec ce
 * dernier compte, le cache ne valait que 256 à 512 Mio (1,1 jeton/s) ; un
 * cache de 3 Gio, au-delà de ce qu'il permettait, a laissé 42 % de mémoire
 * libre au plus bas, sans aucune page échangée (2,7 jetons/s). La réserve
 * de `planDisque` s'ajoute à cette mesure.
 */
export function memoireDisponible(memoireTotale = totalmem()): number | null {
  if (process.platform !== "darwin") return null;
  try {
    const niveau = Number(execFileSync("/usr/sbin/sysctl", ["-n", "kern.memorystatus_level"], { encoding: "utf8", timeout: 5000 }).trim());
    if (!Number.isFinite(niveau) || niveau <= 0 || niveau > 100) return null;
    return (niveau / 100) * memoireTotale;
  } catch {
    return null;
  }
}

/** Taille de conversation d'un modèle lu depuis le disque : la moitié de celle des autres modèles locaux (32 768), la mémoire étant ce qui manque. */
export const CONTEXTE_DISQUE = 16_384;
/** Tampons de calcul de llama-server (Metal et processeur), estimés : voir PROJET.md, mesures du 14/12/2026. */
const TAMPONS = 1 * Gio;
/** Plus petit cache utile : en dessous, presque chaque expert est relu à chaque jeton. */
export const CACHE_MIN_MIO = 512;

export interface PlanDisque {
  ok: boolean;
  /** Taille du cache des experts en mémoire graphique, en Mio (multiple de 256). */
  cacheMio: number;
  contexte: number;
  /** Le détail du calcul, en octets, pour l'écran et le journal. */
  detail: { disponible: number; reserve: number; horsExperts: number; conversation: number; tampons: number; experts: number; plafondGraphique: number };
}

/**
 * La taille du cache des experts, d'après la mémoire libre au moment du
 * chargement.
 *
 *   cache = disponible − réserve − (poids hors experts + conversation + tampons)
 *
 * borné par les experts eux-mêmes (inutile d'en garder plus qu'il n'y en a)
 * et par la part de mémoire que macOS laisse à la puce graphique (environ les
 * deux tiers sur 16 à 36 Go, `recommendedMaxWorkingSetSize` ; deux tiers
 * retenus partout). Les poids hors experts (attention, plongements) vont en
 * mémoire graphique en entier, la conversation aussi. Arrondi par 256 Mio
 * vers le bas. En dessous de 512 Mio, refus : la machine est trop chargée
 * pour que cela vaille la peine.
 *
 * Réserve : 35 % de la mémoire, au moins 3 Gio. Mesuré le 14/12/2026 sur le
 * Mac de 16 Go avec gpt-oss 20B (PROJET.md) : avec 15 % (2,4 Gio), le cache
 * montait à 6,25 Gio, la mémoire libre descendait à 12 % et macOS échangeait
 * 1,8 Gio sur le disque, pour 2,5 à 3 jetons/s ; un cache de 3 Gio (ce que
 * donnent 35 %) laissait 42 % libres au plus bas, sans rien échanger, pour
 * 2,7 jetons/s. Au-delà de quelques Gio, le cache gagne peu et coûte à
 * tout le reste de la machine.
 */
export function planDisque(info: InfoGguf, memoire: { totale: number; disponible: number }, contexte = CONTEXTE_DISQUE): PlanDisque {
  const reserve = Math.max(3 * Gio, 0.35 * memoire.totale);
  const horsExperts = Math.max(0, info.octets - info.octetsExperts);
  const conversation = info.kvParJeton * contexte;
  const fixes = horsExperts + conversation + TAMPONS;
  const plafondGraphique = (memoire.totale * 2) / 3 - fixes;
  const libre = memoire.disponible - reserve - fixes;
  const brut = Math.min(libre, plafondGraphique, info.octetsExperts);
  const cacheMio = brut > 0 ? Math.floor(brut / Mio / 256) * 256 : 0;
  return {
    ok: cacheMio >= CACHE_MIN_MIO,
    cacheMio,
    contexte,
    detail: { disponible: memoire.disponible, reserve, horsExperts, conversation, tampons: TAMPONS, experts: info.octetsExperts, plafondGraphique },
  };
}

/**
 * La ligne de `llama-server` pour un modèle lu depuis le disque.
 *  - `-cmoe` : les experts restent dans le fichier (mmap, `-lm mmap`) ;
 *  - `--moe-cache-mib` : les plus servis gardés en mémoire graphique ;
 *  - `--no-repack` : sans lui, le processeur recopie les experts dans sa
 *    propre disposition, en mémoire : tout le fichier serait chargé ;
 *  - `--fit off` : llama.cpp ne retouche pas ce qui a été calculé ici ;
 *  - `--no-warmup` : l'échauffement lirait tous les experts une fois ;
 *  - comme le moteur ouvert : 127.0.0.1, clé exigée (`--api-key-file`), ni
 *    interface web ni réseau (`--offline`), mémoire libérée après vingt
 *    minutes sans question (le processus reste, le modèle se recharge à la
 *    question suivante).
 * Pas de variable `LLAMA_MOE_CACHE_DIRECT_IO` : llama.cpp choisit lui-même la
 * lecture directe quand les experts dépassent 1,2 fois la mémoire disponible.
 */
export function argumentsDisque(o: { modele: string; alias: string; cacheMio: number; contexte: number; port: number; fichierCle: string }): string[] {
  return [
    "-m", o.modele,
    "--alias", o.alias,
    "-c", String(o.contexte),
    "-np", "1",
    "-ngl", "all",
    "-cmoe",
    "--moe-cache-mib", String(o.cacheMio),
    "-lm", "mmap",
    "--no-repack",
    "--fit", "off",
    "--no-warmup",
    "--jinja",
    "--sleep-idle-seconds", "1200",
    "--host", "127.0.0.1",
    "--port", String(o.port),
    "--api-key-file", o.fichierCle,
    "--no-webui",
    "--offline",
  ];
}

/* ── Les modèles de la machine ─────────────────────────────────────────── */

export interface ModeleDisque {
  /** Le nom sous lequel Helix le sert : `disque/<fichier>`. */
  id: string;
  chemin: string;
  info: InfoGguf;
}

export const PREFIXE_DISQUE = "disque/";

/** Le nom servi, tiré du nom de fichier (sans partie ni extension), en caractères sûrs. */
export function idDisque(chemin: string): string {
  const base = basename(chemin)
    .replace(/-\d{5}-of-\d{5}\.gguf$/i, "")
    .replace(/\.gguf$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-.]+/, "")
    .slice(0, 120);
  return `${PREFIXE_DISQUE}${base || "modele"}`;
}

const lus = new Map<string, { cle: string; info: InfoGguf | null }>();

/**
 * Les modèles GGUF à experts, plus gros que la mémoire, rangés dans
 * `dossiers` (celui de LM Studio et celui du moteur ouvert), sur quatre
 * niveaux au plus. Les fichiers de projection d'images (`mmproj`) et les
 * parties autres que la première sont écartés. Chaque en-tête n'est relu que
 * si le fichier a changé (taille, date).
 */
export function modelesSurLeDisque(dossiers: string[], memoireTotale = totalmem()): ModeleDisque[] {
  const trouves: ModeleDisque[] = [];
  const vus = new Set<string>();
  const parcourir = (dossier: string, profondeur: number) => {
    let entrees: Dirent[] = [];
    try {
      entrees = readdirSync(dossier, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entrees) {
      if (e.name.startsWith(".")) continue;
      const chemin = join(dossier, e.name);
      if (e.isDirectory() && profondeur < 4) parcourir(chemin, profondeur + 1);
      if (!e.isFile() || !/\.gguf$/i.test(e.name) || /mmproj/i.test(e.name)) continue;
      const partie = /-(\d{5})-of-\d{5}\.gguf$/i.exec(e.name);
      if (partie && partie[1] !== "00001") continue;
      if (vus.has(chemin)) continue;
      vus.add(chemin);
      let cle = "";
      try {
        const s = statSync(chemin);
        if (s.size < 1e9) continue;
        cle = `${s.size}:${s.mtimeMs}`;
      } catch {
        continue;
      }
      let lu = lus.get(chemin);
      if (!lu || lu.cle !== cle) {
        lu = { cle, info: lireGguf(chemin) };
        lus.set(chemin, lu);
      }
      const info = lu.info;
      if (!info || !estMoe(info) || !tropGrosPourLaMemoire(info.octets, memoireTotale)) continue;
      trouves.push({ id: idDisque(chemin), chemin, info });
    }
  };
  for (const d of dossiers) parcourir(d, 0);
  // Deux fichiers au même nom dans deux dossiers : le second prend un suffixe.
  const pris = new Map<string, number>();
  return trouves
    .sort((a, b) => a.chemin.localeCompare(b.chemin))
    .map((m) => {
      const n = (pris.get(m.id) ?? 0) + 1;
      pris.set(m.id, n);
      return n === 1 ? m : { ...m, id: `${m.id}-${n}` };
    });
}
