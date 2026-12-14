/**
 * Écriture d'un seul Chat (`PUT /helix/data/sessions/<id>`, 08/12/2026), face
 * à une instance jetable, sans moteur du poste : un Chat s'écrit seul, sans
 * séance rien ne s'écrit, le Chat d'un autre est refusé, aucun autre Chat ne
 * bouge, et la révision (`base`) est respectée comme pour la collection.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-chat-par-chat-"));
const port = await new Promise((ok) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
let p;
let journal = "";
try {
  mkdirSync(join(d, "home"));
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  p = spawn(process.execPath, [join(d, "gateway.cjs")], { cwd: root, env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "data"), HELIX_WORKSPACE: join(d, "espace"), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(port), HELIX_MEMOIRE_RESUME: "non" }, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  p.stdout.on("data", (b) => (journal += b));
  p.stderr.on("data", (b) => (journal += b));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(base + "/health"); break; } catch { await new Promise((ok) => setTimeout(ok, 100)); } }
  const token = readFileSync(join(d, "data/instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const post = (chemin, headers, corps) => fetch(base + chemin, { method: "POST", headers, body: JSON.stringify(corps) });
  const put = (chemin, headers, corps) => fetch(base + chemin, { method: "PUT", headers, body: typeof corps === "string" ? corps : JSON.stringify(corps) });
  const lire = async (headers) => (await (await fetch(base + "/helix/data/sessions", { headers })).json());

  // Deux personnes : Alice (premier compte) et Bruno, inscrit par elle.
  const a = await (await post("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const A = { ...h, "X-Helix-Session": a.session.token };
  const b = await (await post("/helix/auth/create", A, { fullName: "Bruno", email: "bruno@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  const cb = await (await post("/helix/auth/mot-de-passe-provisoire", h, { accountId: b.account.id, password: "Mot-de-passe-essai-2026!", nouveau: "Nouveau-mot-de-passe-2026!" })).json();
  assert.ok(cb.session?.token, JSON.stringify(cb));
  const B = { ...h, "X-Helix-Session": cb.session.token };
  const idA = a.account.id;
  const idB = b.account.id;

  const chat = (id, ownerId, texte, extra = {}) => ({ id, title: id, ownerId, visibility: "prive", sharedGroupIds: [], sharedWith: [], origin: "local", messages: [{ id: `${id}-m`, role: "user", content: texte }], createdAt: "2026-12-08T10:00:00.000Z", updatedAt: "2026-12-08T10:00:00.000Z", ...extra });

  // État de départ, par l'écriture de collection : deux Chats d'Alice, deux de Bruno dont un partagé avec Alice.
  assert.equal((await put("/helix/data/sessions", A, { value: [chat("a1", idA, "un"), chat("a2", idA, "deux")] })).status, 200);
  const partage = [{ email: "alice@example.test", userId: idA, status: "actif", sharedAt: "2026-12-08T10:00:00.000Z" }];
  assert.equal((await put("/helix/data/sessions", B, { value: [chat("b1", idB, "secret de Bruno"), chat("b2", idB, "partagé", { sharedWith: partage })] })).status, 200);

  // Sans jeton d'instance, puis sans séance (jeton seul) : 401, rien d'écrit.
  assert.equal((await put("/helix/data/sessions/a1", { "Content-Type": "application/json" }, { value: chat("a1", idA, "sans jeton") })).status, 401);
  assert.equal((await put("/helix/data/sessions/a1", h, { value: chat("a1", idA, "sans séance") })).status, 401);
  assert.equal((await lire(A)).value.find((c) => c.id === "a1").messages[0].content, "un");

  // Un seul Chat, sur la bonne révision : écrit, les autres intacts.
  let revision = (await lire(A)).revision;
  const r1 = await put("/helix/data/sessions/a1", A, { value: chat("a1", idA, "un, modifié"), base: revision });
  assert.equal(r1.status, 200, await r1.clone().text());
  const apres1 = await r1.json();
  assert.ok(typeof apres1.revision === "number" && apres1.revision >= revision);
  let vueA = (await lire(A)).value;
  assert.equal(vueA.find((c) => c.id === "a1").messages[0].content, "un, modifié");
  assert.equal(vueA.find((c) => c.id === "a2").messages[0].content, "deux");
  let vueB = (await lire(B)).value;
  assert.deepEqual(vueB.map((c) => c.id).sort(), ["b1", "b2"]);
  assert.equal(vueB.find((c) => c.id === "b1").messages[0].content, "secret de Bruno");

  // Un nouveau Chat, à son nom : créé, rien d'autre ne disparaît.
  assert.equal((await put("/helix/data/sessions/a3", A, { value: chat("a3", idA, "trois") })).status, 200);
  assert.deepEqual((await lire(A)).value.map((c) => c.id).sort(), ["a1", "a2", "a3", "b2"]);

  // Révision dépassée : 409, rien d'écrit.
  const r409 = await put("/helix/data/sessions/a1", A, { value: chat("a1", idA, "copie périmée"), base: revision });
  assert.equal(r409.status, 409);
  assert.equal((await r409.json()).error.code, "revision-depassee");
  assert.equal((await lire(A)).value.find((c) => c.id === "a1").messages[0].content, "un, modifié");

  // Le Chat privé d'un autre : 403, inchangé, même en s'en disant propriétaire.
  for (const owner of [idB, idA]) {
    assert.equal((await put("/helix/data/sessions/b1", A, { value: chat("b1", owner, "volé") })).status, 403);
  }
  assert.equal((await lire(B)).value.find((c) => c.id === "b1").messages[0].content, "secret de Bruno");
  assert.equal((await lire(B)).value.find((c) => c.id === "b1").ownerId, idB);

  // Un nouveau Chat au nom de quelqu'un d'autre : 403, rien de créé.
  assert.equal((await put("/helix/data/sessions/faux", A, { value: chat("faux", idB, "inventé") })).status, 403);
  assert.ok(!(await lire(B)).value.some((c) => c.id === "faux"));

  // Le Chat partagé se lit sans s'écrire (14/12/2026) : ni son contenu, ni son partage, ni son propriétaire.
  const r2 = await put("/helix/data/sessions/b2", A, { value: chat("b2", idA, "réponse d'Alice", { sharedWith: [], visibility: "organisation" }) });
  assert.equal(r2.status, 403, await r2.clone().text());
  assert.equal((await r2.json()).error.code, "lecture-seule");
  const b2 = (await lire(B)).value.find((c) => c.id === "b2");
  assert.equal(b2.messages[0].content, "partagé");
  assert.equal(b2.ownerId, idB);
  assert.equal(b2.visibility, "prive");
  assert.equal(b2.sharedWith.length, 1);

  // Forme : identifiant illisible, Chat d'une autre adresse, corps qui n'est pas un Chat, JSON cassé.
  assert.equal((await put("/helix/data/sessions/a%2Fb", A, { value: chat("a/b", idA, "x") })).status, 400);
  assert.equal((await put("/helix/data/sessions/a1", A, { value: chat("a2", idA, "x") })).status, 400);
  assert.equal((await put("/helix/data/sessions/a1", A, { value: [chat("a1", idA, "x")] })).status, 400);
  assert.equal((await put("/helix/data/sessions/a1", A, {})).status, 400);
  assert.equal((await put("/helix/data/sessions/a1", A, "{pas du json")).status, 400);

  // Rien d'effacé au bout du compte : les cinq Chats sont là, avec leur dernier contenu.
  vueA = (await lire(A)).value;
  vueB = (await lire(B)).value;
  assert.deepEqual(vueA.map((c) => c.id).sort(), ["a1", "a2", "a3", "b2"]);
  assert.deepEqual(vueB.map((c) => c.id).sort(), ["b1", "b2"]);
  assert.equal(vueA.find((c) => c.id === "a2").messages[0].content, "deux");

  // L'ancienne route reste : la suppression passe toujours par l'écriture complète.
  revision = (await lire(A)).revision;
  assert.equal((await put("/helix/data/sessions", A, { value: vueA.filter((c) => c.id !== "a3"), base: revision })).status, 200);
  assert.deepEqual((await lire(A)).value.map((c) => c.id).sort(), ["a1", "a2", "b2"]);
  assert.deepEqual((await lire(B)).value.map((c) => c.id).sort(), ["b1", "b2"]);

  console.log("Un seul Chat : écrit seul, séance exigée, Chat d'autrui refusé, autres Chats intacts, révision respectée.");

  /*
   * Côté poste (sync.ts), contre une fausse instance : un Chat changé part
   * seul ; une suppression, un Chat absent, un 409 et une ancienne passerelle
   * (404) reviennent à l'envoi complet.
   */
  await build({
    stdin: { contents: 'export { startSync, stopSync, push } from "./src/lib/store/sync.ts";', resolveDir: root, loader: "ts" },
    bundle: true,
    format: "esm",
    platform: "browser",
    outfile: join(d, "sync.mjs"),
    alias: { "@": join(root, "src") },
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty" },
    logLevel: "error",
  });
  writeFileSync(join(d, "harnais.mjs"), `
const magasin = new Map();
globalThis.localStorage = { getItem: (k) => (magasin.has(k) ? magasin.get(k) : null), setItem: (k, v) => void magasin.set(k, String(v)), removeItem: (k) => void magasin.delete(k), key: (i) => [...magasin.keys()][i] ?? null, get length() { return magasin.size; }, clear: () => magasin.clear() };
const cible = new EventTarget();
globalThis.window = globalThis;
globalThis.addEventListener = cible.addEventListener.bind(cible);
globalThis.removeEventListener = cible.removeEventListener.bind(cible);
globalThis.dispatchEvent = cible.dispatchEvent.bind(cible);
globalThis.location = { protocol: "http:", search: "", href: "http://127.0.0.1/", hostname: "127.0.0.1" };
localStorage.setItem("helix:session-token", "seance-essai");
const c = (id, texte) => ({ id, ownerId: "u", messages: [{ id: id + "-m", role: "user", content: texte }], updatedAt: "2026-12-08T10:00:00.000Z" });
let instance = [c("c1", "un"), c("c2", "deux"), c("c3", "trois")];
let revision = 1, ancienne = false, conflit = false;
const appels = [];
const reponse = (statut, corps) => new Response(JSON.stringify(corps), { status: statut, headers: { "Content-Type": "application/json" } });
globalThis.fetch = async (url, init = {}) => {
  const chemin = String(url).replace(/^\\/api/, "");
  const methode = init.method ?? "GET";
  if (chemin === "/helix/data") return reponse(200, { revisions: { sessions: revision } });
  if (chemin === "/helix/groupes") return reponse(200, { groupes: [] });
  if (chemin === "/helix/data/sessions") {
    if (methode === "GET") { appels.push("GET"); return reponse(200, { value: instance, revision }); }
    const corps = JSON.parse(init.body);
    appels.push("PUT tout " + corps.value.length);
    if (corps.base !== revision) return reponse(409, { revision });
    instance = corps.value; revision++;
    return reponse(200, { revision });
  }
  const un = /^\\/helix\\/data\\/sessions\\/(.+)$/.exec(chemin);
  if (un && methode === "PUT") {
    if (ancienne) { appels.push("404 " + un[1]); return reponse(404, {}); }
    const corps = JSON.parse(init.body);
    appels.push("PUT " + un[1]);
    if (conflit || corps.base !== revision) { conflit = false; revision++; return reponse(409, { revision }); }
    instance = instance.some((x) => x.id === un[1]) ? instance.map((x) => (x.id === un[1] ? corps.value : x)) : [...instance, corps.value];
    revision++;
    return reponse(200, { revision });
  }
  return reponse(200, { value: null, revision: 0 });
};
const s = await import(${JSON.stringify(pathToFileURL(join(d, "sync.mjs")).href)});
await s.startSync();
s.stopSync();
const local = () => JSON.parse(localStorage.getItem("helix:sessions"));
const ecrire = (liste) => localStorage.setItem("helix:sessions", JSON.stringify(liste));
const etape = async (f) => { appels.length = 0; await f(); return [...appels]; };
const r = {};
r.un = await etape(async () => { ecrire(local().map((x) => (x.id === "c1" ? c("c1", "un, modifié") : x))); await s.push("sessions", "c1"); });
r.unInstance = instance.find((x) => x.id === "c1").messages[0].content + "|" + instance.length;
r.nouveau = await etape(async () => { ecrire([c("c4", "quatre"), ...local()]); await s.push("sessions", "c4"); });
r.suppression = await etape(async () => { ecrire(local().filter((x) => x.id !== "c2")); await s.push("sessions"); });
r.absent = await etape(async () => { await s.push("sessions", "c2"); });
r.conflit = await etape(async () => { conflit = true; ecrire(local().map((x) => (x.id === "c3" ? c("c3", "trois, modifié") : x))); await s.push("sessions", "c3"); });
r.conflitInstance = instance.find((x) => x.id === "c3")?.messages[0].content;
ancienne = true;
r.ancienne = await etape(async () => { ecrire(local().map((x) => (x.id === "c1" ? c("c1", "un, encore") : x))); await s.push("sessions", "c1"); });
r.ensuite = await etape(async () => { ecrire(local().map((x) => (x.id === "c4" ? c("c4", "quatre, encore") : x))); await s.push("sessions", "c4"); });
r.final = instance.map((x) => x.id + ":" + x.messages[0].content).sort().join(",");
console.log("RESULTAT " + JSON.stringify(r));
process.exit(0);
`);
  const sortie = execFileSync(process.execPath, [join(d, "harnais.mjs")], { encoding: "utf8", timeout: 30_000 });
  const r = JSON.parse(sortie.match(/RESULTAT (.*)/)?.[1] ?? "{}");
  assert.deepEqual(r.un, ["PUT c1"], JSON.stringify(r));
  assert.equal(r.unInstance, "un, modifié|3");
  assert.deepEqual(r.nouveau, ["PUT c4"], JSON.stringify(r));
  assert.deepEqual(r.suppression, ["PUT tout 3"], JSON.stringify(r));
  assert.deepEqual(r.absent, ["PUT tout 3"], JSON.stringify(r));
  assert.deepEqual(r.conflit, ["PUT c3", "GET", "PUT tout 3"], JSON.stringify(r));
  assert.equal(r.conflitInstance, "trois, modifié");
  assert.deepEqual(r.ancienne, ["404 c1", "PUT tout 3"], JSON.stringify(r));
  assert.deepEqual(r.ensuite, ["PUT tout 3"], JSON.stringify(r));
  assert.equal(r.final, "c1:un, encore,c3:trois, modifié,c4:quatre, encore");
  console.log("Côté poste : un Chat part seul ; suppression, Chat absent, 409 et ancienne passerelle reviennent à l'envoi complet.");
} catch (e) {
  console.error(journal.slice(-2000));
  throw e;
} finally {
  if (p) { const fin = new Promise((ok) => p.once("exit", ok)); try { process.kill(-p.pid, "SIGTERM"); } catch {} await Promise.race([fin, new Promise((ok) => setTimeout(ok, 4000))]); }
  rmSync(d, { recursive: true, force: true });
}
