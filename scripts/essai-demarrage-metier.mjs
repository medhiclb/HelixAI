/**
 * Démarrage guidé par métier (15/12/2026), face à une instance jetable, sans
 * modèle ni application (gateway/src/modelesMetier.ts, `demarrage`) :
 *  - 401 sans séance ;
 *  - au départ, aucun métier : l'accueil posera la question ;
 *  - chaque métier propose les outils de sa profession puis quelques outils
 *    généraux, tous des outils du catalogue ; « autre » seulement des
 *    généraux ; les médecins ne se voient proposer aucun outil qui suggère un
 *    connecteur ;
 *  - choisir un métier le retient pour la personne seule, et n'installe
 *    rien (ni agent, ni compétence, ni consigne, aucun outil marqué installé) ;
 *  - installer reste l'appel ordinaire, outil par outil ;
 *  - « passe » se retient, `null` repose la question, un métier inconnu est
 *    refusé ; le choix est rendu dans l'export et journalisé sans autre détail ;
 *  - l'écran se monte (le composant ne montre rien tant qu'il n'a pas lu l'instance).
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-demarrage-metier-"));
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
let p;
let journal = "";
try {
  const catalogue = Object.fromEntries(
    readdirSync(join(root, "catalogue", "modeles"))
      .filter((f) => f.endsWith(".json"))
      .map((f) => {
        const m = JSON.parse(readFileSync(join(root, "catalogue", "modeles", f), "utf8"));
        return [m.id, m];
      }),
  );

  /* ---- L'écran se monte -------------------------------------------------- */
  writeFileSync(join(d, "globaux-rendu.cjs"), `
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
      contents: `require(${JSON.stringify(join(d, "globaux-rendu.cjs"))});
        const { renderToStaticMarkup } = require("react-dom/server");
        const { createElement } = require("react");
        const { MemoryRouter } = require("react-router-dom");
        const { ChoixMetier } = require("@/components/onboarding/ChoixMetier");
        const { OutilsMetierPage } = require("@/pages/OutilsMetierPage");
        const O = require("@/lib/outilsMetier");
        const dans = (e) => renderToStaticMarkup(createElement(MemoryRouter, null, e));
        exports.accueil = () => dans(createElement(ChoixMetier, { mode: "accueil" }));
        exports.outils = () => dans(createElement(OutilsMetierPage));
        exports.METIERS = O.METIERS;
        exports.nomMetier = O.nomMetier;`,
      resolveDir: root,
      loader: "tsx",
    },
    outfile: join(d, "rendu.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    alias: { "@": join(root, "src") },
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty" },
    logLevel: "error",
  });
  const E = createRequire(import.meta.url)(join(d, "rendu.cjs"));
  assert.equal(E.accueil(), "", "rien d'affiché avant d'avoir lu le choix sur l'instance");
  assert.match(E.outils(), /Outils métier/);
  assert.deepEqual([...E.METIERS], ["architecte", "medecin", "avocat", "expert-comptable", "immobilier", "artisan", "autre"]);
  assert.ok(E.METIERS.every((m) => E.nomMetier(m) && E.nomMetier(m) !== "Pour toute entreprise"), "chaque métier a son nom à l'écran");
  ok("l'écran se monte : le choix n'apparaît qu'après lecture de l'instance, chaque métier a un nom, la page des outils se monte");

  /* ---- Instance jetable --------------------------------------------------- */
  const port = await new Promise((okp) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
  mkdirSync(join(d, "home"));
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  p = spawn(process.execPath, [join(d, "gateway.cjs")], { cwd: root, env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "data"), HELIX_WORKSPACE: join(d, "espace"), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(port), HELIX_MEMOIRE_RESUME: "non" }, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  p.stdout.on("data", (b) => (journal += b));
  p.stderr.on("data", (b) => (journal += b));
  const adresse = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(adresse + "/health"); break; } catch { await new Promise((okp) => setTimeout(okp, 100)); } }
  const token = readFileSync(join(d, "data/instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const appel = (chemin, entete, corps) => fetch(adresse + chemin, { method: corps === undefined ? "GET" : "POST", headers: entete, body: corps === undefined ? undefined : JSON.stringify(corps) });
  const json = async (r) => ({ statut: r.status, corps: await r.json().catch(() => ({})) });

  const a = await (await appel("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  const A = { ...h, "X-Helix-Session": a.session.token };
  const cree = await (await appel("/helix/auth/create", A, { fullName: "Bruno", email: "bruno@example.test", password: "Provisoire2Passe!11" })).json();
  const cb = await (await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: cree.account.id, password: "Provisoire2Passe!11", nouveau: "Bruno2PasseSolide!57" })).json();
  const B = { ...h, "X-Helix-Session": cb.session.token };

  assert.equal((await appel("/helix/modeles-metier/demarrage", h)).status, 401);
  assert.equal((await appel("/helix/modeles-metier/demarrage", h, { metier: "artisan" })).status, 401);
  ok("401 sans séance (jeton d'instance seul), lecture comme choix");

  let r = await json(await appel("/helix/modeles-metier/demarrage", B));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.metier, null, "au départ : rien de choisi, l'accueil posera la question");
  const proposes = Object.fromEntries(r.corps.metiers.map((x) => [x.cle, x.outils]));
  assert.deepEqual(Object.keys(proposes), ["architecte", "medecin", "avocat", "expert-comptable", "immobilier", "artisan", "autre"]);
  for (const [metier, ids] of Object.entries(proposes)) {
    assert.ok(ids.length >= 1 && ids.every((id) => catalogue[id]), `${metier} : des outils du catalogue`);
    const pro = ids.filter((id) => catalogue[id].profession);
    if (metier === "autre") assert.equal(pro.length, 0, "autre : seulement des outils généraux");
    else {
      assert.deepEqual([...pro].sort(), Object.values(catalogue).filter((m) => m.profession === metier).map((m) => m.id).sort(), `${metier} : tous les outils de la profession`);
      assert.ok(pro.every((id) => catalogue[id].profession === metier), `${metier} : aucun outil d'une autre profession`);
      assert.ok(ids.slice(0, pro.length).every((id) => catalogue[id].profession === metier), `${metier} : la profession d'abord`);
    }
  }
  assert.ok(proposes.medecin.every((id) => catalogue[id].connecteurs.length === 0), "médecins : aucun outil proposé ne suggère de connecteur");
  ok(`propositions : ${Object.entries(proposes).map(([k, v]) => `${k} ${v.length}`).join(", ")} ; la profession d'abord, puis des généraux ; aucun connecteur suggéré aux médecins`);

  // Choisir : retenu, rien d'installé.
  r = await json(await appel("/helix/modeles-metier/demarrage", B, { metier: "artisan" }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.metier, "artisan");
  assert.deepEqual(r.corps.outils, proposes.artisan);
  assert.equal((await json(await appel("/helix/modeles-metier/demarrage", B))).corps.metier, "artisan", "retenu");
  assert.equal((await json(await appel("/helix/modeles-metier/demarrage", A))).corps.metier, null, "le choix de Bruno n'est pas celui d'Alice");
  const lireDonnees = async (entete, collection) => (await (await appel(`/helix/data/${collection}`, entete)).json()).value ?? [];
  const liste = (await json(await appel("/helix/modeles-metier?langue=fr", B))).corps.modeles;
  assert.ok(liste.every((m) => m.installe.moi === null && m.installe.instance === null), "aucun outil installé");
  assert.equal((await lireDonnees(B, "agents")).filter((x) => x.modeleMetier).length, 0, "aucun agent posé");
  assert.equal((await lireDonnees(B, "competences")).filter((x) => x.modeleMetier).length, 0, "aucune compétence posée");
  assert.equal((await json(await appel("/helix/consignes", B))).corps.consignes.length, 0, "aucune consigne posée");
  ok("choisir « artisan » : retenu pour Bruno seul, et rien d'installé (ni agent, ni compétence, ni consigne, aucun outil marqué installé)");

  // Installer reste l'appel ordinaire, un outil à la fois, au clic.
  const premier = proposes.artisan[0];
  r = await json(await appel("/helix/modeles-metier/installer", B, { id: premier, portee: "moi", langue: "fr" }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const apres = (await json(await appel("/helix/modeles-metier?langue=fr", B))).corps.modeles;
  assert.deepEqual(apres.filter((m) => m.installe.moi).map((m) => m.id), [premier], "seul l'outil coché et validé est installé");
  ok(`installer depuis la proposition : seul « ${premier} » est posé, par l'installation ordinaire`);

  // Passer, reposer la question, refuser l'inconnu.
  r = await json(await appel("/helix/modeles-metier/demarrage", A, { metier: "passe" }));
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps.outils, []);
  assert.equal((await json(await appel("/helix/modeles-metier/demarrage", A))).corps.metier, "passe", "« passer » est retenu : l'accueil ne repose pas la question");
  r = await json(await appel("/helix/modeles-metier/demarrage", A, { metier: null }));
  assert.equal(r.statut, 200);
  assert.equal((await json(await appel("/helix/modeles-metier/demarrage", A))).corps.metier, null, "null repose la question");
  for (const mauvais of ["astronaute", "", 3, ["artisan"], "__proto__"]) {
    r = await json(await appel("/helix/modeles-metier/demarrage", A, { metier: mauvais }));
    assert.equal(r.statut, 400, `refusé : ${JSON.stringify(mauvais)}`);
  }
  assert.equal((await appel("/helix/modeles-metier/demarrage", A, "x".repeat(5000))).status, 400, "corps de plus de 4 Ko refusé");
  ok("« passer » retenu, null repose la question, métier inconnu ou mal formé refusé (400), corps borné");

  // Export et journal.
  const exp = await json(await appel("/helix/export", B));
  assert.equal(exp.statut, 200);
  assert.equal(exp.corps.metier, "artisan", "le métier est dans l'export de Bruno");
  assert.ok(Array.isArray(exp.corps.documentsTypes));
  const dossierAudit = join(d, "data", "audit");
  const lignes = existsSync(dossierAudit) ? readdirSync(dossierAudit).map((f) => readFileSync(join(dossierAudit, f), "utf8")).join("").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  const choix = lignes.filter((l) => l.action === "modele_metier.metier");
  assert.ok(choix.length >= 3);
  assert.ok(choix.every((l) => Object.keys(l.detail).join() === "metier"), "journal : la clé du métier seulement");
  ok("export : le métier et les documents types de la personne ; journal : la clé du métier, rien d'autre");
} catch (e) {
  console.error(journal.slice(-3000));
  throw e;
} finally {
  if (p) try { process.kill(-p.pid, "SIGTERM"); } catch {}
  rmSync(d, { recursive: true, force: true });
}
console.log(`\n${n} essai(s) réussi(s).`);
