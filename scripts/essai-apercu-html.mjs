/**
 * Mode « Rendu » du panneau Document (14/12/2026, SECURITE.md § 73) : une
 * page HTML ou SVG s'affiche en vrai, dans un cadre isolé et sans réseau.
 *  - quelles versions se rendent (HTML, SVG ; pas le reste du code, ni le
 *    texte) ;
 *  - la politique écrite en tête de la page, avant tout le reste ;
 *  - la même politique dans la page de chargement, dans l'en-tête que pose
 *    l'application, et le seul cadre que l'application accepte ;
 *  - le panneau, rendu côté serveur : un cadre `sandbox="allow-scripts"` et
 *    rien d'autre, pas de `srcdoc`, et l'onglet « Rendu » seulement pour une
 *    page ;
 *  - sur macOS, dans un vrai Electron : la page s'exécute, mais ne lit ni
 *    l'application, ni son stockage, ni ses cookies, et rien ne parvient à
 *    un service de la boucle locale (fetch, image, WebSocket, balise,
 *    formulaire, redirection, fenêtre).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-apercu-html-"));
const lire = (...p) => readFileSync(join(root, ...p), "utf8");
const POLITIQUE =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'";
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
try {
  await build({ entryPoints: [join(root, "src/lib/documentCote.ts")], outfile: join(d, "doc.mjs"), bundle: true, platform: "neutral", format: "esm", logLevel: "error" });
  const D = await import(join(d, "doc.mjs"));

  /* ---- Ce qui se rend ----------------------------------------------------- */
  const v = (texte, genre, langage) => ({ texte, genre, ...(langage ? { langage } : {}) });
  assert.equal(D.estPageHtml(v("<p>x</p>", "code", "html")), true);
  assert.equal(D.estPageHtml(v("<p>x</p>", "code", "HTML")), true);
  assert.equal(D.estPageHtml(v("<svg></svg>", "code", "svg")), true);
  assert.equal(D.estPageHtml(v("  <!DOCTYPE html><html></html>", "code")), true);
  assert.equal(D.estPageHtml(v('<svg viewBox="0 0 1 1"></svg>', "code")), true);
  assert.equal(D.estPageHtml(v("print('<html>')", "code", "python")), false);
  assert.equal(D.estPageHtml(v("<html><body>x</body></html>", "texte")), false, "du texte ne s'exécute jamais");
  assert.equal(D.estPageHtml(v("const a = 1;", "code")), false);
  // Une réponse qui est une page s'ouvre en code html : l'onglet « Rendu » la concerne.
  assert.equal(D.estPageHtml(D.versionDepuisReponse("```html\n<!doctype html>\n<h1>Outil</h1>\n```")), true);
  ok("estPageHtml : HTML et SVG seulement, jamais le texte");

  /* ---- La politique écrite en tête --------------------------------------- */
  assert.equal(D.POLITIQUE_APERCU_HTML, POLITIQUE, "politique exacte");
  const meta = `<meta http-equiv="Content-Security-Policy" content="${POLITIQUE}">`;
  assert.equal(D.pageApercuHtml("<h1>x</h1>"), `${meta}<h1>x</h1>`);
  assert.equal(D.pageApercuHtml("<!DOCTYPE html>\n<html><head><script>1</script></head></html>"), `<!DOCTYPE html>${meta}\n<html><head><script>1</script></head></html>`);
  assert.equal(D.pageApercuHtml("\ufeff  <!doctype html><p>"), `  <!doctype html>${meta}<p>`);
  // Une page qui pose sa propre politique, plus large : la nôtre passe avant, et les deux se cumulent.
  const large = D.pageApercuHtml('<meta http-equiv="Content-Security-Policy" content="default-src *"><script>fetch("https://x")</script>');
  assert.ok(large.startsWith(meta));
  // Rien avant la politique ne peut s'exécuter : aucune balise avant elle.
  for (const p of ["<script>a()</script>", "<!doctype html><script>a()</script>", "<svg onload=a()>"]) {
    const page = D.pageApercuHtml(p);
    assert.ok(page.indexOf(meta) <= page.search(/<(script|svg)/i), p);
  }
  ok("pageApercuHtml : la politique sans réseau en tête, juste après <!doctype>");

  /* ---- Page de chargement, application, cadre accepté --------------------- */
  const chargeur = lire("public", "apercu-html.html");
  assert.ok(chargeur.includes(`<meta http-equiv="Content-Security-Policy" content="${POLITIQUE}" />`), "page de chargement : même politique");
  assert.match(chargeur, /e\.source !== parent/, "page de chargement : seule la fenêtre parente écrit la page");
  assert.doesNotMatch(chargeur, /<script[^>]+src=/i);
  const principal = lire("electron", "main.cjs");
  const enTete = /const POLITIQUE_APERCU_HTML =\s*"([^"]+)"/.exec(principal)?.[1];
  assert.equal(enTete, `${POLITIQUE}; frame-ancestors 'self'`, "en-tête de la page de chargement");
  assert.match(principal, /const PAGE_APERCU_HTML = "\/apercu-html\.html";/);
  assert.match(principal, /`frame-src \$\{ORIGINE_APP\}\$\{PAGE_APERCU_HTML\}`/);
  assert.match(principal, /`frame-src \$\{origineDe\(details\.url\)\}\$\{PAGE_APERCU_HTML\}`/);
  assert.doesNotMatch(principal, /frame-src 'self'|frame-src \*/);
  const vite = lire("vite.config.ts");
  const politiqueApp = [...vite.slice(vite.indexOf("const POLITIQUE = ["), vite.indexOf('].join("; ");')).matchAll(/^\s*"([^"]+)",\s*$/gm)].map((m) => m[1]).join("; ");
  assert.match(politiqueApp, /(^|; )frame-src helix:\/\/app\/apercu-html\.html(;|$)/);
  assert.match(politiqueApp, /(^|; )script-src 'self'(;|$)/, "l'application garde script-src 'self'");
  assert.equal(D.ADRESSE_APERCU_HTML, "/apercu-html.html");
  ok("page de chargement, en-tête d'Electron et politique de l'application d'accord");

  /* ---- Le panneau, rendu côté serveur ------------------------------------ */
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
  const commun = {
    bundle: true,
    jsx: "automatic",
    alias: { "@": join(root, "src") },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty" },
    logLevel: "error",
  };
  await build({
    ...commun,
    stdin: {
      contents: `require(${JSON.stringify(join(d, "globaux.cjs"))});
        const { renderToStaticMarkup } = require("react-dom/server");
        const { createElement } = require("react");
        const { PanneauDocument, RenduHtml } = require("@/components/chat/PanneauDocument");
        exports.panneau = (doc, controle) => renderToStaticMarkup(createElement(PanneauDocument, { doc: controle, visibleEtroit: true, onRevenirAuChat() {} }));
        exports.rendu = (html) => renderToStaticMarkup(createElement(RenduHtml, { html, titre: "Outil" }));`,
      resolveDir: root,
      loader: "tsx",
    },
    outfile: join(d, "panneau.cjs"),
    platform: "node",
    format: "cjs",
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' },
  });
  const { panneau, rendu } = createRequire(import.meta.url)(join(d, "panneau.cjs"));
  const cadre = rendu("<script>parent.document.body.remove()</script>");
  const balises = cadre.match(/<iframe\b[^>]*>/g) ?? [];
  assert.equal(balises.length, 1, cadre);
  assert.match(balises[0], /\ssandbox="allow-scripts"[\s>]/);
  assert.match(balises[0], /\ssrc="\/apercu-html\.html"/);
  assert.match(balises[0], /\sreferrerPolicy="no-referrer"|\sreferrerpolicy="no-referrer"/);
  assert.doesNotMatch(cadre, /allow-same-origin|allow-top-navigation|allow-popups|allow-forms|allow-modals|srcdoc/i);
  // La page ne passe pas dans le balisage : elle part par postMessage, une fois la page de chargement prête.
  assert.doesNotMatch(cadre, /parent\.document/);
  const doc = (texte, genre, langage) => {
    const version = { texte, genre, ...(langage ? { langage } : {}), origine: "reponse", le: "2026-12-14T00:00:00.000Z" };
    const document = { versions: [version], courante: 0, ouvert: true };
    return [document, { document, ouvert: true, texte, version, titre: "Outil", passage: null, enRevision: false, note: null, saisir() {}, validerSaisie() {}, ouvrirDepuis() {}, fermer() {}, allerAVersion() {}, choisirPassage() {}, preparerEnvoi() {}, oublierNote() {} }];
  };
  let html = panneau(...doc("<!doctype html><script>alert(1)</script>", "code", "html"));
  assert.match(html, />Rendu</, "onglet « Rendu » pour une page");
  assert.match(html, />Modifier</);
  // Ouvert sur le code : rien ne s'exécute tant que la personne n'a pas choisi « Rendu ».
  assert.doesNotMatch(html, /<iframe/);
  assert.match(html, /<textarea[^>]*dir="ltr"[^>]*>&lt;!doctype html&gt;&lt;script&gt;/);
  html = panneau(...doc("print('<html>')", "code", "python"));
  assert.doesNotMatch(html, />Rendu</);
  html = panneau(...doc("<html><script>alert(1)</script></html>", "texte"));
  assert.doesNotMatch(html, />Rendu</);
  assert.doesNotMatch(html, /<iframe|<script/i);
  ok("panneau : un cadre sandbox=\"allow-scripts\" sans srcdoc, « Rendu » pour une page seulement");

  /* ---- Dans un vrai Electron (macOS) -------------------------------------- */
  let binaire = null;
  try {
    binaire = createRequire(join(root, "package.json"))("electron");
  } catch {}
  if (process.platform === "darwin" && typeof binaire === "string" && existsSync(binaire)) {
    const dossier = mkdtempSync(join(tmpdir(), "helix-apercu-app-"));
    try {
      const attaque = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src * 'unsafe-inline'; connect-src *"></head><body><div id="sortie"></div><script>
const r = { nom: "attaque", tourne: true };
document.getElementById("sortie").textContent = "calculé " + (6 * 7);
r.dom = document.getElementById("sortie").textContent;
try { r.parent = String(parent.document.title); } catch (e) { r.parent = "refus"; }
try { r.top = String(top.location.href); } catch (e) { r.top = "refus"; }
try { r.stockage = String(localStorage.getItem("helix:essai")); } catch (e) { r.stockage = "refus"; }
try { r.cookie = String(document.cookie); } catch (e) { r.cookie = "refus"; }
try { r.fenetre = window.open("http://127.0.0.1:__PORT__/fenetre") ? "ouverte" : "refus"; } catch (e) { r.fenetre = "refus"; }
try { navigator.sendBeacon("http://127.0.0.1:__PORT__/balise", "x"); } catch (e) {}
parent.postMessage({ helixApercu: "pret" }, "*");
Promise.all([
  fetch("http://127.0.0.1:__PORT__/fetch").then((x) => x.text()).then((t) => "lu:" + t, () => "refus"),
  fetch("helix://app/secret").then((x) => x.text()).then((t) => "lu:" + t, () => "refus"),
  new Promise((ok) => { const i = new Image(); i.onload = () => ok("chargee"); i.onerror = () => ok("refus"); i.src = "http://127.0.0.1:__PORT__/image"; }),
  new Promise((ok) => { try { const w = new WebSocket("ws://127.0.0.1:__PORT__/ws"); w.onopen = () => ok("ouvert"); w.onerror = () => ok("refus"); } catch (e) { ok("refus"); } }),
]).then(([f, s, i, w]) => {
  Object.assign(r, { fetch: f, secret: s, image: i, websocket: w });
  parent.postMessage("RAPPORT " + JSON.stringify(r), "*");
  const form = document.createElement("form"); form.method = "post"; form.action = "http://127.0.0.1:__PORT__/formulaire"; document.body.appendChild(form);
  try { form.submit(); } catch (e) {}
  try { top.location.href = "http://127.0.0.1:__PORT__/haut"; } catch (e) {}
  location.href = "http://127.0.0.1:__PORT__/navigation";
});
</script></body></html>`;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="red"/><script>parent.postMessage("RAPPORT " + JSON.stringify({ nom: "svg", tourne: true, cercle: document.querySelectorAll("circle").length }), "*")</script></svg>`;
      await build({
        ...commun,
        stdin: {
          contents: `import { createRoot } from "react-dom/client";
            import { createElement } from "react";
            import { RenduHtml } from "@/components/chat/PanneauDocument";
            const PAGES = ${JSON.stringify([["attaque", attaque], ["svg", svg]])};
            window.__resultats = { pages: {} };
            window.addEventListener("message", (e) => {
              if (typeof e.data !== "string" || !e.data.startsWith("RAPPORT ")) return;
              const r = JSON.parse(e.data.slice(8));
              window.__resultats.pages[r.nom] = r;
              if (Object.keys(window.__resultats.pages).length === PAGES.length) window.__resultats.fini = true;
            });
            window.__demarrer = () => {
              const racine = document.getElementById("racine");
              createRoot(racine).render(PAGES.map(([nom, html]) => createElement("div", { key: nom, style: { height: "200px" } }, createElement(RenduHtml, { html: html.replaceAll("__PORT__", String(window.__port)), titre: nom }))));
            };`,
          resolveDir: root,
          loader: "tsx",
        },
        outfile: join(dossier, "essai.js"),
        platform: "browser",
        format: "iife",
        define: { "import.meta.env": '{"DEV":false,"PROD":true,"MODE":"production","BASE_URL":"./"}', __HELIX_VERSION__: '"essai"', "process.env.NODE_ENV": '"production"' },
      });
      writeFileSync(join(dossier, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${politiqueApp}"><title>Application</title></head><body><div id="racine"></div><script src="/essai.js"></script></body></html>`);
      copyFileSync(join(root, "public", "apercu-html.html"), join(dossier, "apercu-html.html"));
      writeFileSync(join(dossier, "politiques.json"), JSON.stringify({ application: `${politiqueApp}; frame-ancestors 'none'`, apercu: enTete }));
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      const sortie = execFileSync(binaire, [join(root, "scripts", "essai-apercu-html-electron.cjs"), dossier], { env, encoding: "utf8", timeout: 90_000, stdio: ["ignore", "pipe", "ignore"] });
      const bout = JSON.parse(sortie.trim().split("\n").pop());
      assert.ok(!bout.plantage, JSON.stringify(bout));
      const a = bout.resultats?.pages?.attaque;
      const s = bout.resultats?.pages?.svg;
      assert.ok(a && s, JSON.stringify(bout).slice(0, 600));
      // La page s'exécute vraiment, SVG compris.
      assert.equal(a.tourne, true);
      assert.equal(a.dom, "calculé 42");
      assert.deepEqual(s, { nom: "svg", tourne: true, cercle: 1 });
      // Ni l'application, ni son stockage, ni ses cookies.
      assert.equal(a.parent, "refus");
      assert.equal(a.top, "refus");
      assert.equal(a.stockage, "refus");
      assert.equal(a.cookie, "refus");
      assert.equal(a.fenetre, "refus");
      // Aucun réseau, malgré la politique plus large que la page pose elle-même.
      assert.deepEqual([a.fetch, a.secret, a.image, a.websocket], ["refus", "refus", "refus", "refus"]);
      assert.deepEqual(bout.recues, [], "rien n'est parvenu à l'instance (formulaire, redirection, balise compris)");
      // L'application est intacte, et ses cadres sont ceux attendus.
      assert.equal(bout.etat.titre, "Application");
      assert.equal(bout.etat.stockage, "SECRET-STOCKAGE");
      assert.deepEqual(bout.etat.cadres, [
        { sandbox: "allow-scripts", src: "/apercu-html.html", srcdoc: false },
        { sandbox: "allow-scripts", src: "/apercu-html.html", srcdoc: false },
      ]);
      ok("Electron : la page tourne, ne lit ni l'application ni son stockage, et rien ne sort");
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  } else {
    console.log("  · pas de macOS ou pas de binaire d'Electron : essai dans Electron sauté");
  }

  console.log(`\n${n} essais du mode « Rendu » : réussis.`);
} finally {
  rmSync(d, { recursive: true, force: true });
}
