/**
 * Mode « Auto » du Chat, image du banc d'essai et exemples (28/12/2026), sans
 * vrai modèle :
 *  - la demande : simple, code, long document, raisonnement, dans plusieurs
 *    langues ; un message énorme jugé sans bloquer la passerelle ;
 *  - le choix : jamais un modèle payant, trop gros, d'un autre
 *    moteur ; le banc d'essai de la personne prime, même pour dire non ;
 *  - par la route du Chat : le bon modèle reçoit la demande, un modèle choisi
 *    à la main et un client de l'API gardent le leur, l'écran est prévenu ;
 *  - l'image : lignes triées, sans jeu public mêlé ni modèle en échec.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer as serveurNet } from "node:net";
import { createServer as serveurHttp } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-auto-"));
process.env.HELIX_DATA_DIR = join(d, "pur");
process.env.HELIX_CONFIG = join(d, "profil.json");
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
const portLibre = () => new Promise((okp) => { const s = serveurNet(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
const charger = createRequire(import.meta.url);
let passerelle;
let moteur;
try {
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }] }));
  const commun = { bundle: true, platform: "node", format: "cjs", logLevel: "error" };
  await Promise.all([
    build({ ...commun, entryPoints: [join(root, "gateway/src/modeAuto.ts")], outfile: join(d, "auto.cjs") }),
    build({ ...commun, entryPoints: [join(root, "src/lib/imageBanc.ts")], outfile: join(d, "image.cjs"), alias: { "@": join(root, "src") }, define: { "import.meta.env": "{}", __HELIX_VERSION__: '"0"' }, loader: { ".svg": "text", ".png": "text" } }),
    build({ ...commun, entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs") }),
  ]);
  const A = charger(join(d, "auto.cjs"));
  const dem = (texte, effort) => A.besoinDeLaDemande([{ role: "user", content: texte }], effort);

  for (const s of ["Bonjour !", "Quelle est la capitale du Portugal ?", "Merci", "Écris un mot gentil pour Paul", "今日の天気は？", ""]) assert.equal(dem(s), null, s);
  for (const c of ["Écris un script Python qui renomme des photos", "```\nfoo()\n```", "const a = (x) => x * 2;\nPourquoi ça plante ?", "Corrige ma requête SQL"]) assert.equal(dem(c), "code", c);
  assert.equal(dem("mot ".repeat(3000)), "document");
  for (const r of [
    "Compare ces deux offres et dis laquelle est la plus avantageuse", "Explique-moi étape par étape comment répartir ce budget",
    "Compare these two offers and tell me which one is the best", "Vergleiche diese beiden Angebote und nenne das bessere davon",
    "Сравни эти два предложения и скажи, какое из них выгоднее", "قارن بين هذين العرضين وأخبرني أيهما أفضل من حيث السعر", "इन दोनों प्रस्तावों की तुलना करें और बताएँ कौन सा बेहतर है",
    "请比较这两份报价，告诉我哪一份更划算，并说明每一条理由，包括价格、期限、付款条件和售后服务等各方面。",
  ]) assert.equal(dem(r), "raisonnement", r);
  assert.equal(dem("Bonjour", "eleve"), "raisonnement");
  assert.equal(A.besoinDeLaDemande([{ role: "user", content: "Écris du Python" }, { role: "assistant", content: "voilà" }, { role: "user", content: "Merci !" }]), null, "la dernière demande seule compte");
  const t0 = performance.now();
  dem("a =".repeat(2_000_000));
  dem(`import ${"x".repeat(100_000)}`);
  assert.ok(performance.now() - t0 < 500, "un message énorme ne bloque pas");
  assert.equal(A.besoinDeLaDemande([null, 3, { role: "user", content: [{ type: "text", text: "Corrige ce code python" }, { type: "image_url" }] }]), "code");
  ok("demande : simple, code, document, raisonnement, en huit langues");

  const m = (id, plus = {}) => ({ id, uid: `lmstudio/${id}`, backendId: "lmstudio", backendLabel: "", backendKind: "lmstudio", roles: ["chat"], origine: "local", ...plus });
  const petit = m("inconnu-a", { params: "4B", loaded: true });
  const gros = m("inconnu-b", { params: "12B" });
  const oui = () => true;
  const ch = (liste, besoin = "raisonnement", bancs = [], tient = oui) => A.choisir(petit, [petit, ...liste], besoin, bancs, tient)?.modele.id ?? null;
  assert.equal(ch([gros]), "inconnu-b");
  assert.equal(ch([m("proche", { params: "6B" })]), null, "un écart faible ne vaut pas l'attente");
  assert.equal(ch([{ ...gros, origine: "cle" }]), null, "jamais un modèle payant");
  assert.equal(ch([{ ...gros, entraine: true }]), null);
  assert.equal(ch([{ ...gros, backendId: "autre" }]), null, "même moteur");
  assert.equal(ch([{ ...gros, roles: ["embed"] }]), null);
  assert.equal(ch([gros], "raisonnement", [], () => false), null, "trop gros pour la machine");
  assert.equal(A.choisir({ ...petit, outils: true }, [{ ...gros, outils: false }], "code", [], oui), null, "les outils ne se perdent pas");
  assert.equal(ch([m("x-coder", { params: "12B" })]), null);
  assert.equal(ch([m("x-coder", { params: "12B" })], "code"), "x-coder");
  const banc = (a, b, debits = {}) => ({ cle: "1", notes: { "lmstudio/inconnu-a": a, "lmstudio/inconnu-b": b }, debits });
  assert.equal(ch([gros], "code", [banc({ code: [8, 8], langue: [8, 8] }, { code: [5, 8], langue: [6, 8] })]), null, "le banc dit non : la taille ne compte plus");
  assert.equal(ch([gros], "code", [banc({ code: [2, 8], langue: [3, 8] }, { code: [8, 8], langue: [8, 8] })]), "inconnu-b");
  assert.equal(ch([gros], "code", [banc({ code: [8, 8], langue: [1, 8] }, { code: [6, 8], langue: [8, 8] })]), null, "meilleur ailleurs, moins bon en code");
  assert.equal(ch([gros], "code", [banc({ gsm8k: [2, 50] }, { gsm8k: [50, 50] })]), "inconnu-b", "un jeu public seul ne décide pas, la taille si");
  assert.equal(ch([gros], "code", [{ cle: "1", notes: {}, debits: { "lmstudio/inconnu-b": 2 } }]), null, "mesuré trop lent");
  ok("choix : le banc d'essai prime, ni payant, ni trop gros, ni trop lent");

  const { lignesImage } = charger(join(d, "image.cjs"));
  const l = lignesImage([
    { nom: "b", statut: "termine", notes: { code: [2, 3], langue: [1, 3], gsm8k: [50, 50] } },
    { nom: "a", statut: "termine", notes: { code: [3, 3], langue: [3, 3] }, vitesse: { debit: 12 } },
    { nom: "c", statut: "echec", notes: { code: [3, 3] } },
    { nom: "v", statut: "termine", notes: {}, vitesse: { debit: 40 } },
    { nom: "vide", statut: "termine", notes: {} },
  ]);
  assert.deepEqual(l.map((x) => [x.nom, x.compte, x.debit]), [["a", [6, 6], 12], ["b", [3, 6], null], ["v", null, 40]]);
  ok("image à partager : triée, sans échec ni jeu public mêlé");

  const recus = [];
  moteur = serveurHttp((req, res) => {
    let corps = "";
    req.on("data", (x) => (corps += x));
    req.on("end", () => {
      if (req.url.endsWith("/models")) return res.end(JSON.stringify({ data: [{ id: "qwen3-8b" }, { id: "qwen3.5-35b-a3b" }] }));
      if (!req.url.endsWith("/chat/completions")) { res.statusCode = 404; return res.end("{}"); }
      const c = JSON.parse(corps);
      recus.push(c.model);
      if (!c.stream) return res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Bonjour" }, finish_reason: "stop" }] }));
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: "Voici la réponse." }, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
    });
  });
  await new Promise((r) => moteur.listen(0, "127.0.0.1", r));
  const port = await portLibre();
  const G = `http://127.0.0.1:${port}`;
  mkdirSync(join(d, "home"));
  passerelle = spawn(process.execPath, [join(d, "gateway.cjs")], {
    cwd: d,
    stdio: "ignore",
    env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "donnees"), HELIX_WORKSPACE: join(d, "espace"), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(port), HELIX_MEMOIRE_RESUME: "non", HELIX_LMSTUDIO_URL: `http://127.0.0.1:${moteur.address().port}/v1`, HELIX_EXO_URL: "http://127.0.0.1:9/v1", HELIX_TOKEN: "jeton-essai", HELIX_ESSAI_MEMOIRE: '{"totalGo":32,"appleSilicon":true}', HELIX_ESSAI_TAILLES: '{"qwen3-8b":5000000000,"qwen3.5-35b-a3b":15000000000}' },
  });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(`${G}/health`)).ok) break; } catch { /* pas prête */ } await new Promise((r) => setTimeout(r, 100)); }
  const H = { "Content-Type": "application/json", Authorization: "Bearer jeton-essai" };
  const compte = await (await fetch(`${G}/helix/auth/create`, { method: "POST", headers: H, body: JSON.stringify({ fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" }) })).json();
  const S = { ...H, "X-Helix-Session": compte.session.token, "X-Helix-Langue": "fr" };
  const demander = async (texte, plus = { tools: false }) => {
    recus.length = 0;
    const r = await fetch(`${G}/v1/chat/completions`, { method: "POST", headers: S, body: JSON.stringify({ messages: [{ role: "user", content: texte }], stream: true, ...plus }) });
    return { statut: r.status, texte: await r.text(), modele: recus[0] };
  };
  const simple = await demander("Bonjour");
  assert.equal(simple.statut, 200);
  assert.equal(simple.modele, "qwen3-8b");
  assert.ok(!simple.texte.includes('"auto"'));
  const code = await demander("Écris un script Python qui trie une liste");
  assert.equal(code.modele, "qwen3.5-35b-a3b", code.texte.slice(0, 400));
  assert.match(code.texte, /"type":"auto","message":"Mode Auto : qwen3\.5-35b-a3b pour du code/);
  assert.match(code.texte, /Voici la réponse/);
  assert.equal((await demander("Écris un script Python", { tools: false, model: "lmstudio/qwen3-8b" })).modele, "qwen3-8b", "un choix à la main tient");
  assert.equal((await demander("Écris un script Python", {})).modele, "qwen3-8b", "un client de l'API garde le sien");
  ok("par la route du Chat : le bon modèle, l'écran prévenu, les choix explicites tenus");
  console.log(`mode auto : ${n} groupes d'essais réussis`);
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
