/**
 * Document ouvert à côté du Chat (10/12/2026), sans modèle ni application :
 *  - une réponse ouverte à côté : son bloc de code quand il en fait
 *    l'essentiel, sinon le texte entier ;
 *  - la révision rendue par le modèle : repères présents, absents, réponse
 *    coupée, document vide, enveloppe de code retirée, passage remis à sa
 *    place (ou refusé s'il a bougé) ;
 *  - les bornes : 1 Mo par version, 50 versions, 4 Mo en tout, document
 *    abîmé lu sans rien casser ;
 *  - aller-retour par l'écriture d'un seul Chat (`PUT /helix/data/sessions/<id>`)
 *    face à une instance jetable : le document et ses versions reviennent tels
 *    quels, `<script>` compris ;
 *  - le panneau rend ce `<script>` en texte, jamais en balise.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-document-cote-"));
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
let p;
let journal = "";
try {
  await build({ entryPoints: [join(root, "src/lib/documentCote.ts")], outfile: join(d, "doc.mjs"), bundle: true, platform: "neutral", format: "esm", logLevel: "error" });
  const D = await import(join(d, "doc.mjs"));

  /* ---- Ouvrir une réponse à côté ----------------------------------------- */
  const reponseCode = "Voici le script :\n\n```python\nimport os\n\nfor f in os.listdir('.'):\n    print(f)\n```\n\nIl liste le dossier.";
  let v = D.versionDepuisReponse(reponseCode);
  assert.equal(v.genre, "code");
  assert.equal(v.langage, "python");
  assert.equal(v.texte, "import os\n\nfor f in os.listdir('.'):\n    print(f)");
  // Deux blocs, ou un petit bloc dans un long texte : la réponse entière, en Markdown.
  v = D.versionDepuisReponse("```js\na()\n```\n\n```js\nb()\n```");
  assert.equal(v.genre, "texte");
  v = D.versionDepuisReponse(`# Lettre\n\n${"Un long paragraphe. ".repeat(30)}\n\n\`\`\`\nx\n\`\`\``);
  assert.equal(v.genre, "texte");
  assert.match(v.texte, /^# Lettre/);
  // Un bloc ouvert et jamais refermé ne compte pas.
  assert.equal(D.versionDepuisReponse("```python\nprint(1)").genre, "texte");
  ok("réponse ouverte à côté : code principal, sinon texte entier");

  /* ---- Lire la révision du modèle ---------------------------------------- */
  const R = D.REPERES.document;
  let l = D.lireRevision(`J'ai raccourci l'introduction.\n\n${R.debut}\n# Titre\n\nNouveau texte.\n${R.fin}\n\nDites-moi si cela convient.`);
  assert.equal(l.ok, true);
  assert.equal(l.texte, "# Titre\n\nNouveau texte.");
  assert.equal(l.avant, "J'ai raccourci l'introduction.");
  assert.equal(l.apres, "Dites-moi si cela convient.");
  // Accent, signes « = » en nombre variable, repères collés au texte, réflexion retirée.
  l = D.lireRevision("<think>je réfléchis =====DEBUT DU DOCUMENT===== brouillon</think>== DÉBUT DU DOCUMENT ==Texte final==== FIN DU DOCUMENT ====");
  assert.equal(l.ok, true);
  assert.equal(l.texte, "Texte final");
  // Aucun repère : réponse ordinaire.
  assert.deepEqual(D.lireRevision("Le document parle de trois sujets."), { ok: false, raison: "absent" });
  // Réponse coupée : le début sans la fin.
  assert.deepEqual(D.lireRevision(`Voici :\n${R.debut}\n# Titre\n\nLe texte s'arrête au mil`), { ok: false, raison: "tronque" });
  // La fin seule (début oublié) : on ne devine pas.
  assert.deepEqual(D.lireRevision(`# Titre\n${R.fin}`), { ok: false, raison: "tronque" });
  // Rien entre les repères.
  assert.deepEqual(D.lireRevision(`${R.debut}\n   \n${R.fin}`), { ok: false, raison: "vide" });
  // Une clôture de code qui enveloppe tout est retirée, sauf si le document lui-même commence ainsi.
  l = D.lireRevision(`${R.debut}\n\`\`\`python\nprint(2)\n\`\`\`\n${R.fin}`);
  assert.equal(l.texte, "print(2)");
  l = D.lireRevision(`${R.debut}\n\`\`\`python\nprint(2)\n\`\`\`\n${R.fin}`, "document", true);
  assert.equal(l.texte, "```python\nprint(2)\n```");
  // Plusieurs blocs dans un document : rien n'est retiré.
  l = D.lireRevision(`${R.debut}\n\`\`\`\na\n\`\`\`\n\ntexte\n\n\`\`\`\nb\n\`\`\`\n${R.fin}`);
  assert.equal(l.texte, "```\na\n```\n\ntexte\n\n```\nb\n```");
  // Trop long : refusé.
  assert.deepEqual(D.lireRevision(`${R.debut}\n${"x".repeat(D.TAILLE_MAX + 1)}\n${R.fin}`), { ok: false, raison: "trop-long" });
  ok("révision : repères présents, absents, coupés, vides, enveloppe, taille");

  /* ---- Consigne et passage ----------------------------------------------- */
  const base = { texte: "Premier paragraphe.\n\nDeuxième paragraphe, trop long et confus.\n\nTroisième.", genre: "texte", origine: "reponse", le: "" };
  const consigne = D.consigneRevision(base, "Note", "rends-le plus clair");
  assert.ok(consigne.includes(`${R.debut}\n${base.texte}\n${R.fin}`));
  assert.ok(consigne.includes("Demande de la personne : rends-le plus clair"));
  const debut = base.texte.indexOf("Deuxième");
  const passage = { debut, fin: debut + "Deuxième paragraphe, trop long et confus.".length, texte: "Deuxième paragraphe, trop long et confus." };
  const consigneP = D.consigneRevision(base, "Note", "simplifie", passage);
  assert.ok(consigneP.includes(`${D.REPERES.passage.debut}\n${passage.texte}\n${D.REPERES.passage.fin}`));
  assert.ok(consigneP.includes("Premier paragraphe."));
  l = D.lireRevision(`Simplifié.\n${D.REPERES.passage.debut}\nDeuxième paragraphe, clair.\n${D.REPERES.passage.fin}`, "passage");
  assert.equal(l.ok, true);
  assert.equal(D.remplacerPassage(base.texte, passage, l.texte), "Premier paragraphe.\n\nDeuxième paragraphe, clair.\n\nTroisième.");
  // Le passage a bougé (texte ajouté avant) : retrouvé, puisqu'il n'y est qu'une fois.
  assert.equal(D.remplacerPassage("Ajout.\n" + base.texte, passage, "X"), "Ajout.\nPremier paragraphe.\n\nX\n\nTroisième.");
  // Disparu, ou présent deux fois : rien ne change.
  assert.equal(D.remplacerPassage("Autre chose.", passage, "X"), null);
  assert.equal(D.remplacerPassage(`${passage.texte} ${passage.texte}`, passage, "X"), null);
  // Les repères du document ne valent pas pour un passage.
  assert.equal(D.lireRevision(`${R.debut}\nx\n${R.fin}`, "passage").ok, false);
  ok("consigne de révision, passage remis à sa place ou refusé");

  /* ---- Versions et bornes ------------------------------------------------ */
  let doc = D.ajouterVersion(null, { texte: "v1", genre: "texte", origine: "reponse" });
  assert.equal(doc.versions.length, 1);
  assert.equal(doc.ouvert, true);
  assert.equal(D.ajouterVersion(doc, { texte: "v1", genre: "texte", origine: "main" }), doc, "un texte identique ne fait pas de version");
  doc = D.ajouterVersion(doc, { texte: "v2", genre: "texte", origine: "main" });
  doc = D.ajouterVersion(doc, { texte: "v3", genre: "texte", origine: "ia" });
  doc = D.allerA(doc, 0);
  assert.equal(D.versionCourante(doc).texte, "v1");
  // Une nouvelle version après un retour en arrière va au bout : rien ne se perd.
  doc = D.ajouterVersion(doc, { texte: "v4", genre: "texte", origine: "main" });
  assert.deepEqual(doc.versions.map((x) => x.texte), ["v1", "v2", "v3", "v4"]);
  assert.equal(doc.courante, 3);
  assert.equal(D.allerA(doc, 99).courante, 3);
  assert.equal(D.allerA(doc, -4).courante, 0);
  for (let i = 5; i <= 60; i++) doc = D.ajouterVersion(doc, { texte: `v${i}`, genre: "texte", origine: "main" });
  assert.equal(doc.versions.length, D.VERSIONS_MAX);
  assert.equal(doc.versions[0].texte, "v11");
  assert.equal(D.versionCourante(doc).texte, "v60");
  assert.equal(D.ajouterVersion(doc, { texte: "x".repeat(D.TAILLE_MAX + 1), genre: "texte", origine: "main" }), "trop-long");
  // Le poids total : cinq versions de 1 Mo n'en gardent que quatre.
  let lourd = null;
  for (let i = 0; i < 5; i++) lourd = D.ajouterVersion(lourd, { texte: String(i).repeat(D.TAILLE_MAX), genre: "texte", origine: "main" });
  assert.equal(lourd.versions.length, 4);
  assert.ok(D.poidsTotal(lourd) <= D.TOTAL_MAX);
  assert.equal(D.versionCourante(lourd).texte[0], "4");
  ok("versions : identique ignorée, rien de perdu après un retour, 50 au plus, 1 Mo, 4 Mo en tout");

  /* ---- Lecture d'un document gardé --------------------------------------- */
  assert.equal(D.lireDocument(undefined), null);
  assert.equal(D.lireDocument("n'importe quoi"), "illisible");
  assert.equal(D.lireDocument({ versions: "x" }), "illisible");
  assert.equal(D.lireDocument({ versions: [{ texte: 3 }] }), "illisible");
  const abime = D.lireDocument({
    versions: [{ texte: "bon", genre: "texte", origine: "main", le: "2026-12-10" }, { texte: "sans genre" }, { texte: "code", genre: "code", langage: "py<script>", origine: "??" }],
    courante: 7,
    ouvert: "oui",
  });
  assert.equal(abime.versions.length, 2);
  assert.equal(abime.courante, 1);
  assert.equal(abime.ouvert, false);
  assert.equal(abime.versions[1].langage, undefined, "un langage douteux est écarté");
  assert.equal(abime.versions[1].origine, "main");
  const cent = D.lireDocument({ versions: Array.from({ length: 100 }, (_, i) => ({ texte: `v${i}`, genre: "texte", origine: "main", le: "" })), courante: 10 });
  assert.equal(cent.versions.length, D.VERSIONS_MAX);
  assert.equal(cent.courante, 0, "la version affichée était parmi les plus anciennes : la plus ancienne gardée la remplace");
  // Export du code : dans un bloc assez long pour contenir les clôtures du code lui-même.
  assert.equal(D.texteAExporter({ texte: "a = 1", genre: "code", langage: "python" }), "```python\na = 1\n```");
  assert.equal(D.texteAExporter({ texte: "s = '```'", genre: "code" }), "````\ns = '```'\n````");
  ok("lecture : absent, illisible, versions abîmées écartées, bornes à la lecture, export du code");

  /* ---- Aller-retour par l'écriture d'un seul Chat ----------------------- */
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
  const a = await (await fetch(adresse + "/helix/auth/create", { method: "POST", headers: h, body: JSON.stringify({ fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" }) })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const A = { ...h, "X-Helix-Session": a.session.token };

  const piege = "<script>alert('document')</script>\n<img src=x onerror=alert(1)>";
  let garde = D.ajouterVersion(null, { texte: `# Note\n\n${piege}`, genre: "texte", origine: "reponse" });
  garde = D.ajouterVersion(garde, { texte: `print("${piege}")`, genre: "code", langage: "python", origine: "ia" });
  garde = D.allerA(garde, 0);
  const chat = { id: "doc1", title: "doc1", ownerId: a.account.id, visibility: "prive", sharedGroupIds: [], sharedWith: [], origin: "local", messages: [{ id: "m1", role: "assistant", content: "Réponse." }], document: garde, createdAt: "2026-12-10T10:00:00.000Z", updatedAt: "2026-12-10T10:00:00.000Z" };
  const ecrit = await fetch(adresse + "/helix/data/sessions/doc1", { method: "PUT", headers: A, body: JSON.stringify({ value: chat }) });
  assert.equal(ecrit.status, 200, await ecrit.clone().text());
  const relu = (await (await fetch(adresse + "/helix/data/sessions", { headers: A })).json()).value.find((c) => c.id === "doc1");
  assert.deepEqual(relu.document, JSON.parse(JSON.stringify(garde)), "le document revient tel quel");
  assert.deepEqual(D.lireDocument(relu.document), garde);
  // Une écriture du Chat sans changer le document (nouveau message) le garde.
  const suite = { ...relu, messages: [...relu.messages, { id: "m2", role: "user", content: "Merci" }] };
  assert.equal((await fetch(adresse + "/helix/data/sessions/doc1", { method: "PUT", headers: A, body: JSON.stringify({ value: suite }) })).status, 200);
  const relu2 = (await (await fetch(adresse + "/helix/data/sessions", { headers: A })).json()).value.find((c) => c.id === "doc1");
  assert.equal(relu2.messages.length, 2);
  assert.deepEqual(relu2.document, relu.document);
  ok("aller-retour par PUT /helix/data/sessions/<id> : document et versions intacts");

  /* ---- Le panneau rend le document en texte ----------------------------- */
  writeFileSync(join(d, "globaux.cjs"), `
const magasin = new Map();
globalThis.localStorage = { getItem: (k) => (magasin.has(k) ? magasin.get(k) : null), setItem: (k, v) => void magasin.set(k, String(v)), removeItem: (k) => void magasin.delete(k), key: () => null, get length() { return 0; }, clear() {} };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.dispatchEvent = () => true;
globalThis.location = { protocol: "http:", search: "", href: "http://127.0.0.1/", hostname: "127.0.0.1" };
// Node 21 et plus a son propre navigator, dans la langue du système : l'essai lit l'écran en français, partout.
Object.defineProperty(globalThis, "navigator", { value: { language: "fr" }, configurable: true, writable: true });
// Le menu des versions (Select) se place avec useLayoutEffect, sans effet au rendu côté serveur : l'avertissement de React n'apprend rien ici.
const erreur = console.error;
console.error = (...a) => { if (!String(a[0]).includes("useLayoutEffect does nothing on the server")) erreur(...a); };
`);
  await build({
    stdin: {
      contents: `require(${JSON.stringify(join(d, "globaux.cjs"))});
        const { renderToStaticMarkup } = require("react-dom/server");
        const { createElement } = require("react");
        const { PanneauDocument } = require("@/components/chat/PanneauDocument");
        exports.rendu = (doc, controle) => renderToStaticMarkup(createElement(PanneauDocument, { doc: controle, visibleEtroit: true, onRevenirAuChat() {} }));`,
      resolveDir: root,
      loader: "tsx",
    },
    outfile: join(d, "panneau.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    alias: { "@": join(root, "src") },
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty" },
    logLevel: "error",
  });
  const { rendu } = createRequire(import.meta.url)(join(d, "panneau.cjs"));
  const controle = (document) => {
    const version = D.versionCourante(document);
    return { document, ouvert: true, texte: version.texte, version, titre: "Note", passage: null, enRevision: false, note: null, saisir() {}, validerSaisie() {}, ouvrirDepuis() {}, fermer() {}, allerAVersion() {}, choisirPassage() {}, preparerEnvoi() {}, oublierNote() {} };
  };
  const lu = D.lireDocument(relu.document);
  // Version 1 : du texte, en aperçu (TexteRiche).
  let html = rendu(lu, controle(lu));
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /<img/i);
  assert.match(html, /&lt;script&gt;alert\(&#x27;document&#x27;\)&lt;\/script&gt;/);
  assert.match(html, /Version 1 sur 2/);
  // Version 2 : du code, dans le champ de modification, de gauche à droite.
  const lu2 = D.allerA(lu, 1);
  html = rendu(lu2, controle(lu2));
  assert.doesNotMatch(html, /<script/i);
  assert.match(html, /<textarea[^>]*dir="ltr"[^>]*>print\(&quot;&lt;script&gt;/);
  ok("panneau : <script> et <img> du document restent du texte, en aperçu comme dans le champ");

  console.log(`\n${n} essais du document à côté du Chat : réussis.`);
} catch (e) {
  if (journal) console.error(journal.slice(-2000));
  throw e;
} finally {
  if (p) { const fin = new Promise((okp) => p.once("exit", okp)); try { process.kill(-p.pid, "SIGTERM"); } catch {} await Promise.race([fin, new Promise((okp) => setTimeout(okp, 4000))]); }
  rmSync(d, { recursive: true, force: true });
}
