/**
 * Rendez-vous métier (15/12/2026, SECURITE.md § 85), sans vrai modèle : une
 * instance jetable, un faux moteur de la machine et un faux fournisseur
 * distant compatibles OpenAI, deux personnes (Alice, Bruno).
 *
 * Vérifié :
 *  - la fiche de préparation ne lit que ce qu'Alice a relié : le texte d'un
 *    document relié et d'un Chat relié arrive au modèle, celui d'un document
 *    d'Alice non relié n'y arrive pas, ni rien de Bruno ;
 *  - relier le document, le Chat ou la réunion de Bruno est refusé (403) et
 *    ne change rien ; un document partagé puis repris par Bruno n'est plus lu
 *    (écarté, compté, son nom ne s'affiche plus) ;
 *  - le rendez-vous d'Alice est introuvable pour Bruno (détail, liste,
 *    préparation, rédaction, tâches, courriel, suppression), 401 sans séance ;
 *  - la préparation de la veille est désactivée par défaut (rien ne part) ;
 *    activée, elle ne va jamais vers un modèle distant (sans modèle de la
 *    machine, la fiche attend et le distant ne reçoit rien), et se fait avec
 *    le modèle de la machine quand il est là ;
 *  - le compte rendu (gabarit client) et le suivi se rédigent sans créer de
 *    tâche (la collection des tâches ne bouge pas) ; noter des tâches créées
 *    exige `confirme` ;
 *  - le courriel n'est jamais envoyé seul : pas de `confirme`, 400 ; sans
 *    boîte d'envoi, 409 ; aucun envoi au journal.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer as serveurNet } from "node:net";
import { createServer as serveurHttp } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-rdv-metier-"));
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((okp) => { const s = serveurNet(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
let p = null;
let journal = "";
const fauxServeurs = [];

try {
  /* ---- Faux moteurs : celui de la machine, un fournisseur distant ---------- */
  const recus = { local: [], distant: [] };
  const fauxMoteur = (ou, modeles) =>
    serveurHttp(async (req, res) => {
      let brut = "";
      for await (const b of req) brut += b;
      const corps = brut ? JSON.parse(brut) : {};
      if (req.url?.endsWith("/models")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ object: "list", data: modeles.map((id) => ({ id, object: "model" })) }));
      }
      if (!req.url?.endsWith("/chat/completions")) {
        res.writeHead(404);
        return res.end("{}");
      }
      recus[ou].push(corps);
      const consigne = corps.messages?.[0]?.content ?? "";
      const reponse = consigne.includes("fiche de préparation")
        ? { historique: `Historique tiré des éléments (${ou}).`, points: ["Point à aborder"], pieces: ["Bail signé"], questions: ["Date de fin du bail ?"] }
        : consigne.includes("Tu proposes le suivi")
          ? { taches: [{ tache: "Recevoir le bail signé", echeance: "vendredi" }, { tache: "Relancer le client" }], courriel: { objet: "Suite de notre rendez-vous", corps: "Bonjour,\nComme convenu, merci de nous adresser le bail signé.\nCordialement" } }
          : consigne.includes("avocat, expert-comptable")
            ? { resume: "Rendez-vous client sur le bail.", rubriques: { faits: ["Bail commercial"], objectif: ["Renégocier le loyer"], pieces: ["Bail signé"], questions: [] }, actions: [] }
            : { resume: "Autre.", points: [], decisions: [], actions: [] };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(reponse) }, finish_reason: "stop" }] }));
    });
  const ecouter = async (s, port) => {
    const x = port ?? (await portLibre());
    await new Promise((okp) => s.listen(x, "127.0.0.1", okp));
    fauxServeurs.push(s);
    return x;
  };
  const moteurLocal = fauxMoteur("local", ["essai-local"]);
  const portMoteur = await ecouter(moteurLocal);
  const portDistant = await ecouter(fauxMoteur("distant", ["essai-distant"]));

  /* ---- Instance jetable --------------------------------------------------- */
  const data = join(d, "data");
  const port = await portLibre();
  mkdirSync(join(d, "home"), { recursive: true });
  writeFileSync(
    join(d, "profil.json"),
    JSON.stringify({
      chiffrement: "fichier",
      autoProvision: false,
      backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }, { id: "distant", label: "Distant", baseUrl: `http://127.0.0.1:${portDistant}/v1` }],
    }),
  );
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  const env = {
    ...process.env,
    HOME: join(d, "home"),
    USERPROFILE: join(d, "home"),
    HELIX_CONFIG: join(d, "profil.json"),
    HELIX_DATA_DIR: data,
    HELIX_WORKSPACE: join(d, "espace"),
    HELIX_GATEWAY_HOST: "127.0.0.1",
    HELIX_GATEWAY_PORT: String(port),
    HELIX_MEMOIRE_RESUME: "non",
    HELIX_MOTEUR_URL: `http://127.0.0.1:${portMoteur}/v1`,
    HELIX_MOTEUR_NOM: "Moteur d'essai",
    HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1",
    HELIX_EXO_URL: "http://127.0.0.1:9/v1",
  };
  const adresse = `http://127.0.0.1:${port}`;
  const demarrer = async () => {
    p = spawn(process.execPath, [join(d, "gateway.cjs")], { cwd: root, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    p.stdout.on("data", (b) => (journal += b));
    p.stderr.on("data", (b) => (journal += b));
    for (let i = 0; i < 150; i++) { try { await fetch(adresse + "/health"); return; } catch { await attendre(100); } }
    throw new Error("l'instance ne répond pas");
  };
  const arreter = async () => {
    if (!p) return;
    const fin = new Promise((okp) => p.once("exit", okp));
    try { process.kill(-p.pid, "SIGTERM"); } catch {}
    await Promise.race([fin, attendre(4000)]);
    p = null;
  };
  await demarrer();
  const token = readFileSync(join(data, "instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const appel = (chemin, entete, corps, methode) =>
    fetch(adresse + chemin, { method: methode ?? (corps === undefined ? "GET" : "POST"), headers: entete, body: corps === undefined ? undefined : JSON.stringify(corps) });
  const json = async (r) => ({ statut: r.status, corps: await r.json().catch(() => ({})) });

  const a = await (await appel("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const Al = { ...h, "X-Helix-Session": a.session.token };
  const creeB = await (await appel("/helix/auth/create", Al, { fullName: "Bruno", email: "bruno@example.test", password: "Provisoire2Passe!11" })).json();
  const cB = await (await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: creeB.account.id, password: "Provisoire2Passe!11", nouveau: "Bruno2PasseSolide!57" })).json();
  assert.ok(cB.session?.token, JSON.stringify(cB));
  const Br = { ...h, "X-Helix-Session": cB.session.token };
  const idA = a.account.id;
  const idB = creeB.account.id;

  /* ---- Ce que chacun possède ------------------------------------------------- */
  const doc = async (qui, nom, texte, visibilite = "prive") => {
    const r = await json(await appel("/helix/bibliotheque/documents", qui, { nom, contenu: Buffer.from(texte).toString("base64"), texte, visibilite }));
    assert.equal(r.statut, 200, JSON.stringify(r.corps));
    return r.corps.element.id;
  };
  const docRelie = await doc(Al, "Dossier Martin.txt", "Bail commercial du client Martin, loyer révisé. CLE-LIEE-4821");
  const docNonRelie = await doc(Al, "Autre dossier.txt", "Rien à voir. SECRET-NON-RELIE-9134");
  const docBruno = await doc(Br, "Notes de Bruno.txt", "SECRET-BRUNO-5502");
  const docPartage = await doc(Br, "Partagé puis repris.txt", "PARTAGE-REPRIS-6610", "organisation");
  const chat = (id, ownerId, texte) => ({ id, title: `Chat ${id}`, ownerId, visibility: "prive", sharedGroupIds: [], sharedWith: [], origin: "local", messages: [{ id: `${id}-m`, role: "user", content: texte }], createdAt: "2026-12-15T09:00:00.000Z", updatedAt: "2026-12-15T09:00:00.000Z" });
  assert.equal((await appel("/helix/data/sessions", Al, { value: [chat("chat-alice", idA, "Le client veut renégocier. CHAT-ALICE-3310")] }, "PUT")).status, 200);
  assert.equal((await appel("/helix/data/sessions", Br, { value: [chat("chat-bruno", idB, "CHAT-BRUNO-7788")] }, "PUT")).status, 200);
  const reunionBruno = (await json(await appel("/helix/reunions", Br, { source: "micro", titre: "Réunion de Bruno" }))).corps.reunion.id;
  assert.ok(reunionBruno);

  /* ---- 1. Réglages : la préparation de la veille est désactivée par défaut ---- */
  let reglages = (await json(await appel("/helix/rendez-vous/reglages", Al))).corps.reglages;
  assert.equal(reglages.preparationVeille, false);
  ok("préparation de la veille désactivée par défaut");

  /* ---- 2. Créer, relier : seulement ce qu'Alice voit ------------------------- */
  // Le lendemain d'un jour fixé, à 10 h (heure du poste) : la veille se joue à 19 h ce jour-là.
  const jourRdv = new Date(2027, 2, 10, 10, 0);
  const veilleA19h = new Date(2027, 2, 9, 19, 0).getTime();
  let r = (await json(await appel("/helix/rendez-vous", Al, { titre: "Rendez-vous Martin", debut: jourRdv.toISOString(), participants: ["M. Martin (martin@example.test)"], gabarit: "client" }))).corps.rendezVous;
  assert.ok(r?.id, JSON.stringify(r));
  const id = r.id;
  assert.equal(r.gabarit, "client");

  const sources = (await json(await appel("/helix/rendez-vous/sources", Al))).corps;
  assert.ok(sources.documents.some((x) => x.id === docRelie) && sources.documents.some((x) => x.id === docNonRelie), "ses documents sont proposés");
  assert.ok(!sources.documents.some((x) => x.id === docBruno), "le document privé de Bruno n'est pas proposé");
  assert.ok(sources.chats.some((x) => x.id === "chat-alice") && !sources.chats.some((x) => x.id === "chat-bruno"));
  assert.ok(!sources.reunions.some((x) => x.id === reunionBruno));
  ok("éléments proposés : ceux qu'Alice voit, rien de privé à Bruno");

  for (const lien of [{ type: "document", id: docBruno }, { type: "chat", id: "chat-bruno" }, { type: "reunion", id: reunionBruno }, { type: "projet", id: "inexistant" }]) {
    const x = await json(await appel(`/helix/rendez-vous/${id}`, Al, { liens: [{ type: "document", id: docRelie }, lien] }));
    assert.equal(x.statut, 403, `${lien.type} de Bruno : ${x.statut}`);
  }
  assert.equal((await json(await appel(`/helix/rendez-vous/${id}`, Al, { reunionId: reunionBruno }))).statut, 403);
  r = (await json(await appel(`/helix/rendez-vous/${id}`, Al))).corps.rendezVous;
  assert.deepEqual(r.liens, [], "un refus ne relie rien");
  assert.equal(r.reunionId, undefined);
  ok("relier le document, le Chat ou la réunion de Bruno : 403, rien de relié");

  r = (await json(await appel(`/helix/rendez-vous/${id}`, Al, {
    liens: [{ type: "document", id: docRelie }, { type: "chat", id: "chat-alice" }, { type: "document", id: docPartage }],
    notesAvant: "Penser au dépôt de garantie. NOTE-AVANT-1177",
  }))).corps.rendezVous;
  assert.equal(r.liens.length, 3);
  assert.ok(r.liens.every((l) => l.accessible));
  // Bruno reprend son document : il ne doit plus être lu, ni nommé.
  assert.equal((await appel(`/helix/bibliotheque/${docPartage}`, Br, { visibilite: "prive" })).status, 200);
  r = (await json(await appel(`/helix/rendez-vous/${id}`, Al))).corps.rendezVous;
  const repris = r.liens.find((l) => l.id === docPartage);
  assert.equal(repris.accessible, false);
  assert.equal(repris.nom, undefined, "le nom d'un élément devenu inaccessible ne s'affiche plus");
  ok("un document partagé puis repris : marqué inaccessible, sans son nom");

  /* ---- 3. Bruno ne voit rien du rendez-vous d'Alice -------------------------- */
  assert.ok(!(await json(await appel("/helix/rendez-vous", Br))).corps.rendezVous.some((x) => x.id === id));
  for (const [chemin, corps] of [
    [`/helix/rendez-vous/${id}`, undefined],
    [`/helix/rendez-vous/${id}`, { titre: "volé" }],
    [`/helix/rendez-vous/${id}/preparer`, {}],
    [`/helix/rendez-vous/${id}/rediger`, {}],
    [`/helix/rendez-vous/${id}/taches`, { confirme: true, creees: [] }],
    [`/helix/rendez-vous/${id}/courriel`, { confirme: true, a: "x@example.test", objet: "x", corps: "x" }],
    [`/helix/rendez-vous/${id}/supprimer`, {}],
  ]) {
    const s = (await appel(chemin, Br, corps)).status;
    assert.equal(s, 404, `${chemin} pour Bruno : ${s}`);
  }
  assert.equal((await appel("/helix/rendez-vous", h)).status, 401, "sans séance : 401");
  ok("le rendez-vous d'Alice est introuvable pour Bruno (liste, détail, modification, préparation, rédaction, tâches, courriel, suppression), 401 sans séance");

  /* ---- 4. Fiche de préparation : les éléments reliés, et eux seuls ---------- */
  const attendreFiche = async (qui = Al) => {
    for (let i = 0; i < 300; i++) {
      const x = (await json(await appel(`/helix/rendez-vous/${id}`, qui))).corps.rendezVous;
      if (x.etatFiche !== "preparation") return x;
      await attendre(100);
    }
    throw new Error("la fiche n'arrive pas");
  };
  const avantFiche = recus.local.length;
  assert.equal((await appel(`/helix/rendez-vous/${id}/preparer`, Al, {})).status, 200);
  r = await attendreFiche();
  assert.ok(r.fiche, JSON.stringify(r));
  assert.equal(recus.local.length, avantFiche + 1);
  const envoye = JSON.stringify(recus.local.at(-1).messages);
  assert.match(envoye, /CLE-LIEE-4821/, "le document relié est lu");
  assert.match(envoye, /CHAT-ALICE-3310/, "le Chat relié est lu");
  assert.match(envoye, /NOTE-AVANT-1177/, "les notes sont lues");
  for (const absent of ["SECRET-NON-RELIE-9134", "SECRET-BRUNO-5502", "CHAT-BRUNO-7788", "PARTAGE-REPRIS-6610"]) {
    assert.ok(!envoye.includes(absent), `${absent} n'est pas envoyé au modèle`);
  }
  assert.equal(recus.distant.length, 0, "le fournisseur distant ne reçoit rien");
  assert.equal(r.fiche.ecartes, 1);
  assert.deepEqual(r.fiche.sources.map((s) => s.type).sort(), ["chat", "document", "notes"]);
  assert.equal(r.fiche.origine, "local");
  assert.deepEqual(r.fiche.pieces, ["Bail signé"]);
  ok("fiche : le document et le Chat reliés et les notes vont au modèle de la machine ; ni un document non relié, ni rien de Bruno, ni le document repris");

  /* ---- 5. Après : compte rendu et suivi, sans tâche créée ni courriel envoyé --- */
  const tachesAvant = JSON.stringify((await json(await appel("/helix/data/tasks", Al))).corps.value ?? []);
  r = (await json(await appel(`/helix/rendez-vous/${id}`, Al, { notesApres: "Le client apportera le bail signé vendredi." }))).corps.rendezVous;
  assert.equal((await appel(`/helix/rendez-vous/${id}/rediger`, Al, {})).status, 200);
  for (let i = 0; i < 300; i++) {
    await attendre(100);
    r = (await json(await appel(`/helix/rendez-vous/${id}`, Al))).corps.rendezVous;
    if (r.etatApres !== "redaction") break;
  }
  assert.ok(r.compteRendu && r.suivi, JSON.stringify(r));
  assert.equal(r.compteRendu.gabarit, "client");
  assert.deepEqual(r.compteRendu.rubriques.map((x) => x.cle), ["faits", "objectif", "pieces", "questions"]);
  assert.equal(r.suivi.taches.length, 2);
  assert.ok(r.suivi.taches.every((x) => !x.creee), "aucune tâche n'est créée d'office");
  assert.equal(r.suivi.courriel.objet, "Suite de notre rendez-vous");
  assert.equal(r.suivi.envoyeLe, undefined);
  assert.equal(JSON.stringify((await json(await appel("/helix/data/tasks", Al))).corps.value ?? []), tachesAvant, "la collection des tâches n'a pas bougé");
  assert.equal(recus.distant.length, 0);
  ok("compte rendu (gabarit client) et suivi rédigés : deux tâches proposées, aucune créée, courriel en brouillon");

  assert.equal((await appel(`/helix/rendez-vous/${id}/taches`, Al, { creees: [{ indice: 0, id: "tache-1" }] })).status, 400, "sans validation : 400");
  r = (await json(await appel(`/helix/rendez-vous/${id}`, Al))).corps.rendezVous;
  assert.ok(r.suivi.taches.every((x) => !x.creee));
  const notees = await json(await appel(`/helix/rendez-vous/${id}/taches`, Al, { confirme: true, creees: [{ indice: 0, id: "tache-1" }, { indice: 9, id: "inventee" }] }));
  assert.equal(notees.statut, 200);
  assert.equal(notees.corps.rendezVous.suivi.taches[0].creee, "tache-1");
  assert.equal(notees.corps.rendezVous.suivi.taches[1].creee, undefined);
  ok("tâches : notées seulement avec la validation, et seulement celles proposées");

  assert.equal(r.envoiPossible, false);
  assert.equal((await appel(`/helix/rendez-vous/${id}/courriel`, Al, { a: "martin@example.test", objet: "Suite", corps: "Bonjour" })).status, 400, "sans validation : 400");
  assert.equal((await appel(`/helix/rendez-vous/${id}/courriel`, Al, { confirme: true, a: "martin@example.test", objet: "Suite", corps: "Bonjour" })).status, 409, "sans boîte d'envoi : 409");
  r = (await json(await appel(`/helix/rendez-vous/${id}`, Al))).corps.rendezVous;
  assert.equal(r.suivi.envoyeLe, undefined);
  ok("courriel : jamais envoyé sans validation (400), ni sans boîte d'envoi (409)");

  /* ---- 6. Préparation de la veille -------------------------------------------- */
  /*
   * Dans l'instance elle-même, sa minuterie réglée par l'environnement de
   * l'essai : horloge à la veille du rendez-vous (12 h ou 19 h), un tour toutes
   * les 200 ms au lieu d'un quart d'heure.
   */
  const r2 = (await json(await appel("/helix/rendez-vous", Al, { titre: "Rendez-vous Durand", debut: jourRdv.toISOString(), gabarit: "client" }))).corps.rendezVous;
  assert.equal((await appel(`/helix/rendez-vous/${r2.id}`, Al, { liens: [{ type: "document", id: docRelie }] })).status, 200);
  const relireR2 = async () => (await json(await appel(`/helix/rendez-vous/${r2.id}`, Al))).corps.rendezVous;
  const avecHorloge = async (maintenant) => {
    await arreter();
    env.HELIX_ESSAI_RDV_MAINTENANT = String(maintenant);
    env.HELIX_ESSAI_RDV_CADENCE_MS = "200";
    await demarrer();
  };
  // Désactivée (par défaut) : à 19 h la veille, rien ne se prépare, rien ne part.
  let avant = { local: recus.local.length, distant: recus.distant.length };
  await avecHorloge(veilleA19h);
  await attendre(1500);
  assert.deepEqual({ local: recus.local.length, distant: recus.distant.length }, avant, "désactivée : aucun modèle sollicité");
  assert.equal((await relireR2()).fiche, undefined);
  ok("préparation de la veille désactivée : aucune fiche, aucun modèle sollicité");

  // Activée, mais sans modèle de la machine (moteur arrêté) : le fournisseur distant existe, il ne reçoit rien.
  await new Promise((okp) => moteurLocal.close(okp));
  await avecHorloge(veilleA19h);
  reglages = (await json(await appel("/helix/rendez-vous/reglages", Al, { preparationVeille: true }))).corps.reglages;
  assert.equal(reglages.preparationVeille, true);
  let x2 = null;
  for (let i = 0; i < 100; i++) {
    await attendre(100);
    x2 = await relireR2();
    if (x2.etatFiche === "erreur") break;
  }
  assert.equal(x2.etatFiche, "erreur", JSON.stringify(x2));
  assert.equal(x2.fiche, undefined);
  // Le distant était bien le modèle choisi d'office (la machine n'en a plus) : c'est la garde `machineSeulement` qui l'a refusé.
  // Hors requête, le message suit la langue de l'instance (langue.ts) : français ou anglais selon le poste.
  assert.match(x2.messageFiche, /^(Aucun modèle de texte local disponible|No local text model available)\.$/, x2.messageFiche);
  assert.equal(recus.distant.length, avant.distant, "jamais vers le fournisseur distant");
  await attendre(1000);
  assert.equal(recus.distant.length, avant.distant);
  assert.equal((await relireR2()).etatFiche, "erreur", "une tentative par jour : pas de nouvel essai à chaque tour");
  ok("préparation de la veille sans modèle de la machine : la fiche attend, le fournisseur distant ne reçoit rien");

  // Le modèle de la machine revient ; l'heure du rendez-vous change (même jour), une nouvelle tentative est permise.
  await ecouter(moteurLocal, portMoteur);
  await avecHorloge(new Date(2027, 2, 9, 12, 0).getTime());
  assert.equal((await appel(`/helix/rendez-vous/${r2.id}`, Al, { debut: new Date(2027, 2, 10, 11, 0).toISOString() })).status, 200);
  avant = { local: recus.local.length, distant: recus.distant.length };
  await attendre(1500);
  assert.equal(recus.local.length, avant.local, "avant l'heure choisie (18 h) : rien");
  assert.equal((await relireR2()).fiche, undefined);
  await avecHorloge(veilleA19h);
  for (let i = 0; i < 100; i++) {
    await attendre(100);
    x2 = await relireR2();
    if (x2.fiche) break;
  }
  assert.ok(x2.fiche?.automatique, JSON.stringify(x2));
  assert.equal(x2.fiche.origine, "local");
  await attendre(1000);
  assert.equal(recus.local.length, avant.local + 1, "une seule fois");
  assert.equal(recus.distant.length, avant.distant);
  assert.match(JSON.stringify(recus.local.at(-1).messages), /CLE-LIEE-4821/);
  // Le premier rendez-vous avait déjà sa fiche : la veille ne l'a pas refaite.
  assert.equal((await json(await appel(`/helix/rendez-vous/${id}`, Al))).corps.rendezVous.fiche.automatique, undefined);
  ok("préparation de la veille activée : après l'heure choisie, une fois, par le modèle de la machine seulement");

  /* ---- 7. Journal : des nombres, jamais de contenu ; aucun envoi ------------- */
  const lignes = [];
  const parcourir = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const c = join(dir, e.name);
      if (e.isDirectory()) parcourir(c);
      else if (/^audit-.*\.jsonl$/.test(e.name)) lignes.push(...readFileSync(c, "utf8").split("\n").filter(Boolean));
    }
  };
  if (existsSync(data)) parcourir(data);
  const rdv = lignes.filter((l) => l.includes("rendez_vous."));
  assert.ok(rdv.some((l) => l.includes("rendez_vous.prepare")) && rdv.some((l) => l.includes("rendez_vous.taches_creees")), `journal : ${rdv.length} lignes`);
  for (const l of rdv) for (const secret of ["CLE-LIEE", "CHAT-ALICE", "NOTE-AVANT", "Martin", "bail"]) assert.ok(!l.includes(secret), `le journal ne contient pas « ${secret} »`);
  assert.ok(!lignes.some((l) => l.includes("courrier.envoye") || l.includes("rendez_vous.courriel_envoye")), "aucun courriel envoyé");
  ok("journal : préparations et tâches notées sans contenu ; aucun courriel envoyé");

  /* ---- 8. Supprimer ------------------------------------------------------------ */
  assert.equal((await appel(`/helix/rendez-vous/${id}/supprimer`, Br, {})).status, 404);
  assert.equal((await appel(`/helix/rendez-vous/${id}/supprimer`, Al, {})).status, 200);
  assert.ok(!(await json(await appel("/helix/rendez-vous", Al))).corps.rendezVous.some((x) => x.id === id));
  assert.ok((await json(await appel(`/helix/bibliotheque/${docRelie}/contenu`, Al))).statut !== 404, "les éléments reliés ne sont pas touchés");
  ok("supprimer : Bruno ne peut pas, Alice oui, les éléments reliés restent");

  console.log(`\n${n} essais des rendez-vous métier : réussis.`);
} catch (e) {
  if (journal) console.error(journal.slice(-3000));
  throw e;
} finally {
  if (p) { const fin = new Promise((okp) => p.once("exit", okp)); try { process.kill(-p.pid, "SIGTERM"); } catch {} await Promise.race([fin, new Promise((okp) => setTimeout(okp, 4000))]); }
  for (const s of fauxServeurs) s.close();
  try { rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
}
