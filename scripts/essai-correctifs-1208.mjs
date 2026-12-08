/**
 * Correctifs de l'audit du 08/12/2026, sans modèle ni installation.
 *  - REA : les zones protégées jugent toutes les chaînes des arguments
 *    (`input_path` passait la barrière, qui ne lisait que `path`, `source`,
 *    `destination` et `paths`).
 *  - En-têtes privés d'un MCP : une valeur courte ne masque plus chaque
 *    occurrence de ce texte dans les résultats d'outils.
 *  - Adresses internes : IPv4 « compatible », NAT64, multidiffusion et 240/4
 *    sont refusées par la passerelle comme par le filtre d'Electron.
 */
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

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
  const { interne } = await import(pathToFileURL(resolve("gateway/src/sortieReseau.ts")).href);
  for (const ip of ["::7f00:1", "::127.0.0.1", "64:ff9b::7f00:1", "64:ff9b:1::a00:1", "224.0.0.1", "240.0.0.1", "255.255.255.255", "ff02::1", "fec0::1", "::ffff:7f00:1", "::1", "::", "fd00::1", "fe80::1", "fe80::1::2"]) assert.equal(interne(ip), true, ip);
  for (const ip of ["8.8.8.8", "1.1.1.1", "64:ff9b::808:808", "2606:4700::1111", "::ffff:8.8.8.8", "mcp.exemple.fr"]) assert.equal(interne(ip), false, ip);
  console.log("Correctifs du 08/12/2026 : chemins REA jugés en entier, en-têtes courts non masqués partout, adresses internes déguisées refusées.");
} finally {
  rmSync(d, { recursive: true, force: true });
}
