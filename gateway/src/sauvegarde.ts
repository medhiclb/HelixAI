import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { access, mkdir, open, readdir, readFile, realpath, rename, rm, stat, statfs, unlink, writeFile, type FileHandle } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { COLLECTIONS, COLLECTIONS_INTERNES, db } from "./db.ts";
import { deployment } from "./deployment.ts";
import { t, tf } from "./langue.ts";
import { DOSSIER_RESTAURATION, dossierDonnees, horsSauvegarde, PREFIXE_AVANT, RESULTAT, type Pret } from "./restaurationDemarrage.ts";
import { chiffrer, cleDonnees, dechiffrer, envelopperCle, FICHIER_CLE_RESTAUREE } from "./secret.ts";

/**
 * Sauvegarder l'instance, et la remettre en place (24/12/2026).
 *
 * Un seul fichier par sauvegarde, chiffré par une phrase que l'administrateur
 * choisit : une copie oubliée sur un disque externe ne livre rien. Il contient
 * la clé des données de l'instance : c'est ce qui permet de le restaurer sur un
 * ordinateur neuf, là où recopier le dossier à la main ne rendait que des
 * fichiers illisibles (la clé est dans le trousseau).
 *
 * L'instance continue de tourner pendant la copie : ses fichiers sont remplacés
 * d'un coup (écrits à côté puis renommés), chacun est donc lu entier ; les bases
 * SQLite passent par leur propre copie en ligne.
 *
 * Une sauvegarde n'est annoncée réussie qu'une fois relue en entier. Les
 * anciennes ne sont effacées qu'après.
 *
 * Format : « HELIXSAV1 », longueur puis en-tête JSON en clair (sel, date), puis
 * des tranches [nature][longueur][iv][étiquette][données], AES-256-GCM, chacune
 * liée à l'en-tête et à son rang ; la dernière porte la taille totale. À
 * l'intérieur, pour chaque fichier : [longueur du nom][nom], des morceaux
 * [longueur][octets], puis une longueur nulle ; un nom vide termine tout.
 */

const MAGIE = Buffer.from("HELIXSAV1\n", "latin1");
const EXTENSION = ".sauvegarde";
const TRANCHE = 4 * 1024 * 1024;
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
export const PHRASE_MIN = 12;
const NOM_CLE = "\u0000cle";
const PLACE = "sauvegarde.json";

export class ErreurSauvegarde extends Error {
  statut: number;
  constructor(statut: number, message: string) {
    super(message);
    this.statut = statut;
  }
}

interface Reglage {
  active: boolean;
  dossier: string;
  /** « HH:MM », à l'heure de la machine. */
  heure: string;
  garder: number;
  /** Repère de l'instance dans le nom des fichiers : deux instances peuvent partager un disque, chacune ne fait le ménage que chez elle. */
  repere: string;
  sel: string;
  cle: string;
  /** Dernière réussite, dernier échec, dernier essai. */
  reussie?: { le: string; nom: string; octets: number; fichiers: number; nonLus: string[] };
  echec?: { le: string; message: string };
  essai?: string;
}

interface Entete {
  v: 1;
  le: string;
  sel: string;
  genre: "fichiers" | "postgres";
}

export interface Avancement {
  quoi: "sauvegarde" | "verification" | "restauration";
  fait: number;
  total: number;
}
let avancement: Avancement | null = null;

const cheminReglage = () => join(dossierDonnees(), PLACE);

async function lireReglage(): Promise<Reglage | null> {
  let f: FileHandle;
  try {
    f = await open(cheminReglage(), "r");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  try {
    return dechiffrer(JSON.parse(await f.readFile("utf8")), PLACE) as Reglage;
  } finally {
    await f.close();
  }
}

async function ecrireReglage(r: Reglage): Promise<void> {
  const temp = `${cheminReglage()}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(temp, JSON.stringify(chiffrer(r, PLACE)), { mode: 0o600 });
  await rename(temp, cheminReglage());
}

const deriver = (phrase: string, sel: Buffer): Promise<Buffer> =>
  new Promise((ok, non) => scrypt(phrase.normalize("NFKC"), sel, 32, SCRYPT, (e, k) => (e ? non(e) : ok(k))));

/* ------------------------------ les tranches ------------------------------ */

const associees = (entete: Buffer, nature: number, rang: number) =>
  Buffer.concat([createHash("sha256").update(entete).digest(), Buffer.from(`${nature}#${rang}`)]);

class Scelleur {
  private tampon: Buffer[] = [];
  private taille = 0;
  private rang = 0;
  private total = 0;
  // Champs écrits à la main : Node lit ce fichier tel quel et ne connaît pas les « parameter properties ».
  private f: FileHandle;
  private cle: Buffer;
  private entete: Buffer;
  constructor(f: FileHandle, cle: Buffer, entete: Buffer) {
    this.f = f;
    this.cle = cle;
    this.entete = entete;
  }
  async ecrire(b: Buffer): Promise<void> {
    this.tampon.push(b);
    this.taille += b.length;
    this.total += b.length;
    if (this.taille < TRANCHE) return;
    const tout = Buffer.concat(this.tampon, this.taille);
    let i = 0;
    for (; tout.length - i >= TRANCHE; i += TRANCHE) await this.sceller(1, tout.subarray(i, i + TRANCHE));
    this.tampon = [tout.subarray(i)];
    this.taille = tout.length - i;
  }
  /** Une première tranche vide : elle seule dit si la phrase est la bonne, un fichier abîmé plus loin ne se confond pas avec une erreur de frappe. */
  temoin(): Promise<void> {
    return this.sceller(1, Buffer.alloc(0));
  }
  async finir(): Promise<void> {
    if (this.taille > 0) await this.sceller(1, Buffer.concat(this.tampon, this.taille));
    const n = Buffer.alloc(8);
    n.writeBigUInt64BE(BigInt(this.total));
    await this.sceller(2, n);
  }
  private async sceller(nature: number, donnees: Buffer): Promise<void> {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.cle, iv);
    c.setAAD(associees(this.entete, nature, this.rang++));
    const corps = Buffer.concat([c.update(donnees), c.final()]);
    const tete = Buffer.alloc(5);
    tete.writeUInt8(nature, 0);
    tete.writeUInt32BE(corps.length, 1);
    await this.f.writev([tete, iv, c.getAuthTag(), corps]);
  }
}

async function lireExactement(f: FileHandle, n: number): Promise<Buffer | null> {
  const b = Buffer.alloc(n);
  let lus = 0;
  while (lus < n) {
    const { bytesRead } = await f.read(b, lus, n - lus);
    if (bytesRead === 0) return null;
    lus += bytesRead;
  }
  return b;
}

const abimee = () => new ErreurSauvegarde(422, t("Cette sauvegarde est abîmée ou incomplète. Essayez-en une autre."));

async function lireEntete(f: FileHandle): Promise<{ entete: Entete; brut: Buffer }> {
  const pas = () => new ErreurSauvegarde(422, t("Ce fichier n'est pas une sauvegarde de l'instance."));
  const debut = await lireExactement(f, MAGIE.length + 4);
  if (!debut || !debut.subarray(0, MAGIE.length).equals(MAGIE)) throw pas();
  const n = debut.readUInt32BE(MAGIE.length);
  const brut = n <= 4096 ? await lireExactement(f, n) : null;
  if (!brut) throw pas();
  try {
    const entete = JSON.parse(brut.toString("utf8")) as Entete;
    if (entete.v !== 1 || typeof entete.sel !== "string" || typeof entete.le !== "string") throw pas();
    return { entete, brut };
  } catch {
    throw pas();
  }
}

/** Les octets en clair, tranche par tranche, chacune authentifiée avant d'être rendue. */
async function* tranches(f: FileHandle, cle: Buffer, entete: Buffer): AsyncGenerator<Buffer> {
  let total = 0n;
  for (let rang = 0; ; rang++) {
    const tete = await lireExactement(f, 33);
    if (!tete) throw abimee();
    const nature = tete.readUInt8(0);
    const longueur = tete.readUInt32BE(1);
    const corps = (nature === 1 || nature === 2) && longueur <= TRANCHE ? await lireExactement(f, longueur) : null;
    if (!corps) throw abimee();
    let clair: Buffer;
    try {
      const d = createDecipheriv("aes-256-gcm", cle, tete.subarray(5, 17), { authTagLength: 16 });
      d.setAAD(associees(entete, nature, rang));
      d.setAuthTag(tete.subarray(17, 33));
      clair = Buffer.concat([d.update(corps), d.final()]);
    } catch {
      // La première est le témoin : la phrase. Les suivantes : le fichier.
      throw rang === 0 ? new ErreurSauvegarde(403, t("Cette phrase n'ouvre pas la sauvegarde.")) : abimee();
    }
    if (nature === 2) {
      if (clair.length !== 8 || clair.readBigUInt64BE(0) !== total || (await lireExactement(f, 1))) throw abimee();
      return;
    }
    total += BigInt(clair.length);
    yield clair;
  }
}

/** Le contenu d'une sauvegarde, fichier par fichier. `sur` reçoit le nom, puis rend où mettre les octets. */
async function parcourir(f: FileHandle, cle: Buffer, brut: Buffer, sur: (nom: string) => Promise<{ ecrire: (b: Buffer) => Promise<unknown>; fermer: () => Promise<unknown> }>): Promise<void> {
  const source = tranches(f, cle, brut);
  let reste: Buffer = Buffer.alloc(0);
  const prendre = async (n: number): Promise<Buffer> => {
    const bouts = [reste];
    let taille = reste.length;
    while (taille < n) {
      const s = await source.next();
      if (s.done) throw abimee();
      bouts.push(s.value);
      taille += s.value.length;
    }
    const tout = bouts.length === 1 ? reste : Buffer.concat(bouts, taille);
    reste = tout.subarray(n);
    return tout.subarray(0, n);
  };
  for (;;) {
    const n = (await prendre(4)).readUInt32BE(0);
    if (n === 0) break;
    if (n > 8192) throw abimee();
    const sortie = await sur((await prendre(n)).toString("utf8"));
    try {
      for (;;) {
        const m = (await prendre(4)).readUInt32BE(0);
        if (m === 0) break;
        if (m > TRANCHE) throw abimee();
        await sortie.ecrire(await prendre(m));
      }
    } finally {
      await sortie.fermer();
    }
  }
  // La dernière tranche, qui dit la taille totale, doit suivre : sans elle, le fichier est tronqué.
  if (reste.length > 0 || !(await source.next()).done) throw abimee();
}

/* ------------------------------ sauvegarder ------------------------------- */

interface AFaire { chemin: string; nom: string; octets: number }

/** Refaits par l'instance ou par le moteur lui-même : les prendre triplerait chaque sauvegarde. */
const REFAITS = new Set(["opencode/node_modules", "openclaw/cache", "openclaw/tmp", "openclaw/journaux"]);
const PASSAGER = /\.(tmp|partiel|lock|sock)$|\.partiel-[0-9a-f]+$|-(wal|shm|journal)$/;

async function lister(racine: string): Promise<AFaire[]> {
  const liste: AFaire[] = [];
  const visiter = async (dossier: string, prefixe: string): Promise<void> => {
    for (const e of await readdir(dossier, { withFileTypes: true })) {
      const nom = prefixe ? `${prefixe}/${e.name}` : e.name;
      // `cle-restauree` n'a de sens qu'avec la clé de cette machine ; la clé des données, elle, est dans la sauvegarde.
      if (!prefixe && (horsSauvegarde(e.name) || e.name === FICHIER_CLE_RESTAUREE)) continue;
      const chemin = join(dossier, e.name);
      // Les liens ne sont pas suivis : ils pourraient mener hors du dossier des données.
      if (e.isDirectory()) { if (!REFAITS.has(nom)) await visiter(chemin, nom); }
      else if (e.isFile() && !PASSAGER.test(e.name)) liste.push({ chemin, nom, octets: (await stat(chemin).catch(() => null))?.size ?? 0 });
    }
  };
  await visiter(racine, "");
  return liste;
}

/** Une base SQLite ouverte ne se copie pas comme un fichier : ses dernières écritures sont à côté. Sa propre copie en ligne les réunit. */
async function copieSqlite(chemin: string, tmp: string): Promise<string | null> {
  const f = await open(chemin, "r");
  try {
    const debut = await lireExactement(f, 16);
    if (debut?.toString("latin1") !== "SQLite format 3\u0000") return null;
  } finally {
    await f.close();
  }
  const { DatabaseSync, backup } = (await import("node:sqlite")) as unknown as {
    DatabaseSync: new (p: string, o: { readOnly: boolean }) => { close: () => void };
    backup: (base: unknown, vers: string) => Promise<unknown>;
  };
  const copie = join(tmp, randomBytes(8).toString("hex"));
  const base = new DatabaseSync(chemin, { readOnly: true });
  try {
    await backup(base, copie);
  } finally {
    base.close();
  }
  return copie;
}

const placeLibre = async (dossier: string) => { const s = await statfs(dossier); return s.bavail * s.bsize; };
const go = (n: number) => (n / 1024 ** 3).toFixed(1);

async function creer(r: Reglage): Promise<NonNullable<Reglage["reussie"]>> {
  const racine = dossierDonnees();
  await verifierDossier(r.dossier);
  const liste = await lister(racine);
  const total = liste.reduce((n, f) => n + f.octets, 0);
  const libre = await placeLibre(r.dossier);
  if (libre < total * 1.02 + 50 * 1024 * 1024) {
    throw new ErreurSauvegarde(507, tf("Il manque de la place sur le disque de sauvegarde : {0} Go nécessaires, {1} Go libres.", go(total), go(libre)));
  }
  const tmp = join(racine, ".sauvegarde-tmp");
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { mode: 0o700 });

  const maintenant = new Date();
  const pg = Boolean(deployment().database);
  const entete: Entete = { v: 1, le: maintenant.toISOString(), sel: r.sel, genre: pg ? "postgres" : "fichiers" };
  const brut = Buffer.from(JSON.stringify(entete));
  const deux = (n: number) => String(n).padStart(2, "0");
  const nom = `helix-${r.repere}-${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}-${deux(maintenant.getHours())}${deux(maintenant.getMinutes())}${deux(maintenant.getSeconds())}${EXTENSION}`;
  const partiel = join(r.dossier, `${nom}.partiel`);
  const nonLus: string[] = [];
  let fichiers = 0;
  avancement = { quoi: "sauvegarde", fait: 0, total };
  const cle = Buffer.from(r.cle, "base64");
  try {
    const f = await open(partiel, "wx", 0o600);
    try {
      const n = Buffer.alloc(4);
      n.writeUInt32BE(brut.length);
      await f.writev([MAGIE, n, brut]);
      const s = new Scelleur(f, cle, brut);
      await s.temoin();
      const long = (v: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(v); return b; };
      const nommer = async (texte: string) => { const b = Buffer.from(texte, "utf8"); await s.ecrire(long(b.length)); await s.ecrire(b); };
      const memoire = async (texte: string, octets: Buffer) => {
        await nommer(texte);
        for (let i = 0; i < octets.length; i += TRANCHE) { const m = octets.subarray(i, i + TRANCHE); await s.ecrire(long(m.length)); await s.ecrire(m); }
        await s.ecrire(long(0));
      };

      const cleInstance = cleDonnees();
      await memoire(NOM_CLE, cleInstance ?? Buffer.alloc(0));
      if (pg) {
        for (const c of [...COLLECTIONS, ...COLLECTIONS_INTERNES]) {
          const v = await db().read(c);
          if (v !== null && v !== undefined) await memoire(`\u0000base/${c}`, Buffer.from(JSON.stringify(v)));
        }
      }
      for (const x of liste) {
        let source: FileHandle | null = null;
        let copie: string | null = null;
        try {
          if (/\.(db|sqlite3?)$/.test(x.nom)) copie = await copieSqlite(x.chemin, tmp);
          source = await open(copie ?? x.chemin, "r");
        } catch (err) {
          // Effacé entre-temps : ce n'est pas une perte. Illisible : on le dit.
          if ((err as NodeJS.ErrnoException).code !== "ENOENT") nonLus.push(x.nom);
          if (copie) await rm(copie, { force: true });
          continue;
        }
        try {
          await nommer(x.nom);
          for (;;) {
            const bloc = Buffer.allocUnsafe(1024 * 1024);
            const { bytesRead } = await source.read(bloc, 0, bloc.length);
            if (bytesRead === 0) break;
            await s.ecrire(long(bytesRead));
            await s.ecrire(bloc.subarray(0, bytesRead));
          }
          await s.ecrire(long(0));
          fichiers++;
        } finally {
          await source.close();
          if (copie) await rm(copie, { force: true });
        }
        avancement.fait += x.octets;
      }
      await s.ecrire(long(0));
      await s.finir();
      await f.sync();
    } finally {
      await f.close();
    }

    // Relue en entier : un disque qui a mal écrit se découvre maintenant, pas le jour où l'on en a besoin.
    const taille = (await stat(partiel)).size;
    avancement = { quoi: "verification", fait: 0, total: taille };
    await relire(partiel, cle);
    await rename(partiel, join(r.dossier, nom));
    return { le: maintenant.toISOString(), nom, octets: taille, fichiers, nonLus: nonLus.slice(0, 20) };
  } finally {
    avancement = null;
    await rm(partiel, { force: true }).catch(() => undefined);
    await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function relire(chemin: string, cle: Buffer): Promise<void> {
  const f = await open(chemin, "r");
  try {
    const { brut } = await lireEntete(f);
    await parcourir(f, cle, brut, async () => ({
      ecrire: async (b) => { if (avancement) avancement.fait += b.length; },
      fermer: async () => undefined,
    }));
  } finally {
    await f.close();
  }
}

/** Ne garde que les plus récentes de cette instance. Jamais appelé après un échec. */
async function menage(r: Reglage): Promise<void> {
  const debut = `helix-${r.repere}-`;
  const miennes = (await readdir(r.dossier)).filter((n) => n.startsWith(debut) && n.endsWith(EXTENSION)).sort().reverse();
  for (const n of miennes.slice(r.garder)) await unlink(join(r.dossier, n)).catch(() => undefined);
}

/**
 * Le dossier où écrire : il doit exister. Le créer serait un piège : un disque
 * externe débranché laisse un chemin vide, et la sauvegarde remplirait le disque
 * de l'ordinateur en croyant être à l'abri.
 */
async function verifierDossier(brut: unknown): Promise<string> {
  if (typeof brut !== "string" || !isAbsolute(brut) || brut.length > 1000) throw new ErreurSauvegarde(400, t("Indiquez le chemin complet d'un dossier."));
  let dossier: string;
  try {
    dossier = await realpath(resolve(brut));
    if (!statSync(dossier).isDirectory()) throw new Error("pas un dossier");
  } catch {
    throw new ErreurSauvegarde(409, t("Le dossier de sauvegarde est introuvable. Si c'est un disque externe ou un partage réseau, vérifiez qu'il est branché."));
  }
  const donnees = await realpath(dossierDonnees());
  const dedans = relative(donnees, dossier);
  if (dedans === "" || (!dedans.startsWith(`..${sep}`) && dedans !== ".." && !isAbsolute(dedans))) {
    throw new ErreurSauvegarde(400, t("Ce dossier est celui des données elles-mêmes : choisissez-en un autre, de préférence sur un autre disque."));
  }
  try {
    await access(dossier, constants.W_OK);
    const essai = join(dossier, `.helix-essai-${randomBytes(4).toString("hex")}`);
    await writeFile(essai, "");
    await unlink(essai);
  } catch {
    throw new ErreurSauvegarde(409, t("L'instance ne peut pas écrire dans ce dossier."));
  }
  return dossier;
}

/* ------------------------------- l'écran ---------------------------------- */

let enCours = false;

export async function etat(): Promise<Record<string, unknown>> {
  const r = await lireReglage();
  return {
    configuree: Boolean(r),
    ...(r ? { active: r.active, dossier: r.dossier, heure: r.heure, garder: r.garder, reussie: r.reussie ?? null, echec: r.echec ?? null } : {}),
    avancement,
    enCours,
    restauration: await resultatRestauration(),
  };
}

export async function regler(d: { active?: unknown; dossier?: unknown; heure?: unknown; garder?: unknown; phrase?: unknown }): Promise<void> {
  if (enCours) throw occupee();
  const ancien = await lireReglage();
  const dossier = d.dossier === undefined && ancien ? ancien.dossier : await verifierDossier(d.dossier);
  const heure = d.heure ?? ancien?.heure ?? "02:30";
  if (typeof heure !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(heure)) throw new ErreurSauvegarde(400, t("Indiquez une heure."));
  const garder = d.garder ?? ancien?.garder ?? 7;
  if (typeof garder !== "number" || !Number.isInteger(garder) || garder < 1 || garder > 365) throw new ErreurSauvegarde(400, t("Gardez entre 1 et 365 sauvegardes."));
  let { sel, cle } = ancien ?? { sel: "", cle: "" };
  if (d.phrase !== undefined || !ancien) {
    if (typeof d.phrase !== "string" || d.phrase.trim().length < PHRASE_MIN || d.phrase.length > 500) {
      throw new ErreurSauvegarde(400, tf("La phrase de sauvegarde fait au moins {0} caractères.", PHRASE_MIN));
    }
    const s = randomBytes(16);
    sel = s.toString("base64");
    cle = (await deriver(d.phrase.trim(), s)).toString("base64");
  }
  await ecrireReglage({
    ...(ancien ?? { repere: randomBytes(4).toString("hex") }),
    active: typeof d.active === "boolean" ? d.active : (ancien?.active ?? true),
    dossier, heure, garder, sel, cle,
  });
}

const occupee = () => new ErreurSauvegarde(409, t("Une sauvegarde ou une restauration est déjà en cours."));

/** Lance une sauvegarde. Rend la main quand elle est finie, relue, et notée. */
export async function sauvegarder(): Promise<NonNullable<Reglage["reussie"]>> {
  if (enCours) throw occupee();
  enCours = true;
  try {
    const r = await lireReglage();
    if (!r) throw new ErreurSauvegarde(409, t("Choisissez d'abord où sauvegarder."));
    const le = new Date().toISOString();
    try {
      const reussie = await creer(r);
      await menage(r).catch((err: unknown) => console.error("[sauvegarde] ménage :", err instanceof Error ? err.message : err));
      const { echec: _, ...sans } = r;
      await ecrireReglage({ ...sans, reussie, essai: le });
      return reussie;
    } catch (err) {
      const connue = err instanceof ErreurSauvegarde;
      if (!connue) console.error("[sauvegarde]", err instanceof Error ? err.message : err);
      const message = connue ? err.message : t("La sauvegarde n'a pas pu être écrite. Vérifiez le disque, puis réessayez.");
      await ecrireReglage({ ...r, echec: { le, message }, essai: le });
      throw connue ? err : new ErreurSauvegarde(500, message);
    }
  } finally {
    enCours = false;
  }
}

/**
 * Faut-il sauvegarder maintenant ? Une fois passée l'heure dite, si rien n'a
 * réussi depuis. Un ordinateur éteint la nuit rattrape donc au réveil ; un échec
 * se retente au bout d'une heure, pas en boucle.
 */
export function estDue(r: Pick<Reglage, "active" | "heure" | "reussie" | "essai">, maintenant: Date): boolean {
  if (!r.active) return false;
  const [h, m] = r.heure.split(":").map(Number);
  const prevue = new Date(maintenant);
  prevue.setHours(h!, m!, 0, 0);
  if (prevue > maintenant) prevue.setDate(prevue.getDate() - 1);
  if (r.reussie && Date.parse(r.reussie.le) >= prevue.getTime()) return false;
  return !r.essai || maintenant.getTime() - Date.parse(r.essai) >= 3_600_000 || Date.parse(r.essai) > maintenant.getTime();
}

/** Chaque minute. Dix minutes de grâce au démarrage : la machine a mieux à faire. */
export function demarrer(noter: (ok: boolean, detail: Record<string, unknown>) => void): void {
  const debut = Date.now();
  setInterval(() => {
    if (enCours || Date.now() - debut < Number(process.env.HELIX_SAUVEGARDE_GRACE_MS ?? 600_000)) return;
    void (async () => {
      const r = await lireReglage();
      if (!r || !estDue(r, new Date())) return;
      await sauvegarder().then(
        (s) => noter(true, { nom: s.nom, octets: s.octets, fichiers: s.fichiers }),
        (err: unknown) => noter(false, { motif: err instanceof Error ? err.message : String(err) }),
      );
    })().catch((err: unknown) => console.error("[sauvegarde]", err instanceof Error ? err.message : err));
  }, Number(process.env.HELIX_SAUVEGARDE_PAS_MS) || 60_000).unref();
}

/** Les sauvegardes d'un dossier, de la plus récente à la plus ancienne. Sans phrase : seul l'en-tête, en clair, est lu. */
export async function trouver(brut: unknown): Promise<{ nom: string; le: string; octets: number }[]> {
  if (typeof brut !== "string" || !isAbsolute(brut)) throw new ErreurSauvegarde(400, t("Indiquez le chemin complet d'un dossier."));
  let noms: string[];
  try {
    noms = await readdir(resolve(brut));
  } catch {
    throw new ErreurSauvegarde(409, t("Le dossier de sauvegarde est introuvable. Si c'est un disque externe ou un partage réseau, vérifiez qu'il est branché."));
  }
  const vues: { nom: string; le: string; octets: number }[] = [];
  for (const nom of noms.filter((n) => n.endsWith(EXTENSION)).slice(0, 500)) {
    const f = await open(join(resolve(brut), nom), "r").catch(() => null);
    if (!f) continue;
    try {
      vues.push({ nom, le: (await lireEntete(f)).entete.le, octets: (await f.stat()).size });
    } catch {
      /* autre chose, qui porte la même extension */
    } finally {
      await f.close();
    }
  }
  return vues.sort((a, b) => b.le.localeCompare(a.le));
}

/* -------------------------------- restaurer -------------------------------- */

/** Un nom de fichier de la sauvegarde ne sort jamais du dossier où on le pose, même si le fichier a été fabriqué exprès. */
export function nomSur(nom: string): boolean {
  if (!nom || nom.includes("\\") || nom.includes("\u0000") || nom.startsWith("/") || /^[a-z]:/i.test(nom)) return false;
  const parts = nom.split("/");
  return parts.every((p) => p !== "" && p !== "." && p !== "..") && !horsSauvegarde(parts[0]!) && parts[0] !== FICHIER_CLE_RESTAUREE;
}

/**
 * Prépare la restauration : tout est lu, vérifié et posé à côté. Rien de ce qui
 * tourne n'est touché ; l'échange se fait au redémarrage
 * (restaurationDemarrage.ts), que l'appelant déclenche.
 */
export async function preparerRestauration(dossier: unknown, nom: unknown, phrase: unknown, par: string): Promise<void> {
  if (enCours) throw occupee();
  if (typeof dossier !== "string" || !isAbsolute(dossier) || typeof nom !== "string" || basename(nom) !== nom || !nom.endsWith(EXTENSION)) {
    throw new ErreurSauvegarde(400, t("Choisissez une sauvegarde."));
  }
  if (typeof phrase !== "string" || !phrase.trim() || phrase.length > 500) throw new ErreurSauvegarde(400, t("Saisissez la phrase de sauvegarde."));
  enCours = true;
  const racine = dossierDonnees();
  const prepare = join(racine, DOSSIER_RESTAURATION);
  let pret = false;
  try {
    const f = await open(join(resolve(dossier), nom), "r").catch(() => { throw new ErreurSauvegarde(404, t("Cette sauvegarde est introuvable.")); });
    try {
      const { entete, brut } = await lireEntete(f);
      if (entete.genre === "postgres" || deployment().database) {
        if (entete.genre !== "postgres" || !deployment().database) {
          throw new ErreurSauvegarde(409, t("Cette sauvegarde et cette instance ne rangent pas leurs données au même endroit (fichiers ou PostgreSQL) : elle ne peut pas être restaurée ici."));
        }
      }
      const taille = (await f.stat()).size;
      const libre = await placeLibre(racine);
      if (libre < taille * 1.02 + 200 * 1024 * 1024) {
        throw new ErreurSauvegarde(507, tf("Il manque de la place sur cet ordinateur : {0} Go nécessaires, {1} Go libres.", go(taille), go(libre)));
      }
      const cle = await deriver(phrase.trim(), Buffer.from(entete.sel, "base64"));
      await rm(prepare, { recursive: true, force: true });
      await mkdir(join(prepare, "contenu"), { recursive: true, mode: 0o700 });
      avancement = { quoi: "restauration", fait: 0, total: taille };
      let cleInstance: Buffer | null = null;
      const base: [string, unknown][] = [];
      await parcourir(f, cle, brut, async (chemin) => {
        if (chemin === NOM_CLE || chemin.startsWith("\u0000base/")) {
          const bouts: Buffer[] = [];
          return {
            ecrire: async (b) => bouts.push(Buffer.from(b)),
            fermer: async () => {
              const tout = Buffer.concat(bouts);
              if (chemin === NOM_CLE) cleInstance = tout;
              else base.push([chemin.slice(6), JSON.parse(tout.toString("utf8"))]);
            },
          };
        }
        if (!nomSur(chemin)) throw abimee();
        const vers = join(prepare, "contenu", ...chemin.split("/"));
        await mkdir(dirname(vers), { recursive: true, mode: 0o700 });
        const sortie = await open(vers, "wx", 0o600);
        return { ecrire: async (b) => { await sortie.writeFile(b); if (avancement) avancement.fait += b.length; }, fermer: () => sortie.close() };
      });
      const k = cleInstance as Buffer | null;
      if (!k || (k.length !== 0 && k.length !== 32)) throw abimee();
      if (k.length === 32) {
        if (!cleDonnees()) {
          throw new ErreurSauvegarde(409, t("Cette sauvegarde est chiffrée, et le chiffrement des données est coupé sur cette instance. Rétablissez-le avant de restaurer."));
        }
        const enveloppe = envelopperCle(k);
        if (enveloppe) await writeFile(join(prepare, "contenu", FICHIER_CLE_RESTAUREE), enveloppe, { mode: 0o600 });
      }
      const date = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
      const marque: Pret = { avant: `${PREFIXE_AVANT}${date}`, sauvegardeDu: entete.le, par };
      // PostgreSQL : écrit dans la base au redémarrage, une fois la clé en place (remettreBase).
      for (const [c, v] of base) {
        await mkdir(join(prepare, "contenu", BASE), { recursive: true, mode: 0o700 });
        await writeFile(join(prepare, "contenu", BASE, `${c}.json`), JSON.stringify(k.length === 32 ? chiffrer(v, c, k) : v), { mode: 0o600 });
      }
      if (base.length > 0) await writeFile(join(prepare, "contenu", BASE, "avant"), marque.avant, { mode: 0o600 });
      await writeFile(join(prepare, "pret.json"), JSON.stringify(marque), { mode: 0o600 });
      pret = true;
    } finally {
      await f.close();
    }
  } catch (err) {
    if (err instanceof ErreurSauvegarde) throw err;
    console.error("[sauvegarde] restauration :", err instanceof Error ? err.message : err);
    throw new ErreurSauvegarde(500, t("La sauvegarde n'a pas pu être lue jusqu'au bout. Rien n'a été changé."));
  } finally {
    avancement = null;
    if (!pret) {
      await rm(prepare, { recursive: true, force: true }).catch(() => undefined);
      enCours = false;
    }
    // Préparée : `enCours` reste levé jusqu'au redémarrage, une sauvegarde ne doit pas s'intercaler.
  }
}

const BASE = "base-a-remettre";

/**
 * PostgreSQL : au démarrage, après la restauration des fichiers. Chaque
 * collection en place est d'abord recopiée telle quelle (chiffrée) avec les
 * données d'avant ; un arrêt au milieu reprend, sans réécrire cette copie.
 */
export async function remettreBase(): Promise<void> {
  const ici = join(dossierDonnees(), BASE);
  if (!existsSync(ici)) return;
  if (!deployment().database) throw new Error("une base PostgreSQL attend d'être remise en place, et le profil n'en déclare plus.");
  const avant = join(dossierDonnees(), basename((await readFile(join(ici, "avant"), "utf8")).trim()), "base");
  await mkdir(avant, { recursive: true, mode: 0o700 });
  for (const c of [...COLLECTIONS, ...COLLECTIONS_INTERNES]) {
    const actuelle = await db().readRaw(c);
    if (actuelle !== null && actuelle !== undefined) {
      await writeFile(join(avant, `${c}.json`), JSON.stringify(actuelle), { mode: 0o600, flag: "wx" }).catch((err: NodeJS.ErrnoException) => { if (err.code !== "EEXIST") throw err; });
    }
    const remise = await readFile(join(ici, `${c}.json`), "utf8").catch((err: NodeJS.ErrnoException) => { if (err.code === "ENOENT") return null; throw err; });
    if (remise !== null) await db().write(c, dechiffrer(JSON.parse(remise), c));
  }
  await rm(ici, { recursive: true, force: true });
}

/** Ce qu'a donné la dernière restauration, une seule fois : pour le journal d'audit et l'écran. */
export async function resultatRestauration(): Promise<(Pret & { ok: boolean; detail?: string; le: string }) | null> {
  const chemin = join(dossierDonnees(), RESULTAT);
  const brut = await readFile(chemin, "utf8").catch(() => null);
  return brut ? (JSON.parse(brut) as Pret & { ok: boolean; detail?: string; le: string }) : null;
}
export const oublierResultat = () => rm(join(dossierDonnees(), RESULTAT), { force: true });

export const restaurationEnAttente = () => existsSync(join(dossierDonnees(), DOSSIER_RESTAURATION, "pret.json"));
