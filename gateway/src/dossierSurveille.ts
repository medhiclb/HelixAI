import { constants } from "node:fs";
import { lstat, mkdir, open, opendir, realpath, rename, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from "node:path";
import { t, tf } from "./langue.ts";
import { extension, FICHIER_MAX, lisible } from "./texteFichier.ts";
import { cheminReel, contientUneZone, estProtege } from "./zonesProtegees.ts";

/**
 * Un dossier de l'ordinateur surveillé par une automatisation (28/12/2026) :
 * tout ce qui touche au disque, et rien d'autre. Qui a le droit, quand et quoi
 * faire se décide dans automatisations.ts.
 *
 * ── Ce qui est tenu ici ──────────────────────────────────────────────────────
 *
 *  - le dossier est jugé sur son chemin réel, à l'enregistrement puis à chaque
 *    passage : il a pu devenir un lien, ou une zone protégée, entre les deux ;
 *  - aucun lien symbolique n'est suivi : ni un fichier du dossier, ni le
 *    sous-dossier où l'on range ;
 *  - un fichier est **renommé**, jamais copié puis effacé : à aucun moment son
 *    contenu n'existe en moins d'un exemplaire. La place est d'abord prise par
 *    un fichier vide créé en exclusivité (`wx`), et c'est lui seul que le
 *    renommage remplace : un fichier déjà là n'est jamais écrasé ;
 *  - on ne descend pas dans les sous-dossiers : ce qui vient d'être rangé ne
 *    revient pas.
 *
 * Pas de `fs.watch` : il ne dit rien sur un partage réseau, perd des évènements
 * sous Linux, et un fichier annoncé n'est pas un fichier fini. Le dossier est
 * relu régulièrement, et un fichier n'est pris que si sa taille et sa date n'ont
 * pas bougé d'un relevé au suivant.
 */

/** Au-delà, on s'arrête et on le dit : n'en lire qu'une partie en laisserait passer sans prévenir. */
export const FICHIERS_MAX = 2000;
/** Entrées parcourues au plus, tous genres confondus. */
const ENTREES_MAX = 20_000;

export interface Trouve {
  nom: string;
  taille: number;
  /** Date de modification, en millisecondes entières : ce qui se relit pareil d'un système à l'autre. */
  date: number;
}

type Verdict<T> = { ok: true; valeur: T } | { ok: false; message: string };
const non = (message: string) => ({ ok: false as const, message });
const code = (err: unknown): string => (err as NodeJS.ErrnoException)?.code ?? "";
const replier = (s: string) => s.normalize("NFC").toLowerCase();
const dedans = (dossier: string, parent: string) => replier(dossier) === replier(parent) || replier(dossier).startsWith(replier(parent.endsWith(sep) ? parent : parent + sep));

/** Les dossiers du système : rien de ce qu'ils contiennent n'est le document de quelqu'un. */
function duSysteme(chemin: string): boolean {
  if (process.platform === "win32") {
    return [process.env.SystemRoot ?? "C:\\Windows", process.env.ProgramFiles ?? "C:\\Program Files", process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", process.env.ProgramData ?? "C:\\ProgramData"].some((d) => dedans(chemin, d));
  }
  // Le dossier temporaire de macOS est sous /private/var, sans être du système.
  if (/^(\/private)?\/var\/folders\//.test(chemin)) return false;
  // iCloud Drive, Google Drive, Dropbox, OneDrive : macOS range sous ~/Library des dossiers qui sont bien ceux de la personne.
  const nuage = ["Mobile Documents", "CloudStorage"].map((d) => join(cheminReel(homedir()), "Library", d));
  if (nuage.some((d) => dedans(chemin, d) && replier(chemin) !== replier(d))) return false;
  return [
    "/System", "/Library", "/Applications", "/private/etc", "/private/var", "/cores",
    "/bin", "/sbin", "/usr", "/etc", "/dev", "/proc", "/sys", "/boot", "/lib", "/lib64", "/run/systemd", "/var", "/root", "/snap",
  ].some((d) => dedans(chemin, d)) || dedans(chemin, join(homedir(), "Library"));
}

/** Les dossiers qui n'en sont pas : ceux qui contiennent tout le monde ou tous les disques. */
const CARREFOURS = ["/Users", "/home", "/Volumes", "/mnt", "/media", "/run", "/run/media", "/opt", "/srv", "/tmp", "/private", "/private/tmp"];

/**
 * Ce dossier peut-il être surveillé ? `saisi` : il vient d'être choisi. Rend son
 * chemin réel, et s'il est la racine d'un disque branché (`montage`) : sous
 * Linux, un point de montage reste là, vide, une fois le disque débranché.
 */
export async function jugerDossier(brut: unknown, saisi: boolean): Promise<Verdict<{ chemin: string; montage: boolean }>> {
  if (typeof brut !== "string" || !brut.trim()) return non(t("Choisissez un dossier de cet ordinateur."));
  const demande = brut.trim();
  // eslint-disable-next-line no-control-regex
  if (demande.length > 1000 || /[\u0000-\u001f]/.test(demande) || !isAbsolute(demande)) return non(t("Indiquez le chemin complet d'un dossier de cet ordinateur."));
  // Un chemin réseau écrit à la main ferait envoyer les identifiants de ce compte au serveur nommé. Un partage déjà relié à une lettre convient.
  if (saisi && /^[\\/]{2}/.test(demande)) return non(t("Reliez d'abord ce partage réseau à cet ordinateur, puis choisissez-le comme un dossier."));
  const chemin = cheminReel(resolve(demande));
  if (!saisi && replier(chemin) !== replier(resolve(demande))) return non(t("Ce dossier est devenu un lien vers un autre emplacement : choisissez-le de nouveau."));

  const maison = cheminReel(homedir());
  if (parse(chemin).root === chemin || CARREFOURS.some((c) => replier(c) === replier(chemin)) || dedans(maison, chemin)) {
    return non(t("Ce dossier est trop large : choisissez un dossier précis, par exemple celui où votre scanner enregistre."));
  }
  if (duSysteme(chemin) || estProtege(chemin) || contientUneZone(chemin) || chemin.slice(parse(chemin).root.length).split(/[\\/]/).some((s) => s.startsWith("."))) {
    return non(t("Ce dossier est réservé au système ou à des réglages : choisissez-en un autre."));
  }
  try {
    const s = await lstat(chemin);
    if (!s.isDirectory()) return non(t("Ce chemin ne mène pas à un dossier."));
    return { ok: true, valeur: { chemin, montage: s.dev !== (await lstat(dirname(chemin))).dev } };
  } catch (err) {
    return non(messageDisque(err));
  }
}

function messageDisque(err: unknown): string {
  const c = code(err);
  if (c === "ENOENT" || c === "ENOTDIR" || c === "ENXIO" || c === "ENODEV") return t("Le dossier est introuvable : il a été déplacé, ou son disque est débranché.");
  if (c === "EACCES" || c === "EPERM") return t("L'ordinateur refuse l'accès à ce dossier : autorisez-le dans les réglages de confidentialité du système.");
  return tf("Le dossier ne répond pas ({0}).", c || "?");
}

/** Ce que le système et les logiciels posent sans que la personne l'ait voulu, et les téléchargements en cours. */
const ignore = (nom: string) => nom.startsWith(".") || nom.startsWith("~$") || /[\u0000-\u001f]/.test(nom);

/** Les documents posés directement dans le dossier. Une lecture incomplète est un échec, jamais une liste plus courte. */
export async function relever(dossier: string, montage: boolean): Promise<Verdict<Trouve[]>> {
  const juge = await jugerDossier(dossier, false);
  if (!juge.ok) return juge;
  if (montage && !juge.valeur.montage) return non(t("Le dossier est introuvable : il a été déplacé, ou son disque est débranché."));
  const liste: Trouve[] = [];
  try {
    let n = 0;
    for await (const e of await opendir(juge.valeur.chemin)) {
      if (++n > ENTREES_MAX) return non(tf("Ce dossier contient trop de fichiers ({0} documents au plus) : rangez-en une partie.", FICHIERS_MAX));
      if (ignore(e.name) || !lisible(e.name) || e.isSymbolicLink() || e.isDirectory()) continue;
      // Certains partages réseau ne disent pas le genre d'une entrée : `lstat` tranche.
      const s = await lstat(join(juge.valeur.chemin, e.name)).catch((err: unknown) => (code(err) === "ENOENT" ? null : Promise.reject(err)));
      if (!s?.isFile()) continue;
      liste.push({ nom: e.name, taille: s.size, date: Math.trunc(s.mtimeMs) });
      if (liste.length > FICHIERS_MAX) return non(tf("Ce dossier contient trop de fichiers ({0} documents au plus) : rangez-en une partie.", FICHIERS_MAX));
    }
  } catch (err) {
    return non(messageDisque(err));
  }
  // Du plus ancien au plus récent : les lignes du tableau suivent l'ordre d'arrivée.
  return { ok: true, valeur: liste.sort((a, b) => a.date - b.date || a.nom.localeCompare(b.nom)) };
}

export type LectureDisque = { etat: "lu"; octets: Buffer } | { etat: "parti" } | { etat: "bouge" } | { etat: "lourd" } | { etat: "erreur"; message: string };

/**
 * Le contenu d'un fichier relevé plus tôt. `bouge` : il n'est plus celui qu'on a
 * relevé, quelqu'un l'écrit encore. Ouvert sans suivre de lien et sans attendre
 * (un tube nommé bloquerait la passerelle), mesuré sur le descripteur.
 */
export async function lireDuDossier(dossier: string, f: Trouve): Promise<LectureDisque> {
  if (basename(f.nom) !== f.nom || f.nom === ".." || f.nom === ".") return { etat: "parti" };
  let h;
  try {
    h = await open(join(dossier, f.nom), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  } catch (err) {
    if (code(err) === "ENOENT" || code(err) === "ELOOP") return { etat: "parti" };
    // Windows : un fichier que son logiciel tient encore ouvert.
    if (code(err) === "EBUSY" || code(err) === "EPERM" && process.platform === "win32") return { etat: "bouge" };
    return { etat: "erreur", message: tf("Ce fichier n'a pas pu être ouvert ({0}).", code(err) || "?") };
  }
  try {
    const s = await h.stat();
    if (!s.isFile()) return { etat: "parti" };
    if (s.size !== f.taille || Math.trunc(s.mtimeMs) !== f.date) return { etat: "bouge" };
    if (s.size > FICHIER_MAX) return { etat: "lourd" };
    const octets = Buffer.alloc(s.size);
    let lu = 0;
    while (lu < octets.length) {
      const { bytesRead } = await h.read(octets, lu, octets.length - lu, lu);
      if (bytesRead === 0) return { etat: "bouge" };
      lu += bytesRead;
    }
    const apres = await h.stat();
    return apres.size === s.size && apres.mtimeMs === s.mtimeMs ? { etat: "lu", octets } : { etat: "bouge" };
  } catch (err) {
    return { etat: "erreur", message: tf("Ce fichier n'a pas pu être ouvert ({0}).", code(err) || "?") };
  } finally {
    await h.close().catch(() => undefined);
  }
}

/* ------------------------------ noms et rangement ------------------------------ */

/** Coupé à une longueur en octets : 255 par nom sur la plupart des disques, et un caractère chinois en prend trois. */
function borner(s: string, octets: number): string {
  let r = "";
  let n = 0;
  for (const c of s) {
    n += Buffer.byteLength(c);
    if (n > octets) break;
    r += c;
  }
  return r;
}

/**
 * Un nom sûr sur les trois systèmes, quoi qu'ait répondu le modèle : ni barre, ni
 * caractère interdit ou invisible, ni nom réservé de Windows, ni point en tête ou
 * en fin. `null` s'il n'en reste rien.
 */
export function nomSur(brut: string, ext = ""): string | null {
  let base = brut
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\u2028\u2029]/gu, "")
    .replace(/[/\\:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  if (ext && replier(base).endsWith(`.${ext}`)) base = base.slice(0, -(ext.length + 1));
  base = borner(base.replace(/^[\s.~-]+/, ""), 180).replace(/[\s.-]+$/, "");
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(base)) base = `_${base}`;
  return base ? (ext ? `${base}.${ext}` : base) : null;
}

/** « Facture.pdf », puis « Facture (2).pdf ». */
const numerote = (nom: string, n: number) => {
  if (n === 1) return nom;
  const ext = extension(nom);
  return ext ? `${nom.slice(0, -(ext.length + 1))} (${n}).${ext}` : `${nom} (${n})`;
};

/** Le sous-dossier où ranger, créé s'il manque ; refusé s'il est un lien ou un fichier. */
async function sousDossier(dossier: string, sous: string): Promise<Verdict<string>> {
  if (!sous) return { ok: true, valeur: dossier };
  if (nomSur(sous) !== sous) return non(t("Le nom du sous-dossier n'est pas valable."));
  const cible = join(dossier, sous);
  try {
    await mkdir(cible).catch((err: unknown) => (code(err) === "EEXIST" ? undefined : Promise.reject(err)));
    const s = await lstat(cible);
    if (!s.isDirectory() || replier(await realpath(cible)) !== replier(cible) || estProtege(cible)) return non(tf("« {0} » est un lien ou un fichier, pas un dossier : rien n'a été déplacé.", sous));
    return { ok: true, valeur: cible };
  } catch (err) {
    return non(tf("Le sous-dossier n'a pas pu être créé ({0}).", code(err) || "?"));
  }
}

/**
 * Déplace `de` (relatif au dossier surveillé) vers `sous`/`nom`, avec un numéro si
 * le nom est pris. Rend le nom obtenu. Rien n'est écrasé, rien n'est effacé.
 */
export async function deplacer(dossier: string, de: { sous: string; nom: string }, vers: { sous: string; nom: string }): Promise<Verdict<{ nom: string; taille: number; date: number }>> {
  const juge = await jugerDossier(dossier, false);
  if (!juge.ok) return juge;
  if (nomSur(vers.nom, extension(vers.nom)) === null || basename(vers.nom) !== vers.nom || basename(de.nom) !== de.nom || (de.sous && nomSur(de.sous) !== de.sous)) return non(t("Ce nom de fichier n'est pas valable."));
  const origine = join(juge.valeur.chemin, de.sous, de.nom);
  let avant;
  try {
    if (de.sous && (await lstat(join(juge.valeur.chemin, de.sous))).isSymbolicLink()) return non(t("Le fichier n'est plus là où il avait été rangé."));
    avant = await lstat(origine);
  } catch {
    return non(t("Le fichier n'est plus là où il avait été rangé."));
  }
  if (!avant.isFile()) return non(t("Le fichier n'est plus là où il avait été rangé."));
  const cible = await sousDossier(juge.valeur.chemin, vers.sous);
  if (!cible.ok) return cible;
  // Déjà à sa place, sous son nom : rien à faire.
  if (join(cible.valeur, vers.nom) === origine) return { ok: true, valeur: { nom: vers.nom, taille: avant.size, date: Math.trunc(avant.mtimeMs) } };

  for (let n = 1; n <= 500; n++) {
    const nom = numerote(vers.nom, n);
    const chemin = join(cible.valeur, nom);
    let place;
    try {
      const h = await open(chemin, "wx", 0o600);
      place = await h.stat();
      await h.close();
    } catch (err) {
      if (code(err) === "EEXIST" || code(err) === "EISDIR") continue;
      return non(tf("Le fichier n'a pas pu être rangé ({0}).", code(err) || "?"));
    }
    const liberer = async () => {
      // Seulement la place vide prise à l'instant, jamais un fichier que quelqu'un y aurait mis.
      const s = await lstat(chemin).catch(() => null);
      if (s?.isFile() && s.size === 0 && s.ino === place.ino) await unlink(chemin).catch(() => undefined);
    };
    try {
      const s = await lstat(chemin);
      if (!s.isFile() || s.size !== 0 || replier(await realpath(cible.valeur)) !== replier(cible.valeur)) continue;
      await rename(origine, chemin);
      const r = await lstat(chemin);
      return { ok: true, valeur: { nom, taille: r.size, date: Math.trunc(r.mtimeMs) } };
    } catch (err) {
      await liberer();
      return non(code(err) === "EBUSY" || code(err) === "EPERM" ? t("Le fichier est ouvert dans un autre logiciel : il n'a pas été déplacé.") : tf("Le fichier n'a pas pu être rangé ({0}).", code(err) || "?"));
    }
  }
  return non(t("Trop de fichiers portent déjà ce nom."));
}

/**
 * Où en est un déplacement interrompu par un arrêt ? Le fichier est reconnu à sa
 * taille et à sa date, que le renommage ne change pas : un autre du même nom, arrivé
 * depuis, n'est pas pris pour lui. `absent` : le dossier lui-même ne répond pas.
 */
export async function ouEnEst(d: { dossier: string; de: string; sous: string; nom: string; taille: number; date: number }): Promise<{ etat: "a-faire" | "inconnu" | "absent" } | { etat: "fait"; nom: string }> {
  const juge = await jugerDossier(d.dossier, false);
  if (!juge.ok) return { etat: "absent" };
  const est = async (...p: string[]) => {
    const s = await lstat(join(juge.valeur.chemin, ...p)).catch(() => null);
    return s?.isFile() === true && s.size === d.taille && Math.trunc(s.mtimeMs) === d.date;
  };
  if (await est(d.de)) return { etat: "a-faire" };
  for (let n = 1; n <= 50; n++) if (await est(d.sous, numerote(d.nom, n))) return { etat: "fait", nom: numerote(d.nom, n) };
  return { etat: "inconnu" };
}
