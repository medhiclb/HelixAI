import { constants } from "node:fs";
import { open, realpath, stat, unlink } from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";
import { workspace, workspaces } from "./mcp.ts";
import { estProtege } from "./zonesProtegees.ts";
import { produirePdf } from "./pdf.ts";
import { t, tf } from "./langue.ts";

/**
 * Rapports programmés en PDF (08/12/2026).
 *
 * Une tâche programmée (tachesProgrammees.ts) peut enregistrer chaque compte
 * rendu en PDF dans un dossier choisi, sous un nom daté. Ce module tient les
 * deux règles qui comptent :
 *
 * 1. Le dossier est dans l'un des emplacements ouverts à l'agent
 *    (`workspaces()`, mcp.ts), hors des zones protégées (zonesProtegees.ts).
 *    Même logique que `cheminSur` de bureau.ts : chemin normalisé, puis
 *    `realpath` (un lien symbolique posé dans l'espace et pointant ailleurs est
 *    démasqué), puis comparaison aux racines réelles. Le dossier est revérifié
 *    à chaque exécution : un dossier remplacé entre-temps par un lien ne passe
 *    plus.
 * 2. On n'écrase jamais rien : le fichier est créé en exclusif (`wx`, qui
 *    refuse aussi un lien déjà posé à ce nom), et un nom pris reçoit un
 *    suffixe « (2) », « (3) »…
 */

export interface OptionRapport {
  /** Chemin réel du dossier de destination, vérifié à l'enregistrement de la tâche et à chaque exécution. */
  dossier: string;
  /** Destinataires du PDF par Outlook (outlook__envoyer), chaque envoi sous carte d'accord. */
  envoyerA?: string[];
}

export type Verdict<T> = { ok: true; valeur: T } | { ok: false; message: string };

const DESTINATAIRES_MAX = 5;
const ADRESSE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;
const SUFFIXES_MAX = 100;

function sousLaRacine(chemin: string, racine: string): boolean {
  return chemin === racine || chemin.startsWith(racine.endsWith(sep) ? racine : racine + sep);
}

async function racinesReelles(): Promise<string[]> {
  const r: string[] = [];
  for (const x of workspaces()) {
    try {
      r.push(await realpath(x));
    } catch {
      /* emplacement absent (disque débranché) : il n'ouvre rien */
    }
  }
  return r;
}

/** Le dossier reçu, s'il existe et s'il est dans un emplacement ouvert à l'agent, hors zone protégée. */
export async function dossierSur(brut: unknown): Promise<Verdict<string>> {
  if (typeof brut !== "string" || !brut.trim() || brut.length > 1000 || brut.includes("\u0000")) {
    return { ok: false, message: t("Indiquez le dossier où enregistrer les rapports PDF.") };
  }
  const v = brut.trim();
  const vise = isAbsolute(v) ? resolve(v) : resolve(workspace(), v);
  let reel: string;
  try {
    reel = await realpath(vise);
    if (!(await stat(reel)).isDirectory()) throw new Error("pas un dossier");
  } catch {
    return { ok: false, message: tf("Le dossier {0} n'existe pas : créez-le d'abord, ou choisissez un dossier existant.", vise) };
  }
  const racines = await racinesReelles();
  if (!racines.some((r) => sousLaRacine(reel, r))) {
    return { ok: false, message: tf("Ce dossier est hors des emplacements ouverts à l'agent : choisissez un dossier sous {0}.", racines.join(", ") || workspace()) };
  }
  if (estProtege(reel)) return { ok: false, message: t("Cet emplacement est protégé (données de l'instance, clés, réglages d'autres logiciels) : choisissez un dossier de documents.") };
  return { ok: true, valeur: reel };
}

/** Le dossier est-il dans le dossier de travail principal ? Outlook ne joint que ce qui s'y trouve (outilsNatifs.ts, `fichierDuDossier`). */
export async function dansLeDossierDeTravail(dossier: string): Promise<boolean> {
  try {
    return sousLaRacine(await realpath(dossier), await realpath(workspace()));
  } catch {
    return false;
  }
}

/** Les destinataires : une adresse, une liste, ou un texte séparé par des virgules ; vide = aucun envoi. */
export function lireDestinataires(v: unknown): Verdict<string[]> {
  const brut = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;\s]+/) : v === undefined || v === null ? [] : null;
  if (!brut) return { ok: false, message: t("Les destinataires ne sont pas compris : écrivez des adresses e-mail séparées par des virgules.") };
  const l = [...new Set(brut.map((x) => (typeof x === "string" ? x.trim() : "")).filter(Boolean))];
  if (l.length > DESTINATAIRES_MAX) return { ok: false, message: tf("{0} destinataires au plus.", String(DESTINATAIRES_MAX)) };
  const faux = l.find((a) => a.length > 254 || !ADRESSE.test(a));
  if (faux) return { ok: false, message: tf("Cette adresse n'est pas une adresse e-mail valide : {0}", faux) };
  return { ok: true, valeur: l };
}

/** AAAA-MM-JJ, à l'heure de la machine de l'instance (celle des tâches). */
export function dateDuJour(quand: Date): string {
  return `${quand.getFullYear()}-${String(quand.getMonth() + 1).padStart(2, "0")}-${String(quand.getDate()).padStart(2, "0")}`;
}

/** Le début du nom : le titre de la tâche, sans ce que les trois systèmes refusent dans un nom de fichier. */
export function baseDuNom(titre: string): string {
  const propre = titre
    .replace(/[\u0000-\u001F\u007F/\\:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 80)
    .trim();
  return propre || t("Rapport");
}

/**
 * Met le compte rendu en PDF et l'écrit dans le dossier, sans rien écraser.
 * Rend le chemin complet du fichier écrit.
 */
export async function ecrireRapport(dossierBrut: string, titre: string, markdown: string, langue: string, quand: Date): Promise<Verdict<string>> {
  // Revérifié ici : la tâche a pu être enregistrée il y a des semaines.
  const dossier = await dossierSur(dossierBrut);
  if (!dossier.ok) return dossier;
  const date = dateDuJour(quand);
  const pdf = await produirePdf(`${titre} (${date})`, markdown, langue);
  if (!pdf) return { ok: false, message: t("Le PDF n'a pas pu être mis en page : l'application doit être ouverte sur la machine de l'instance.") };
  const base = `${baseDuNom(titre)} ${date}`;
  for (let n = 1; n <= SUFFIXES_MAX; n++) {
    const chemin = join(dossier.valeur, n === 1 ? `${base}.pdf` : `${base} (${n}).pdf`);
    let f: Awaited<ReturnType<typeof open>> | undefined;
    try {
      // Création exclusive : un fichier ou un lien déjà là fait échouer, rien n'est écrasé ni suivi.
      f = await open(chemin, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o644);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") continue;
      return { ok: false, message: tf("Le PDF n'a pas pu être écrit dans {0}.", dossier.valeur) };
    }
    try {
      await f.writeFile(pdf);
    } catch {
      // Un fichier à moitié écrit ne reste pas : c'est nous qui venons de le créer.
      await f.close().catch(() => undefined);
      await unlink(chemin).catch(() => undefined);
      return { ok: false, message: tf("Le PDF n'a pas pu être écrit dans {0}.", dossier.valeur) };
    }
    await f.close();
    return { ok: true, valeur: chemin };
  }
  return { ok: false, message: tf("Trop de rapports du même jour dans {0} : rien n'a été écrit.", dossier.valeur) };
}

/** Un PDF de rapport à relire : il doit être celui qu'une exécution a écrit, toujours dans un emplacement ouvert. */
export async function lireRapport(chemin: string): Promise<Buffer | null> {
  try {
    const reel = await realpath(chemin);
    if (reel !== resolve(chemin)) return null;
    const racines = await racinesReelles();
    if (!racines.some((r) => sousLaRacine(reel, r)) || estProtege(reel) || !reel.toLowerCase().endsWith(".pdf")) return null;
    const f = await open(reel, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const info = await f.stat();
      if (!info.isFile() || info.size > 50 * 1024 * 1024) return null;
      const octets = await f.readFile();
      return octets.subarray(0, 5).toString("latin1") === "%PDF-" ? octets : null;
    } finally {
      await f.close();
    }
  } catch {
    return null;
  }
}
