/**
 * Les bases de connaissances lues par un autre logiciel (24/12/2026),
 * gateway/src/serveurConnaissances.ts : une vraie passerelle, le vrai client MCP
 * du SDK, un faux modèle d'embeddings (sac de mots). Deux personnes : ce que
 * l'une ne voit pas dans l'application ne sort pas par sa clé.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const RACINE = resolve(import.meta.dirname, "..");
const TMP = realpathSync(mkdtempSync(join(tmpdir(), "helix-mcp-bases-")));
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const ecouter = (s) => new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(s.address().port)));
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };

const EMBED = "text-embedding-nomic-embed-text-v1.5";
const vecteur = (texte) => {
  const v = new Array(64).fill(0.01);
  for (const mot of String(texte).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/)) {
    if (mot.length < 3) continue;
    let h = 0;
    for (const c of mot) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    v[h % 64] += 1;
  }
  return v;
};
const lm = createServer((req, res) => {
  let corps = "";
  req.on("data", (b) => (corps += b));
  req.on("end", () => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: EMBED, object: "model" }] }));
    if (req.url !== "/v1/embeddings") return res.writeHead(404).end("{}");
    const e = [JSON.parse(corps).input].flat();
    res.end(JSON.stringify({ data: e.map((t, index) => ({ index, embedding: vecteur(t) })) }));
  });
});
const portLm = await ecouter(lm);
const reserve = createServer();
const port = await ecouter(reserve);
await new Promise((r) => reserve.close(r));
for (const x of ["donnees", "maison", "espace"]) mkdirSync(join(TMP, x));
writeFileSync(join(TMP, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }] }));
const G = `http://127.0.0.1:${port}`;
const p = spawn(process.execPath, [process.env.HELIX_ESSAI_PASSERELLE ?? join(RACINE, "gateway/src/index.ts")], {
  cwd: RACINE,
  env: { ...process.env, HOME: join(TMP, "maison"), USERPROFILE: join(TMP, "maison"), HELIX_DATA_DIR: join(TMP, "donnees"), HELIX_CONFIG: join(TMP, "profil.json"), HELIX_WORKSPACE: join(TMP, "espace"), HELIX_GATEWAY_PORT: String(port), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_LMSTUDIO_URL: `http://127.0.0.1:${portLm}/v1`, HELIX_EXO_URL: "http://127.0.0.1:9/v1", HELIX_SANS_MISE_A_JOUR: "1", HELIX_CLE_API_PAR_MINUTE: "40" },
  stdio: ["ignore", "ignore", process.env.HELIX_ESSAI_JOURNAL ? "inherit" : "ignore"],
});

try {
  for (let i = 0; ; i++) { try { await fetch(`${G}/health`); break; } catch { if (i > 150) throw new Error("la passerelle ne démarre pas"); await attendre(100); } }
  const jeton = readFileSync(join(TMP, "donnees/instance-token"), "utf8").trim();
  const appel = async (methode, chemin, corps, seance) => {
    const r = await fetch(`${G}${chemin}`, { method: methode, headers: { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json", "X-Helix-Langue": "fr", ...(seance ? { "X-Helix-Session": seance } : {}) }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
    return { statut: r.status, corps: await r.json().catch(() => ({})) };
  };
  const mdp = () => `Ess-${randomBytes(12).toString("hex")}!9`;
  const [MA, PROV, MB] = [mdp(), mdp(), mdp()];
  const a = (await appel("POST", "/helix/auth/create", { fullName: "Alice", email: "a@example.test", password: MA })).corps;
  const A = a.session.token;
  const b = (await appel("POST", "/helix/auth/create", { fullName: "Bruno", email: "b@example.test", password: PROV }, A)).corps;
  const B = (await appel("POST", "/helix/auth/mot-de-passe-provisoire", { accountId: b.account.id, password: PROV, nouveau: MB })).corps.session.token;

  const document = async (nom, texte, visibilite) => (await appel("POST", "/helix/bibliotheque/documents", { nom, contenu: Buffer.from(texte).toString("base64"), texte, visibilite }, A)).corps.element.id;
  const base = async (nom, visibilite, documents) => {
    const id = (await appel("POST", "/helix/connaissances", { nom, visibilite }, A)).corps.base.id;
    await appel("POST", `/helix/connaissances/${id}/documents`, { documents }, A);
    for (let i = 0; i < 100; i++) { const x = (await appel("GET", `/helix/connaissances/${id}`, null, A)).corps.base; if (x && !x.enCours && x.documents.every((d) => d.etat === "pret")) return id; await attendre(100); }
    throw new Error(`base ${nom} jamais prête`);
  };
  const long = "Les congés payés sont de trente jours par an. " + "Ligne de remplissage du règlement. ".repeat(900) + "FIN-7788";
  const equipe = await document("Reglement.txt", long, "organisation");
  const prive = await document("Salaires.txt", "Le salaire du directeur est de 9999 euros, code ORCHIDEE-13.", "prive");
  const horsBase = await document("Hors-base.txt", "Document ouvert à tous mais dans aucune base, code TULIPE-5.", "organisation");
  const kbEquipe = await base("Équipe", "organisation", [equipe, prive]);
  const kbPrivee = await base("Direction", "prive", [prive]);

  const cle = async (seance, motDePasse, portee) => (await appel("POST", "/helix/cles-api", { nom: "essai", jours: 30, motDePasse, ...(portee ? { portee } : {}) }, seance));
  const cleA = (await cle(A, MA, "connaissances")).corps;
  const cleB = (await cle(B, MB, "connaissances")).corps;
  const cleModeles = (await cle(A, MA)).corps;
  assert.equal(cleA.cle.portee, "connaissances");
  assert.equal(cleModeles.cle.portee, "modeles", "sans précision : comme avant");
  assert.equal((await cle(A, MA, "tout")).statut, 400);
  ok("une clé a un seul usage, choisi à sa création");

  const brancher = async (secret) => {
    const c = new Client({ name: "essai", version: "1" });
    await c.connect(new StreamableHTTPClientTransport(new URL(`${G}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${secret}` } } }));
    const outil = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return r.isError ? { erreur: r.content[0].text } : JSON.parse(r.content[0].text); };
    return { c, outil };
  };
  const mA = await brancher(cleA.secret);
  const mB = await brancher(cleB.secret);
  const outils = (await mA.c.listTools()).tools;
  assert.deepEqual(outils.map((o) => o.name), ["list_knowledge_bases", "search_knowledge_bases", "read_document"]);
  assert.ok(outils.every((o) => o.annotations.readOnlyHint));
  ok("un vrai client MCP se branche et voit trois outils de lecture");

  assert.deepEqual((await mA.outil("list_knowledge_bases")).bases.map((x) => x.id).sort(), [kbEquipe, kbPrivee].sort());
  const vueB = (await mB.outil("list_knowledge_bases")).bases;
  assert.deepEqual(vueB.map((x) => [x.id, x.documents.map((d) => d.id)]), [[kbEquipe, [equipe]]]);
  ok("chacun voit ses bases, et dans une base commune seulement les documents qu'il peut ouvrir");

  const trouve = await mB.outil("search_knowledge_bases", { question: "Combien de jours de congés payés par an ?" });
  assert.match(trouve.passages[0].text, /trente jours/);
  assert.equal(trouve.passages[0].documentId, equipe);
  assert.match(JSON.stringify(await mA.outil("search_knowledge_bases", { question: "salaire du directeur" })), /ORCHIDEE-13/);
  for (const args of [{ question: "salaire du directeur ORCHIDEE" }, { question: "salaire du directeur", bases: [kbPrivee] }, { question: "salaire du directeur", bases: [kbEquipe, kbPrivee], limit: 9999 }]) {
    assert.doesNotMatch(JSON.stringify(await mB.outil("search_knowledge_bases", args)), /ORCHIDEE|9999/);
  }
  ok("la recherche répond, et ne laisse rien sortir d'un document privé");

  const page1 = await mB.outil("read_document", { document: equipe });
  assert.equal(page1.text.length, 20_000);
  const page2 = await mB.outil("read_document", { document: equipe, offset: page1.nextOffset });
  assert.equal(page1.text + page2.text, long);
  assert.equal(page2.nextOffset, null);
  const refus = await mB.outil("read_document", { document: "bib_invente" });
  assert.ok(refus.erreur);
  assert.deepEqual(await mB.outil("read_document", { document: prive }), refus, "privé : comme s'il n'existait pas");
  assert.deepEqual(await mB.outil("read_document", { document: horsBase }), refus, "hors de toute base : la clé n'ouvre pas Fichiers");
  assert.ok((await mB.outil("supprimer_tout")).erreur);
  ok("un document se relit par pages ; ceux qui ne sont pas à elle, ou dans aucune base, non");

  const brut = async (secret, chemin, methode = "POST", corps = { jsonrpc: "2.0", id: 1, method: "tools/list" }, plus = {}) =>
    (await fetch(`${G}${chemin}`, { method: methode, headers: { Accept: "application/json, text/event-stream", "Content-Type": "application/json", ...(secret ? { Authorization: `Bearer ${secret}` } : {}), ...plus }, ...(methode === "POST" ? { body: typeof corps === "string" ? corps : JSON.stringify(corps) } : {}) })).status;
  assert.equal(await brut(cleModeles.secret, "/mcp"), 403, "clé des modèles");
  assert.equal(await brut(cleA.secret, "/v1/models", "GET"), 403, "clé des bases");
  assert.equal(await brut(cleA.secret, "/helix/connaissances", "GET"), 403);
  assert.equal(await brut(cleA.secret, "/mcp", "GET"), 405);
  assert.equal(await brut(null, "/mcp"), 401);
  assert.equal(await brut("hlx_" + "a".repeat(43), "/mcp"), 401);
  assert.ok((await brut(cleA.secret, "/mcp", "POST", "{pas du json")) === 400);
  assert.notEqual(await brut(jeton, "/mcp"), 200, "le jeton d'instance ne nomme personne");
  assert.notEqual(await brut(cleA.secret, "/mcp", "POST", undefined, { Origin: "https://pirate.example" }), 200, "une page web étrangère");
  ok("chaque clé n'ouvre que son usage ; sans clé, fausse clé, mauvais verbe, page étrangère : refusés");

  await appel("POST", `/helix/cles-api/${cleB.cle.id}/revoquer`, {}, B);
  await assert.rejects(mB.outil("list_knowledge_bases"));
  let coupe = 0;
  for (let i = 0; i < 45 && !coupe; i++) coupe = (await brut(cleA.secret, "/mcp")) === 429 ? 1 : 0;
  assert.ok(coupe, "limite par minute");
  ok("clé révoquée : coupée aussitôt ; débit borné");
  console.log(`\n${n} contrôles réussis`);
} catch (err) {
  console.error("ÉCHEC", err);
  process.exitCode = 1;
} finally {
  p.kill();
  lm.close();
  lm.closeAllConnections();
  await attendre(200);
  rmSync(TMP, { recursive: true, force: true, maxRetries: 5 });
}
