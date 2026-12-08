/**
 * « DNS rebinding » (08/12/2026), sans réseau ni compte : un faux serveur de
 * noms répond une adresse publique à la première question, puis 127.0.0.1.
 *
 * Avant : l'adresse était jugée sur la première réponse, et `fetch` résolvait
 * le nom à nouveau pour se connecter ; la seconde réponse menait au faux
 * service local de la machine (reproduit ci-dessous, avec un `fetch` nu après
 * le contrôle). Désormais le nom est résolu une fois, et la connexion part
 * vers l'adresse jugée, et elle seule (gateway/src/sortieReseau.ts,
 * `fetchFixe`) : le faux service local ne reçoit rien, et le serveur de noms
 * n'est interrogé qu'une fois.
 *
 * Ce qui est vérifié :
 *  1. le scénario est réel : contrôle puis `fetch` nu, le service local est joint ;
 *  2. `fetchSortantSur` (modèles ajoutés par clé, web) : une seule résolution,
 *     jamais le service local ;
 *  3. `fetchFixe` se connecte à l'adresse donnée sans résoudre le nom, en
 *     gardant le nom dans l'en-tête Host ; corps décompressé, statut,
 *     en-têtes, redirection rendue telle quelle ou refusée ;
 *  4. le web des employés (webGarde.ts), les serveurs MCP distants
 *     (mcp.ts, `fetchDistantSur`) et un modèle ajouté par clé
 *     (`fetchPour`) passent bien l'adresse jugée à la connexion ;
 *  5. WooCommerce (clientHttps.ts) : avec des adresses jugées, aucune résolution.
 */
import assert from "node:assert/strict";
import dns from "node:dns";
import { syncBuiltinESMExports } from "node:module";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dossier = mkdtempSync(join(tmpdir(), "helix-rebinding-"));
writeFileSync(join(dossier, "config.json"), JSON.stringify({ chiffrement: "fichier" }));
Object.assign(process.env, { HELIX_DATA_DIR: join(dossier, "data"), HELIX_CONFIG: join(dossier, "config.json"), HELIX_WORKSPACE: dossier });

// Faux serveur de noms : chaque nom « *.essai.test » répond d'abord une adresse publique (documentation), puis 127.0.0.1.
const PUBLIQUE = "203.0.113.7";
const questions = new Map();
const repondre = (nom) => {
  const n = String(nom).toLowerCase();
  const fois = (questions.get(n) ?? 0) + 1;
  questions.set(n, fois);
  return fois === 1 ? PUBLIQUE : "127.0.0.1";
};
const totalQuestions = () => [...questions.values()].reduce((a, b) => a + b, 0);
const lookupOrigine = dns.lookup;
const lookupPromesseOrigine = dns.promises.lookup;
dns.lookup = (nom, options, rappel) => {
  if (typeof options === "function") [rappel, options] = [options, {}];
  if (typeof options === "number") options = { family: options };
  if (!String(nom).endsWith(".essai.test")) return lookupOrigine(nom, options, rappel);
  const ip = repondre(nom);
  process.nextTick(() => (options?.all ? rappel(null, [{ address: ip, family: 4 }]) : rappel(null, ip, 4)));
};
dns.promises.lookup = async (nom, options = {}) => {
  if (!String(nom).endsWith(".essai.test")) return lookupPromesseOrigine(nom, options);
  const ip = repondre(nom);
  return options.all ? [{ address: ip, family: 4 }] : { address: ip, family: 4 };
};
syncBuiltinESMExports();

// Le faux service de la machine : tout ce qu'il reçoit est noté.
const recues = [];
const service = createServer((q, r) => {
  recues.push({ url: q.url, host: q.headers.host, methode: q.method });
  if (q.url === "/gzip") {
    r.writeHead(200, { "Content-Type": "text/plain", "Content-Encoding": "gzip", "X-Essai": "oui" });
    r.end(gzipSync("contenu compressé"));
    return;
  }
  if (q.url === "/redirige") {
    r.writeHead(302, { Location: "http://ailleurs.essai.test/" });
    r.end("corps de redirection");
    return;
  }
  if (q.url === "/poste") {
    let corps = "";
    q.on("data", (b) => (corps += b));
    q.on("end", () => r.end(`reçu:${q.headers["content-type"]}:${corps}`));
    return;
  }
  r.writeHead(200, { "Content-Type": "text/html" });
  r.end("<html><title>Service interne</title>secret de la machine</html>");
});
await new Promise((ok) => service.listen(0, "127.0.0.1", ok));
const PORT = service.address().port;

try {
  const sortie = await import("../gateway/src/sortieReseau.ts");

  // 1. Le scénario d'avant : jugé sur la première réponse, joint sur la seconde.
  const cible = `http://rebond-avant.essai.test:${PORT}/`;
  const jugee = await sortie.adresseSortanteSure(cible, { boucleLocale: false });
  assert.equal(jugee.ok, true, "la première réponse, publique, passe le contrôle");
  const nue = await fetch(cible, { signal: AbortSignal.timeout(5000) });
  assert.match(await nue.text(), /secret de la machine/, "fetch nu après le contrôle : le service local est joint (la faille d'avant)");
  assert.equal(recues.length, 1);
  assert.equal(questions.get("rebond-avant.essai.test"), 2, "le nom était résolu deux fois");

  // 2. Désormais : une résolution, la connexion vers l'adresse jugée seulement.
  recues.length = 0;
  questions.clear();
  await assert.rejects(
    sortie.fetchSortantSur(`http://rebond.essai.test:${PORT}/`, { signal: AbortSignal.timeout(1500) }, { boucleLocale: false }),
    "l'adresse publique jugée ne répond pas : échec, et rien d'autre n'est essayé",
  );
  assert.equal(recues.length, 0, "le service local n'a rien reçu");
  assert.equal(totalQuestions(), 1, "le nom n'a été résolu qu'une fois");
  // Le modèle ajouté par clé (boucle locale admise pour « localhost » écrit) : même chose pour un nom.
  questions.clear();
  await assert.rejects(sortie.fetchSortantSur(`http://rebond-cle.essai.test:${PORT}/v1/models`, { signal: AbortSignal.timeout(1500) }));
  assert.equal(recues.length, 0);
  assert.equal(totalQuestions(), 1);
  // Un nom qui désigne d'emblée la machine reste refusé, sans connexion.
  questions.clear();
  questions.set("interne.essai.test", 1);
  await assert.rejects(sortie.fetchSortantSur(`http://interne.essai.test:${PORT}/`, undefined, { boucleLocale: false }), /réseau interne|internal network/);
  assert.equal(recues.length, 0);

  // 3. fetchFixe : l'adresse donnée, sans résolution ; le nom dans l'en-tête Host.
  questions.clear();
  const local = [{ address: "127.0.0.1", family: 4 }];
  const r1 = await sortie.fetchFixe(`http://nom-public.essai.test:${PORT}/gzip`, { headers: { "X-Demande": "1" } }, local);
  assert.equal(totalQuestions(), 0, "aucune question au serveur de noms");
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get("x-essai"), "oui");
  assert.equal(await r1.text(), "contenu compressé", "corps décompressé comme par fetch");
  assert.equal(recues.at(-1).host, `nom-public.essai.test:${PORT}`, "en-tête Host gardé sur le nom");
  const r2 = await sortie.fetchFixe(`http://nom-public.essai.test:${PORT}/redirige`, { redirect: "manual" }, local);
  assert.equal(r2.status, 302, "redirection rendue telle quelle, pas suivie");
  assert.equal(r2.headers.get("location"), "http://ailleurs.essai.test/");
  await r2.body?.cancel();
  await assert.rejects(sortie.fetchFixe(`http://nom-public.essai.test:${PORT}/redirige`, { redirect: "error" }, local), TypeError);
  assert.ok(!recues.some((q) => q.host?.startsWith("ailleurs")), "aucune redirection suivie");
  const r3 = await sortie.fetchFixe(`http://nom-public.essai.test:${PORT}/poste`, { method: "POST", body: new URLSearchParams({ a: "1" }) }, local);
  assert.equal(await r3.text(), "reçu:application/x-www-form-urlencoded;charset=UTF-8:a=1", "corps et type envoyés comme par fetch");
  const annule = new AbortController();
  annule.abort(new DOMException("annulé", "AbortError"));
  await assert.rejects(sortie.fetchFixe(`http://nom-public.essai.test:${PORT}/`, { signal: annule.signal }, local), { name: "AbortError" });
  assert.equal(totalQuestions(), 0);

  // 4. Les points d'entrée passent l'adresse jugée à la connexion.
  const avant = recues.length;
  const fixees = [];
  sortie.remplacerConnexionPourEssais(async (entree, _init, adresses) => {
    fixees.push({ url: String(entree instanceof Request ? entree.url : entree), adresses: adresses.map((a) => a.address) });
    return new Response("<html><title>Page</title>texte</html>", { headers: { "Content-Type": "text/html" } });
  });
  questions.clear();
  const web = await import("../gateway/src/webGarde.ts");
  const page = await web.lire("https://page-rebond.essai.test/article");
  assert.equal(page.ok, true, JSON.stringify(page));
  assert.deepEqual(fixees.at(-1), { url: "https://page-rebond.essai.test/article", adresses: [PUBLIQUE] }, "web des employés : adresse jugée fixée");
  const mcp = await import("../gateway/src/mcp.ts");
  await mcp.fetchDistantSur("https://mcp-rebond.essai.test/mcp", { method: "POST", body: "{}" });
  assert.deepEqual(fixees.at(-1), { url: "https://mcp-rebond.essai.test/mcp", adresses: [PUBLIQUE] }, "MCP distant : adresse jugée fixée");
  await sortie.fetchPour({ id: "cle-essai", origine: "cle", baseUrl: "https://modele-rebond.essai.test/v1" })("https://modele-rebond.essai.test/v1/chat/completions", { method: "POST", body: "{}" });
  assert.deepEqual(fixees.at(-1), { url: "https://modele-rebond.essai.test/v1/chat/completions", adresses: [PUBLIQUE] }, "modèle ajouté par clé : adresse jugée fixée");
  assert.equal(totalQuestions(), 3, "une résolution par requête, pas deux");
  assert.ok(!fixees.some((f) => f.adresses.includes("127.0.0.1")));
  sortie.remplacerConnexionPourEssais(null);
  assert.equal(recues.length, avant, "le service local ne reçoit rien des points d'entrée");

  // 5. WooCommerce : avec des adresses jugées, la connexion ne résout plus le nom.
  questions.clear();
  const { requeteHttps } = await import("../gateway/src/clientHttps.ts");
  await assert.rejects(
    requeteHttps({ methode: "GET", hote: "boutique-rebond.essai.test", chemin: "/", limiteOctets: 1000, auDela: "refuser", delaiMs: 1500, delaiTotalMs: 1500, agentUtilisateur: "essai", adresses: [{ address: "127.0.0.1", family: 4 }] }, "Boutique"),
  );
  assert.equal(totalQuestions(), 0, "WooCommerce : aucune résolution à la connexion");

  console.log("DNS rebinding : nom jugé une fois, connexion fixée à l'adresse jugée (web, MCP distant, modèle par clé, WooCommerce) ; le faux service local ne reçoit rien.");
} finally {
  service.close();
  dns.lookup = lookupOrigine;
  dns.promises.lookup = lookupPromesseOrigine;
  syncBuiltinESMExports();
  rmSync(dossier, { recursive: true, force: true });
}
