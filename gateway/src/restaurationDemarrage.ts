import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Met en place une sauvegarde restaurée (sauvegarde.ts, 24/12/2026).
 *
 * Importé en tout premier par index.ts : aucun autre module ne doit avoir ouvert
 * les données. Rien n'est effacé : ce qui était là part dans
 * `avant-restauration-<date>`. Que des renommages, sur le même disque, donc
 * immédiats ; et le travail reprend où il en était si la machine s'éteint au
 * milieu (`pret.json` ne disparaît qu'à la fin, `etape2` dit que l'ancien est
 * déjà de côté).
 */
export const DOSSIER_RESTAURATION = ".restauration";
export const PREFIXE_AVANT = "avant-restauration-";
export const RESULTAT = "restauration-faite.json";

/**
 * Ce qu'une sauvegarde ne prend pas, au premier niveau du dossier des données :
 * tout ce que l'instance retélécharge ou refabrique. Liste de refus et non
 * d'acceptation : un dossier ajouté demain et oublié ici alourdira les
 * sauvegardes, il n'y manquera pas.
 */
export const A_PART = new Set([
  ".cle", ".sauvegarde-tmp", DOSSIER_RESTAURATION, RESULTAT, "instance-port", ".ecran-demande",
  "openclaw-moteur", "openclaw-avant-mise-a-jour", "openclaw.update-captures", "telechargements", "rtk", "dictee", "kokoro", "ocr", "llamacpp",
  "python-moteur", "visual-cpp", "blender-mcp", "rea", "entrainement-moteur", "cowork", "modeles-sur-cette-machine.json",
]);

export const horsSauvegarde = (nom: string) => A_PART.has(nom) || nom.startsWith(PREFIXE_AVANT);

export const dossierDonnees = () => process.env.HELIX_DATA_DIR ?? join(homedir(), ".helix", "data");

export interface Pret {
  /** Nom du dossier où ranger l'ancien, choisi à la préparation pour qu'une reprise retrouve le même. */
  avant: string;
  sauvegardeDu: string;
  par: string;
}

export function mettreEnPlace(racine = dossierDonnees()): void {
  const prepare = join(racine, DOSSIER_RESTAURATION);
  if (!existsSync(prepare)) return;
  let pret: Pret;
  try {
    pret = JSON.parse(readFileSync(join(prepare, "pret.json"), "utf8")) as Pret;
    if (!new RegExp(`^${PREFIXE_AVANT}[0-9-]+$`).test(pret.avant)) throw new Error("nom inattendu");
  } catch {
    // Préparation interrompue : rien n'a été touché, on oublie la copie.
    rmSync(prepare, { recursive: true, force: true });
    return;
  }
  const avant = join(racine, pret.avant);
  const etape2 = join(prepare, "etape2");
  if (!existsSync(etape2)) {
    mkdirSync(avant, { recursive: true, mode: 0o700 });
    const deplaces: string[] = [];
    try {
      for (const nom of readdirSync(racine)) {
        if (horsSauvegarde(nom)) continue;
        renameSync(join(racine, nom), join(avant, nom));
        deplaces.push(nom);
      }
      writeFileSync(etape2, "", { mode: 0o600 });
    } catch (err) {
      // Un fichier tenu par un autre programme : tout revient à sa place, l'instance repart comme avant, et le dit.
      for (const nom of deplaces) renameSync(join(avant, nom), join(racine, nom));
      rmSync(prepare, { recursive: true, force: true });
      noter(racine, { ...pret, ok: false, detail: err instanceof Error ? err.message : String(err) });
      return;
    }
  }
  const contenu = join(prepare, "contenu");
  for (const nom of readdirSync(contenu)) renameSync(join(contenu, nom), join(racine, nom));
  noter(racine, { ...pret, ok: true });
  rmSync(prepare, { recursive: true, force: true });
  console.log(`[helix] sauvegarde du ${pret.sauvegardeDu} restaurée ; les données d'avant sont dans ${pret.avant}.`);
}

function noter(racine: string, r: Pret & { ok: boolean; detail?: string }): void {
  writeFileSync(join(racine, RESULTAT), JSON.stringify({ ...r, le: new Date().toISOString() }), { mode: 0o600 });
}

mettreEnPlace();
