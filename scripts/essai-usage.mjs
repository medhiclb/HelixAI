/**
 * Tableau d'usage (14/12/2026), contre une instance jetable et un faux moteur
 * compatible OpenAI qui renvoie `usage` (comme LM Studio ou un hébergeur
 * quand on le lui demande par `stream_options.include_usage`).
 *
 * Ce que l'essai prouve :
 *  - chaque demande est comptée, avec sa surface (Chat, Cowork, API, autre),
 *    son modèle et son origine, ses jetons (rendus par le moteur, ou estimés
 *    et marqués comme tels), sa durée et son issue (ok, erreur, arrêtée) ;
 *  - `GET /helix/usage/instance` : 401 sans séance, 403 pour un compte qui
 *    n'administre pas ; `GET /helix/usage/moi` ne rend que soi ;
 *  - le registre ne garde aucun contenu : ni question, ni réponse, ni nom de
 *    fichier ; ses seules chaînes sont des jours, des comptes, des modèles et
 *    des étiquettes connues ;
 *  - l'export CSV (injection de formule neutralisée), l'export RGPD et
 *    l'effacement du compte ;
 *  - la conservation (13 mois) et la borne de taille, sur un registre posé
 *    d'avance avec des lignes d'avant ce relevé (sans surface).
 *
 * Ce qu'il ne prouve pas : Code par le relais d'OpenCode (la clé du relais
 * n'est remise qu'à OpenCode lancé par la passerelle), les employés OpenClaw,
 * l'écran lui-même dans l'application.
 *
 *   node scripts/essai-usage.mjs
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer as serveurNet } from "node:net";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-usage-"));
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((okp) => { const s = serveurNet(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};

/** Phrases qui ne doivent se retrouver nulle part dans le registre, le CSV ou les rapports. */
const SECRET_QUESTION = "QUESTION-CONFIDENTIELLE-7Q2";
const SECRET_REPONSE = "REPONSE-CONFIDENTIELLE-9R4";
const SECRET_FICHIER = "rapport-salaires-2026.xlsx";

/* ---- Faux moteur ---------------------------------------------------------- */
/*
 * modele-essai : rend `usage` (11 en entrée, 7 en sortie) ;
 * modele-muet  : ne rend jamais `usage` (jetons estimés) ;
 * modele-panne : répond 500 ;
 * modele-lent  : envoie un morceau, puis se tait dix secondes (arrêt par le client).
 */
const MODELES = ["modele-essai", "modele-muet", "modele-panne", "modele-lent"];
const moteur = createServer((req, res) => {
  let corps = "";
  req.on("data", (b) => (corps += b));
  req.on("end", () => {
    if (req.url === "/v1/models") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ object: "list", data: MODELES.map((id) => ({ id, object: "model" })) }));
    }
    if (req.url !== "/v1/chat/completions") {
      res.statusCode = 404;
      return res.end("{}");
    }
    let dem = {};
    try {
      dem = JSON.parse(corps);
    } catch {}
    const modele = String(dem.model ?? "");
    if (modele.endsWith("modele-panne")) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ error: { message: "panne simulée" } }));
    }
    const usage = modele.endsWith("modele-muet") ? undefined : { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 };
    if (dem.stream !== true) {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ id: "x", object: "chat.completion", created: 1, model: modele, choices: [{ index: 0, message: { role: "assistant", content: SECRET_REPONSE }, finish_reason: "stop" }], ...(usage ? { usage } : {}) }));
    }
    res.setHeader("Content-Type", "text/event-stream");
    const m = (o) => res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: modele, ...o })}\n\n`);
    m({ choices: [{ index: 0, delta: { role: "assistant", content: SECRET_REPONSE } }] });
    if (modele.endsWith("modele-lent")) {
      const fin = setTimeout(() => res.end(), 10_000);
      res.on("close", () => clearTimeout(fin));
      return;
    }
    m({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
    if (usage && dem.stream_options?.include_usage) m({ choices: [], usage });
    res.write("data: [DONE]\n\n");
    res.end();
  });
});
const portMoteur = await portLibre();
await new Promise((r) => moteur.listen(portMoteur, "127.0.0.1", r));

/* ---- Registre posé d'avance ---------------------------------------------- */
const jourDe = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const ilYa = (jours) => {
  const x = new Date();
  const dd = new Date(x.getFullYear(), x.getMonth(), x.getDate(), 12);
  dd.setDate(dd.getDate() - jours);
  return jourDe(dd);
};
const ancienne = () => ({ backend: "faux", local: false, exact: { requetes: 2, entree: 100, sortie: 50, raisonnement: 0 }, estime: { requetes: 0, entree: 0, sortie: 0, raisonnement: 0 } });
const pose = { version: 1, jours: {} };
// Au-delà de 13 mois : retiré à la première écriture.
pose.jours[ilYa(500)] = { "compte-ancien": { "faux/modele-essai": ancienne() } };
// 30 jours, il y a 40 à 69 jours, 5 lignes chacun (150) : avec une borne à 120, les plus anciens partent.
for (let i = 40; i < 70; i++) {
  pose.jours[ilYa(i)] = Object.fromEntries(Array.from({ length: 5 }, (_, k) => [`compte-ancien-${k}`, { "faux/modele-essai": ancienne() }]));
}
mkdirSync(join(d, "data"), { recursive: true });
writeFileSync(join(d, "data", "usage.json"), JSON.stringify({ value: pose, revision: 1 }));

/* ---- Instance jetable ------------------------------------------------------ */
let p;
let journal = "";
try {
  const port = await portLibre();
  mkdirSync(join(d, "home"));
  // Sans chiffrement, pour lire le registre tel qu'il est écrit (le chiffrement est celui de toutes les collections, db.ts).
  writeFileSync(
    join(d, "profil.json"),
    JSON.stringify({
      chiffrement: false,
      autoProvision: false,
      backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }, { id: "faux", label: "Faux moteur", baseUrl: `http://127.0.0.1:${portMoteur}/v1`, enabled: true }],
    }),
  );
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  p = spawn(process.execPath, [join(d, "gateway.cjs")], {
    cwd: root,
    env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "data"), HELIX_WORKSPACE: join(d, "espace"), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(port), HELIX_MEMOIRE_RESUME: "non", HELIX_USAGE_LIGNES_MAX: "120" },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  p.stdout.on("data", (b) => (journal += b));
  p.stderr.on("data", (b) => (journal += b));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(base + "/health"); break; } catch { await attendre(100); } }
  const token = readFileSync(join(d, "data/instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const post = (chemin, headers, c) => fetch(base + chemin, { method: "POST", headers, body: JSON.stringify(c) });

  const MDP = "Mot-de-passe-essai-2026!";
  const a = await (await post("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: MDP })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const A = { ...h, "X-Helix-Session": a.session.token };
  const inscrire = async (nom, email) => {
    const c = await (await post("/helix/auth/create", A, { fullName: nom, email, password: MDP })).json();
    const s = await (await post("/helix/auth/mot-de-passe-provisoire", h, { accountId: c.account.id, password: MDP, nouveau: "Nouveau-mot-de-passe-2026!" })).json();
    assert.ok(s.session?.token, JSON.stringify(s));
    return { id: c.account.id, entete: { ...h, "X-Helix-Session": s.session.token } };
  };
  const { id: idB, entete: B } = await inscrire("Bruno", "bruno@example.test");
  // Un nom qui serait une formule dans un tableur.
  const { id: idC, entete: C } = await inscrire("=HYPERLINK(\"http://x.test\")", "chloe@example.test");
  const idA = a.account.id;

  /** Une demande du Chat (extension Helix : `tools` booléen), lue jusqu'au bout. */
  const question = (extra = {}) => ({ model: "faux/modele-essai", stream: true, tools: false, effort: "aucun", messages: [{ role: "user", content: `${SECRET_QUESTION} : résume ${SECRET_FICHIER}` }], ...extra });
  const demander = async (entete, extra) => {
    const r = await post("/v1/chat/completions", entete, question(extra));
    return { status: r.status, texte: await r.text() };
  };

  /* ---- Les demandes -------------------------------------------------------- */
  let r = await demander(A);
  assert.equal(r.status, 200, r.texte.slice(0, 300));
  assert.ok(r.texte.includes(SECRET_REPONSE), r.texte.slice(0, 300));
  r = await demander(A, { surface: "cowork" });
  assert.equal(r.status, 200);
  // Une surface inventée par l'écran ne passe pas : la demande reste rangée au Chat.
  r = await demander(A, { surface: "api" });
  assert.equal(r.status, 200);
  r = await demander(B, { model: "faux/modele-muet" });
  assert.equal(r.status, 200);
  r = await demander(B, { model: "faux/modele-panne" });
  assert.ok(r.texte.includes('"type":"error"'), r.texte.slice(0, 300));
  // Arrêt par la personne : on coupe après le premier morceau.
  {
    const arret = new AbortController();
    const rep = await fetch(base + "/v1/chat/completions", { method: "POST", headers: B, body: JSON.stringify(question({ model: "faux/modele-lent" })), signal: arret.signal });
    const lecteur = rep.body.getReader();
    for (;;) {
      const { value } = await lecteur.read();
      if (new TextDecoder().decode(value ?? new Uint8Array()).includes(SECRET_REPONSE)) break;
    }
    arret.abort();
  }
  await demander(C);
  // Par une clé d'API d'Alice (surface « api »), sans flux : réponse JSON.
  const cle = await (await post("/helix/cles-api", A, { nom: "Script", jours: 30, motDePasse: MDP })).json();
  assert.match(cle.secret ?? "", /^hlx_/, JSON.stringify(cle));
  const parCle = await fetch(base + "/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle.secret}` }, body: JSON.stringify({ model: "faux/modele-essai", messages: [{ role: "user", content: SECRET_QUESTION }] }) });
  assert.equal(parCle.status, 200, await parCle.clone().text());
  assert.equal((await parCle.json()).usage?.prompt_tokens, 11);
  // Au seul jeton d'instance, sans séance (un script de la machine) : « autre », rangé sans séance.
  const sansSeance = await post("/v1/chat/completions", h, { model: "faux/modele-essai", stream: true, messages: [{ role: "user", content: SECRET_QUESTION }] });
  assert.equal(sansSeance.status, 200);
  await sansSeance.text();
  ok("demandes faites : Chat, Cowork, surface inventée, jetons estimés, panne, arrêt, clé d'API, jeton d'instance seul");

  /* ---- Le registre s'écrit (en différé, écritures coalescées) -------------- */
  const lireMoi = async (entete, periode = "30j") => (await fetch(`${base}/helix/usage/moi?periode=${periode}`, { headers: entete })).json();
  let moiB;
  for (let i = 0; i < 50; i++) {
    moiB = await lireMoi(B);
    if (moiB.totaux?.demandes >= 3 && moiB.totaux?.arretees >= 1) break;
    await attendre(100);
  }

  /* ---- Contrôle d'accès ---------------------------------------------------- */
  assert.equal((await fetch(`${base}/helix/usage/instance?periode=30j`)).status, 401, "sans jeton");
  assert.equal((await fetch(`${base}/helix/usage/instance?periode=30j`, { headers: h })).status, 401, "jeton d'instance sans séance");
  assert.equal((await fetch(`${base}/helix/usage/moi?periode=30j`, { headers: h })).status, 401, "moi sans séance");
  const refusB = await fetch(`${base}/helix/usage/instance?periode=30j`, { headers: B });
  assert.equal(refusB.status, 403, "Bruno n'administre pas");
  assert.equal((await fetch(`${base}/helix/usage/instance?periode=30j&format=csv`, { headers: B })).status, 403, "ni en CSV");
  const parCleUsage = (await fetch(`${base}/helix/usage/instance?periode=30j`, { headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle.secret}` } })).status;
  assert.ok(parCleUsage === 401 || parCleUsage === 403, `une clé d'API n'ouvre pas /helix/* (${parCleUsage})`);
  assert.equal((await fetch(`${base}/helix/usage/moi?periode=2j`, { headers: B })).status, 400, "période inconnue refusée");
  ok("401 sans séance (avec ou sans jeton, et par clé d'API), 403 pour un non-administrateur, période inconnue refusée");

  /* ---- Bruno ne voit que lui --------------------------------------------- */
  assert.equal(moiB.portee, "moi");
  assert.deepEqual(moiB.personnes.map((x) => x.compte), [idB], JSON.stringify(moiB.personnes));
  assert.equal(moiB.totaux.demandes, 3, JSON.stringify(moiB.totaux));
  assert.equal(moiB.totaux.erreurs, 1);
  assert.equal(moiB.totaux.arretees, 1);
  assert.ok(!JSON.stringify(moiB).includes("Alice") && !JSON.stringify(moiB).includes(idA), "rien d'Alice");
  assert.ok(moiB.totaux.dureeMs > 0);
  const muet = moiB.modeles.find((m) => m.uid === "faux/modele-muet");
  assert.ok(muet && muet.estimes >= 1 && muet.entree > 0, JSON.stringify(moiB.modeles));
  assert.equal(moiB.modeles.find((m) => m.uid === "faux/modele-panne")?.erreurs, 1);
  ok("Bruno voit son usage, et seulement le sien : 3 demandes, 1 erreur, 1 arrêtée, jetons estimés marqués");

  /* ---- Alice administre : toute l'instance -------------------------------- */
  let inst;
  for (let i = 0; i < 50; i++) {
    inst = await (await fetch(`${base}/helix/usage/instance?periode=30j`, { headers: A })).json();
    if (inst.surfaces?.some((s) => s.surface === "api") && inst.personnes?.some((x) => x.genre === "sans-seance")) break;
    await attendre(100);
  }
  assert.equal(inst.portee, "instance");
  const pA = inst.personnes.find((x) => x.compte === idA);
  const pB = inst.personnes.find((x) => x.compte === idB);
  assert.equal(pA?.nom, "Alice");
  assert.equal(pB?.nom, "Bruno");
  assert.equal(pA.demandes, 4, JSON.stringify(pA));
  assert.ok(inst.personnes.some((x) => x.genre === "sans-seance"), JSON.stringify(inst.personnes));
  assert.equal(inst.totaux.comptesActifs, 3, "Alice, Bruno, la troisième ; ni le sans-séance, ni les lignes d'avant la période");
  const surf = Object.fromEntries(inst.surfaces.map((s) => [s.surface, s]));
  assert.equal(surf.chat?.demandes, 2 + 3 + 1, JSON.stringify(inst.surfaces));
  assert.equal(surf.cowork?.demandes, 1);
  assert.equal(surf.api?.demandes, 1);
  assert.equal(surf.autre?.demandes, 1);
  // Jetons rendus par le moteur, au chiffre près, pour la clé d'API (un seul appel, non découpé).
  assert.equal(surf.api.entree, 11);
  assert.equal(surf.api.sortie, 7);
  assert.equal(surf.api.estimes, 0);
  const essai = inst.modeles.find((m) => m.uid === "faux/modele-essai");
  assert.equal(essai?.origine, "cloud");
  assert.equal(essai.nom, "modele-essai");
  assert.equal(essai.service, "Faux moteur");
  assert.equal(inst.jours.length, 30);
  assert.ok(inst.jours[29].demandes >= 9, JSON.stringify(inst.jours[29]));
  ok("Alice voit l'instance : par personne (noms), par surface (Chat, Cowork, API, autre), par modèle (origine), par jour, comptes actifs");

  /* ---- Douze mois : lignes d'avant le relevé, borne de taille ------------- */
  const an = await (await fetch(`${base}/helix/usage/instance?periode=12m`, { headers: A })).json();
  assert.equal(an.jours.length, 365);
  assert.ok(an.surfaces.some((s) => s.surface === "avant-releve" && s.demandes === 0 && s.appels > 0), JSON.stringify(an.surfaces));
  assert.ok(an.retireAvant, "la borne de taille a retiré les jours les plus anciens, et le dit");
  assert.equal(an.lignesMax, 120);
  ok("12 mois : les lignes d'avant le relevé restent sous « avant le relevé », la borne de taille retire les plus anciennes et le dit");

  /* ---- Le registre tel qu'il est écrit ------------------------------------ */
  const brut = JSON.parse(readFileSync(join(d, "data", "usage.json"), "utf8")).value;
  const texte = JSON.stringify(brut);
  for (const s of [SECRET_QUESTION, SECRET_REPONSE, SECRET_FICHIER, "résume"]) assert.ok(!texte.includes(s), `« ${s} » trouvé dans le registre`);
  assert.ok(!brut.jours[ilYa(500)], "au-delà de 13 mois : retiré");
  let lignes = 0;
  for (const parCompte of Object.values(brut.jours)) for (const parModele of Object.values(parCompte)) lignes += Object.keys(parModele).length;
  assert.ok(lignes <= 120, `${lignes} lignes`);
  // Chaque chaîne du registre est un jour, un compte, un modèle ou une étiquette connue ; tout le reste est un nombre.
  const comptes = new Set([idA, idB, idC, "sans-seance", ...Array.from({ length: 5 }, (_, k) => `compte-ancien-${k}`)]);
  const permis = new Set(["faux", "-", "local", "cloud", "cle-personnelle", ...MODELES.map((m) => `faux/${m}`)]);
  const SURFACES = new Set(["chat", "cowork", "code", "agents", "api", "autre"]);
  const CHAMPS = new Set(["version", "jours", "retireAvant", "backend", "local", "exact", "estime", "origine", "surfaces", "requetes", "entree", "sortie", "raisonnement", "appels", "estimes", "demandes", "erreurs", "arretees", "dureeMs"]);
  const parcourir = (v, chemin) => {
    if (typeof v === "number" || typeof v === "boolean") return;
    if (typeof v === "string") {
      assert.ok(permis.has(v) || /^\d{4}-\d{2}-\d{2}$/.test(v), `chaîne inattendue « ${v} » en ${chemin}`);
      return;
    }
    for (const [k, x] of Object.entries(v)) {
      const cle = /^\d{4}-\d{2}-\d{2}$/.test(k) || comptes.has(k) || permis.has(k) || SURFACES.has(k) || CHAMPS.has(k);
      assert.ok(cle, `clé inattendue « ${k} » en ${chemin}`);
      parcourir(x, `${chemin}.${k}`);
    }
  };
  parcourir(brut, "registre");
  ok("registre : aucun contenu (question, réponse, nom de fichier), seulement des compteurs, 13 mois, borne de taille tenue");

  /* ---- Le registre n'est jamais distribué aux postes ---------------------- */
  const sync = await fetch(`${base}/helix/data/usage`, { headers: A });
  assert.ok(sync.status === 400 || sync.status === 404, String(sync.status));
  ok("la collection « usage » ne passe pas par la synchronisation des postes");

  /* ---- CSV ----------------------------------------------------------------- */
  const csv = await fetch(`${base}/helix/usage/instance?periode=30j&format=csv`, { headers: A });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type") ?? "", /^text\/csv/);
  assert.match(csv.headers.get("content-disposition") ?? "", /attachment; filename="usage-instance-/);
  // BOM gardé : `text()` le retirerait sans rien dire.
  const csvTexte = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await csv.arrayBuffer());
  assert.ok(csvTexte.startsWith("\ufeffjour,personne,compte,modele,origine,surface,demandes"), csvTexte.slice(0, 120));
  assert.ok(csvTexte.includes(",Bruno,") && csvTexte.includes(",cowork,") && csvTexte.includes(",api,"));
  assert.ok(csvTexte.includes(`"'=HYPERLINK(""http://x.test"")"`), "la formule est neutralisée par une apostrophe");
  for (const s of [SECRET_QUESTION, SECRET_REPONSE, SECRET_FICHIER]) assert.ok(!csvTexte.includes(s));
  const csvB = await (await fetch(`${base}/helix/usage/moi?periode=30j&format=csv`, { headers: B })).text();
  assert.ok(csvB.includes(",Bruno,") && !csvB.includes("Alice") && !csvB.includes(idA), "le CSV de Bruno n'a que lui");
  ok("CSV : en-têtes, détail par jour, personne, modèle et surface, formule neutralisée, rien d'autre que soi pour un membre");

  /* ---- Export RGPD et effacement ------------------------------------------ */
  const exportB = await (await fetch(`${base}/helix/export`, { headers: B })).json();
  const conso = JSON.stringify(exportB.consommation ?? {});
  assert.ok(conso.includes('"surfaces"') && conso.includes('"arretees":1') && conso.includes("faux/modele-muet"), conso.slice(0, 300));
  assert.ok(!conso.includes(SECRET_QUESTION));
  ok("export RGPD : la consommation de Bruno, avec surfaces, issues et durées, sans contenu");

  const efface = await post("/helix/compte/effacer", B, { password: "Nouveau-mot-de-passe-2026!" });
  assert.equal(efface.status, 200, await efface.clone().text());
  let apres;
  for (let i = 0; i < 30; i++) {
    apres = await (await fetch(`${base}/helix/usage/instance?periode=30j`, { headers: A })).json();
    if (!apres.personnes.some((x) => x.compte === idB)) break;
    await attendre(100);
  }
  assert.ok(!apres.personnes.some((x) => x.compte === idB), JSON.stringify(apres.personnes));
  assert.ok(!readFileSync(join(d, "data", "usage.json"), "utf8").includes(idB), "plus rien de Bruno dans le registre");
  ok("effacement du compte : sa consommation quitte le registre");

  console.log(`\n${n} essais du tableau d'usage : réussis.`);
} catch (e) {
  if (journal) console.error(journal.slice(-3000));
  throw e;
} finally {
  if (p) {
    const fin = new Promise((okp) => p.once("exit", okp));
    try {
      process.kill(-p.pid, "SIGTERM");
    } catch {}
    await Promise.race([fin, new Promise((okp) => setTimeout(okp, 4000))]);
  }
  moteur.closeAllConnections?.();
  moteur.close();
  // maxRetries : la passerelle peut encore écrire un fichier pendant l'effacement (ENOTEMPTY vu le 14/12/2026).
  rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
