/**
 * Dicter dans toutes les applications (28/12/2026, electron/dicter.cjs), avec
 * un faux Electron et un faux système : ni micro, ni clavier, ni
 * presse-papiers de ce poste.
 *  - éteint par défaut ; un raccourci déjà tenu par l'autre fonction est refusé ;
 *  - la pastille ne prend pas le clavier ; un second appui la prévient ;
 *  - le texte s'écrit dans la fenêtre relevée au premier appui, jamais dans un
 *    terminal, et le presse-papiers est rendu ;
 *  - chaque canal vérifie son émetteur ; le micro s'ouvre pour elle seule.
 */
import assert from "node:assert/strict";
import Module, { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const root = resolve(import.meta.dirname, "..");
const exiger = createRequire(import.meta.url);
const d = mkdtempSync(join(tmpdir(), "helix-dicter-"));
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
class Element { constructor(c) { this.c = c; } get types() { return Object.keys(this.c); } async getType(t) { return this.c[t]; } }
const texte = (t) => new Blob([t], { type: "text/plain" });

try {
  const pp = {
    contenu: { "text/plain": texte("ancien") },
    async read() { return [new Element({ ...pp.contenu })]; },
    async readText() { return (await pp.contenu["text/plain"]?.text()) ?? ""; },
    async write([e]) { pp.contenu = { ...e.c }; },
    async writeText(t) { pp.contenu = { "text/plain": texte(t) }; },
    async has() { return false; },
    clear() { pp.contenu = {}; },
  };
  const MAIL = { processus: 41, fenetre: 7, application: "com.apple.mail" };
  const sys = { cible: MAIL, colles: [], panne: false };
  const poses = new Map();
  const fenetres = [];
  class Fenetre extends EventEmitter {
    constructor(options) {
      super();
      Object.assign(this, { options, montree: 0, focus: () => assert.fail("la pastille ne prend jamais le clavier"), show: () => assert.fail("showInactive seulement"), envois: [] });
      this.webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: (f) => (this.ouvrir = f), send: (c) => this.envois.push(c) });
      fenetres.push(this);
    }
    setAlwaysOnTop() {}
    setBounds(b) { this.bornes = b; }
    showInactive() { this.montree++; }
    isDestroyed() { return Boolean(this.detruite); }
    destroy() { this.detruite = true; this.emit("closed"); }
    async loadURL(u) { this.adresse = u; this.emit("ready-to-show"); }
  }
  let confiance = true;
  const electron = {
    BrowserWindow: Fenetre, ClipboardItem: Element, clipboard: pp, app: new EventEmitter(),
    globalShortcut: { register: (r, f) => (poses.has(r) ? false : (poses.set(r, f), true)), isRegistered: (r) => poses.has(r), unregister: (r) => poses.delete(r) },
    screen: { getCursorScreenPoint: () => ({ x: 5, y: 5 }), getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 25, width: 1440, height: 800 } }) },
    systemPreferences: { isTrustedAccessibilityClient: () => confiance },
  };
  const charger = Module._load;
  Module._load = function (demande, ...reste) {
    if (demande === "electron") return electron;
    if (demande === "./partout/systeme.cjs") return { creerSysteme: () => ({
      inspecter: async () => ({ cible: sys.cible, types: ["public.utf8-plain-text"] }),
      coller: async (cible) => (sys.panne ? { ok: false } : (sys.colles.push([cible, await pp.readText()]), { ok: true })),
    }) };
    return charger.call(this, demande, ...reste);
  };
  let installerDicter, creerRaccourci;
  const avant = process.env.WAYLAND_DISPLAY;
  delete process.env.WAYLAND_DISPLAY;
  delete process.env.XDG_SESSION_TYPE;
  try {
    ({ installerDicter } = exiger(join(root, "electron/dicter.cjs")));
    ({ creerRaccourci } = exiger(join(root, "electron/partout/raccourci.cjs")));
  } finally { Module._load = charger; }
  const R = exiger(join(root, "electron/partout/regles.cjs"));
  const pf = process.platform;
  const P = {};
  const interfaceWc = {};
  const montre = [];
  const dicter = installerDicter({
    ipcMain: { on: (c, f) => (P[c.slice(13)] = f), handle: (c, f) => (P[c.slice(13)] = f) },
    depuisLaFenetre: (e) => e.sender === interfaceWc, adresseInterface: (x) => "helix://app/index.html?vue=" + x.vue, fond: () => "x",
    coffre: { disponible: () => true, lire: () => ({ "helix:session-token": "S", "helix:instance": "I", "helix:identity:current": "U", "helix:autre": "SECRET" }) },
    montrerApplication: () => montre.push(1), dossier: () => d, nomApp: "Essai",
  });
  if (avant !== undefined) process.env.WAYLAND_DISPLAY = avant;
  dicter.demarrer();
  const moi = { sender: interfaceWc };
  const defaut = R.raccourciDicteeParDefaut(pf);
  for (const x of ["darwin", "win32", "linux"]) {
    assert.deepEqual(R.validerRaccourci(R.raccourciDicteeParDefaut(x), x), { ok: true, raccourci: R.raccourciDicteeParDefaut(x) });
    assert.notEqual(R.raccourciDicteeParDefaut(x), R.raccourciParDefaut(x));
  }
  assert.equal(poses.size, 0, "éteint par défaut");
  const autre = creerRaccourci({ globalShortcut: electron.globalShortcut, plateforme: pf, fichier: () => join(d, "autre.json"), defaut, appuyer: () => {}, nom: "autre" });
  assert.equal(autre.regler({ actif: true }), null);
  assert.equal((await P.reglage(moi, { actif: true })).refus, "pris", "l'autre raccourci garde sa touche");
  autre.regler({ actif: false });
  assert.deepEqual([(await P.reglage(moi, { actif: true })).actif, JSON.parse(readFileSync(join(d, "dicter.json"), "utf8")).actif], [true, true]);
  ok("réglage : éteint par défaut, les deux raccourcis ne se prennent pas la même touche");

  const appuyer = () => poses.get(defaut)();
  appuyer();
  const f = fenetres.at(-1);
  const elle = { sender: f.webContents };
  assert.ok(f.montree === 1 && f.options.focusable === false && f.adresse.endsWith("vue=dicter"));
  const w = f.options.webPreferences;
  assert.ok(w.contextIsolation && w.sandbox && !w.nodeIntegration && w.webSecurity && /preloadDicter\.cjs$/.test(w.preload));
  assert.deepEqual(f.ouvrir({ url: "https://exemple.test" }), { action: "deny" });
  assert.ok(dicter.estPastille(f.webContents) && !dicter.estPastille(interfaceWc), "le micro, pour elle seule");
  for (const c of ["ecrire", "copier"]) for (const e of [moi, { sender: {} }]) await assert.rejects(async () => P[c](e, "x"), /Refusé/);
  for (const c of ["etat", "reglage"]) await assert.rejects(async () => P[c](elle), /Refusé/);
  for (const c of ["fini", "fermer", "application"]) P[c](moi);
  assert.ok(!f.detruite && !f.bornes && montre.length === 0);
  const intrus = { sender: {} };
  P.initial(intrus);
  P.initial(elle);
  assert.deepEqual([intrus.returnValue.valeurs, elle.returnValue.valeurs], [{}, { "helix:session-token": "S", "helix:instance": "I", "helix:identity:current": "U" }]);
  assert.deepEqual(Object.keys(P).sort(), ["application", "copier", "ecrire", "etat", "fermer", "fini", "initial", "reglage"]);
  ok("pastille : isolée, sans clavier ; chaque canal vérifie son émetteur ; trois valeurs du coffre");

  appuyer();
  assert.deepEqual([fenetres.length, f.envois], [1, ["helix:dicter-appui"]], "le second appui termine, il n'ouvre rien");
  // La personne a changé de fenêtre en parlant : le texte va où elle était.
  sys.cible = { ...MAIL, fenetre: 99 };
  for (const x of ["", "   ", 12, null, "x".repeat(60_001)]) assert.equal((await P.ecrire(elle, x)).ok, false);
  assert.deepEqual(await P.ecrire(elle, "Bonjour\u001b à tous."), { ok: true });
  await attendre(5);
  assert.deepEqual([sys.colles, f.detruite, await pp.readText()], [[[MAIL, "Bonjour à tous. "]], true, "ancien"]);
  assert.ok(!dicter.estPastille(f.webContents));
  await assert.rejects(async () => P.ecrire(elle, "x"), /Refusé/, "fermée, elle n'a plus de droits");
  ok("écrire : dans la fenêtre du premier appui, sans caractère de contrôle, presse-papiers rendu");

  const essayer = async (reglage, texteDicte = "rm -rf x") => {
    Object.assign(sys, { cible: MAIL, panne: false }, reglage);
    appuyer();
    const g = fenetres.at(-1);
    const r = await P.ecrire({ sender: g.webContents }, texteDicte);
    return { g, r };
  };
  const nb = sys.colles.length;
  assert.equal((await essayer({ cible: { ...MAIL, application: pf === "win32" ? "ConsoleWindowClass" : "com.apple.Terminal" } })).r.motif, "terminal");
  P.fermer({ sender: fenetres.at(-1).webContents });
  if (pf === "darwin") {
    confiance = false;
    assert.equal((await essayer({})).r.motif, "accessibilite");
    confiance = true;
    P.fermer({ sender: fenetres.at(-1).webContents });
  }
  assert.equal((await essayer({ cible: null })).r.ok, false);
  P.fermer({ sender: fenetres.at(-1).webContents });
  const { g, r } = await essayer({ panne: true });
  assert.deepEqual([r, sys.colles.length, Boolean(g.detruite)], [{ ok: false, motif: "fenetre" }, nb, false], "échec : le texte reste à l'écran");
  P.fini({ sender: g.webContents });
  assert.ok(g.bornes.height > g.options.height && g.bornes.y + g.bornes.height <= 825);
  assert.deepEqual(await P.copier({ sender: g.webContents }, "rm -rf x"), { ok: true });
  assert.equal(await pp.readText(), "rm -rf x");
  appuyer();
  assert.ok(g.detruite && fenetres.at(-1) !== g, "un appui recommence une dictée");
  await essayerJaponais();
  async function essayerJaponais() {
    P.fermer({ sender: fenetres.at(-1).webContents });
    await essayer({}, "こんにちは。");
    await attendre(5);
    assert.equal(sys.colles.at(-1)[1], "こんにちは。", "pas d'espace en japonais");
  }
  appuyer();
  const h = fenetres.at(-1);
  h.webContents.emit("render-process-gone");
  assert.ok(h.detruite);
  appuyer();
  await P.reglage(moi, { actif: false });
  assert.ok(fenetres.at(-1).detruite && poses.size === 0, "éteindre ferme la pastille et rend la touche");
  ok("terminal, autorisation absente, fenêtre perdue : rien n'est écrit, le texte se copie ; un appui recommence");
  console.log(`${n} groupes ok`);
} finally {
  rmSync(d, { recursive: true, force: true, maxRetries: 5 });
}
