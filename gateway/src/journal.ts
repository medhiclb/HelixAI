import { homedir } from "node:os";
import { format } from "node:util";
import { masquer as masquerCles } from "./codexGarde.ts";

/**
 * Le journal de l'instance, lisible depuis Réglages (23/12/2026).
 *
 * Plusieurs messages d'erreur renvoyaient à « consultez les journaux dans
 * Réglages », où rien ne les montrait : ils n'existaient que dans un fichier du
 * poste (`passerelle.log`, écrit par l'application de bureau), et nulle part
 * pour une instance ouverte dans un navigateur ou lancée par Docker.
 *
 * Les dernières lignes sont donc gardées ici, **en mémoire seulement** : rien
 * de plus n'est écrit sur le disque, et un redémarrage les oublie. Chaque ligne
 * est masquée avant d'être gardée, pas au moment d'être lue : ce qu'on montre
 * est aussi ce qu'on copie dans un ticket public.
 */

export type NiveauJournal = "info" | "avertissement" | "erreur";

export interface LigneJournal {
  /** Croît d'une ligne à l'autre : l'écran s'en sert pour ne demander que la suite. */
  n: number;
  quand: string;
  niveau: NiveauJournal;
  texte: string;
}

/** Deux mille lignes de cinq cents caractères : un mégaoctet au plus, et plusieurs heures d'usage courant. */
const LIGNES_GARDEES = 2000;
const LONGUEUR_LIGNE = 500;

const lignes: LigneJournal[] = [];
let suivant = 1;

/** Ce qui n'a rien à faire dans un texte qu'on va coller ailleurs : secrets, adresses mail, nom du compte de la machine. */
export function masquerLigne(texte: string): string {
  const maison = homedir();
  const sansMaison = maison.length > 3 ? texte.split(maison).join("~") : texte;
  return masquerCles(
    sansMaison
      .replace(/\b(Bearer|Basic)\s+[^\s"',;]+/gi, "$1 [masqué]")
      .replace(/:\/\/[^\s/@:]+:[^\s/@]+@/g, "://[masqué]@")
      .replace(/((?:token|jeton|code|cle|key|secret|password|passwd|mot_de_passe)["']?\s*[=:]\s*["']?)[^\s"'&,;]{6,}/gi, "$1[masqué]")
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[adresse masquée]"),
  );
}

/** Range un message, une entrée par ligne de texte. */
export function noterJournal(niveau: NiveauJournal, message: string): void {
  // Les couleurs de terminal d'OpenCode et de llama.cpp se liraient « [91m ».
  const propre = message.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
  for (const brute of propre.split(/\r?\n/)) {
    if (!brute.trim()) continue;
    lignes.push({ n: suivant++, quand: new Date().toISOString(), niveau, texte: masquerLigne(brute.slice(0, LONGUEUR_LIGNE)) });
  }
  if (lignes.length > LIGNES_GARDEES) lignes.splice(0, lignes.length - LIGNES_GARDEES);
}

/** Les lignes gardées après `depuis`, de la plus ancienne à la plus récente. */
export function lireJournal(depuis = 0): LigneJournal[] {
  return lignes.filter((l) => l.n > depuis);
}

/**
 * Suit la console de la passerelle, sans rien lui retirer : la sortie habituelle
 * (fichier du poste, `docker logs`) reste la même, une copie masquée est gardée.
 */
function suivreLaConsole(): void {
  const niveaux = { log: "info", info: "info", warn: "avertissement", error: "erreur" } as const;
  for (const [nom, niveau] of Object.entries(niveaux) as [keyof typeof niveaux, NiveauJournal][]) {
    const originale = console[nom].bind(console);
    console[nom] = (...args: unknown[]) => {
      originale(...args);
      try {
        noterJournal(niveau, format(...args));
      } catch {
        /* un objet qui refuse d'être écrit ne doit pas arrêter ce qui le signalait */
      }
    };
  }
}

suivreLaConsole();
