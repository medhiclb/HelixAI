import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Où OpenCode range ses sessions quand le dossier habituel l'empêche de démarrer.
 *
 * OpenCode garde ses données dans `~/.local/share/opencode`, commun à Helix et
 * à l'usage que la personne en fait elle-même. Reproduit le 23/12/2026 avec
 * OpenCode 1.18.32 sur macOS : une base abîmée (« file is not a database ») ou
 * dont les tables ne correspondent pas à son suivi des migrations (« table
 * `session` already exists ») l'arrête au démarrage avec le code 1, à chaque
 * essai ; un dossier où le compte n'a pas le droit d'écrire fait échouer jusqu'à
 * `opencode --version`, et Helix le disait alors « pas installé ».
 *
 * On ne répare ni n'efface rien chez la personne : ses sessions de terminal y
 * sont peut-être encore récupérables. Helix redémarre OpenCode avec un dossier
 * à lui, et s'en souvient tant qu'il existe.
 */

const racine = () => join(process.env.HELIX_DATA_DIR ?? join(homedir(), ".helix", "data"), "opencode");
const temoin = () => join(racine(), "donnees-separees");

/** Les dossiers qu'OpenCode crée dès son lancement, et ce que prendrait tout programme sans ces variables. */
const DOSSIERS = {
  XDG_DATA_HOME: { nom: "donnees", habituel: [".local", "share"] },
  XDG_STATE_HOME: { nom: "etat", habituel: [".local", "state"] },
  XDG_CACHE_HOME: { nom: "cache", habituel: [".cache"] },
} as const;

/** Helix utilise-t-il ses propres données pour OpenCode sur cette machine ? */
export const donneesSeparees = (): boolean => existsSync(temoin());

export function reglerDonneesSeparees(oui: boolean): void {
  if (!oui) {
    rmSync(temoin(), { force: true });
    return;
  }
  mkdirSync(racine(), { recursive: true, mode: 0o700 });
  writeFileSync(temoin(), `${new Date().toISOString()}\n`, { mode: 0o600 });
}

/** L'environnement qui envoie OpenCode vers les dossiers de Helix. */
export function dossiersSepares(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [variable, { nom }] of Object.entries(DOSSIERS)) {
    const dossier = join(racine(), "prive", nom);
    mkdirSync(dossier, { recursive: true, mode: 0o700 });
    env[variable] = dossier;
  }
  return env;
}

/**
 * Ce que les commandes de l'agent doivent retrouver : npm, pip ou git rangent
 * leur cache et leurs données là où la personne les a, pas chez Helix.
 */
export function dossiersRendus(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(DOSSIERS).map(([variable, { habituel }]) => [variable, process.env[variable] || join(homedir(), ...habituel)]),
  );
}

/**
 * Cette sortie d'erreur met-elle en cause les données d'OpenCode ?
 *
 * Volontairement étroit : passer à des données séparées cache les anciennes
 * sessions de Code. On ne le fait pas pour une panne qui n'a rien à voir (port,
 * mémoire, configuration).
 */
export function panneDeDonnees(sortie: string): boolean {
  return /not a database|database disk image is malformed|table .+ already exists|no such (table|column)|duplicate column|SQLITE_(CORRUPT|NOTADB|READONLY|CANTOPEN|IOERR)|unable to open database|readonly database|(EACCES|EPERM|EROFS|ENOTDIR|EEXIST)\b.*(opencode|\.local|\.cache)/i.test(sortie);
}
