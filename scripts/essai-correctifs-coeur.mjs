/**
 * Correctifs de la revue du cœur de la passerelle (08/12/2026), sans modèle
 * ni OpenClaw installé, dans un dossier de données jetable.
 *  - Mise à jour d'OpenClaw : une sauvegarde interrompue n'est jamais remise
 *    à la place des vraies données ; une sauvegarde entière l'est.
 */
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const d = mkdtempSync(join(tmpdir(), "helix-correctifs-coeur-"));
const donnees = join(d, "donnees");
mkdirSync(donnees, { recursive: true });
process.env.HELIX_DATA_DIR = donnees;
process.env.HOME = d;
process.env.USERPROFILE = d;
const lier = async (source, sortie) => {
  await build({
    entryPoints: [resolve(source)],
    outfile: join(d, sortie),
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "error",
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  });
  return import(join(d, sortie));
};
try {
  const employes = await lier("gateway/src/employes.ts", "employes.mjs");
  const oc = join(donnees, "openclaw");
  const sauvegarde = `${oc}-avant-mise-a-jour`;
  mkdirSync(join(oc, "agents"), { recursive: true });
  writeFileSync(join(oc, "agents", "base.sqlite"), "vraies données");

  // Une sauvegarde laissée par une mise à jour plus ancienne n'est jamais remise.
  mkdirSync(sauvegarde, { recursive: true });
  writeFileSync(join(sauvegarde, ".sauvegarde-complete"), "ancienne");
  await employes.crochetsMiseAJour.retablir();
  assert.equal(readFileSync(join(oc, "agents", "base.sqlite"), "utf8"), "vraies données");
  rmSync(sauvegarde, { recursive: true, force: true });

  // Sauvegarde entière, puis la « nouvelle version » abîme les données : le retour les remet.
  await employes.crochetsMiseAJour.preparer();
  assert.ok(existsSync(join(sauvegarde, ".sauvegarde-complete")), "sauvegarde sans marque");
  assert.ok(!existsSync(`${sauvegarde}-en-cours`), "copie provisoire restée");
  writeFileSync(join(oc, "agents", "base.sqlite"), "migrée et cassée");
  await employes.crochetsMiseAJour.retablir();
  assert.equal(readFileSync(join(oc, "agents", "base.sqlite"), "utf8"), "vraies données");
  assert.ok(!existsSync(sauvegarde) && !existsSync(join(oc, ".sauvegarde-complete")) && !existsSync(`${oc}-ecartee`));

  // Copie interrompue (ici : un fichier illisible, comme un disque plein à mi-chemin) : rien n'est remis.
  if (process.platform !== "win32") {
    writeFileSync(join(oc, "agents", "verrou"), "x");
    chmodSync(join(oc, "agents", "verrou"), 0o000);
    await assert.rejects(employes.crochetsMiseAJour.preparer());
    assert.ok(!existsSync(`${sauvegarde}-en-cours`) && !existsSync(sauvegarde), "copie partielle restée");
    chmodSync(join(oc, "agents", "verrou"), 0o600);
    writeFileSync(join(oc, "agents", "base.sqlite"), "données du jour");
    await employes.crochetsMiseAJour.retablir();
    assert.equal(readFileSync(join(oc, "agents", "base.sqlite"), "utf8"), "données du jour");
  }

  console.log("Correctifs du cœur (08/12/2026) : sauvegarde d'OpenClaw remise seulement entière.");
} finally {
  rmSync(d, { recursive: true, force: true });
}
