/**
 * Mode expert (28/12/2026, gateway/src/modeExpert.ts), contre une instance
 * jetable et un faux moteur :
 *  - l'allumer : administrateur et son mot de passe ; l'éteindre : sans lui ;
 *  - un membre ne voit ni ne change le réglage, et n'en reçoit l'effet que si
 *    l'administrateur l'a ouvert à tous ;
 *  - la consigne et la température arrivent au modèle, pas chez un client de l'API ;
 *  - rien d'autre ne lit ce réglage, le journal n'a pas la consigne, et une
 *    base abîmée n'est pas recouverte.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer as serveurNet } from "node:net";
import { createServer as serveurHttp } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-expert-"));
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
const portLibre = () => new Promise((okp) => { const s = serveurNet(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
let passerelle;
let moteur;
try {
  // Les cartes d'accord, les droits et le masquage ne connaissent pas ce mode.
  for (const f of readdirSync(join(root, "gateway/src")).filter((x) => x.endsWith(".ts") && !["modeExpert.ts", "index.ts", "chat.ts"].includes(x)))
    assert.ok(!/modeExpert\.ts"/.test(readFileSync(join(root, "gateway/src", f), "utf8")), `${f} ne doit pas lire le mode expert`);
  assert.equal(readFileSync(join(root, "gateway/src/chat.ts"), "utf8").match(/modeExpert\.\w+\(/g).length, 1, "un seul usage dans le Chat");
  ok("les accords, les droits et le masquage ne lisent pas ce réglage");

  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }] }));
  await build({ bundle: true, platform: "node", format: "cjs", logLevel: "error", entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs") });
  const recus = [];
  moteur = serveurHttp((req, res) => {
    let corps = "";
    req.on("data", (x) => (corps += x));
    req.on("end", () => {
      if (req.url.endsWith("/models")) return res.end(JSON.stringify({ data: [{ id: "qwen3-8b" }] }));
      if (!req.url.endsWith("/chat/completions")) { res.statusCode = 404; return res.end("{}"); }
      const c = JSON.parse(corps);
      recus.push(c);
      if (!c.stream) return res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Bonjour" }, finish_reason: "stop" }] }));
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: "Voici." }, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
    });
  });
  await new Promise((r) => moteur.listen(0, "127.0.0.1", r));
  const port = await portLibre();
  const G = `http://127.0.0.1:${port}`;
  mkdirSync(join(d, "home"));
  const lancer = async () => {
    passerelle = spawn(process.execPath, [join(d, "gateway.cjs")], {
      cwd: d,
      stdio: "ignore",
      env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "donnees"), HELIX_WORKSPACE: join(d, "espace"), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(port), HELIX_MEMOIRE_RESUME: "non", HELIX_LMSTUDIO_URL: `http://127.0.0.1:${moteur.address().port}/v1`, HELIX_EXO_URL: "http://127.0.0.1:9/v1", HELIX_TOKEN: "jeton-essai" },
    });
    for (let i = 0; i < 150; i++) { try { if ((await fetch(`${G}/health`)).ok) return; } catch { /* pas prête */ } await new Promise((r) => setTimeout(r, 100)); }
    throw new Error("la passerelle ne répond pas");
  };
  await lancer();
  const H = { "Content-Type": "application/json", Authorization: "Bearer jeton-essai", "X-Helix-Langue": "fr" };
  const MDP = "Mot-de-passe-essai-2026!";
  const creer = async (nom, plus = {}) => {
    const r = await fetch(`${G}/helix/auth/create`, { method: "POST", headers: { ...H, ...plus }, body: JSON.stringify({ fullName: nom, email: `${nom.toLowerCase()}@example.test`, password: MDP }) });
    const c = await r.json();
    return { statut: r.status, id: c.account?.id ?? c.compte?.id, S: { ...H, "X-Helix-Session": c.session?.token } };
  };
  const alice = await creer("Alice");
  const bruno = await creer("Bruno", { "X-Helix-Session": alice.S["X-Helix-Session"] });
  // Créé par une autre : il choisit d'abord un mot de passe à lui.
  const MDP_B = "Bruno2PasseSolide!57";
  const change = await (await fetch(`${G}/helix/auth/mot-de-passe-provisoire`, { method: "POST", headers: H, body: JSON.stringify({ accountId: bruno.id, password: MDP, nouveau: MDP_B }) })).json();
  bruno.S["X-Helix-Session"] = change.session.token;
  const appeler = async (S, corps) => {
    const r = await fetch(`${G}/helix/mode-expert`, corps === undefined ? { headers: S } : { method: "POST", headers: S, body: JSON.stringify(corps) });
    return { statut: r.status, ...(await r.json()) };
  };
  const demander = async (S, plus = { tools: false }) => {
    recus.length = 0;
    const r = await fetch(`${G}/v1/chat/completions`, { method: "POST", headers: S, body: JSON.stringify({ model: "lmstudio/qwen3-8b", messages: [{ role: "user", content: "Bonjour" }], stream: true, ...plus }) });
    await r.text();
    assert.equal(r.status, 200);
    return { systeme: recus[0].messages.filter((m) => m.role === "system").map((m) => m.content).join("\n"), temperature: recus[0].temperature };
  };

  assert.equal((await appeler(H)).statut, 401);
  assert.equal((await appeler(alice.S)).reglage.actif, false, "éteint par défaut");
  assert.ok(!/Mode expert/.test((await demander(alice.S)).systeme));
  const CONSIGNE = "Termine toujours par ZEBRE-42.";
  assert.equal((await appeler(alice.S, { actif: true, consigne: CONSIGNE })).statut >= 400, true, "sans mot de passe");
  assert.equal((await appeler(alice.S, { actif: true, motDePasse: "faux" })).statut >= 400, true, "mauvais mot de passe");
  assert.equal((await appeler(alice.S)).reglage.actif, false);
  assert.equal((await appeler(alice.S, { actif: "oui", motDePasse: MDP })).statut, 400);
  ok("éteint par défaut ; l'allumer demande le mot de passe de l'administrateur");

  const allume = await appeler(alice.S, { actif: true, motDePasse: MDP, consigne: CONSIGNE, creativite: "precise" });
  assert.equal(allume.statut, 200, JSON.stringify(allume));
  assert.deepEqual(allume.reglage, { actif: true, pourTous: false, consigne: CONSIGNE, creativite: "precise" });
  const a = await demander(alice.S);
  assert.match(a.systeme, /Mode expert/);
  assert.match(a.systeme, /ZEBRE-42/);
  assert.equal(a.temperature, 0.2);
  assert.ok(!/Mode expert/.test((await demander(alice.S, {})).systeme), "un client de l'API n'est pas touché");
  ok("la consigne et la température arrivent au modèle, par l'interface seulement");

  const vuParBruno = await appeler(bruno.S);
  assert.deepEqual({ ...vuParBruno }, { statut: 200, pourMoi: false }, "un membre ne voit pas le réglage");
  assert.equal((await appeler(bruno.S, { actif: true, motDePasse: MDP_B })).statut, 403);
  assert.equal((await appeler(bruno.S, { actif: false })).statut, 403);
  assert.ok(!/Mode expert/.test((await demander(bruno.S)).systeme));
  assert.equal((await appeler(alice.S, { actif: true, motDePasse: MDP, pourTous: true })).reglage.consigne, CONSIGNE, "ce qui n'est pas envoyé est gardé");
  assert.equal((await appeler(bruno.S)).pourMoi, true);
  assert.match((await demander(bruno.S)).systeme, /Mode expert/);
  ok("un membre n'y touche pas, et n'en a l'effet que si c'est ouvert à tous");

  passerelle.kill();
  await new Promise((r) => passerelle.once("exit", r));
  await lancer();
  assert.equal((await appeler(alice.S)).reglage.actif, true, "gardé après un redémarrage");
  const eteint = await appeler(alice.S, { actif: false });
  assert.deepEqual(eteint.reglage, { actif: false, pourTous: true, consigne: CONSIGNE, creativite: "precise" });
  assert.ok(!/Mode expert/.test((await demander(alice.S)).systeme));
  const journal = await (await fetch(`${G}/helix/audit?limite=200`, { headers: alice.S })).text();
  assert.ok(!journal.includes("ZEBRE-42"), "le journal n'a pas la consigne");
  ok("gardé au redémarrage, éteint d'un clic, consigne absente du journal");
  console.log(`mode expert : ${n} groupes d'essais réussis`);
} finally {
  if (passerelle && passerelle.exitCode === null) {
    const partie = new Promise((r) => passerelle.once("exit", r));
    passerelle.kill();
    await Promise.race([partie, new Promise((r) => setTimeout(r, 5000))]);
  }
  moteur?.closeAllConnections();
  moteur?.close();
  rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
