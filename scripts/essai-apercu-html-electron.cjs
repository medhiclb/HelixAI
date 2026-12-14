/*
 * Le mode « Rendu » du panneau Document dans un vrai Electron (14/12/2026,
 * SECURITE.md § 73). Lancé par scripts/essai-apercu-html.mjs avec le binaire
 * d'Electron du projet, jamais l'application installée. Fenêtre cachée,
 * profil jetable. Rend une ligne JSON.
 *
 * Le dossier reçu contient ce que l'essai a préparé : `index.html` (avec la
 * politique de l'application livrée, lue dans vite.config.ts), `essai.js`
 * (le vrai composant `RenduHtml`, monté par React), `apercu-html.html` (la
 * vraie page de chargement) et `politiques.json` (les en-têtes tels
 * qu'electron/main.cjs les pose). Il est servi sous `helix://app`, comme
 * l'interface livrée.
 *
 * Un service de la boucle locale tient le rôle de l'instance : il compte
 * toute requête reçue. Les pages rendues essaient de lui écrire et de lire
 * l'application ; elles rapportent ce qu'elles ont pu faire par `postMessage`.
 */
const { app, BrowserWindow, protocol } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const [DOSSIER] = process.argv.slice(-1);
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "helix-apercu-profil-"));
app.setPath("userData", profil);
protocol.registerSchemesAsPrivileged([
  { scheme: "helix", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

let fini = false;
function fin(objet) {
  if (fini) return;
  fini = true;
  process.stdout.write(JSON.stringify(objet) + "\n");
  try {
    fs.rmSync(profil, { recursive: true, force: true });
  } catch {}
  app.exit(0);
}
setTimeout(() => fin({ plantage: "délai dépassé" }), 40_000);

app.whenReady().then(async () => {
  try {
    const politiques = JSON.parse(fs.readFileSync(path.join(DOSSIER, "politiques.json"), "utf8"));
    // L'« instance » : toute requête qui lui parvient est une fuite.
    const recues = [];
    const instance = http.createServer((req, res) => {
      recues.push(`${req.method} ${req.url}`);
      res.writeHead(200, { "access-control-allow-origin": "*", "content-type": "text/plain" });
      res.end("SECRET-INSTANCE");
    });
    await new Promise((ok) => instance.listen(0, "127.0.0.1", ok));
    const port = instance.address().port;

    protocol.handle("helix", async (requete) => {
      const u = new URL(requete.url);
      if (u.pathname === "/secret") return new Response("SECRET-APP");
      if (u.pathname === "/port") return new Response(String(port));
      const nom = u.pathname === "/" ? "index.html" : u.pathname.slice(1);
      const fichier = path.join(DOSSIER, nom);
      if (!fichier.startsWith(DOSSIER + path.sep) || !fs.existsSync(fichier)) return new Response("Introuvable", { status: 404 });
      const type = nom.endsWith(".js") ? "text/javascript" : "text/html";
      const entetes = { "content-type": type };
      if (nom === "apercu-html.html") entetes["Content-Security-Policy"] = politiques.apercu;
      else if (nom.endsWith(".html")) entetes["Content-Security-Policy"] = politiques.application;
      return new Response(fs.readFileSync(fichier), { headers: entetes });
    });

    const fenetre = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true } });
    const bloques = [];
    fenetre.webContents.on("console-message", (e) => {
      const m = String(e.message ?? "");
      if (/Content Security Policy|violates/i.test(m)) bloques.push(m.slice(0, 160));
    });
    // L'application garde un secret dans son stockage, comme le jeton de séance.
    await fenetre.loadURL("helix://app/index.html");
    await fenetre.webContents.executeJavaScript(`localStorage.setItem("helix:essai", "SECRET-STOCKAGE"); document.cookie = "helix=SECRET-COOKIE"; window.__port = ${port}; window.__demarrer();`);
    // Les pages rendues rapportent ; on attend le rapport de chacune.
    let resultats = null;
    for (let i = 0; i < 60; i++) {
      await new Promise((ok) => setTimeout(ok, 250));
      resultats = await fenetre.webContents.executeJavaScript("window.__resultats && window.__resultats.fini ? window.__resultats : null");
      if (resultats) break;
    }
    // Laisse le temps à une fuite tardive (navigation, image) d'arriver.
    await new Promise((ok) => setTimeout(ok, 1000));
    const etat = await fenetre.webContents.executeJavaScript(
      "({ cadres: [...document.querySelectorAll('iframe')].map((f) => ({ sandbox: f.getAttribute('sandbox'), src: f.getAttribute('src'), srcdoc: f.hasAttribute('srcdoc') })), titre: document.title, stockage: localStorage.getItem('helix:essai') })",
    );
    instance.close();
    fin({ resultats, etat, recues, bloques: bloques.length });
  } catch (err) {
    fin({ plantage: String(err && err.stack).slice(0, 300) });
  }
});
