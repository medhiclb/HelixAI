/**
 * Correctifs de l'audit du 08/12/2026, sans modèle ni installation.
 *  - REA : les zones protégées jugent toutes les chaînes des arguments
 *    (`input_path` passait la barrière, qui ne lisait que `path`, `source`,
 *    `destination` et `paths`).
 *  - En-têtes privés d'un MCP : une valeur courte ne masque plus chaque
 *    occurrence de ce texte dans les résultats d'outils.
 */
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

const d = mkdtempSync(join(tmpdir(), "helix-correctifs-1208-"));
try {
  await build({ entryPoints: [resolve("gateway/src/zonesProtegees.ts")], outfile: join(d, "zones.mjs"), bundle: true, platform: "node", format: "esm", logLevel: "error" });
  const z = await import(join(d, "zones.mjs"));
  const m = homedir();
  // Le défaut d'origine, gardé comme témoin : la barrière des fichiers ne lit pas `input_path`.
  assert.equal(z.cheminProtegeDans({ input_path: join(m, ".ssh") }, m), null);
  assert.equal(z.cheminProtegeDansArguments({ input_path: join(m, ".ssh") }, m), join(m, ".ssh"));
  assert.equal(z.cheminProtegeDansArguments({ cible: { liste: [join(m, ".helix", "data", "instance-token")] } }, m), join(m, ".helix", "data", "instance-token"));
  // Un chemin relatif se juge depuis le dossier de travail.
  assert.equal(z.cheminProtegeDansArguments({ input_path: "../.ssh" }, join(m, "Documents")), "../.ssh");
  assert.equal(z.cheminProtegeDansArguments({ input_path: "~/.ssh/id_ed25519" }, m), "~/.ssh/id_ed25519");
  assert.equal(z.cheminProtegeDansArguments({ input_path: join(m, "Documents", "projet"), note: "bonjour", n: 3 }, m), null);

  const mcp = readFileSync(resolve("gateway/src/mcp.ts"), "utf8");
  assert.match(mcp, /fichiers \? cheminProtegeDans\(args, espaceCourant\) : cheminProtegeDansArguments\(args, espaceCourant\)/);
  assert.match(mcp, /if \(secret\.length >= 8\) sortie = sortie\.split\(secret\)/);
  console.log("Correctifs du 08/12/2026 : chemins REA jugés en entier, en-têtes courts non masqués partout.");
} finally {
  rmSync(d, { recursive: true, force: true });
}
