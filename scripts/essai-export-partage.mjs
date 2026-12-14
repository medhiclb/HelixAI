/**
 * Export d'un Chat entier et lien de partage en lecture seule (14/12/2026),
 * sans modèle ni application :
 *  - le Chat en Markdown : auteur de chaque message (« Vous », le nom de la
 *    propriétaire pour une invitée, le modèle ou l'agent), pièces jointes
 *    nommées, image décrite, **aucune réflexion** (champ `reasoning`, bloc
 *    `<think>`, lignes de contrôle) ; Chat vide refusé ; Chat trop long pour
 *    une mise en page refusé avant tout envoi, le Markdown restant possible ;
 *  - le lien `helix://chat` : composé, relu, et refusé quand il est douteux
 *    (autre hôte, adresse qui n'est pas http(s), identifiant mal formé) ;
 *    même lecteur dans le processus principal d'Electron ;
 *  - face à une instance jetable, trois comptes : Alice partage un Chat à
 *    Bruno ; Chloé n'y a pas droit. Bruno le voit et ne peut pas y écrire
 *    (403 « lecture-seule » par l'écriture d'un seul Chat, refus compté et
 *    rien de changé par l'écriture de collection), mais il accepte son
 *    invitation et range le Chat dans ses archives ; il ne peut ni l'ouvrir à
 *    Chloé ni archiver pour Alice. Chloé ne le voit pas. Sans séance : 401.
 *    Un Chat ouvert à l'organisation se lit par tous, sans s'écrire. Alice
 *    écrit toujours, et retire le partage : Bruno ne le voit plus ;
 *  - l'export PDF et Word d'un Chat entier passe par les routes existantes
 *    (`/helix/pdf`, `/helix/docx`) : le document Word est écrit, séance
 *    exigée.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-export-partage-"));
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
let p;
let journal = "";
try {
  /* ---- Le Chat en Markdown ------------------------------------------------ */
  writeFileSync(join(d, "globaux.cjs"), `
const magasin = new Map();
globalThis.localStorage = { getItem: (k) => (magasin.has(k) ? magasin.get(k) : null), setItem: (k, v) => void magasin.set(k, String(v)), removeItem: (k) => void magasin.delete(k), key: () => null, get length() { return 0; }, clear() {} };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.dispatchEvent = () => true;
globalThis.location = { protocol: "http:", search: "", href: "http://127.0.0.1/", hostname: "127.0.0.1" };
Object.defineProperty(globalThis, "navigator", { value: { language: "fr" }, configurable: true, writable: true });
globalThis.__telecharges = [];
globalThis.URL.createObjectURL = () => "blob:essai";
globalThis.URL.revokeObjectURL = () => {};
globalThis.document = { createElement: () => ({ click() { globalThis.__telecharges.push(this.download); }, remove() {} }), body: { appendChild() {} }, documentElement: { dataset: {} } };
globalThis.__requetes = [];
globalThis.fetch = async (url, init) => { globalThis.__requetes.push(String(url)); return new Response(JSON.stringify({ error: { message: "pas ici" } }), { status: 500 }); };
`);
  await build({
    stdin: {
      contents: `require(${JSON.stringify(join(d, "globaux.cjs"))});
        const E = require("@/lib/exportChat");
        const L = require("@/lib/lienChat");
        const { allAccounts } = require("@/lib/store/accounts");
        exports.E = E; exports.L = L; exports.poserComptes = (c) => localStorage.setItem("helix:accounts", JSON.stringify(c)); exports.comptes = allAccounts;`,
      resolveDir: root,
      loader: "ts",
    },
    outfile: join(d, "export.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    alias: { "@": join(root, "src") },
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty" },
    logLevel: "error",
  });
  // Le faux `fetch` des essais de l'écran ne doit pas servir à parler à l'instance jetable, plus bas.
  const vraiFetch = globalThis.fetch;
  const M = createRequire(import.meta.url)(join(d, "export.cjs"));
  const { E, L } = M;

  const quand = "2026-12-14T10:00:00.000Z";
  const session = {
    id: "chat-essai",
    title: "# Budget\n2027",
    ownerId: "u-alice",
    visibility: "prive",
    sharedGroupIds: [],
    sharedWith: [],
    organisationId: "org",
    origin: "local",
    modelUid: "qwen3-8b",
    createdAt: quand,
    updatedAt: quand,
    messages: [
      { id: "m1", role: "user", content: "Résume ce fichier, s'il te plaît.", pieces: [{ nom: "budget.xlsx", type: "texte" }, { nom: "photo\nlongue.png", type: "image" }], createdAt: quand },
      { id: "m2", role: "assistant", content: "<think>Je dois d'abord compter SECRET-REFLEXION-1.</think>Le budget tient en trois postes.\nVÉRIFIÉ : TOUT EST FAIT", reasoning: "SECRET-REFLEXION-2 : le champ séparé", createdAt: quand },
      { id: "m3", role: "assistant", content: "", image: { id: "i1", largeur: 1, hauteur: 1, description: "Un graphique en barres" }, createdAt: quand },
      { id: "m4", role: "assistant", content: "", createdAt: quand },
    ],
  };
  let md = E.chatEnMarkdown(session, "u-alice", new Date(quand));
  assert.match(md, /^# Budget 2027\n/, "titre sur une ligne, sans dièse doublé");
  assert.match(md, /## Vous\n\nRésume ce fichier/);
  assert.match(md, /_Pièces jointes : budget\.xlsx, photo longue\.png_/);
  assert.match(md, /## Modèle \(qwen3-8b\)\n\nLe budget tient en trois postes\./);
  assert.match(md, /_Image créée : Un graphique en barres_/);
  assert.doesNotMatch(md, /SECRET-REFLEXION/, "aucune réflexion, ni en bloc <think> ni dans son champ");
  assert.doesNotMatch(md, /think|VÉRIFIÉ/);
  assert.equal((md.match(/^## /gm) ?? []).length, 3, "une réponse vide ne fait pas de section");
  ok("Markdown : auteurs, pièces jointes nommées, image décrite, sans réflexion");

  // Lu par Bruno, à qui le Chat est partagé : la question est d'Alice, pas de « vous ».
  M.poserComptes([{ id: "u-alice", fullName: "Alice Martin", email: "alice@example.test", handle: "alice", initials: "AM", groupIds: [] }]);
  md = E.chatEnMarkdown({ ...session, agentId: "ag1", agentNom: "Juriste" }, "u-bruno", new Date(quand));
  assert.match(md, /## Alice Martin\n\nRésume/);
  assert.match(md, /## Juriste\n\nLe budget/);
  assert.doesNotMatch(md, /## Vous/);
  ok("Markdown lu par une invitée : le nom de la propriétaire, et l'agent qui a répondu");

  // Markdown enregistré sur le poste, sans requête ; Chat vide refusé.
  await E.exporterChat(session, "u-alice", "md");
  assert.deepEqual(globalThis.__telecharges, ["Budget-2027.md"]);
  assert.equal(globalThis.__requetes.length, 0);
  await assert.rejects(E.exporterChat({ ...session, messages: [] }, "u-alice", "pdf"), /aucun message/);
  // Trop long pour une mise en page : refusé avant tout envoi, avec le conseil du Markdown.
  const long = { ...session, messages: [{ id: "x", role: "user", content: "a".repeat(E.TAILLE_MAX_MISE_EN_PAGE + 10), createdAt: quand }] };
  await assert.rejects(E.exporterChat(long, "u-alice", "pdf"), /trop long pour un PDF.*Markdown/);
  await assert.rejects(E.exporterChat(long, "u-alice", "docx"), /trop long pour un document Word.*Markdown/);
  assert.equal(globalThis.__requetes.length, 0, "rien n'est parti vers l'instance");
  await E.exporterChat(long, "u-alice", "md");
  assert.equal(globalThis.__telecharges.length, 2, "le Markdown n'a pas de borne");
  ok("export : Markdown local, Chat vide refusé, Chat trop long refusé en PDF et Word avant tout envoi");

  /* ---- Le lien helix://chat ---------------------------------------------- */
  const lien = L.composerLienChat("https://192.168.1.23:8787", "mj3k2a-x_y.z:1");
  assert.match(lien, /^helix:\/\/chat#a=https%3A%2F%2F192\.168\.1\.23%3A8787&c=/);
  assert.deepEqual(L.lireLienChat(lien), { adresse: "https://192.168.1.23:8787", chat: "mj3k2a-x_y.z:1" });
  for (const douteux of [
    "helix://rejoindre#a=https%3A%2F%2Fx.test&c=abc",
    "helix://app/index.html#a=https%3A%2F%2Fx.test&c=abc",
    "helix://chat#a=javascript%3Aalert(1)&c=abc",
    "helix://chat#a=file%3A%2F%2F%2Fetc%2Fpasswd&c=abc",
    "helix://chat#a=https%3A%2F%2Fx.test&c=..%2F..%2Faccounts",
    "helix://chat#a=https%3A%2F%2Fx.test&c=",
    "helix://chat?a=https%3A%2F%2Fx.test&c=abc",
    "https://x.test/?c=abc",
  ]) {
    assert.equal(L.lireLienChat(douteux), null, douteux);
  }
  // Le processus principal lit le lien avec ses propres règles : mêmes refus, même résultat.
  const main = readFileSync(join(root, "electron/main.cjs"), "utf8");
  const corps = main.slice(main.indexOf("function lireLienChat(lien)"), main.indexOf("let chatEnAttente"));
  const lireMain = new Function("SCHEMA", `${corps}; return lireLienChat;`)("helix");
  assert.deepEqual(lireMain(lien), { adresse: "https://192.168.1.23:8787", chat: "mj3k2a-x_y.z:1" });
  for (const douteux of ["helix://chat#a=javascript%3Aalert(1)&c=abc", "helix://chat#a=https%3A%2F%2Fx.test&c=..%2Fx", "helix://autre#a=https%3A%2F%2Fx.test&c=abc", "helix://chat?a=https%3A%2F%2Fx.test&c=abc"]) {
    assert.equal(lireMain(douteux), null, douteux);
  }
  ok("lien helix://chat : composé, relu, douteux refusés (écran et processus principal)");

  /* ---- Instance jetable : lecture seule imposée par l'instance ---------- */
  globalThis.fetch = vraiFetch;
  const port = await new Promise((okp) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
  mkdirSync(join(d, "home"));
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  p = spawn(process.execPath, [join(d, "gateway.cjs")], { cwd: root, env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "data"), HELIX_WORKSPACE: join(d, "espace"), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(port), HELIX_MEMOIRE_RESUME: "non" }, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  p.stdout.on("data", (b) => (journal += b));
  p.stderr.on("data", (b) => (journal += b));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(base + "/health"); break; } catch { await new Promise((okp) => setTimeout(okp, 100)); } }
  const token = readFileSync(join(d, "data/instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const post = (chemin, headers, c) => fetch(base + chemin, { method: "POST", headers, body: JSON.stringify(c) });
  const put = (chemin, headers, c) => fetch(base + chemin, { method: "PUT", headers, body: JSON.stringify(c) });
  const lire = async (headers) => (await (await fetch(base + "/helix/data/sessions", { headers })).json()).value;
  const le = async (headers, id) => (await lire(headers)).find((c) => c.id === id);

  const a = await (await post("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const A = { ...h, "X-Helix-Session": a.session.token };
  const inscrire = async (nom, email) => {
    const c = await (await post("/helix/auth/create", A, { fullName: nom, email, password: "Mot-de-passe-essai-2026!" })).json();
    const s = await (await post("/helix/auth/mot-de-passe-provisoire", h, { accountId: c.account.id, password: "Mot-de-passe-essai-2026!", nouveau: "Nouveau-mot-de-passe-2026!" })).json();
    assert.ok(s.session?.token, JSON.stringify(s));
    return { id: c.account.id, entete: { ...h, "X-Helix-Session": s.session.token } };
  };
  const { id: idB, entete: B } = await inscrire("Bruno", "bruno@example.test");
  const { id: idC, entete: C } = await inscrire("Chloé", "chloe@example.test");
  const idA = a.account.id;

  const chat = (id, extra = {}) => ({ id, title: id, ownerId: idA, visibility: "prive", sharedGroupIds: [], sharedWith: [], organisationId: "org", origin: "local", messages: [{ id: `${id}-m`, role: "user", content: "question d'Alice", createdAt: quand }], createdAt: quand, updatedAt: quand, ...extra });
  // Bruno invité avant d'avoir accepté (statut « invite », sans identifiant), comme le laisse `shareSession`.
  const invitation = { email: "bruno@example.test", status: "invite", sharedAt: quand };
  assert.equal((await put("/helix/data/sessions", A, { value: [chat("partage", { sharedWith: [invitation] }), chat("ouvert", { visibility: "organisation" }), chat("prive")] })).status, 200);

  // Sans jeton, puis jeton sans séance : 401, en lecture comme en écriture.
  assert.equal((await fetch(base + "/helix/data/sessions")).status, 401);
  assert.equal((await fetch(base + "/helix/data/sessions", { headers: h })).status, 401);
  assert.equal((await put("/helix/data/sessions/partage", h, { value: chat("partage") })).status, 401);
  assert.equal((await put("/helix/data/sessions/partage", { "Content-Type": "application/json" }, { value: chat("partage") })).status, 401);
  ok("sans séance : 401 en lecture et en écriture");

  // Qui voit quoi.
  assert.deepEqual((await lire(B)).map((c) => c.id).sort(), ["ouvert", "partage"]);
  assert.deepEqual((await lire(C)).map((c) => c.id).sort(), ["ouvert"]);
  ok("Bruno voit le Chat partagé et celui de l'organisation ; Chloé, celui de l'organisation seulement");

  // Bruno écrit un message : refusé, rien de changé.
  const vuB = await le(B, "partage");
  const avecMessage = { ...vuB, messages: [...vuB.messages, { id: "m-b", role: "user", content: "question de Bruno", createdAt: quand }] };
  let r = await put("/helix/data/sessions/partage", B, { value: avecMessage });
  assert.equal(r.status, 403, await r.clone().text());
  assert.equal((await r.json()).error.code, "lecture-seule");
  for (const changement of [{ title: "renommé par Bruno" }, { agentId: "ag-bruno" }, { connaissances: ["kb-bruno"] }, { ownerId: idB }, { visibility: "organisation" }, { document: { versions: [] } }]) {
    r = await put("/helix/data/sessions/partage", B, { value: { ...vuB, ...changement } });
    assert.equal(r.status, 403, `${JSON.stringify(changement)} : ${r.status}`);
  }
  // Par l'écriture de collection : le refus est compté, rien ne change.
  r = await put("/helix/data/sessions", B, { value: (await lire(B)).map((c) => (c.id === "partage" ? avecMessage : c)) });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).refuses, 1);
  let vuA = await le(A, "partage");
  assert.equal(vuA.messages.length, 1);
  assert.equal(vuA.messages[0].content, "question d'Alice");
  assert.equal(vuA.title, "partage");
  ok("Bruno ne peut pas écrire dans le Chat partagé : 403 « lecture-seule », refus compté, rien de changé");

  // Mais il accepte son invitation, et range le Chat dans ses archives.
  const accepte = { ...vuB, sharedWith: [{ ...invitation, userId: idB, status: "actif" }], archivedBy: [idB], modifieLe: "2026-12-14T11:00:00.000Z" };
  r = await put("/helix/data/sessions/partage", B, { value: accepte });
  assert.equal(r.status, 200, await r.clone().text());
  vuA = await le(A, "partage");
  assert.deepEqual(vuA.sharedWith, [{ ...invitation, userId: idB, status: "actif" }]);
  assert.deepEqual(vuA.archivedBy, [idB]);
  assert.equal(vuA.modifieLe, "2026-12-14T11:00:00.000Z");
  assert.equal(vuA.messages.length, 1);
  ok("Bruno accepte son invitation et archive le Chat pour lui-même");

  // Il ne peut ni l'ouvrir à Chloé, ni archiver pour Alice : ignoré.
  const vuB2 = await le(B, "partage");
  r = await put("/helix/data/sessions/partage", B, { value: { ...vuB2, sharedWith: [...vuB2.sharedWith, { email: "chloe@example.test", userId: idC, status: "actif", sharedAt: quand }], archivedBy: [idB, idA] } });
  assert.equal(r.status, 200);
  vuA = await le(A, "partage");
  assert.equal(vuA.sharedWith.length, 1);
  assert.deepEqual(vuA.archivedBy, [idB]);
  assert.ok(!(await lire(C)).some((c) => c.id === "partage"), "Chloé ne voit toujours pas le Chat");
  // Il se retire de ses archives.
  r = await put("/helix/data/sessions/partage", B, { value: { ...(await le(B, "partage")), archivedBy: [] } });
  assert.equal(r.status, 200);
  assert.deepEqual((await le(A, "partage")).archivedBy, []);
  ok("Bruno ne peut ni ouvrir le Chat à Chloé, ni archiver pour Alice");

  // Chloé : le Chat partagé ne lui est pas visible, celui de l'organisation se lit sans s'écrire.
  assert.equal((await put("/helix/data/sessions/partage", C, { value: { ...vuA, messages: [] } })).status, 403);
  const ouvert = await le(C, "ouvert");
  assert.equal((await put("/helix/data/sessions/ouvert", C, { value: { ...ouvert, messages: [...ouvert.messages, { id: "m-c", role: "user", content: "Chloé", createdAt: quand }] } })).status, 403);
  assert.equal((await put("/helix/data/sessions/ouvert", B, { value: { ...ouvert, title: "Bruno" } })).status, 403);
  assert.equal((await le(A, "ouvert")).messages.length, 1);
  assert.equal((await le(A, "partage")).messages.length, 1);
  // Chloé archive pour elle le Chat de l'organisation : rangement personnel, accepté.
  assert.equal((await put("/helix/data/sessions/ouvert", C, { value: { ...ouvert, archivedBy: [idC] } })).status, 200);
  assert.deepEqual((await le(A, "ouvert")).archivedBy, [idC]);
  ok("Chloé : Chat partagé à Bruno refusé (403), Chat de l'organisation lu sans s'écrire, archivé pour elle seule");

  // Alice écrit toujours ; puis elle retire le partage, et Bruno ne voit plus rien.
  vuA = await le(A, "partage");
  r = await put("/helix/data/sessions/partage", A, { value: { ...vuA, messages: [...vuA.messages, { id: "m-a2", role: "assistant", content: "réponse", createdAt: quand }] } });
  assert.equal(r.status, 200);
  assert.equal((await le(B, "partage")).messages.length, 2, "Bruno lit la suite écrite par Alice");
  r = await put("/helix/data/sessions/partage", A, { value: { ...(await le(A, "partage")), sharedWith: [] } });
  assert.equal(r.status, 200);
  assert.ok(!(await lire(B)).some((c) => c.id === "partage"));
  ok("Alice écrit et Bruno lit la suite ; partage retiré, Bruno ne voit plus le Chat");

  // Le Chat entier en Word par la route existante : séance exigée, document écrit.
  const texte = E.chatEnMarkdown(session, "u-alice", new Date(quand));
  assert.equal((await post("/helix/docx", h, { titre: "Budget", contenu: texte, langue: "fr" })).status, 401);
  r = await post("/helix/docx", A, { titre: "Budget", contenu: texte, langue: "fr" });
  assert.equal(r.status, 200, await r.clone().text());
  const docx = Buffer.from(await r.arrayBuffer());
  assert.equal(docx.subarray(0, 2).toString("latin1"), "PK");
  ok("Chat entier en Word par /helix/docx : séance exigée, document écrit");

  console.log(`\n${n} essais de l'export d'un Chat et du partage en lecture seule : réussis.`);
} catch (e) {
  if (journal) console.error(journal.slice(-2000));
  throw e;
} finally {
  if (p) { const fin = new Promise((okp) => p.once("exit", okp)); try { process.kill(-p.pid, "SIGTERM"); } catch {} await Promise.race([fin, new Promise((okp) => setTimeout(okp, 4000))]); }
  rmSync(d, { recursive: true, force: true });
}
