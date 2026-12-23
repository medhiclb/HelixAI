/**
 * Journaux, réparation du moteur de Code, recherche et épingles (23/12/2026),
 * sans modèle ni application, et sans le vrai OpenCode (un faux tient sa place) :
 *  - le journal gardé en mémoire : secrets, adresses et nom de compte masqués
 *    avant d'être gardés, taille bornée, reprise à partir d'un numéro ;
 *  - une base OpenCode illisible : second démarrage avec des données à Helix,
 *    les premières intactes, choix retenu ; rien de tel pour une autre panne,
 *    et retour en arrière si le second essai échoue aussi ;
 *  - les anciens Node retirés seulement quand le nouveau est en place ;
 *  - la recherche : titre d'abord, message ensuite, accents ignorés, extrait ;
 *  - face à une instance jetable : 401 sans séance, 403 pour un membre, 200
 *    pour l'administrateur ; une épingle ne vaut que pour qui la pose.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-journaux-"));
const ok = (nom) => console.log("ok  " + nom);
let p;
let sortie = "";
try {
  /* ---- Le journal ---------------------------------------------------------- */
  const journal = await import("../gateway/src/journal.ts");
  const m = journal.masquerLigne;
  // Composés ici pour qu'aucune forme de clé n'apparaisse dans le dépôt.
  const cle = "sk-" + "a1B2c3D4e5F6";
  const long = "f".repeat(48);
  for (const [texte, interdit] of [
    [`clé refusée : ${cle}`, cle],
    [`Authorization: Bearer ${"abc.def"}`, "abc.def"],
    [`GET /retour?code=${"xyz12345"}&state=1`, "xyz12345"],
    [`"password": "${"motdepasse1"}"`, "motdepasse1"],
    [`https://moi:${"secret99"}@exemple.test/depot`, "secret99"],
    [`jeton ${long}`, long],
    ["de alice.martin@exemple.test", "alice.martin"],
    [`lecture de ${homedir()}/projet`, homedir()],
  ]) assert.ok(!m(texte).includes(interdit), `${texte} → ${m(texte)}`);
  assert.equal(m("[opencode] prêt sur le port 4096 (projet : /srv/projet)"), "[opencode] prêt sur le port 4096 (projet : /srv/projet)");
  const avant = journal.lireJournal().at(-1)?.n ?? 0;
  console.error("panne \x1b[91mrouge\x1b[0m\n\nseconde ligne " + cle);
  const lues = journal.lireJournal(avant);
  assert.deepEqual(lues.map((l) => [l.niveau, l.texte]), [["erreur", "panne rouge"], ["erreur", "seconde ligne [masqué]"]]);
  for (let i = 0; i < 2100; i++) journal.noterJournal("info", `ligne ${i}`);
  assert.equal(journal.lireJournal().length, 2000);
  assert.equal(journal.lireJournal().at(-1).texte, "ligne 2099");
  ok("journal : secrets masqués, couleurs retirées, 2000 lignes au plus, suite à partir d'un numéro");

  /* ---- Données du moteur de Code ------------------------------------------- */
  const { panneDeDonnees } = await import("../gateway/src/donneesMoteurCode.ts");
  for (const s of ["file is not a database", "table `session` already exists", "no such column: agent", "EACCES: permission denied, mkdir '/home/a/.local/share/opencode'"]) assert.equal(panneDeDonnees(s), true, s);
  for (const s of ["", "Failed to start server on port 4096", "Illegal instruction", "ConfigInvalidError", "EACCES: permission denied, open '/etc/x'"]) assert.equal(panneDeDonnees(s), false, s);

  if (process.platform !== "win32") {
    /*
     * Le faux OpenCode : refuse de servir tant que ses données sont celles de la
     * personne (`base`), toujours (`toujours`), ou pour une autre raison (`port`).
     */
    const faux = join(d, "opencode");
    writeFileSync(faux, `#!${process.execPath}
const { appendFileSync } = require("node:fs");
if (process.argv.includes("--version")) { console.log("9.9.9"); process.exit(0); }
appendFileSync(process.env.HOME + "/lancements", (process.env.XDG_DATA_HOME || "habituel") + "\\n");
const mode = require("node:fs").readFileSync(process.env.HOME + "/mode", "utf8");
if (mode === "port") { console.error("Failed to bind"); process.exit(1); }
if (mode === "toujours" || !process.env.XDG_DATA_HOME) { console.error("Error: Unexpected error\\n\\nfile is not a database"); process.exit(1); }
const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
require("node:http").createServer((q, r) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ healthy: true })); }).listen(port, "127.0.0.1");
`);
    chmodSync(faux, 0o755);
    const lanceur = join(d, "lanceur.mjs");
    writeFileSync(lanceur, `
const oc = await import(${JSON.stringify(join(root, "gateway/src/opencode.ts"))});
const { readFileSync } = await import("node:fs");
const port = await oc.ensureServer();
const etat = await oc.diagnosticCode();
const greffon = readFileSync(process.env.HELIX_DATA_DIR + "/opencode/plugin/helix-environnement.js", "utf8");
oc.stopServer();
const encore = process.argv[2] ? Boolean(await oc.ensureServer()) : null;
oc.stopServer();
console.log("RESULTAT" + JSON.stringify({ pret: Boolean(port), encore, etat, rendu: greffon.includes("XDG_DATA_HOME") }));
setTimeout(() => process.exit(0), 200);
`);
    writeFileSync(join(d, "code.json"), JSON.stringify({ autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
    const lancer = async (mode, deuxFois = false) => {
      const maison = join(d, `maison-${mode}`);
      mkdirSync(maison);
      writeFileSync(join(maison, "mode"), mode);
      const env = { ...process.env, HOME: maison, HELIX_DATA_DIR: join(maison, "donnees"), HELIX_CONFIG: join(d, "code.json"), HELIX_OPENCODE_BIN: faux };
      delete env.XDG_DATA_HOME;
      const e = spawn(process.execPath, [lanceur, ...(deuxFois ? ["deux"] : [])], { env });
      let texte = "";
      e.stdout.on("data", (b) => (texte += b));
      e.stderr.on("data", (b) => (texte += b));
      await new Promise((r) => e.on("close", r));
      const ligne = texte.split("\n").find((l) => l.startsWith("RESULTAT"));
      assert.ok(ligne, texte.slice(-1500));
      const lancements = readFileSync(join(maison, "lancements"), "utf8").trim().split("\n");
      return { ...JSON.parse(ligne.slice(8)), lancements, temoin: existsSync(join(maison, "donnees", "opencode", "donnees-separees")) };
    };
    const [base, toujours, port] = await Promise.all([lancer("base", true), lancer("toujours"), lancer("port")]);
    assert.equal(base.pret, true);
    assert.equal(base.encore, true);
    assert.deepEqual([base.lancements[0], base.lancements.length], ["habituel", 3], "le second démarrage va droit aux données séparées");
    assert.ok(base.lancements.slice(1).every((l) => l.includes(join("donnees", "opencode", "prive", "donnees"))));
    assert.deepEqual([base.temoin, base.rendu, base.etat.donneesSeparees, base.etat.erreur], [true, true, true, null]);
    assert.deepEqual([base.etat.origine, base.etat.version, base.etat.enMarche], ["profil", "9.9.9", true]);
    ok("moteur de Code : base illisible → données séparées, choix retenu, dossiers de la personne rendus aux commandes");
    assert.deepEqual([toujours.pret, toujours.lancements.length, toujours.temoin], [false, 2, false]);
    assert.match(toujours.etat.erreur, /file is not a database/);
    assert.deepEqual([port.pret, port.lancements.length, port.temoin], [false, 1, false]);
    ok("moteur de Code : second échec → retour aux données habituelles ; autre panne → aucun second essai");

    /* ---- Anciens Node ------------------------------------------------------ */
    process.env.HELIX_DATA_DIR = join(d, "node");
    process.env.HELIX_CONFIG = join(d, "code.json");
    const { retirerAnciensNode } = await import("../gateway/src/installationOpenClaw.ts");
    const moteur = join(d, "node", "openclaw-moteur");
    const poser = (nom) => {
      mkdirSync(join(moteur, nom, "bin"), { recursive: true });
      writeFileSync(join(moteur, nom, "bin", "node"), "");
    };
    const suffixe = `${process.platform}-${process.arch}`;
    poser(`node-v24.22.1-${suffixe}`);
    mkdirSync(join(moteur, "openclaw"));
    symlinkSync(`node-v24.22.1-${suffixe}`, join(moteur, "node"));
    assert.deepEqual(retirerAnciensNode(), [], "le nouveau manque : l'ancien reste");
    const epingle = /NODE_EPINGLE = "([\d.]+)"/.exec(readFileSync(join(root, "gateway/src/installationOpenClaw.ts"), "utf8"))[1];
    poser(`node-v${epingle}-${suffixe}`);
    assert.deepEqual(retirerAnciensNode(), [`node-v24.22.1-${suffixe}`]);
    assert.deepEqual(readdirSync(moteur).sort(), ["node", `node-v${epingle}-${suffixe}`, "openclaw"].sort());
    assert.ok(existsSync(join(moteur, "node", "bin", "node")), "le lien suit la version en service");
    ok("anciens Node : gardés tant que le nouveau manque, retirés ensuite, rien d'autre n'est touché");
  }

  /* ---- Recherche dans les Chats -------------------------------------------- */
  await build({ entryPoints: [join(root, "src/lib/rechercheChats.ts")], outfile: join(d, "recherche.mjs"), bundle: true, format: "esm", alias: { "@": join(root, "src") }, logLevel: "silent" });
  const { chercherDansLesChats, plier } = await import(join(d, "recherche.mjs"));
  const c = (id, title, ...textes) => ({ id, title, messages: textes.map((content, i) => ({ id: `${id}${i}`, role: "user", content })) });
  const chats = [c("1", "Devis été", "bonjour"), c("2", "Sans rapport", "rien", `${"x ".repeat(60)}Le **DÉVIS** du plombier, à relire.${" y".repeat(60)}`), c("3", "Voyage", "東京の天気は"), { id: "4", title: "Vide" }];
  const trouve = (q) => chercherDansLesChats(chats, q);
  assert.deepEqual(trouve("  ").map((r) => r.session.id), ["1", "2", "3", "4"]);
  const devis = trouve("devis");
  assert.deepEqual(devis.map((r) => r.session.id), ["1", "2"]);
  assert.equal(devis[0].extrait, undefined);
  assert.match(devis[1].extrait, /^….*Le DÉVIS du plombier, à relire\..*…$/);
  assert.deepEqual(trouve("ETE").map((r) => r.session.id), ["1"]);
  assert.deepEqual(trouve("ri").map((r) => r.session.id), [], "deux lettres : les titres seulement");
  assert.deepEqual(trouve("天気").map((r) => r.session.id), ["3"]);
  for (const s of ["Été ÇÀ ñ İstanbul", "Straße ǅ"]) assert.equal(plier(s).length, s.length, s);
  chats[0].messages[0].content = "bonjour, facture";
  assert.deepEqual(trouve("facture").map((r) => r.session.id), ["1"], "un message qui s'allonge est relu");
  ok("recherche : titres, messages, accents, extrait, idéogrammes, message en cours d'écriture");

  /* ---- L'instance ----------------------------------------------------------- */
  const port = await new Promise((r) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => r(x)); }); });
  mkdirSync(join(d, "home"));
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  p = spawn(process.execPath, [join(d, "gateway.cjs")], { cwd: root, env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "data"), HELIX_WORKSPACE: join(d, "home"), HELIX_GATEWAY_PORT: String(port), HELIX_OPENCODE_BIN: join(d, "absent") } });
  p.stdout.on("data", (b) => (sortie += b));
  p.stderr.on("data", (b) => (sortie += b));
  const adresse = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(adresse + "/health"); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const jeton = readFileSync(join(d, "data/instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${jeton}`, "X-Helix-Langue": "fr" };
  const appel = (methode, chemin, headers, corps) => fetch(adresse + chemin, { method: methode, headers, ...(corps ? { body: JSON.stringify(corps) } : {}) });
  const motDePasse = "Mot-de-passe-essai-2026!";
  const a = await (await appel("POST", "/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: motDePasse })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const A = { ...h, "X-Helix-Session": a.session.token };
  const b = await (await appel("POST", "/helix/auth/create", A, { fullName: "Bruno", email: "bruno@example.test", password: motDePasse })).json();
  const sb = await (await appel("POST", "/helix/auth/mot-de-passe-provisoire", h, { accountId: b.account.id, password: motDePasse, nouveau: "Nouveau-mot-de-passe-2026!" })).json();
  const B = { ...h, "X-Helix-Session": sb.session.token };

  for (const [methode, chemin] of [["GET", "/helix/journal"], ["GET", "/helix/code/diagnostic"], ["POST", "/helix/code/verifier"]]) {
    assert.equal((await appel(methode, chemin, {})).status, 401, `${chemin} sans jeton`);
    assert.equal((await appel(methode, chemin, h)).status, 401, `${chemin} sans séance`);
    assert.equal((await appel(methode, chemin, B)).status, 403, `${chemin} par un membre`);
  }
  const { lignes } = await (await appel("GET", "/helix/journal", A)).json();
  assert.ok(lignes.length > 0, "le démarrage de l'instance est au journal");
  assert.ok(!JSON.stringify(lignes).includes(jeton), "le jeton d'instance n'y est pas");
  assert.deepEqual((await (await appel("GET", `/helix/journal?depuis=${lignes.at(-1).n + 1000}`, A)).json()).lignes, []);
  assert.equal((await appel("GET", "/helix/journal?depuis=abc", A)).status, 200);
  assert.equal((await appel("GET", "/helix/code/diagnostic", A)).status, 200);
  assert.equal((await appel("POST", "/helix/code/verifier", A)).status, 202);
  ok("instance : journaux, diagnostic et réparation refusés sans séance et aux membres, servis à l'administrateur");

  const quand = "2026-12-23T10:00:00.000Z";
  const chat = { id: "org", title: "org", ownerId: a.account.id, visibility: "organisation", sharedGroupIds: [], sharedWith: [], organisationId: "org", origin: "local", messages: [], createdAt: quand, updatedAt: quand };
  assert.equal((await appel("PUT", "/helix/data/sessions", A, { value: [{ ...chat, pinnedBy: [a.account.id] }] })).status, 200);
  const le = async (qui) => (await (await appel("GET", "/helix/data/sessions", qui)).json()).value.find((x) => x.id === "org");
  assert.equal((await appel("PUT", "/helix/data/sessions/org", B, { value: { ...(await le(B)), pinnedBy: [b.account.id, "autre"] } })).status, 200);
  assert.deepEqual((await le(A)).pinnedBy, [a.account.id, b.account.id], "Bruno s'ajoute, sans retirer Alice ni ajouter quelqu'un d'autre");
  assert.equal((await appel("PUT", "/helix/data/sessions/org", B, { value: { ...(await le(B)), pinnedBy: [] } })).status, 200);
  assert.deepEqual((await le(A)).pinnedBy, [a.account.id]);
  ok("instance : chacun épingle et désépingle pour soi seul");
  console.log("Journaux, réparation du moteur, recherche et épingles contrôlés.");
} catch (e) {
  console.error(e, sortie.slice(-1500));
  process.exitCode = 1;
} finally {
  if (p) {
    // L'instance écrit encore en s'arrêtant : attendre sa fin avant d'effacer son dossier.
    const finie = new Promise((r) => p.on("exit", r));
    p.kill();
    await Promise.race([finie, new Promise((r) => setTimeout(r, 5000))]);
  }
  rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
process.exit();
