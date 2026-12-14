/**
 * Bibliothèque de consignes (14/12/2026), sans modèle ni application :
 *  - les variables `{{…}}` : relevées, sélectionnées une à une, recherche
 *    insensible aux accents (src/lib/consignes.ts) ;
 *  - face à une instance jetable (gateway/src/consignes.ts) : 401 sans
 *    séance ; une consigne privée invisible pour un autre compte, et
 *    introuvable (404) pour qui voudrait la modifier ; partagée à
 *    l'organisation ou à un groupe, lue par ceux qui la voient et seulement
 *    eux ; modification et suppression refusées à qui n'en est pas l'autrice
 *    (403) ; l'administrateur corrige une consigne partagée mais pas son
 *    partage, et ne voit pas les privées ; bornes de titre, de texte, de corps
 *    et de nombre par compte ; texte chiffré sur le disque ; journal sans
 *    texte ; export des consignes de la personne.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-consignes-"));
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
let p;
let journal = "";
try {
  /* ---- Variables et recherche (écran) ------------------------------------ */
  writeFileSync(join(d, "globaux.mjs"), `
const magasin = new Map();
globalThis.localStorage = { getItem: (k) => (magasin.has(k) ? magasin.get(k) : null), setItem: (k, v) => void magasin.set(k, String(v)), removeItem: (k) => void magasin.delete(k), key: () => null, get length() { return 0; }, clear() {} };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.dispatchEvent = () => true;
globalThis.location = { protocol: "http:", search: "", href: "http://127.0.0.1/", hostname: "127.0.0.1" };
Object.defineProperty(globalThis, "navigator", { value: { language: "fr" }, configurable: true, writable: true });
`);
  await build({
    stdin: { contents: `import ${JSON.stringify(join(d, "globaux.mjs"))}; export * from "@/lib/consignes";`, resolveDir: root, loader: "ts" },
    outfile: join(d, "consignes.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    alias: { "@": join(root, "src") },
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty" },
    logLevel: "error",
  });
  const C = await import(join(d, "consignes.mjs"));
  const gabarit = "Résume {{document}} pour {{ public }} en {{nombre}} points. Rappel : {{document}}. Pas {une} variable, ni {{}} ni {{<script>}}.";
  assert.deepEqual(C.nomsDesVariables(gabarit), ["document", "public", "nombre"]);
  const places = C.variablesDe(gabarit);
  assert.equal(places.length, 4);
  assert.equal(gabarit.slice(places[1].debut, places[1].fin), "{{ public }}");
  // Tab : la suivante à partir du curseur, puis on repart du début ; plus rien quand tout est rempli.
  assert.equal(C.variableSuivante(gabarit, 0).nom, "document");
  assert.equal(C.variableSuivante(gabarit, places[0].fin).nom, "public");
  assert.equal(C.variableSuivante(gabarit, gabarit.length).debut, places[0].debut);
  assert.equal(C.variableSuivante("Tout est rempli.", 0), null);
  assert.deepEqual(C.nomsDesVariables("Traduis en {{langue cible}} : {{texte-à-traduire}}"), ["langue cible", "texte-à-traduire"]);
  const liste = [
    { id: "1", titre: "Résumer un document", texte: "..." },
    { id: "2", titre: "Traduire", texte: "Traduis ce résumé" },
    { id: "3", titre: "Mail", texte: "Réponds" },
  ];
  assert.deepEqual(C.filtrerConsignes(liste, "resume").map((c) => c.id), ["1", "2"], "titre d'abord, puis texte, sans accents");
  assert.deepEqual(C.filtrerConsignes(liste, "").map((c) => c.id), ["1", "2", "3"]);
  // Les exemples tiennent dans les bornes et portent des variables.
  for (const x of C.exemplesDeConsignes()) {
    assert.ok(x.titre.length <= C.BORNES.titre && x.texte.length <= C.BORNES.texte && /^[a-z0-9-]{1,40}$/.test(x.cle), x.cle);
    assert.ok(C.nomsDesVariables(x.texte).length > 0, x.cle);
  }
  ok("variables {{…}} relevées et sélectionnées une à une, recherche sans accents, exemples dans les bornes");

  /* ---- L'écran se monte : menu « / » du Chat et page des Réglages ------- */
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
        const { Composer } = require("@/components/chat/Composer");
        const { ConsignesSettings } = require("@/components/settings/ConsignesReglages");
        const dans = (e) => renderToStaticMarkup(createElement(MemoryRouter, null, e));
        exports.composeur = (valeur, props = {}) => dans(createElement(Composer, { placeholder: "Message", value: valeur, onChange() {}, ...props }));
        exports.reglages = () => dans(createElement(ConsignesSettings));`,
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
  const R = createRequire(import.meta.url)(join(d, "rendu.cjs"));
  let html = R.composeur("/res");
  assert.match(html, /role="listbox"/);
  assert.match(html, /Gérer les consignes/);
  assert.match(html, /Chargement des consignes/);
  assert.doesNotMatch(R.composeur("Bonjour /res"), /role="listbox"/, "« / » ailleurs qu'au début n'ouvre rien");
  assert.doesNotMatch(R.composeur("/res", { consignes: false, commandesCompetences: false }), /role="listbox"/, "réponse d'un entretien : pas de menu");
  html = R.reglages();
  for (const x of C.exemplesDeConsignes()) assert.ok(html.includes(x.titre), x.titre);
  assert.match(html, /Créer une consigne/);
  ok("l'écran se monte : menu « / » (consignes, « Gérer les consignes »), page Consignes et ses exemples");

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
  const appel = (chemin, entete, corps, methode) => fetch(adresse + chemin, { method: methode ?? (corps === undefined ? "GET" : "POST"), headers: entete, body: corps === undefined ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps) });
  const json = async (r) => ({ statut: r.status, corps: await r.json().catch(() => ({})) });

  // Alice : le premier compte, donc l'administratrice. Bruno et Chloé : inscrits par elle, puis leur propre mot de passe.
  const a = await (await appel("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const A = { ...h, "X-Helix-Session": a.session.token };
  const inscrire = async (nom, email) => {
    const cree = await (await appel("/helix/auth/create", A, { fullName: nom, email, password: "Provisoire2Passe!11" })).json();
    assert.ok(cree.account?.id, JSON.stringify(cree));
    const c = await (await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: cree.account.id, password: "Provisoire2Passe!11", nouveau: `${nom}2PasseSolide!57` })).json();
    assert.ok(c.session?.token, JSON.stringify(c));
    return { id: cree.account.id, entete: { ...h, "X-Helix-Session": c.session.token } };
  };
  const bruno = await inscrire("Bruno", "bruno@example.test");
  const chloe = await inscrire("Chloe", "chloe@example.test");
  const B = bruno.entete;
  const Cl = chloe.entete;

  /* ---- 401 sans séance ---------------------------------------------------- */
  for (const [m, chemin] of [["GET", "/helix/consignes"], ["POST", "/helix/consignes"], ["POST", "/helix/consignes/csg_x"], ["POST", "/helix/consignes/csg_x/supprimer"]]) {
    const r = await appel(chemin, h, m === "POST" ? {} : undefined, m);
    assert.equal(r.status, 401, `${m} ${chemin} avec le seul jeton d'instance`);
    const sans = await fetch(adresse + chemin, { method: m, headers: { "Content-Type": "application/json" }, body: m === "POST" ? "{}" : undefined });
    assert.equal(sans.status, 401, `${m} ${chemin} sans rien`);
  }
  ok("401 sans séance (jeton d'instance seul, ou rien), lecture comme écriture");

  /* ---- Privée : invisible et intouchable pour les autres ------------------ */
  const SECRET = "Dossier PAMPLEMOUSSE-7791 : négocier à {{montant}} au plus.";
  let r = await json(await appel("/helix/consignes", A, { titre: "Négociation privée", texte: SECRET, visibilite: "prive" }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const privee = r.corps.consigne;
  assert.equal(privee.estAuteur, true);
  assert.equal(privee.modifiable, true);
  assert.match(privee.id, /^csg_/);
  r = await json(await appel("/helix/consignes", B));
  assert.equal(r.statut, 200);
  assert.ok(!JSON.stringify(r.corps).includes("PAMPLEMOUSSE"), "la consigne privée d'Alice n'apparaît pas chez Bruno");
  r = await json(await appel(`/helix/consignes/${privee.id}`, B, { titre: "Piratée", texte: "x" }));
  assert.equal(r.statut, 404, "modifier une consigne qu'on ne voit pas : introuvable, son existence ne se devine pas");
  r = await json(await appel(`/helix/consignes/${privee.id}/supprimer`, B, {}));
  assert.equal(r.statut, 404);
  r = await json(await appel("/helix/consignes", A));
  assert.equal(r.corps.consignes.find((c) => c.id === privee.id)?.texte, SECRET, "intacte après les essais de Bruno");
  ok("consigne privée : absente de la liste d'un autre compte, 404 à la modification et à la suppression");

  /* ---- Partagée à l'organisation : lue par tous, modifiée par l'autrice --- */
  r = await json(await appel("/helix/consignes", B, { titre: "Ton de la maison", texte: "Réponds sur un ton {{ton}}, sans jargon.", visibilite: "organisation" }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const deBruno = r.corps.consigne;
  r = await json(await appel("/helix/consignes", Cl));
  const vueChloe = r.corps.consignes.find((c) => c.id === deBruno.id);
  assert.ok(vueChloe, "Chloé voit la consigne partagée à l'organisation");
  assert.equal(vueChloe.estAuteur, false);
  assert.equal(vueChloe.modifiable, false);
  r = await json(await appel(`/helix/consignes/${deBruno.id}`, Cl, { texte: "Réponds n'importe comment." }));
  assert.equal(r.statut, 403, "Chloé ne modifie pas la consigne de Bruno");
  r = await json(await appel(`/helix/consignes/${deBruno.id}/supprimer`, Cl, {}));
  assert.equal(r.statut, 403, "Chloé ne la supprime pas");
  r = await json(await appel(`/helix/consignes/${deBruno.id}`, B, { titre: "Ton de la maison (v2)" }));
  assert.equal(r.statut, 200, "Bruno modifie la sienne");
  assert.equal(r.corps.consigne.texte, "Réponds sur un ton {{ton}}, sans jargon.", "le texte non envoyé reste");
  ok("partagée à l'organisation : lue par une collègue, 403 pour elle à la modification et à la suppression, l'autrice modifie");

  /* ---- L'administratrice : corrige une consigne partagée, pas son partage -- */
  r = await json(await appel("/helix/consignes", A));
  assert.equal(r.corps.consignes.find((c) => c.id === deBruno.id)?.modifiable, true, "Alice (administratrice) peut corriger une consigne partagée");
  r = await json(await appel(`/helix/consignes/${deBruno.id}`, A, { texte: "Réponds sur un ton {{ton}}, sans jargon ni promesse." }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  r = await json(await appel(`/helix/consignes/${deBruno.id}`, A, { visibilite: "prive" }));
  assert.equal(r.statut, 403, "le partage reste le choix de l'autrice");
  r = await json(await appel("/helix/consignes", B, { titre: "Brouillon de Bruno", texte: "Note privée KUMQUAT-3141.", visibilite: "prive" }));
  const priveeBruno = r.corps.consigne;
  r = await json(await appel("/helix/consignes", A));
  assert.ok(!JSON.stringify(r.corps).includes("KUMQUAT"), "l'administratrice ne voit pas les consignes privées");
  r = await json(await appel(`/helix/consignes/${priveeBruno.id}/supprimer`, A, {}));
  assert.equal(r.statut, 404, "ni ne les supprime");
  ok("administratrice : corrige le texte d'une consigne partagée, 403 sur son partage, ne voit ni ne supprime une privée");

  /* ---- Partagée à un groupe : ses membres seulement ----------------------- */
  const groupe = (await (await appel("/helix/groupes", A, { nom: "Compta-Essai", membres: [bruno.id] })).json()).groupe;
  assert.ok(groupe?.id);
  r = await json(await appel("/helix/consignes", A, { titre: "Relance facture", texte: "Relance la facture {{numero}} avec courtoisie. Code GOYAVE-2718.", visibilite: "groupes", groupes: [groupe.id] }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const deGroupe = r.corps.consigne;
  assert.deepEqual(deGroupe.groupes, [groupe.id]);
  assert.ok((await json(await appel("/helix/consignes", B))).corps.consignes.some((c) => c.id === deGroupe.id), "Bruno, membre, la voit");
  assert.ok(!JSON.stringify((await json(await appel("/helix/consignes", Cl))).corps).includes("GOYAVE"), "Chloé, hors du groupe, ne la voit pas");
  r = await json(await appel(`/helix/consignes/${deGroupe.id}`, Cl, { texte: "x" }));
  assert.equal(r.statut, 404);
  // Partager à un groupe dont on n'est pas membre : refusé.
  r = await json(await appel("/helix/consignes", Cl, { titre: "Intruse", texte: "x", visibilite: "groupes", groupes: [groupe.id] }));
  assert.equal(r.statut, 400, "pas de partage vers un groupe dont on n'est pas membre");
  ok("partagée à un groupe : ses membres la voient, les autres ni ne la voient ni ne la touchent ; pas de partage vers un groupe étranger");

  /* ---- Bornes -------------------------------------------------------------- */
  r = await json(await appel("/helix/consignes", B, { titre: "Longue", texte: "x".repeat(8001) }));
  assert.equal(r.statut, 413, "texte de 8 001 caractères");
  r = await json(await appel("/helix/consignes", B, { titre: "y".repeat(81), texte: "x" }));
  assert.equal(r.statut, 413, "titre de 81 caractères");
  r = await json(await appel("/helix/consignes", B, { titre: "Pile", texte: "z".repeat(8000) }));
  assert.equal(r.statut, 200, "8 000 caractères passent");
  r = await json(await appel("/helix/consignes", B, JSON.stringify({ titre: "Énorme", texte: "x".repeat(70 * 1024) })));
  assert.equal(r.statut, 413, "corps de plus de 64 Ko refusé comme tel");
  r = await json(await appel("/helix/consignes", B, "pas du JSON"));
  assert.equal(r.statut, 400);
  r = await json(await appel("/helix/consignes", B, { titre: "  ", texte: "x" }));
  assert.equal(r.statut, 400, "titre vide");
  r = await json(await appel(`/helix/consignes/${deBruno.id}`, B, { texte: "x".repeat(8001) }));
  assert.equal(r.statut, 413, "la borne vaut aussi à la modification");
  // Contrôles retirés du titre, retours à la ligne gardés dans le texte.
  r = await json(await appel("/helix/consignes", B, { titre: "Deux\nlignes\u0007", texte: "Ligne 1\r\nLigne 2\u0000" }));
  assert.equal(r.corps.consigne.titre, "Deux lignes");
  assert.equal(r.corps.consigne.texte, "Ligne 1\nLigne 2");
  // 200 par compte : Chloé en a zéro, en crée 200, la 201e est refusée.
  for (let i = 0; i < 200; i++) {
    const x = await appel("/helix/consignes", Cl, { titre: `N${i}`, texte: "t" });
    assert.equal(x.status, 200, `consigne ${i}`);
  }
  r = await json(await appel("/helix/consignes", Cl, { titre: "Une de trop", texte: "t" }));
  assert.equal(r.statut, 409, "201e consigne d'un compte");
  // Une copie (dupliquer) de la consigne d'un autre est à soi.
  r = await json(await appel("/helix/consignes", B, { titre: "Relance facture (copie)", texte: deGroupe.texte, visibilite: "prive" }));
  assert.equal(r.corps.consigne.ownerId, bruno.id);
  ok("bornes : titre 80, texte 8 000 (création et modification), corps 64 Ko, 200 par compte ; caractères de contrôle retirés");

  /* ---- Disque, journal, export, effacement -------------------------------- */
  const brut = readFileSync(join(d, "data", "consignes.json"), "utf8");
  assert.ok(!brut.includes("PAMPLEMOUSSE") && !brut.includes("Négociation"), "le texte et le titre ne sont pas en clair sur le disque");
  const audit = (await json(await appel("/helix/audit?limite=1000", A))).corps;
  const actions = (audit.entrees ?? []).map((e) => e.action);
  assert.ok(actions.includes("consigne.creee") && actions.includes("consigne.modifiee"), actions.slice(-10).join(","));
  const parAdmin = audit.entrees.find((e) => e.action === "consigne.modifiee" && e.qui === a.account.id);
  assert.ok(parAdmin?.detail?.parAdministrateur === true && parAdmin.detail.autrice === bruno.id, JSON.stringify(parAdmin));
  assert.ok(!JSON.stringify(audit).includes("PAMPLEMOUSSE") && !JSON.stringify(audit).includes("Négociation"), "le journal ne garde ni titre ni texte");
  const fichiersAudit = readdirSync(join(d, "data")).filter((f) => /audit|journal/i.test(f));
  for (const f of fichiersAudit) {
    try { assert.ok(!readFileSync(join(d, "data", f), "utf8").includes("PAMPLEMOUSSE"), f); } catch (e) { if (e.code !== "EISDIR") throw e; }
  }
  const exporte = (await json(await appel("/helix/export", A))).corps;
  assert.ok(Array.isArray(exporte.consignes) && exporte.consignes.some((c) => c.texte === SECRET), "l'export d'Alice contient ses consignes");
  assert.ok(!exporte.consignes.some((c) => c.ownerId !== a.account.id), "et seulement les siennes");
  ok("disque chiffré, journal sans texte (correction par l'administratrice marquée), export de ses consignes");

  console.log(`\n${n} essais des consignes : réussis.`);
} catch (e) {
  if (journal) console.error(journal.slice(-2000));
  throw e;
} finally {
  if (p) { const fin = new Promise((okp) => p.once("exit", okp)); try { process.kill(-p.pid, "SIGTERM"); } catch {} await Promise.race([fin, new Promise((okp) => setTimeout(okp, 4000))]); }
  rmSync(d, { recursive: true, force: true });
}
