/**
 * Relier un téléphone par QR code (24/12/2026), face à une vraie passerelle
 * ouverte au réseau (écoute sur toutes les cartes, certificat auto-signé) :
 *  - le lien : fragment, https seulement, empreinte de la clé réellement servie ;
 *  - l'identité redemandée, une instance fermée refusée ;
 *  - le code : une fois, dix minutes, un seul par compte, tombé avec « fermer toutes les séances » ;
 *  - la séance : la bonne personne, listée comme téléphone, retirée d'un côté ou de l'autre ;
 *  - la clé reste la même quand le certificat est refait pour une autre adresse.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { request } from "node:https";
import { createServer } from "node:net";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-telephones-"));
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((ok) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => ok(x)); }); });
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
const MDP = "Mot-de-passe-essai-2026!";
let p;
try {
  /* ---- Le module seul : l'heure s'y donne ---------------------------------- */
  await build({ entryPoints: [join(root, "gateway/src/telephones.ts")], outfile: join(d, "t.mjs"), bundle: true, platform: "node", format: "esm", logLevel: "error" });
  const T = await import(pathToFileURL(join(d, "t.mjs")).href);
  const t0 = 1_000_000;
  const c1 = T.creerCode("a", t0);
  assert.match(c1.code, /^([A-HJKMNP-TV-Z2-9]{4}-){3}[A-HJKMNP-TV-Z2-9]{4}$/);
  assert.equal(T.consommerCode(c1.code, t0 + T.DUREE_CODE_MS), null, "dix minutes, pas une de plus");
  const c2 = T.creerCode("a", t0);
  assert.equal(T.consommerCode(c2.code.toLowerCase().replaceAll("-", " "), t0), "a", "tapé à la main");
  assert.equal(T.consommerCode(c2.code, t0), null, "une seule fois");
  const c3 = T.creerCode("a", t0), c4 = T.creerCode("a", t0), cb = T.creerCode("b", t0);
  assert.equal(T.consommerCode(c3.code, t0), null, "le code d'avant ne vaut plus rien");
  assert.equal(T.consommerCode(c4.code, t0), "a");
  T.oublierCodesDe("a");
  assert.equal(T.consommerCode(cb.code, t0), "b", "le code d'un autre compte n'est pas touché");
  for (const faux of [undefined, 12, {}, "", "x".repeat(5000), "AAAA-AAAA-AAAA-AAAA"]) assert.equal(T.consommerCode(faux, t0), null);
  assert.equal(T.nomTelephone("  Pixel\u202e\n 9 "), "Pixel 9");
  assert.equal(T.nomTelephone("a".repeat(500)).length, 60);
  assert.equal(T.nomTelephone({}), "Téléphone");
  ok("code : une fois, dix minutes, un seul par compte ; nom nettoyé");

  /* ---- La passerelle -------------------------------------------------------- */
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", logLevel: "error" });
  // Clé dans un fichier (jamais le trousseau du poste), rien à installer.
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
  const port = await portLibre();
  let empreinteServie = "";
  const appel = (chemin, entetes = {}, corps) =>
    new Promise((resoudre, rejeter) => {
      const brut = corps === undefined ? undefined : JSON.stringify(corps);
      const r = request({ host: "127.0.0.1", port, path: chemin, method: brut === undefined ? "GET" : "POST", rejectUnauthorized: false, agent: false, headers: { "Content-Type": "application/json", ...entetes } }, (res) => {
        const cle = new X509Certificate(res.socket.getPeerCertificate().raw).publicKey.export({ type: "spki", format: "der" });
        empreinteServie = createHash("sha256").update(cle).digest("hex");
        let t = "";
        res.on("data", (x) => (t += x)).on("end", () => resoudre({ statut: res.statusCode, corps: t ? JSON.parse(t) : null }));
      });
      r.on("error", rejeter);
      r.end(brut);
    });
  const lancer = async (hote) => {
    p = spawn(process.execPath, [join(d, "gateway.cjs")], {
      cwd: root,
      env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "data"), HELIX_WORKSPACE: join(d, "espace"), HELIX_GATEWAY_HOST: hote, HELIX_GATEWAY_PORT: String(port), HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1", HELIX_EXO_URL: "http://127.0.0.1:9/v1", HELIX_TOKEN: "jeton-essai" },
      stdio: "ignore",
    });
    if (hote === "127.0.0.1") {
      for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${port}/health`); return; } catch { await attendre(100); } }
    } else for (let i = 0; i < 100; i++) { try { await appel("/health"); return; } catch { await attendre(100); } }
    throw new Error("la passerelle ne démarre pas");
  };
  const arreter = async () => { const fini = new Promise((r) => p.once("exit", r)); p.kill(); await fini; p = undefined; };
  const seanceDe = (corps) => {
    const s = typeof corps.session === "string" ? corps.session : (corps.session?.token ?? corps.token);
    assert.ok(s, `pas de séance dans : ${JSON.stringify(corps)}`);
    return s;
  };
  const J = { Authorization: "Bearer jeton-essai" };

  await lancer("0.0.0.0");
  const cree = await appel("/helix/auth/create", J, { fullName: "Alice", email: "alice@example.test", password: MDP });
  const jetonA = seanceDe(cree.corps);
  const A = { ...J, "X-Helix-Session": jetonA };

  assert.equal((await appel("/helix/telephones/inviter", {}, { motDePasse: MDP })).statut, 401, "sans jeton");
  assert.equal((await appel("/helix/telephones/inviter", J, { motDePasse: MDP })).statut, 401, "sans séance");
  for (const corps of [{}, { motDePasse: "faux" }]) {
    const r = await appel("/helix/telephones/inviter", A, corps);
    assert.ok(r.statut >= 400 && r.corps.error.code === "identite-a-confirmer" && !JSON.stringify(r.corps).includes("helixai:"));
  }
  ok("afficher le code : séance et mot de passe exigés");

  const inviter = async () => {
    const r = await appel("/helix/telephones/inviter", A, { motDePasse: MDP });
    assert.equal(r.statut, 200, JSON.stringify(r.corps));
    const [avant, fragment] = r.corps.lien.split("#");
    assert.equal(avant, "helixai://relier", "tout est dans le fragment");
    return { ...r.corps, champs: new URLSearchParams(fragment) };
  };
  const i1 = await inviter();
  assert.equal(i1.champs.get("e"), empreinteServie, "l'empreinte est celle de la clé réellement servie");
  const adresses = i1.champs.getAll("a");
  assert.ok(adresses.length >= 1 && adresses.length <= 4 && adresses.every((a) => a.startsWith("https://") && a.endsWith(`:${port}`) && !/localhost|127\.0\.0\.1/.test(a)), adresses.join(" "));
  assert.ok(!i1.lien.includes("jeton-essai"), "le jeton d'instance n'est pas dans le QR code");
  ok("lien : https, empreinte de la clé servie, aucun jeton");

  const faux = await appel("/helix/telephones/relier", {}, { code: "AAAA-AAAA-AAAA-AAAA", nom: "x", plateforme: "ios" });
  assert.equal(faux.statut, 403);
  assert.equal(faux.corps.error.code, "code-inconnu");
  assert.ok(!JSON.stringify(faux.corps).includes("jeton-essai"));
  const code = i1.champs.get("c");
  const deux = await Promise.all([1, 2, 3].map(() => appel("/helix/telephones/relier", {}, { code, nom: "Pixel 9", plateforme: "android" })));
  assert.deepEqual(deux.map((r) => r.statut).sort(), [200, 403, 403], "trois demandes en même temps : une seule passe");
  const relie = deux.find((r) => r.statut === 200).corps;
  assert.equal(relie.jeton, "jeton-essai");
  assert.equal(relie.compte.email, "alice@example.test");
  assert.ok(!("passwordHash" in relie.compte) && Object.keys(relie.compte).sort().join() === "email,fullName,id,organisationId");
  ok("relier : un code, un téléphone, même demandé trois fois ensemble");

  const Tel = { ...J, "X-Helix-Session": relie.seance };
  const liste = async () => (await appel("/helix/auth/sessions", A)).corps.sessions;
  const mien = (await liste()).find((s) => s.telephone);
  assert.deepEqual([mien.poste, mien.telephone, mien.longue], ["Pixel 9", "android", true]);
  assert.equal((await appel("/helix/taches-programmees", Tel)).statut, 200, "le téléphone agit au nom d'Alice");
  assert.equal((await appel("/helix/auth/revoke", A, { id: mien.id })).statut, 200);
  assert.equal((await appel("/helix/taches-programmees", Tel)).statut, 401, "retiré depuis l'ordinateur : plus rien");
  assert.equal((await appel("/helix/auth/sessions", A)).statut, 200, "l'ordinateur garde sa séance");

  const relier = async () => (await appel("/helix/telephones/relier", {}, { code: (await inviter()).champs.get("c"), nom: "iPhone", plateforme: "ios" })).corps;
  const r2 = await relier();
  const Tel2 = { ...J, "X-Helix-Session": r2.seance };
  assert.deepEqual((await appel("/helix/telephones/quitter", Tel2, {})).corps, { ok: true });
  assert.equal((await appel("/helix/taches-programmees", Tel2)).statut, 401);
  assert.equal((await liste()).filter((s) => s.telephone).length, 0);
  ok("retirer : depuis l'ordinateur ou depuis le téléphone, sans toucher aux autres");

  /* ---- La clé survit au certificat ----------------------------------------- */
  const pem = () => new X509Certificate(readFileSync(join(d, "data/tls/instance-cert.pem"))).serialNumber;
  const [serie, cle] = [pem(), empreinteServie];
  await arreter();
  writeFileSync(join(d, "data/tls/instance-noms.txt"), "IP:192.0.2.1"); // l'adresse a changé
  await lancer("0.0.0.0");
  assert.notEqual(pem(), serie, "le certificat est refait");
  assert.equal(empreinteServie, cle, "avec la même clé");
  await arreter();
  writeFileSync(join(d, "data/tls/instance-key.pem"), "abîmée");
  writeFileSync(join(d, "data/tls/instance-noms.txt"), "x");
  await lancer("0.0.0.0");
  assert.notEqual(empreinteServie, cle, "clé illisible : une neuve, l'instance démarre quand même");
  ok("certificat refait : la même clé, un téléphone relié le reste");

  const enAttente = (await inviter()).champs.get("c");
  assert.equal((await appel("/helix/auth/revoke", A, { toutes: true })).statut, 200);
  assert.equal((await appel("/helix/telephones/relier", {}, { code: enAttente, nom: "x", plateforme: "ios" })).statut, 403, "« fermer toutes les séances » emporte le code affiché");
  ok("fermer toutes les séances emporte le code en attente");

  let dernier;
  for (let i = 0; i < 12; i++) dernier = await appel("/helix/telephones/relier", {}, { code: "ZZZZ-ZZZZ-ZZZZ-ZZZZ" });
  assert.equal(dernier.statut, 429, "essayer des codes au hasard est freiné");
  ok("codes au hasard : freinés");

  await arreter();
  await lancer("127.0.0.1");
  const v = await (await fetch(`http://127.0.0.1:${port}/helix/auth/verify`, { method: "POST", headers: { ...J, "Content-Type": "application/json" }, body: JSON.stringify({ accountId: cree.corps.account.id, password: MDP, poste: "Essai" }) })).json();
  const ferme = await fetch(`http://127.0.0.1:${port}/helix/telephones/inviter`, { method: "POST", headers: { ...J, "X-Helix-Session": seanceDe(v), "Content-Type": "application/json" }, body: JSON.stringify({ motDePasse: MDP }) });
  assert.equal(ferme.status, 409);
  assert.equal((await ferme.json()).error.code, "instance-fermee");
  ok("instance fermée au réseau : dit, aucun code");
  console.log(`\n${n} essais réussis.`);
} finally {
  p?.kill();
  await attendre(300);
  rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
