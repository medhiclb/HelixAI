/**
 * Arène de modèles du Chat (14/12/2026), sans vrai modèle ni application :
 *  - l'écran : deux modèles de la machine l'un après l'autre, en parallèle
 *    dès qu'un est distant (src/lib/arene.ts) ; une arène arrêtée pendant la
 *    première réponse ne lance pas la seconde ; ce que le Chat garde d'une
 *    arène tranchée, et ce qu'il en relit ; une arène pas encore tranchée
 *    bloque la suite du Chat ; les colonnes, les noms cachés à l'aveugle, le
 *    vote, la trace sous la réponse gardée ;
 *  - face à une instance jetable et deux faux moteurs compatibles OpenAI (un
 *    moteur de l'instance, un fournisseur distant) : les deux réponses
 *    s'écrivent vraiment l'une après l'autre ou ensemble, vues des moteurs ;
 *  - les votes (gateway/src/arene.ts) : 401 sans séance ; chacun ne voit que
 *    les siens ; l'administratrice voit l'agrégat, en nombres ; bornes et
 *    refus ; aucun contenu gardé, même envoyé ; double envoi compté une fois ;
 *    chiffré sur le disque ; export ; « Effacer mes votes » ; effacement du
 *    compte.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer as serveurNet } from "node:net";
import { createServer as serveurHttp } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-arene-"));
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((okp) => { const s = serveurNet(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
let p;
let journal = "";
const fauxServeurs = [];
try {
  /* ---- Écran : la logique (lib/arene.ts, hooks/useChat.ts) ---------------- */
  writeFileSync(join(d, "globaux.cjs"), `
const magasin = new Map();
globalThis.localStorage = { getItem: (k) => (magasin.has(k) ? magasin.get(k) : null), setItem: (k, v) => void magasin.set(k, String(v)), removeItem: (k) => void magasin.delete(k), key: () => null, get length() { return 0; }, clear() {} };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.dispatchEvent = () => true;
globalThis.location = { protocol: "http:", search: "", href: "http://127.0.0.1/", hostname: "127.0.0.1" };
Object.defineProperty(globalThis, "navigator", { value: { language: "fr" }, configurable: true, writable: true });
const erreur = console.error;
console.error = (...a) => { if (!String(a[0]).includes("useLayoutEffect does nothing on the server")) erreur(...a); };
`);
  await build({
    stdin: {
      contents: `require(${JSON.stringify(join(d, "globaux.cjs"))});
        const { renderToStaticMarkup } = require("react-dom/server");
        const { createElement } = require("react");
        const { MemoryRouter } = require("react-router-dom");
        exports.A = require("@/lib/arene");
        exports.U = require("@/hooks/useChat");
        const { ReponsesArene, TraceArene, ChoixArene } = require("@/components/chat/Arene");
        const { MessageList } = require("@/components/chat/MessageList");
        const dans = (e) => renderToStaticMarkup(createElement(MemoryRouter, null, e));
        exports.reponses = (message, onChoisir) => dans(createElement(ReponsesArene, { message, onChoisir }));
        exports.trace = (message) => dans(createElement(TraceArene, { message }));
        exports.liste = (messages, onChoisirArene) => dans(createElement(MessageList, { messages, onChoisirArene }));
        exports.choix = (props) => dans(createElement(ChoixArene, { onChange() {}, onFermer() {}, ...props }));`,
      resolveDir: root,
      loader: "tsx",
    },
    outfile: join(d, "ecran.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    alias: { "@": join(root, "src") },
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty" },
    logLevel: "error",
  });
  const E = createRequire(import.meta.url)(join(d, "ecran.cjs"));
  const { A, U } = E;

  // Local ou distant : deux modèles de la machine, l'un après l'autre ; un distant, ensemble.
  assert.equal(A.enParallele({ origine: "local" }, { origine: "local" }), false);
  assert.equal(A.enParallele({}, { origine: "local" }), false, "sans origine : un modèle de la machine");
  assert.equal(A.enParallele(undefined, { origine: "agence" }), true);
  assert.equal(A.enParallele({ origine: "cle" }, { origine: "local" }), true);
  assert.equal(A.enParallele(undefined, undefined), false, "modèle inconnu : le cas prudent");
  assert.equal(A.nomDuModele("lmstudio/qwen/qwen3-8b"), "qwen/qwen3-8b");
  assert.equal(A.nomDuModele("moteur/x", [{ uid: "moteur/x", id: "Joli nom" }]), "Joli nom");

  // L'ordre des deux réponses, avec un faux `lancer` qui note début et fin.
  const derouler = async (parallele, arreterApresA = false) => {
    const notes = [];
    const ctl = new AbortController();
    const annulees = [];
    await A.deroulerArene(
      parallele,
      async (c) => {
        notes.push(`debut-${c}`);
        await attendre(30);
        if (arreterApresA && c === "a") ctl.abort();
        notes.push(`fin-${c}`);
      },
      ctl.signal,
      (c) => annulees.push(c),
    );
    return { notes, annulees };
  };
  assert.deepEqual((await derouler(false)).notes, ["debut-a", "fin-a", "debut-b", "fin-b"]);
  assert.deepEqual((await derouler(true)).notes, ["debut-a", "debut-b", "fin-a", "fin-b"]);
  const arretee = await derouler(false, true);
  assert.deepEqual(arretee.notes, ["debut-a", "fin-a"], "arrêtée pendant A : B ne part pas");
  assert.deepEqual(arretee.annulees, ["b"]);
  ok("l'une après l'autre pour deux modèles de la machine, ensemble dès qu'un est distant ; arrêtée pendant A, B ne part pas");

  // Ce que le Chat garde d'une arène tranchée, et ce qu'il en relit.
  const arene = {
    a: { modele: "moteur/alpha", content: "Réponse alpha." },
    b: { modele: "distant/beta", content: "Réponse beta." },
    aveugle: true,
    parallele: true,
  };
  const gardee = U.areneGardee({ ...arene, choisie: "b", vote: "b" }, "b");
  assert.deepEqual(gardee, { a: "moteur/alpha", b: "distant/beta", choisie: "b", vote: "b", aveugle: true, autre: "Réponse alpha." });
  const relue = U.areneRelue({ id: "m1", role: "assistant", content: "Réponse beta.", arene: gardee, createdAt: "" });
  assert.equal(relue.a.content, "Réponse alpha.");
  assert.equal(relue.b.content, "Réponse beta.");
  assert.equal(relue.choisie, "b");
  assert.equal(relue.vote, "b");
  assert.equal(U.areneRelue({ id: "m", role: "assistant", content: "x", arene: { a: "x", b: "y", choisie: "z" }, createdAt: "" }), undefined, "arène abîmée : ignorée");
  // Égalité : A gardée ; une seule réponse arrivée : gardée sans vote.
  assert.equal(U.areneGardee({ ...arene, choisie: "a", vote: "egalite" }, "a").autre, "Réponse beta.");
  assert.equal(U.areneGardee({ ...arene, choisie: "a" }, "a").vote, undefined);
  ok("arène tranchée : les deux modèles, le vote et l'autre réponse gardés avec le Chat, et relus à la réouverture");

  // Une arène pas encore tranchée bloque la suite du Chat ; finie sans réponse utilisable, non.
  const q = { id: "q", role: "user", content: "Question ?" };
  const enAttente = { id: "r", role: "assistant", content: "", arene: { ...arene, aveugle: false } };
  assert.equal(U.areneEnAttente([q, enAttente]), true);
  assert.equal(U.areneEnAttente([q, { ...enAttente, streaming: true }]), false, "en cours : c'est la réponse en cours qui bloque");
  assert.equal(U.areneEnAttente([q, { ...enAttente, arene: { ...enAttente.arene, choisie: "a" } }]), false);
  assert.equal(
    U.areneEnAttente([q, { ...enAttente, arene: { ...enAttente.arene, a: { modele: "x", content: "", error: "panne" }, b: { modele: "y", content: "", error: "panne" } } }]),
    false,
    "aucune réponse : rien à choisir, le Chat continue",
  );
  ok("une arène en attente de choix bloque la suite du Chat ; sans réponse utilisable, non");

  // L'écran : noms visibles, ou cachés à l'aveugle ; vote quand les deux sont finies.
  let html = E.reponses(enAttente, () => {});
  assert.match(html, /alpha/);
  assert.match(html, /beta/);
  assert.match(html, /A est meilleure/);
  assert.match(html, /B est meilleure/);
  assert.match(html, /Égalité/);
  assert.match(html, /cq-md:grid-cols-2/, "côte à côte quand la place le permet, l'une sous l'autre sinon");
  html = E.reponses({ ...enAttente, arene: { ...enAttente.arene, aveugle: true } }, () => {});
  assert.doesNotMatch(html, /moteur\/alpha|distant\/beta|>alpha<|>beta</, "à l'aveugle, aucun nom de modèle");
  assert.match(html, /Modèle caché jusqu&#x27;au vote/);
  html = E.reponses({ ...enAttente, streaming: true, arene: { ...enAttente.arene, parallele: false, a: { ...arene.a, streaming: true }, b: { modele: "distant/beta", content: "", streaming: true, statut: "En attente de la réponse A : deux modèles de cette machine ne tiennent pas toujours ensemble en mémoire." } } }, () => {});
  assert.match(html, /En attente de la réponse A/);
  assert.match(html, /l&#x27;une après l&#x27;autre/);
  assert.doesNotMatch(html, /A est meilleure/, "pas de vote tant qu'une réponse s'écrit");
  html = E.reponses({ ...enAttente, arene: { ...enAttente.arene, b: { modele: "distant/beta", content: "", error: "Le moteur ne répond pas." } } }, () => {});
  assert.match(html, /Continuer avec la réponse A/);
  assert.doesNotMatch(html, /B est meilleure/);
  html = E.reponses(enAttente, undefined);
  assert.doesNotMatch(html, /A est meilleure/, "Chat d'une autre personne : on lit sans voter");
  // Tranchée : la réponse gardée comme une réponse ordinaire, la trace et l'autre réponse repliée dessous.
  const tranchee = { id: "r", role: "assistant", content: "Réponse beta.", arene: { ...arene, choisie: "b", vote: "b" } };
  html = E.liste([q, tranchee]);
  assert.match(html, /la réponse de beta a été préférée à celle de alpha/);
  assert.match(html, /Voir la réponse A \(alpha\)/);
  assert.match(html, /à l&#x27;aveugle/);
  assert.doesNotMatch(html, /A est meilleure/);
  html = E.trace({ ...tranchee, arene: { ...tranchee.arene, voteEnregistre: false, erreurVote: "L'instance ne répond pas." } });
  assert.match(html, /Vote non enregistré/);
  html = E.choix({ modeles: [{ uid: "moteur/alpha", id: "alpha" }, { uid: "moteur/gamma", id: "gamma" }], a: "moteur/alpha", b: "moteur/gamma", aveugle: false, parallele: false });
  assert.match(html, /la réponse B attendra la fin de la réponse A/);
  html = E.choix({ modeles: [{ uid: "moteur/alpha", id: "alpha" }, { uid: "distant/beta", id: "beta" }], a: "moteur/alpha", b: "distant/beta", aveugle: false, parallele: true });
  assert.match(html, /en même temps/);
  ok("l'écran : colonnes nommées ou cachées à l'aveugle, attente de B dite, vote quand les deux sont finies, trace sous la réponse gardée");

  /* ---- Deux faux moteurs compatibles OpenAI --------------------------------- */
  // Chaque requête en flux est notée (modèle, début, fin), et répond en 6 morceaux espacés.
  const vus = [];
  const fauxMoteur = (modeles) =>
    serveurHttp(async (req, res) => {
      const morceaux = [];
      for await (const m of req) morceaux.push(m);
      const corps = JSON.parse(Buffer.concat(morceaux).toString("utf8") || "{}");
      if (req.url?.endsWith("/models")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ object: "list", data: modeles.map((id) => ({ id, object: "model" })) }));
      }
      if (!req.url?.endsWith("/chat/completions")) {
        res.writeHead(404);
        return res.end("{}");
      }
      if (corps.stream === false) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ choices: [{ index: 0, message: { role: "assistant", content: '{"etapes": []}' }, finish_reason: "stop" }] }));
      }
      const note = { modele: corps.model, debut: Date.now(), fin: 0, outils: Array.isArray(corps.tools) ? corps.tools.length : 0 };
      vus.push(note);
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const m = (o) => res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: corps.model, ...o })}\n\n`);
      for (let i = 0; i < 6; i++) {
        m({ choices: [{ index: 0, delta: { ...(i === 0 ? { role: "assistant" } : {}), content: `${corps.model}-${i} ` } }] });
        await attendre(80);
      }
      m({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
      note.fin = Date.now();
      res.end("data: [DONE]\n\n");
    });
  const ecouter = async (s) => {
    const port = await portLibre();
    await new Promise((okp) => s.listen(port, "127.0.0.1", okp));
    fauxServeurs.push(s);
    return port;
  };
  const portMoteur = await ecouter(fauxMoteur(["essai-alpha", "essai-gamma"]));
  const portDistant = await ecouter(fauxMoteur(["essai-beta"]));

  /* ---- Instance jetable --------------------------------------------------- */
  const port = await portLibre();
  mkdirSync(join(d, "home"));
  writeFileSync(
    join(d, "profil.json"),
    JSON.stringify({
      chiffrement: "fichier",
      autoProvision: false,
      backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }, { id: "distant", label: "Distant", baseUrl: `http://127.0.0.1:${portDistant}/v1` }],
    }),
  );
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  p = spawn(process.execPath, [join(d, "gateway.cjs")], {
    cwd: root,
    env: {
      ...process.env,
      HOME: join(d, "home"),
      USERPROFILE: join(d, "home"),
      HELIX_CONFIG: join(d, "profil.json"),
      HELIX_DATA_DIR: join(d, "data"),
      HELIX_WORKSPACE: join(d, "espace"),
      HELIX_GATEWAY_HOST: "127.0.0.1",
      HELIX_GATEWAY_PORT: String(port),
      HELIX_MEMOIRE_RESUME: "non",
      HELIX_MOTEUR_URL: `http://127.0.0.1:${portMoteur}/v1`,
      HELIX_MOTEUR_NOM: "Moteur d'essai",
      HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1",
      HELIX_EXO_URL: "http://127.0.0.1:9/v1",
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  p.stdout.on("data", (b) => (journal += b));
  p.stderr.on("data", (b) => (journal += b));
  const adresse = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(adresse + "/health"); break; } catch { await attendre(100); } }
  const token = readFileSync(join(d, "data/instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const appel = (chemin, entete, corps, methode) => fetch(adresse + chemin, { method: methode ?? (corps === undefined ? "GET" : "POST"), headers: entete, body: corps === undefined ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps) });
  const json = async (r) => ({ statut: r.status, corps: await r.json().catch(() => ({})) });

  // Alice : le premier compte, donc l'administratrice. Bruno : inscrit par elle, puis son propre mot de passe.
  const a = await (await appel("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const Al = { ...h, "X-Helix-Session": a.session.token };
  const MDP_B = "Bruno2PasseSolide!57";
  const creeB = await (await appel("/helix/auth/create", Al, { fullName: "Bruno", email: "bruno@example.test", password: "Provisoire2Passe!11" })).json();
  const cB = await (await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: creeB.account.id, password: "Provisoire2Passe!11", nouveau: MDP_B })).json();
  assert.ok(cB.session?.token, JSON.stringify(cB));
  const Br = { ...h, "X-Helix-Session": cB.session.token };

  // Les modèles vus par l'écran : ceux du moteur de l'instance sont locaux, celui du fournisseur ne l'est pas.
  let modeles = [];
  for (let i = 0; i < 40 && modeles.length < 3; i++) {
    // Comme lib/gateway.ts (`fetchModels`) : l'identifiant de la passerelle, le nom, et d'où vient le modèle.
    modeles = ((await json(await appel("/v1/models", Al))).corps.data ?? [])
      .filter((m) => /essai-/.test(m.id))
      .map((m) => ({ uid: m.id, id: m.helix?.name ?? m.id, origine: m.helix?.origine }));
    if (modeles.length < 3) await attendre(250);
  }
  const par = (id) => modeles.find((m) => m.id === id);
  assert.ok(par("essai-alpha") && par("essai-gamma") && par("essai-beta"), JSON.stringify(modeles).slice(0, 400));
  assert.equal(A.enParallele(par("essai-alpha"), par("essai-gamma")), false, "deux modèles du moteur de l'instance : l'un après l'autre");
  assert.equal(A.enParallele(par("essai-alpha"), par("essai-beta")), true, "un modèle distant : ensemble");

  // Une réponse de bout en bout par l'instance, comme le Chat la demande (sans outils).
  const repondre = async (modele) => {
    const r = await appel("/v1/chat/completions", Al, { stream: true, model: modele.uid, effort: "moyen", tools: false, web: false, messages: [{ role: "user", content: "Dis bonjour." }] });
    const texte = await r.text();
    let contenu = "";
    for (const ligne of texte.split("\n")) {
      if (!ligne.startsWith("data:")) continue;
      try { contenu += JSON.parse(ligne.slice(5)).choices?.[0]?.delta?.content ?? ""; } catch {}
    }
    return contenu;
  };
  const arenePar = async (ma, mb) => {
    vus.length = 0;
    const textes = {};
    const parallele = A.enParallele(ma, mb);
    await A.deroulerArene(parallele, async (c) => { textes[c] = await repondre(c === "a" ? ma : mb); }, new AbortController().signal, () => {});
    const [na, nb] = [vus.find((v) => v.modele === ma.id), vus.find((v) => v.modele === mb.id)];
    assert.ok(na && nb, JSON.stringify(vus));
    return { na, nb, textes };
  };
  let r1 = await arenePar(par("essai-alpha"), par("essai-gamma"));
  assert.ok(r1.nb.debut >= r1.na.fin, `B a commencé ${r1.na.fin - r1.nb.debut} ms avant la fin de A`);
  assert.match(r1.textes.a, /essai-alpha-5/);
  assert.match(r1.textes.b, /essai-gamma-5/);
  assert.equal(r1.na.outils + r1.nb.outils, 0, "sans outils");
  r1 = await arenePar(par("essai-alpha"), par("essai-beta"));
  assert.ok(r1.nb.debut < r1.na.fin && r1.na.debut < r1.nb.fin, "les deux réponses se chevauchent");
  assert.match(r1.textes.b, /essai-beta-5/);
  ok("vu des moteurs : deux modèles de l'instance l'un après l'autre, un moteur et un distant en même temps");

  /* ---- Votes : 401 sans séance ------------------------------------------- */
  for (const [m, chemin] of [["GET", "/helix/arene"], ["POST", "/helix/arene/votes"], ["POST", "/helix/arene/effacer"]]) {
    const r = await appel(chemin, h, m === "POST" ? {} : undefined, m);
    assert.equal(r.status, 401, `${m} ${chemin} avec le seul jeton d'instance`);
    const sans = await fetch(adresse + chemin, { method: m, headers: { "Content-Type": "application/json" }, body: m === "POST" ? "{}" : undefined });
    assert.equal(sans.status, 401, `${m} ${chemin} sans rien`);
  }
  ok("401 sans séance (jeton d'instance seul, ou rien), lecture comme écriture");

  /* ---- Chacun ses votes, l'administratrice l'agrégat ----------------------- */
  const ua = par("essai-alpha").uid;
  const ub = par("essai-beta").uid;
  const ug = par("essai-gamma").uid;
  const voter = async (entete, corps) => json(await appel("/helix/arene/votes", entete, corps));
  const CONTENU = "Réponse secrète PAPAYE-6620 du modèle";
  let r = await voter(Al, { id: "msg_alice_001", modeleA: ua, modeleB: ub, resultat: "a", aveugle: true, question: "Question secrète GOYAVE-1234 ?", contenuA: CONTENU, reponses: [CONTENU] });
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.deepEqual(Object.keys(r.corps.vote).sort(), ["aveugle", "date", "id", "modeleA", "modeleB", "resultat", "userId"].sort());
  assert.equal(r.corps.deja, false);
  r = await voter(Al, { id: "msg_alice_001", modeleA: ua, modeleB: ub, resultat: "b" });
  assert.equal(r.corps.deja, true, "le même vote renvoyé n'est compté qu'une fois");
  assert.equal(r.corps.vote.resultat, "a", "et le premier fait foi");
  assert.equal((await voter(Al, { id: "msg_alice_002", modeleA: ug, modeleB: ua, resultat: "egalite" })).statut, 200);
  assert.equal((await voter(Br, { id: "msg_bruno_001", modeleA: ub, modeleB: ug, resultat: "a" })).statut, 200);
  assert.equal((await voter(Br, { id: "msg_bruno_002", modeleA: ua, modeleB: ub, resultat: "b" })).statut, 200);

  const deBruno = (await json(await appel("/helix/arene", Br))).corps;
  assert.equal(deBruno.total, 2);
  assert.ok(deBruno.votes.every((v) => v.id.startsWith("msg_bruno")), "Bruno ne voit que ses votes");
  assert.equal(deBruno.instance, undefined, "ni l'agrégat de l'instance");
  assert.ok(!JSON.stringify(deBruno).includes("userId"));
  const lb = Object.fromEntries(deBruno.classement.map((l) => [l.modele, l]));
  assert.equal(lb[ub].parties, 2);
  assert.equal(lb[ub].victoires, 2);
  assert.equal(lb[ub].score, 1);
  assert.equal(lb[ug].defaites, 1);
  assert.equal(deBruno.classement[0].modele, ub, "le meilleur score d'abord");

  const dAlice = (await json(await appel("/helix/arene", Al))).corps;
  assert.equal(dAlice.total, 2);
  assert.ok(dAlice.votes.every((v) => v.id.startsWith("msg_alice")));
  const la = Object.fromEntries(dAlice.classement.map((l) => [l.modele, l]));
  assert.equal(la[ua].victoires, 1);
  assert.equal(la[ua].egalites, 1);
  assert.equal(la[ua].score, 0.75, "une victoire et une égalité sur deux");
  assert.ok(dAlice.instance, "l'administratrice voit l'agrégat");
  assert.equal(dAlice.instance.votes, 4);
  assert.equal(dAlice.instance.personnes, 2);
  const li = Object.fromEntries(dAlice.instance.classement.map((l) => [l.modele, l]));
  assert.equal(li[ua].parties, 3);
  assert.equal(li[ub].parties, 3);
  assert.equal(li[ub].victoires, 2);
  assert.ok(!JSON.stringify(dAlice.instance).includes("msg_bruno") && !JSON.stringify(dAlice.instance).includes(creeB.account.id), "l'agrégat ne dit pas qui a voté quoi");
  ok("chacun ne voit que ses votes et son classement ; l'administratrice voit en plus l'agrégat, en nombres");

  /* ---- Refus et bornes ------------------------------------------------------ */
  assert.equal((await voter(Br, { modeleA: ua, modeleB: ub, resultat: "match nul" })).statut, 400, "résultat inconnu");
  assert.equal((await voter(Br, { modeleA: ua, modeleB: ua, resultat: "a" })).statut, 400, "le même modèle deux fois");
  assert.equal((await voter(Br, { modeleA: "<script>alert(1)</script>", modeleB: ub, resultat: "a" })).statut, 400, "caractères refusés");
  assert.equal((await voter(Br, { modeleA: "m".repeat(201), modeleB: ub, resultat: "a" })).statut, 400, "nom de plus de 200 caractères");
  assert.equal((await voter(Br, { modeleB: ub, resultat: "a" })).statut, 400, "modèle manquant");
  assert.equal((await voter(Br, "pas du JSON")).statut, 400);
  assert.equal((await voter(Br, JSON.stringify({ modeleA: ua, modeleB: ub, resultat: "a", bourrage: "x".repeat(5000) }))).statut, 413, "corps de plus de 4 Ko");
  // Un identifiant mal formé n'est pas repris : l'instance en tire un.
  r = await voter(Br, { id: "../../etc", modeleA: ua, modeleB: ug, resultat: "a" });
  assert.equal(r.statut, 200);
  assert.match(r.corps.vote.id, /^vot_/);
  assert.equal((await json(await appel("/helix/arene/inconnue", Br))).statut, 404);
  ok("refus : résultat inconnu, même modèle, caractères ou longueur, corps illisible (400), corps de plus de 4 Ko (413), identifiant mal formé remplacé");

  /* ---- Disque, export ------------------------------------------------------ */
  const brut = readFileSync(join(d, "data", "arene.json"), "utf8");
  assert.ok(!brut.includes("essai-alpha") && !brut.includes("msg_alice"), "les votes ne sont pas en clair sur le disque");
  const exporte = (await json(await appel("/helix/export", Al))).corps;
  assert.ok(Array.isArray(exporte.arene) && exporte.arene.length === 2, JSON.stringify(exporte.arene));
  assert.ok(exporte.arene.every((v) => v.id.startsWith("msg_alice")), "l'export d'Alice ne contient que ses votes");
  const toutExport = JSON.stringify(exporte.arene);
  assert.ok(!toutExport.includes("PAPAYE") && !toutExport.includes("GOYAVE"), "aucun contenu, même envoyé avec le vote");
  // Rien du contenu envoyé nulle part dans les données de l'instance (relues par l'instance, déchiffrées).
  const etatAlice = JSON.stringify((await json(await appel("/helix/arene", Al))).corps);
  assert.ok(!etatAlice.includes("PAPAYE") && !etatAlice.includes("GOYAVE"));
  ok("chiffré sur le disque ; export de ses seuls votes, sans aucun contenu même envoyé avec le vote");

  /* ---- Effacer ses votes, puis effacement du compte ------------------------ */
  r = await json(await appel("/helix/arene/effacer", Al, {}));
  assert.equal(r.corps.effaces, 2);
  let apres = (await json(await appel("/helix/arene", Al))).corps;
  assert.equal(apres.total, 0);
  assert.equal(apres.instance.votes, 3, "l'agrégat perd les votes effacés");
  assert.equal(apres.instance.personnes, 1);
  r = await json(await appel("/helix/compte/effacer", Br, { password: MDP_B }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  apres = (await json(await appel("/helix/arene", Al))).corps;
  assert.equal(apres.instance.votes, 0, "le compte effacé emporte ses votes");
  assert.equal(apres.instance.personnes, 0);
  ok("« Effacer mes votes » et l'effacement du compte retirent les votes, de l'agrégat aussi");

  console.log(`\n${n} essais de l'arène : réussis.`);
} catch (e) {
  if (journal) console.error(journal.slice(-2000));
  throw e;
} finally {
  if (p) { const fin = new Promise((okp) => p.once("exit", okp)); try { process.kill(-p.pid, "SIGTERM"); } catch {} await Promise.race([fin, new Promise((okp) => setTimeout(okp, 4000))]); }
  for (const s of fauxServeurs) s.close();
  // L'instance peut écrire encore un instant après son arrêt : on réessaie, sans masquer l'erreur de l'essai.
  try { rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
}
