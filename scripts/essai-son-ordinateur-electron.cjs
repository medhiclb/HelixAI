/*
 * Le son de l'ordinateur (electron/sonOrdinateur.cjs, 28/12/2026) dans un vrai
 * Electron, avec le vrai préchargement et le vrai src/lib/sonOrdinateur.ts.
 * Lancé par scripts/essai-voix.mjs. Le son du poste n'est jamais ouvert : à sa
 * place, celui que joue la page d'essai elle-même (une note à 1000 Hz), et le
 * micro est une note à 300 Hz fabriquée. Aucune autorisation système demandée.
 * Fenêtre cachée, profil jetable. Rend une ligne JSON.
 */
const { app, BrowserWindow, ipcMain } = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const [RACINE, PAGE_JS] = process.argv.slice(-2);
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "helix-son-profil-"));
app.setPath("userData", profil);
if (app.dock) app.dock.hide();

app.whenReady().then(async () => {
  const fin = (r) => {
    console.log(JSON.stringify(r));
    fs.rmSync(profil, { recursive: true, force: true });
    app.exit(0);
  };
  setTimeout(() => fin({ plantage: "délai dépassé" }), 30_000).unref();
  try {
    const { installerSonOrdinateur } = require(path.join(RACINE, "electron", "sonOrdinateur.cjs"));
    const js = fs.readFileSync(PAGE_JS);
    const serveur = http.createServer((q, s) => {
      s.writeHead(200, { "Content-Type": q.url === "/p.js" ? "text/javascript" : "text/html" });
      s.end(q.url === "/p.js" ? js : '<!doctype html><title>x</title><script src="/p.js"></script>');
    });
    await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
    const adresse = `http://127.0.0.1:${serveur.address().port}/`;
    // Le préchargement attend ces deux réponses avant d'afficher la page.
    for (const canal of ["helix:coffre-initial", "helix:grand-initial"]) ipcMain.on(canal, (e) => { e.returnValue = {}; });
    const ouvrir = () => new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(RACINE, "electron", "preload.cjs"), backgroundThrottling: false } });
    const principale = ouvrir();
    const autre = ouvrir();
    const demandes = [];
    let horloge = 0;
    const son = installerSonOrdinateur({
      ipcMain,
      contenuPrincipal: () => principale.webContents,
      possible: true,
      source: (d) => (demandes.push(1), d.frame),
      maintenant: () => Date.now() + horloge,
    });
    son.brancher(principale.webContents.session);
    const refusees = [];
    // La même règle que main.cjs, micro excepté (il est fabriqué).
    principale.webContents.session.setPermissionRequestHandler((wc, permission, rappel, details) => {
      const ok = son.accepte(wc, permission, details);
      if (!ok) refusees.push(permission);
      rappel(ok);
    });
    principale.webContents.on("console-message", (e) => console.error("page :", e.message));
    await principale.loadURL(adresse);
    await autre.loadURL(adresse);
    const dans = (f, code, geste = true) => f.webContents.executeJavaScript(`(async () => { try { return await (${code}); } catch (e) { return "refus : " + e.message; } })()`, geste);

    const r = {};
    r.sansPreparer = await dans(principale, "essai.brut()");
    r.autreFenetre = await dans(autre, "essai.ouvrir()");
    r.autreEtat = await dans(autre, "window.helix.sonOrdinateur.disponible()");
    r.etat = await dans(principale, "window.helix.sonOrdinateur.disponible()");
    await dans(principale, "window.helix.sonOrdinateur.preparer()");
    horloge = 6000;
    r.tropTard = await dans(principale, "essai.brut()");
    horloge = 0;
    r.avantOuverture = demandes.length;
    r.enregistrement = await dans(principale, "essai.enregistrer()");
    r.ouvertures = demandes.length;
    r.secondeFois = await dans(principale, "essai.brut()");
    serveur.close();
    fin(r);
  } catch (err) {
    fin({ plantage: String(err && err.stack).slice(0, 400) });
  }
});
