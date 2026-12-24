/**
 * Lire un scan (24/12/2026), gateway/src/ocr.ts.
 *
 * Sans option : la route, face à une vraie passerelle. Un faux dépôt de modèles
 * dit d'abord que rien d'inattendu n'est gardé ; puis les vrais modèles (5 Mo,
 * dépôt officiel) lisent une facture dessinée par Chrome, à l'endroit et couchée.
 * `--ecran` : en plus, l'interface construite (`npx vite build`) reçoit un PDF
 * scanné et une photo dans Fichiers. HELIX_ESSAI_PASSERELLE et HELIX_ESSAI_NODE :
 * la passerelle construite, ou l'exécutable d'Electron, à la place des sources. `--pdf a.pdf,b.pdf` : d'autres scans à y déposer.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { createServer as serveurNet } from "node:net";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { chromePresent, lancerChrome } from "./captures/cdp.mjs";

if (!chromePresent()) {
  console.log("SAUTÉ : Chrome absent, les images d'essai ne peuvent pas être dessinées");
  process.exit(0);
}
const RACINE = resolve(import.meta.dirname, "..");
const ECRAN = process.argv.includes("--ecran");
const AUTRES = (process.argv[process.argv.indexOf("--pdf") + 1] ?? "").split(",").filter((f) => process.argv.includes("--pdf") && f);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((ok) => { const s = serveurNet().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const TMP = mkdtempSync(join(tmpdir(), "helix-ocr-"));
for (const x of ["donnees", "maison", "espace"]) mkdirSync(join(TMP, x));
writeFileSync(join(TMP, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
let p, chrome, faux;
try {
  /* ---- Un dépôt de modèles qui ment ---------------------------------------- */
  let reponse = (_req, res) => { res.statusCode = 404; res.end(); };
  const demandes = [];
  faux = createServer((req, res) => { demandes.push(req.url); reponse(req, res); });
  await new Promise((r) => faux.listen(0, "127.0.0.1", r));

  const port = await portLibre();
  const G = `http://127.0.0.1:${port}`;
  const lancer = async (depot) => {
    p = spawn(process.env.HELIX_ESSAI_NODE ?? process.execPath, [process.env.HELIX_ESSAI_PASSERELLE ?? join(RACINE, "gateway/src/index.ts")], {
      cwd: RACINE,
      env: { ...process.env, HOME: join(TMP, "maison"), USERPROFILE: join(TMP, "maison"), HELIX_DATA_DIR: join(TMP, "donnees"), HELIX_CONFIG: join(TMP, "profil.json"), HELIX_WORKSPACE: join(TMP, "espace"), HELIX_GATEWAY_PORT: String(port), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_INTERFACE_DIR: join(RACINE, "dist"), HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1", HELIX_EXO_URL: "http://127.0.0.1:9/v1", HELIX_SANS_MISE_A_JOUR: "1", ...(depot ? { HELIX_OCR_URL: depot } : {}) },
      stdio: ["ignore", "ignore", process.env.HELIX_ESSAI_JOURNAL ? "inherit" : "ignore"],
    });
    for (let i = 0; i < 100; i++) { try { await fetch(`${G}/health`); return; } catch { await attendre(100); } }
    throw new Error("la passerelle ne démarre pas");
  };
  const arreter = async () => { const fini = new Promise((r) => p.once("exit", r)); p.kill(); await fini; p = undefined; };
  await lancer(`http://127.0.0.1:${faux.address().port}`);
  const jeton = readFileSync(join(TMP, "donnees/instance-token"), "utf8").trim();
  const J = { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" };
  const email = "essai@scan.test";
  const motDePasse = `Essai-${randomBytes(12).toString("base64url")}-9a`;
  const compte = await (await fetch(`${G}/helix/auth/create`, { method: "POST", headers: J, body: JSON.stringify({ fullName: "Camille Essai", email, password: motDePasse }) })).json();
  const H = { Authorization: `Bearer ${jeton}`, "X-Helix-Session": compte.session.token, "X-Helix-Langue": "fr", "Content-Type": "application/octet-stream" };
  const lire = async (image, entetes = H) => { const r = await fetch(`${G}/helix/ocr`, { method: "POST", headers: entetes, body: image }); return { statut: r.status, corps: await r.json() }; };

  /* ---- Les images d'essai, dessinées par Chrome ----------------------------- */
  chrome = await lancerChrome({ langue: "fr", densite: 1 });
  const FACTURE = `<body style="font:26px Helvetica,Arial;padding:60px;margin:0;width:1100px;background:white"><h1>FACTURE n° 2026-0148</h1><p>Société Dupont &amp; Fils, 12 rue des Lilas, 69003 Lyon</p><p>Rénovation de la toiture : 1 250,00 €</p><p>Total à régler avant le 15 janvier 2027 : 2 256,00 € TTC</p></body>`;
  await chrome.aller("about:blank");
  await chrome.eval(`document.documentElement.innerHTML = ${JSON.stringify(FACTURE)}`);
  const cadre = { x: 0, y: 0, width: 1240, height: 560, scale: 1.4 };
  const png = Buffer.from((await chrome.envoyer("Page.captureScreenshot", { format: "png", clip: cadre, captureBeyondViewport: true })).data, "base64");
  // Couchée : ce que le capteur d'un téléphone tenu debout enregistre, sans la note, puis avec (orientation 6).
  await chrome.eval(`document.documentElement.innerHTML = ${JSON.stringify(`<body style="margin:0;background:white"><img id="i" src="data:image/png;base64,${png.toString("base64")}"></body>`)}`);
  const couchee = Buffer.from(await chrome.eval(`(async () => { const i = document.getElementById("i"); await i.decode(); const c = document.createElement("canvas"); c.width = i.naturalHeight; c.height = i.naturalWidth; const x = c.getContext("2d"); x.translate(0, c.height); x.rotate(-Math.PI / 2); x.drawImage(i, 0, 0); return c.toDataURL("image/jpeg", 0.92).split(",")[1]; })()`), "base64");
  const exif = Buffer.concat([Buffer.from("Exif\0\0MM\0*\0\0\0\b\0\x01", "latin1"), Buffer.from([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0])]);
  const longueur = Buffer.alloc(2);
  longueur.writeUInt16BE(exif.length + 2);
  const notee = Buffer.concat([couchee.subarray(0, 2), Buffer.from([0xff, 0xe1]), longueur, exif, couchee.subarray(2)]);

  /* ---- Refus ----------------------------------------------------------------- */
  assert.equal((await lire(png, { "Content-Type": "application/octet-stream" })).statut, 401);
  assert.equal((await lire(png, { ...H, "X-Helix-Session": "" })).statut, 401, "sans séance");
  const immense = Buffer.from(png.subarray(0, 64));
  immense.writeUInt32BE(60_000, 16);
  immense.writeUInt32BE(60_000, 20);
  assert.equal((await lire(immense)).statut, 413, "3,6 milliards de pixels annoncés : refusée sans être ouverte");
  for (const [nom, b] of [["vide", Buffer.alloc(0)], ["texte", Buffer.from("bonjour")], ["gif", Buffer.from("GIF89a" + "x".repeat(60))], ["jpeg coupé", couchee.subarray(0, 30)]]) {
    assert.equal((await lire(b)).statut, 415, nom);
  }
  assert.equal(demandes.length, 0, "rien n'est téléchargé pour une image refusée");
  ok("refus : sans séance, trop grande, pas une image ; aucun téléchargement pour autant");

  const garde = () => (existsSync(join(TMP, "donnees/ocr")) ? readdirSync(join(TMP, "donnees/ocr")) : []);
  for (const [nom, r] of [
    ["absent", (_q, res) => { res.statusCode = 404; res.end(); }],
    ["autre contenu", (_q, res) => res.end("pas un modèle")],
    ["trop gros", (_q, res) => res.end(Buffer.alloc(9_000_000))],
    ["redirigé", (_q, res) => { res.writeHead(302, { Location: "http://127.0.0.1:9/" }); res.end(); }],
  ]) {
    reponse = r;
    const v = await lire(png);
    assert.equal(v.statut, 503, nom);
    assert.deepEqual(garde(), [], `${nom} : rien de gardé`);
  }
  ok("modèle de langue absent, faux, trop gros ou redirigé : refusé, rien de gardé, et dit");
  await arreter();

  /* ---- La vraie lecture --------------------------------------------------------- */
  await lancer();
  const joignable = await fetch("https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/README.md", { signal: AbortSignal.timeout(15_000) }).then((r) => r.ok, () => false);
  if (!joignable) console.log("--  dépôt des modèles injoignable : la lecture elle-même n'est pas essayée ici.");
  else {
    const attendus = [/FACTURE n° 2026-0148/, /Société Dupont & Fils/, /Rénovation de la toiture/, /2 256,00 €/];
    const bonne = (texte) => attendus.every((r) => r.test(texte.replace(/\u00a0|\u202f/g, " ")));
    const v = await lire(png);
    assert.equal(v.statut, 200, JSON.stringify(v.corps));
    assert.ok(bonne(v.corps.texte) && v.corps.confiance > 70, JSON.stringify(v.corps));
    assert.deepEqual(garde().sort(), ["eng.traineddata", "fra.traineddata"]);
    ok("une facture : texte, accents et montants justes");
    assert.ok(!bonne((await lire(couchee)).corps.texte ?? ""), "l'image d'essai est bien couchée");
    assert.ok(bonne((await lire(notee)).corps.texte ?? ""), "photo prise debout : redressée d'après sa note");
    ok("photo de téléphone : redressée");
    const plusieurs = await Promise.all([lire(png), lire(Buffer.concat([png.subarray(0, 400), randomBytes(3000)])), lire(png)]);
    assert.ok(bonne(plusieurs[0].corps.texte) && bonne(plusieurs[2].corps.texte), JSON.stringify(plusieurs));
    assert.ok([200, 415, 422].includes(plusieurs[1].statut));
    ok("trois en même temps, dont une abîmée : les deux autres sont lues");
    writeFileSync(join(TMP, "donnees/ocr/fra.traineddata"), "abîmé");
    await arreter();
    await lancer();
    const repris = await lire(png);
    assert.ok(repris.statut === 200 && bonne(repris.corps.texte), `modèle abîmé sur le disque : ${JSON.stringify(repris)}`);
    ok("modèle abîmé sur le disque : retéléchargé");

    if (ECRAN) {
      /* ---- L'interface : un PDF scanné et une photo dans Fichiers ----------------- */
      await chrome.eval(`document.documentElement.innerHTML = ${JSON.stringify(`<body style="margin:0"><img src="data:image/png;base64,${png.toString("base64")}" style="width:100%"><p style="page-break-before:always">Une page de texte ordinaire, écrite et non scannée, avec assez de mots.</p><img src="data:image/png;base64,${png.toString("base64")}" style="width:100%;page-break-before:always"></body>`)}`);
      await attendre(500);
      writeFileSync(join(TMP, "scan.pdf"), Buffer.from((await chrome.envoyer("Page.printToPDF", { printBackground: true })).data, "base64"));
      writeFileSync(join(TMP, "photo.jpg"), notee);
      const fichiers = [join(TMP, "scan.pdf"), join(TMP, "photo.jpg"), ...AUTRES.map((f) => resolve(f))];
      await chrome.avantChaquePage(`try { localStorage.setItem("helix:langue", "fr"); if (!localStorage.getItem("helix:instance")) localStorage.setItem("helix:instance", ${JSON.stringify(JSON.stringify({ url: G, remote: false, token: jeton }))}); } catch {}`);
      await chrome.aller(`${G}/?token=${jeton}`);
      await chrome.attendreTexte(email);
      await chrome.cliquer(email, { contient: true });
      await chrome.attendreQue(`document.querySelector("input[type=password]")`, { quoi: "le mot de passe" });
      await chrome.cliquerSelecteur("input[type=password]");
      await chrome.taper(motDePasse);
      await chrome.touche("Enter");
      // Connecté : le champ du mot de passe a disparu. Sans modèle, le Chat n'a pas forcément sa zone de saisie.
      await chrome.attendreQue(`!document.querySelector("input[type=password]") && document.querySelector("nav, aside, textarea")`, { quoi: "l'application ouverte" }).catch(async (e) => { throw new Error(`${e.message}\n${await chrome.eval("document.body.innerText.slice(0, 800)")}`); });
      // Par l'URL, la séance étant gardée : l'écran Fichiers, comme en cliquant dans le menu.
      await chrome.eval(`(history.pushState({}, "", "/bibliotheque"), dispatchEvent(new PopStateEvent("popstate")), 1)`);
      await chrome.attendreQue(`document.querySelector("input[type=file]")`, { quoi: "Fichiers" });
      const depart = Date.now();
      await chrome.fichiers("input[type=file]", fichiers);
      await chrome.attendreTexte("Qui peut les voir");
      await chrome.eval(`([...document.querySelectorAll("button")].filter((b) => b.innerText.trim() === "Importer").at(-1).click(), 1)`);
      const elements = async () => ((await (await fetch(`${G}/helix/bibliotheque`, { headers: H })).json()).elements ?? []).filter((e) => e.type !== "dossier");
      let liste = [];
      for (let i = 0; i < 120 && liste.length < fichiers.length; i++) { await attendre(500); liste = await elements(); }
      assert.equal(liste.length, fichiers.length, JSON.stringify(liste));
      console.log(`    ${fichiers.length} fichiers lus et déposés en ${((Date.now() - depart) / 1000).toFixed(1)} s`);
      for (const e of liste) console.log(`    ${e.nom} : ${e.aTexte ? "texte lu" : "sans texte"}`);
      const trouves = async (mot) => (await (await fetch(`${G}/helix/bibliotheque?q=${encodeURIComponent(mot)}`, { headers: H })).json()).elements.map((e) => e.nom).sort();
      const factures = await trouves("toiture");
      assert.ok(["photo.jpg", "scan.pdf"].every((f) => factures.includes(f)), JSON.stringify(factures));
      assert.deepEqual(await trouves("ordinaire"), ["scan.pdf"], "la page écrite du même PDF n'est pas perdue");
      ok("interface : un PDF scanné et une photo déposés dans Fichiers se retrouvent par leur texte");
    }
  }
  console.log(`\n${n} essais réussis.`);
} finally {
  p?.kill();
  faux?.close();
  await chrome?.fermerTout();
  await attendre(300);
  rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
