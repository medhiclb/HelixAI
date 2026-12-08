/**
 * Correctifs de la revue du 08/12/2026 (connecteurs, mails, MCP), sans réseau
 * ni compte : le nom des hôtes est résolu par un faux serveur de noms, et
 * `fetch` est remplacé par un faux web qui note chaque adresse jointe.
 *  - B1 : la découverte OAuth d'un MCP distant ne joint plus une adresse
 *    interne désignée par le serveur (resource_metadata,
 *    authorization_servers…), et le corps brut d'une réponse ne revient pas à
 *    l'écran.
 *  - B2 : un serveur SMTP muet après STARTTLS ne suspend plus l'envoi.
 */
import assert from "node:assert/strict";
import dnsP from "node:dns/promises";
import { syncBuiltinESMExports } from "node:module";
import { createServer } from "node:net";
import { build } from "esbuild";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

// Dans node_modules : le module assemblé y trouve le SDK MCP, laissé en dehors de l'assemblage.
const d = mkdtempSync(join(resolve("node_modules"), ".essai-connecteurs-1208-"));
const ancienFetch = globalThis.fetch;
try {
  process.env.HELIX_DATA_DIR = join(d, "donnees");
  process.env.HELIX_CONFIG = join(d, "profil.json");
  writeFileSync(process.env.HELIX_CONFIG, "{}");

  // Faux serveur de noms : un nom public, un nom qui désigne le réseau interne.
  const NOMS = { "mcp.exemple.test": "93.184.216.34", "interne.exemple.test": "10.0.0.5", "meta.exemple.test": "169.254.169.254" };
  dnsP.lookup = async (hote) => {
    const a = NOMS[hote];
    if (!a) throw Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" });
    return [{ address: a, family: 4 }];
  };
  syncBuiltinESMExports();

  // Faux web : chaque adresse jointe est notée.
  const jointes = [];
  globalThis.fetch = async (entree, init = {}) => {
    const url = new URL(entree instanceof Request ? entree.url : String(entree));
    jointes.push({ href: url.href, redirect: init.redirect });
    if (url.hostname === "mcp.exemple.test" && url.pathname.startsWith("/.well-known/oauth-protected-resource")) {
      return Response.json({ resource: "https://mcp.exemple.test/mcp", authorization_servers: ["https://interne.exemple.test/"] });
    }
    if (url.hostname === "mcp.exemple.test" && url.pathname === "/boom") {
      return new Response("<html>secret-interne: 42</html>", { status: 500 });
    }
    return new Response("{}", { status: 404 });
  };

  await build({ entryPoints: [resolve("gateway/src/mcp.ts")], outfile: join(d, "mcp.mjs"), bundle: true, platform: "node", format: "esm", logLevel: "error", packages: "external" });
  const mcp = await import(join(d, "mcp.mjs"));
  // La connexion fixée à l'adresse jugée (08/12/2026, « DNS rebinding ») passe ici par le faux web.
  mcp.remplacerConnexionPourEssais((entree, init) => globalThis.fetch(entree, init));

  // L'adresse jugée avant d'être jointe.
  for (const refusee of ["http://mcp.exemple.test/", "https://localhost/", "https://x.localhost/", "https://127.0.0.1/", "https://[::ffff:7f00:1]/", "https://10.0.0.1/", "https://interne.exemple.test/token", "https://meta.exemple.test/latest", "https://inconnu.exemple.test/"]) {
    await assert.rejects(mcp.fetchDistantSur(refusee), Error, refusee);
  }
  assert.equal(jointes.length, 0, "aucune adresse refusée n'a été jointe");
  const r = await mcp.fetchDistantSur("https://mcp.exemple.test/.well-known/oauth-protected-resource");
  assert.equal(r.status, 200);
  assert.equal(jointes.at(-1).redirect, "manual", "aucune redirection suivie par fetch");

  // La découverte OAuth du SDK, avec le fetch filtrant : le serveur d'autorisation interne n'est jamais joint.
  const { auth } = await import("@modelcontextprotocol/sdk/client/auth.js");
  const fournisseur = {
    redirectUrl: "http://127.0.0.1:1/retour",
    clientMetadata: { client_name: "essai", redirect_uris: ["http://127.0.0.1:1/retour"] },
    clientInformation: async () => undefined,
    saveClientInformation: async () => undefined,
    tokens: async () => undefined,
    saveTokens: async () => undefined,
    redirectToAuthorization: async () => undefined,
    saveCodeVerifier: async () => undefined,
    codeVerifier: async () => "v",
  };
  jointes.length = 0;
  await assert.rejects(auth(fournisseur, { serverUrl: "https://mcp.exemple.test/mcp", fetchFn: mcp.fetchDistantSur }));
  assert.ok(jointes.length > 0, "la métadonnée du serveur est lue");
  assert.ok(!jointes.some((j) => j.href.includes("interne.exemple.test")), `jamais le réseau interne : ${jointes.map((j) => j.href).join(", ")}`);

  // Le corps brut d'une réponse ne revient pas à l'écran.
  assert.equal(mcp.messageDistant(new Error("HTTP 500: Invalid OAuth error response: SyntaxError. Raw body: <html>secret-interne: 42</html>")), "HTTP 500: Invalid OAuth error response: SyntaxError");
  assert.ok(mcp.messageDistant(new Error("x".repeat(2000))).length <= 301);

  // Le régime de l'intégrateur (connecteursLibres) : un nom résolu en interne est admis, jamais localhost ni une IP interne écrite.
  copyFileSync(join(d, "mcp.mjs"), join(d, "mcp-integrateur.mjs"));
  writeFileSync(process.env.HELIX_CONFIG, JSON.stringify({ connecteursLibres: true }));
  const integrateur = await import(join(d, "mcp-integrateur.mjs"));
  integrateur.remplacerConnexionPourEssais((entree, init) => globalThis.fetch(entree, init));
  assert.equal((await integrateur.fetchDistantSur("https://interne.exemple.test/token")).status, 404);
  await assert.rejects(integrateur.fetchDistantSur("https://127.0.0.1/"));
  await assert.rejects(integrateur.fetchDistantSur("http://interne.exemple.test/"));

  // B2 : un serveur d'envoi qui se tait après « 220 » au STARTTLS ne suspend plus l'envoi.
  process.env.HELIX_SMTP_DELAI_TLS_MS = "400";
  const muet = createServer((c) => {
    c.write("220 essai ESMTP\r\n");
    c.on("data", (b) => {
      const l = b.toString();
      if (/^EHLO/i.test(l)) c.write("250-essai\r\n250 STARTTLS\r\n");
      else if (/^STARTTLS/i.test(l)) c.write("220 pret\r\n"); // puis plus rien : la négociation ne vient jamais
    });
  });
  await new Promise((ok) => muet.listen(0, "127.0.0.1", ok));
  try {
    await build({ entryPoints: [resolve("gateway/src/smtp.ts")], outfile: join(d, "smtp.mjs"), bundle: true, platform: "node", format: "esm", logLevel: "error", packages: "external" });
    const smtp = await import(join(d, "smtp.mjs"));
    const debut = Date.now();
    await assert.rejects(
      smtp.verifierSmtp({ serveur: "127.0.0.1", port: muet.address().port, chiffrement: "starttls", identifiant: "x", motDePasse: "y" }, "a@exemple.test"),
      (e) => e.name === "ErreurSmtp" && /in time|à temps/.test(e.message),
    );
    assert.ok(Date.now() - debut < 5_000, "rendu par le délai, pas suspendu");
  } finally {
    muet.close();
  }

  // B4, B9 : un échange en cours n'est interrompu par rien, testé avant `error=` partout ; `state` comparé par un seul module.
  await build({ entryPoints: [resolve("gateway/src/retourOauth.ts")], outfile: join(d, "retour.mjs"), bundle: true, platform: "node", format: "esm", logLevel: "error", packages: "external" });
  const retour = await import(join(d, "retour.mjs"));
  assert.equal(retour.memeEtat("abc", "abc"), true);
  assert.equal(retour.memeEtat("abc", "abd"), false);
  assert.equal(retour.memeEtat("abc", "abcd"), false);
  assert.equal(retour.echangeDejaEnCours({ echangeEnCours: false }), null);
  assert.equal(retour.echangeDejaEnCours({ echangeEnCours: true })?.ok, false);
  for (const fichier of ["drive.ts", "agendaGoogle.ts", "oauthNatif.ts", "natifs/commerce.ts"]) {
    const source = readFileSync(resolve("gateway/src", fichier), "utf8");
    assert.doesNotMatch(source, /function memeEtat\(/, `${fichier} : plus de copie de memeEtat`);
    const ordre = source.indexOf("echangeDejaEnCours(");
    assert.ok(ordre > 0 && ordre < source.indexOf('parametres.get("error")'), `${fichier} : l'échange en cours est testé avant error=`);
  }
  assert.doesNotMatch(readFileSync(resolve("gateway/src/courrierOauth.ts"), "utf8"), /function memeEtat\(/);
  // B5 : la minuterie d'une demande ne ferme jamais une demande plus récente du même service.
  assert.match(readFileSync(resolve("gateway/src/oauthNatif.ts"), "utf8"), /if \(flux\.get\(id\) === f\) dansLaLangue/);

  console.log("Correctifs connecteurs du 08/12/2026 : découverte OAuth des MCP distants bornée au dehors, corps bruts tus, STARTTLS borné, retours OAuth dans l'ordre.");
} finally {
  globalThis.fetch = ancienFetch;
  rmSync(d, { recursive: true, force: true });
}
