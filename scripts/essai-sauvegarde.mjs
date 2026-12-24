/**
 * Sauvegarder l'instance et la restaurer ailleurs (24/12/2026),
 * gateway/src/sauvegarde.ts et restaurationDemarrage.ts.
 *
 * Deux vraies passerelles, avec chacune sa clé : la première est sauvegardée en
 * marche, la seconde (l'ordinateur neuf) reçoit la sauvegarde.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";

const RACINE = resolve(import.meta.dirname, "..");
const TMP = realpathSync(mkdtempSync(join(tmpdir(), "helix-sauvegarde-")));
process.env.HELIX_DATA_DIR = join(TMP, "vide");
mkdirSync(process.env.HELIX_DATA_DIR);
const { estDue, nomSur } = await import("../gateway/src/sauvegarde.ts");
const { mettreEnPlace } = await import("../gateway/src/restaurationDemarrage.ts");
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
const lancees = [];

/** Une machine : son dossier de données, sa clé, sa passerelle. */
async function machine(nom, profil = {}) {
  const racine = join(TMP, nom);
  for (const x of ["donnees", "maison", "espace"]) mkdirSync(join(racine, x), { recursive: true });
  writeFileSync(join(racine, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }], ...profil }));
  const port = await portLibre();
  const m = { donnees: join(racine, "donnees"), G: `http://127.0.0.1:${port}` };
  m.lancer = async (env = {}, canal = false) => {
    m.p = spawn(process.execPath, [process.env.HELIX_ESSAI_PASSERELLE ?? join(RACINE, "gateway/src/index.ts")], {
      cwd: RACINE,
      env: { ...process.env, HOME: join(racine, "maison"), USERPROFILE: join(racine, "maison"), HELIX_DATA_DIR: m.donnees, HELIX_CONFIG: join(racine, "profil.json"), HELIX_WORKSPACE: join(racine, "espace"), HELIX_GATEWAY_PORT: String(port), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1", HELIX_EXO_URL: "http://127.0.0.1:9/v1", HELIX_SANS_MISE_A_JOUR: "1", ...env },
      stdio: ["ignore", "ignore", process.env.HELIX_ESSAI_JOURNAL ? "inherit" : "ignore", ...(canal ? ["ipc"] : [])],
    });
    lancees.push(m.p);
    m.finie = new Promise((r) => m.p.once("exit", r));
    for (let i = 0; i < 150; i++) { try { await fetch(`${m.G}/health`); return; } catch { await attendre(100); } }
    throw new Error("la passerelle ne démarre pas");
  };
  m.arreter = async () => { m.p.kill(); await m.finie; };
  m.jeton = () => readFileSync(join(m.donnees, "instance-token"), "utf8").trim();
  m.appel = async (methode, chemin, corps, seance = m.seance) => {
    const r = await fetch(`${m.G}${chemin}`, { method: methode, headers: { Authorization: `Bearer ${m.jeton()}`, "Content-Type": "application/json", "X-Helix-Langue": "fr", ...(seance ? { "X-Helix-Session": seance } : {}) }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
    return { statut: r.status, corps: await r.json().catch(() => ({})) };
  };
  m.creer = async (fullName, email, password) => (await m.appel("POST", "/helix/auth/create", { fullName, email, password }, null)).corps;
  m.finSauvegarde = async () => { for (let i = 0; i < 200; i++) { const e = (await m.appel("GET", "/helix/sauvegarde")).corps; if (!e.enCours) return e; await attendre(100); } throw new Error("sauvegarde sans fin"); };
  return m;
}

try {
  /* ---- Les règles seules --------------------------------------------------- */
  const a = (h, m = 0, j = 10) => new Date(2027, 0, j, h, m);
  const r = { active: true, heure: "02:30" };
  assert.equal(estDue(r, a(1)), true, "jamais faite : rattrapée");
  assert.equal(estDue({ ...r, reussie: { le: a(2, 31).toISOString() } }, a(23)), false, "faite cette nuit");
  assert.equal(estDue({ ...r, reussie: { le: a(2, 31, 9).toISOString() } }, a(2, 29)), false, "pas encore l'heure");
  assert.equal(estDue({ ...r, reussie: { le: a(2, 31, 9).toISOString() } }, a(9)), true, "éteint la nuit : au réveil");
  assert.equal(estDue({ ...r, essai: a(8, 30).toISOString() }, a(9)), false, "échec récent : pas en boucle");
  assert.equal(estDue({ ...r, essai: a(7, 30).toISOString() }, a(9)), true);
  assert.equal(estDue({ ...r, active: false }, a(9)), false);
  for (const nom of ["../x", "a/../../x", "/etc/x", "C:/x", "a\\b", "", "a//b", ".cle", "cle-restauree", "openclaw-moteur/x", ".restauration/pret.json", "avant-restauration-1/x"]) assert.equal(nomSur(nom), false, nom);
  assert.equal(nomSur("openclaw/state/x.sqlite"), true);
  ok("quand sauvegarder ; aucun nom de fichier ne sort du dossier des données");

  // Coupure au milieu de l'échange : l'ancien est de côté, une partie du neuf est posée.
  const coupe = join(TMP, "coupe");
  const poser = (chemin, texte) => { mkdirSync(join(coupe, chemin, ".."), { recursive: true }); writeFileSync(join(coupe, chemin), texte); };
  poser(".restauration/pret.json", JSON.stringify({ avant: "avant-restauration-2027-01-01", sauvegardeDu: "x", par: "y" }));
  poser(".restauration/etape2", "");
  poser(".restauration/contenu/b.json", "neuf");
  poser("a.json", "neuf");
  poser("avant-restauration-2027-01-01/a.json", "ancien");
  mettreEnPlace(coupe);
  assert.equal(readFileSync(join(coupe, "a.json"), "utf8"), "neuf", "ce qui était déjà posé reste");
  assert.equal(readFileSync(join(coupe, "b.json"), "utf8"), "neuf");
  assert.equal(readFileSync(join(coupe, "avant-restauration-2027-01-01/a.json"), "utf8"), "ancien");
  assert.ok(!existsSync(join(coupe, ".restauration")));
  poser(".restauration/contenu/a.json", "à moitié");
  mettreEnPlace(coupe);
  assert.equal(readFileSync(join(coupe, "a.json"), "utf8"), "neuf", "préparation inachevée : oubliée");
  ok("arrêt au milieu d'une restauration : reprise ; préparation inachevée : sans effet");

  /* ---- La première machine --------------------------------------------------- */
  const A = await machine("a");
  await A.lancer();
  const mdp = `Essai-${randomBytes(12).toString("base64url")}-9a`;
  const camille = await A.creer("Camille Essai", "camille@sauvegarde.test", mdp);
  A.seance = camille.session.token;
  const invite = (await A.appel("POST", "/helix/auth/create", { fullName: "Alix Essai", email: "alix@sauvegarde.test", password: `${mdp}p` })).corps;
  const alix = (await A.appel("POST", "/helix/auth/mot-de-passe-provisoire", { accountId: invite.account.id, password: `${mdp}p`, nouveau: `${mdp}n` }, null)).corps;
  const contenu = randomBytes(6_000_000);
  const depose = await A.appel("POST", "/helix/bibliotheque/documents", { nom: "contrat.txt", contenu: contenu.toString("base64"), texte: "Le loyer est de 1 250 euros.", parentId: null, visibilite: "prive", groupes: [] });
  assert.ok(depose.corps.element, `document non déposé : ${JSON.stringify(depose)}`);
  // Une base SQLite ouverte, dont la dernière ligne n'est que dans le journal -wal ; un moteur retéléchargeable.
  mkdirSync(join(A.donnees, "openclaw/state"), { recursive: true });
  const base = new DatabaseSync(join(A.donnees, "openclaw/state/essai.sqlite"));
  base.exec("PRAGMA journal_mode=WAL; CREATE TABLE m (t TEXT); INSERT INTO m VALUES ('dans le journal')");
  mkdirSync(join(A.donnees, "openclaw-moteur"), { recursive: true });
  writeFileSync(join(A.donnees, "openclaw-moteur/gros"), "à ne pas prendre");

  const disque = join(TMP, "disque");
  mkdirSync(disque);
  const phrase = "une phrase d'essai assez longue";
  const regler = (d, m = A) => m.appel("POST", "/helix/sauvegarde/regler", { dossier: disque, phrase, garder: 2, active: false, motDePasse: mdp, ...d });
  assert.equal((await A.appel("GET", "/helix/sauvegarde", undefined, null)).statut, 401);
  assert.equal((await A.appel("GET", "/helix/sauvegarde", undefined, alix.session.token)).statut, 403);
  assert.equal((await A.appel("POST", "/helix/sauvegarde/lancer", {}, alix.session.token)).statut, 403);
  assert.equal((await A.appel("POST", "/helix/sauvegarde/lancer")).statut, 409, "rien de réglé");
  assert.ok([401, 403].includes((await regler({ motDePasse: "faux" })).statut));
  for (const [d, statut] of [[{ dossier: "relatif" }, 400], [{ dossier: join(A.donnees, "openclaw") }, 400], [{ dossier: A.donnees }, 400], [{ dossier: join(TMP, "débranché") }, 409], [{ phrase: "courte" }, 400], [{ garder: 0 }, 400], [{ heure: "25:00" }, 400]]) {
    assert.equal((await regler(d)).statut, statut, JSON.stringify(d));
  }
  assert.ok(!existsSync(join(TMP, "débranché")), "un disque débranché n'est pas créé");
  const regle = await regler({});
  assert.equal(regle.statut, 200, JSON.stringify(regle));
  assert.ok(!JSON.stringify(regle.corps).includes(phrase) && !("cle" in regle.corps) && !("sel" in regle.corps));
  assert.ok(!readFileSync(join(A.donnees, "sauvegarde.json"), "utf8").includes("disque"), "réglage chiffré sur le disque");
  ok("réservé à l'administrateur, mot de passe redemandé, dossiers dangereux ou absents refusés");

  const miennes = () => readdirSync(disque).filter((f) => f.startsWith("helix-")).sort();
  writeFileSync(join(disque, "helix-autre-2020-01-01-000000.sauvegarde"), "celle d'une autre instance");
  for (let i = 0; i < 3; i++) {
    assert.equal((await A.appel("POST", "/helix/sauvegarde/lancer")).statut, 202);
    const e = await A.finSauvegarde();
    assert.ok(e.reussie && !e.echec, JSON.stringify(e));
    assert.deepEqual(e.reussie.nonLus, []);
    await attendre(1100);
  }
  assert.equal(miennes().length, 3, "deux gardées, plus celle de l'autre instance, intacte");
  assert.ok(!readdirSync(disque).some((f) => f.endsWith(".partiel")));
  const derniere = miennes().filter((f) => !f.includes("autre")).at(-1);
  const octets = readFileSync(join(disque, derniere));
  const cleA = Buffer.from(readFileSync(join(A.donnees, ".cle"), "utf8").trim(), "base64");
  for (const secret of ["camille@sauvegarde.test", "loyer", "contrat", "accounts.json", phrase, cleA, cleA.toString("base64"), contenu.subarray(1000, 1040), "à ne pas prendre"]) assert.equal(octets.indexOf(secret), -1, `en clair dans la sauvegarde : ${String(secret).slice(0, 20)}`);
  ok("trois sauvegardes en marche, relues ; les deux dernières gardées, rien en clair");

  // Disque retiré : l'échec se voit, les sauvegardes déjà faites restent.
  rmSync(join(TMP, "disque2"), { recursive: true, force: true });
  mkdirSync(join(TMP, "disque2"));
  assert.equal((await regler({ dossier: join(TMP, "disque2"), phrase: undefined })).statut, 200, "la phrase n'est pas redemandée pour changer de dossier");
  rmSync(join(TMP, "disque2"), { recursive: true });
  await A.appel("POST", "/helix/sauvegarde/lancer");
  const debranche = await A.finSauvegarde();
  assert.match(debranche.echec.message, /introuvable/);
  assert.equal(debranche.reussie.nom, derniere, "la dernière réussite reste affichée");
  assert.ok(!existsSync(join(TMP, "disque2")));
  await regler({});
  ok("disque débranché : l'échec est dit, rien n'est écrit à sa place");
  await A.arreter();
  base.close();

  /* ---- L'ordinateur neuf ------------------------------------------------------ */
  const B = await machine("b");
  await B.lancer({}, true);
  const neuf = await B.creer("Neuf Essai", "neuf@sauvegarde.test", mdp);
  B.seance = neuf.session.token;
  const restaurer = (d) => B.appel("POST", "/helix/sauvegarde/restaurer", { dossier: disque, nom: derniere, phrase, motDePasse: mdp, ...d });
  const liste = (await B.appel("POST", "/helix/sauvegarde/lister", { dossier: disque })).corps.sauvegardes;
  assert.deepEqual(liste.map((s) => s.nom), miennes().filter((f) => !f.includes("autre")).reverse(), "la plus récente d'abord, l'intrus écarté");
  copyFileSync(join(disque, derniere), join(disque, "abimee.sauvegarde"));
  const abime = Buffer.from(octets);
  abime[abime.length - 5_000_000] ^= 1;
  writeFileSync(join(disque, "abimee.sauvegarde"), abime);
  copyFileSync(join(disque, derniere), join(disque, "coupee.sauvegarde"));
  truncateSync(join(disque, "coupee.sauvegarde"), octets.length - 100);
  copyFileSync(join(disque, derniere), join(disque, "allongee.sauvegarde"));
  appendFileSync(join(disque, "allongee.sauvegarde"), "x");
  for (const [d, statut] of [[{ phrase: "une autre phrase" }, 403], [{ motDePasse: "faux" }, 403], [{ nom: "abimee.sauvegarde" }, 422], [{ nom: "coupee.sauvegarde" }, 422], [{ nom: "allongee.sauvegarde" }, 422], [{ nom: "helix-autre-2020-01-01-000000.sauvegarde" }, 422], [{ nom: "../profil.json" }, 400], [{ nom: "absente.sauvegarde" }, 404]]) {
    const v = await restaurer(d);
    assert.ok(v.statut === statut || (statut === 403 && v.statut === 401), `${JSON.stringify(d)} ${JSON.stringify(v)}`);
    assert.ok(!existsSync(join(B.donnees, ".restauration")), "rien ne traîne après un refus");
  }
  assert.equal((await B.appel("GET", "/helix/auth/sessions")).statut, 200, "l'instance n'a pas bougé");
  ok("mauvaise phrase, fichier abîmé, tronqué ou prolongé : refusés, rien de changé");

  const cleB = readFileSync(join(B.donnees, ".cle"), "utf8");
  const faite = await restaurer({});
  assert.deepEqual([faite.statut, faite.corps.relance], [200, true], JSON.stringify(faite));
  await Promise.race([B.finie, attendre(8000).then(() => { throw new Error("la passerelle ne s'est pas arrêtée d'elle-même"); })]);
  await B.lancer();
  const connexion = await B.appel("POST", "/helix/auth/verify", { accountId: camille.account.id, password: mdp }, null);
  assert.equal(connexion.statut, 200, JSON.stringify(connexion));
  B.seance = connexion.corps.session.token;
  const docs = (await B.appel("GET", "/helix/bibliotheque?q=loyer")).corps.elements;
  assert.equal(docs?.length, 1, "le document se retrouve par son texte");
  const relu = Buffer.from(await (await fetch(`${B.G}/helix/bibliotheque/${docs[0].id}/contenu`, { headers: { Authorization: `Bearer ${B.jeton()}`, "X-Helix-Session": B.seance } })).arrayBuffer());
  assert.ok(relu.equals(contenu), `document différent (${relu.length} octets)`);
  const copie = new DatabaseSync(join(B.donnees, "openclaw/state/essai.sqlite"), { readOnly: true });
  assert.equal(copie.prepare("SELECT t FROM m").get().t, "dans le journal");
  copie.close();
  assert.equal(readFileSync(join(B.donnees, ".cle"), "utf8"), cleB, "la clé de la machine n'est pas remplacée");
  assert.equal(readFileSync(join(B.donnees, "cle-restauree")).indexOf(cleA), -1);
  const avant = readdirSync(B.donnees).find((f) => f.startsWith("avant-restauration-"));
  assert.ok(existsSync(join(B.donnees, avant, "accounts.json")), "les données d'avant sont gardées");
  assert.ok(!existsSync(join(B.donnees, "openclaw-moteur/gros")));
  const e = (await B.appel("GET", "/helix/sauvegarde")).corps;
  assert.equal(e.restauration.ok, true);
  assert.equal(e.dossier, disque, "le réglage des sauvegardes suit");
  ok("ordinateur neuf : comptes, document de 6 Mo, base ouverte ; clé de la machine et anciennes données intactes");

  /* ---- Elle est sauvegardée à son tour, et relue par la première ------------------- */
  const deja = new Set(readdirSync(disque));
  await B.appel("POST", "/helix/sauvegarde/lancer");
  assert.ok(!(await B.finSauvegarde()).echec);
  const nouvelle = readdirSync(disque).find((f) => f.endsWith(".sauvegarde") && !deja.has(f));
  await B.arreter();
  // Une troisième, jamais sauvegardée : sa première part seule.
  const C = await machine("c");
  await C.lancer({ HELIX_SAUVEGARDE_GRACE_MS: "0", HELIX_SAUVEGARDE_PAS_MS: "200" });
  C.seance = (await C.creer("Nuit Essai", "nuit@sauvegarde.test", mdp)).session.token;
  mkdirSync(join(TMP, "nuit"));
  await regler({ dossier: join(TMP, "nuit"), active: true }, C);
  for (let i = 0; i < 100 && !readdirSync(join(TMP, "nuit")).some((f) => f.endsWith(".sauvegarde")); i++) await attendre(100);
  await attendre(800);
  await C.finSauvegarde();
  assert.equal(readdirSync(join(TMP, "nuit")).length, 1, "une fois, pas à chaque minute");
  await C.arreter();
  await A.lancer();
  const retour = await A.appel("POST", "/helix/sauvegarde/restaurer", { dossier: disque, nom: nouvelle, phrase, motDePasse: mdp });
  assert.deepEqual([retour.statut, retour.corps.relance], [200, false], `sans application pour la relancer, elle reste debout : ${JSON.stringify(retour)}`);
  assert.equal((await A.appel("POST", "/helix/sauvegarde/lancer")).statut, 202);
  assert.equal((await A.appel("GET", "/helix/sauvegarde")).corps.enCours, true, "rien ne s'intercale avant le redémarrage");
  await A.arreter();
  await A.lancer();
  assert.ok(!existsSync(join(A.donnees, "cle-restauree")), "même clé qu'à l'origine : rien à envelopper");
  assert.equal((await A.appel("GET", "/helix/bibliotheque?q=loyer")).corps.elements?.length, 1);
  await A.arreter();
  ok("sauvegarde de la nuit sans personne ; retour sur la première machine");

  /* ---- PostgreSQL, si la machine en a un : une base jetable --------------------------- */
  if (spawnSync("postgres", ["--version"]).status !== 0 || process.getuid?.() === 0) console.log("--  pas de PostgreSQL ici : la restauration d'une base n'est pas essayée.");
  else {
    const pgData = join(TMP, "pg");
    const portPg = await portLibre();
    const lancer = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: "utf8", env: { ...process.env, LC_ALL: "C" } }); assert.equal(r.status, 0, `${cmd} ${r.stderr}`); };
    lancer("initdb", ["-D", pgData, "-U", "essai", "-A", "trust", "-E", "UTF8", "--no-sync"]);
    const pg = spawn("postgres", ["-D", pgData, "-p", String(portPg), "-c", "listen_addresses=127.0.0.1", "-c", "unix_socket_directories=", "-c", "fsync=off"], { stdio: "ignore", env: { ...process.env, LC_ALL: "C" } });
    lancees.push(pg);
    for (let i = 0; i < 50 && spawnSync("pg_isready", ["-h", "127.0.0.1", "-p", String(portPg)]).status !== 0; i++) await attendre(100);
    for (const b of ["un", "deux"]) lancer("createdb", ["-h", "127.0.0.1", "-p", String(portPg), "-U", "essai", b]);
    const url = (b) => ({ database: `postgres://essai@127.0.0.1:${portPg}/${b}` });
    const P = await machine("p", url("un"));
    await P.lancer();
    const deBase = await P.creer("Base Essai", "base@sauvegarde.test", mdp);
    P.seance = deBase.session.token;
    mkdirSync(join(TMP, "disque-pg"));
    assert.equal((await regler({ dossier: join(TMP, "disque-pg") }, P)).statut, 200);
    await P.appel("POST", "/helix/sauvegarde/lancer");
    const ep = await P.finSauvegarde();
    assert.ok(ep.reussie && !ep.echec, JSON.stringify(ep));
    await P.arreter();
    const Q = await machine("q", url("deux"));
    await Q.lancer();
    const deAutre = await Q.creer("Autre Essai", "autre@sauvegarde.test", mdp);
    Q.seance = deAutre.session.token;
    const croise = await Q.appel("POST", "/helix/sauvegarde/restaurer", { dossier: disque, nom: nouvelle, phrase, motDePasse: mdp });
    assert.equal(croise.statut, 409, "une sauvegarde en fichiers ne va pas dans une base");
    const vers = await Q.appel("POST", "/helix/sauvegarde/restaurer", { dossier: join(TMP, "disque-pg"), nom: ep.reussie.nom, phrase, motDePasse: mdp });
    assert.equal(vers.statut, 200, JSON.stringify(vers));
    await Q.arreter();
    await Q.lancer();
    const entrer = async (c) => (await Q.appel("POST", "/helix/auth/verify", { accountId: c.account.id, password: mdp }, null)).statut;
    assert.equal(await entrer(deBase), 200, "le compte de la base restaurée");
    assert.notEqual(await entrer(deAutre), 200, "plus celui d'avant");
    const cote = readdirSync(Q.donnees).find((f) => f.startsWith("avant-restauration-"));
    assert.ok(existsSync(join(Q.donnees, cote, "base/accounts.json")), "la base d'avant est gardée");
    assert.ok(!existsSync(join(Q.donnees, "base-a-remettre")));
    await Q.arreter();
    ok("PostgreSQL : d'une base à une autre, celle d'avant gardée ; genres différents refusés");
  }
  console.log(`\n${n} essais réussis.`);
} finally {
  for (const p of lancees) if (p.exitCode === null) p.kill();
  await attendre(300);
  rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
