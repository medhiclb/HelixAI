/**
 * Dicter dans n'importe quelle application (28/12/2026) : un raccourci, on
 * parle, le même raccourci, et le texte s'écrit là où était le curseur.
 *
 * Éteint par défaut. Une pastille au bas de l'écran montre que le micro est
 * ouvert ; elle ne prend jamais le clavier (`focusable: false`), sinon le
 * curseur de la personne serait perdu. Elle charge l'interface (`?vue=dicter`,
 * src/pages/VueDicter.tsx), enregistre, et fait transcrire le son par
 * l'instance, comme la dictée du Chat. Elle est détruite à la fin : le micro
 * n'est ouvert que le temps de parler.
 *
 * Le texte est collé par le même chemin que « Remplacer » (partout/echange.cjs) :
 * fenêtre d'origine seulement, jamais dans un terminal, presse-papiers rendu.
 * Quand ce n'est pas possible, il s'affiche dans la pastille, à copier.
 */
const path = require("node:path");
const { BrowserWindow, ClipboardItem, app, clipboard, globalShortcut, screen, systemPreferences } = require("electron");
const regles = require("./partout/regles.cjs");
const { creerEchange } = require("./partout/echange.cjs");
const { creerRaccourci } = require("./partout/raccourci.cjs");
const { creerSysteme } = require("./partout/systeme.cjs");

/** Cinq minutes de parole tiennent largement ici. */
const TEXTE_MAX = 60_000;
const PASTILLE = { width: 420, height: 64 };
/** Une erreur tient en quelques lignes ; un texte à copier demande plus de place. */
const ERREUR = { width: 420, height: 150 };
const TEXTE = { width: 420, height: 280 };
const MARGE_BASSE = 28;
const SECRETS = ["helix:session-token", "helix:instance", "helix:identity:current"];

function installerDicter({ ipcMain, depuisLaFenetre, adresseInterface, fond, coffre, montrerApplication, dossier, nomApp }) {
  const plateforme = process.platform;
  const wayland = regles.estWayland(plateforme, process.env);
  const accessibilite = () => plateforme !== "darwin" || systemPreferences.isTrustedAccessibilityClient(false);
  const systeme = creerSysteme();
  const echange = creerEchange({ clipboard, ClipboardItem, systeme, plateforme, wayland, accessibilite });

  /** @type {import("electron").BrowserWindow | null} */
  let fenetre = null;
  /** La fenêtre où écrire, relevée à l'appui : une promesse, pour ne pas retarder l'ouverture du micro. */
  let cible = null;
  /** La pastille n'a plus rien en cours (texte affiché, erreur) : un appui recommence. */
  let libre = false;
  let colle = false;
  const vivante = (f) => Boolean(f && !f.isDestroyed());
  const depuisPastille = (event) => vivante(fenetre) && event.sender === fenetre.webContents;

  function fermer() {
    if (vivante(fenetre)) fenetre.destroy();
    fenetre = null;
    cible = null;
    libre = false;
  }

  function place(taille) {
    const zone = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const width = Math.min(taille.width, zone.width);
    const height = Math.min(taille.height, zone.height);
    return { x: Math.round(zone.x + (zone.width - width) / 2), y: Math.round(Math.max(zone.y, zone.y + zone.height - height - MARGE_BASSE)), width, height };
  }

  function appuyer() {
    if (colle || !raccourci.actif()) return;
    if (vivante(fenetre) && !libre) {
      // La page seule sait où elle en est : elle termine si elle écoute, et ignore l'appui pendant la transcription.
      fenetre.webContents.send("helix:dicter-appui");
      return;
    }
    fermer();
    const f = new BrowserWindow({
      ...place(PASTILLE),
      show: false,
      frame: false,
      resizable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      ...(plateforme === "darwin" ? { type: "panel" } : {}),
      backgroundColor: fond(),
      title: nomApp,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: path.join(__dirname, "partout", "preloadDicter.cjs"),
        webSecurity: true,
        allowRunningInsecureContent: false,
        spellcheck: false,
        // Jamais devant : sans cela, le compteur et la fin automatique ralentiraient comme dans un onglet caché.
        backgroundThrottling: false,
      },
    });
    fenetre = f;
    f.setAlwaysOnTop(true, "floating");
    f.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    f.webContents.on("will-navigate", (evenement) => evenement.preventDefault());
    // Page plantée : sans cela, la pastille resterait à l'écran sans répondre.
    f.webContents.on("render-process-gone", () => fenetre === f && fermer());
    f.on("closed", () => {
      if (fenetre === f) fermer();
    });
    f.once("ready-to-show", () => vivante(f) && f.showInactive());
    cible = systeme.inspecter().then(
      (e) => e?.cible ?? null,
      () => null,
    );
    void f.loadURL(adresseInterface({ vue: "dicter" })).catch(() => fenetre === f && fermer());
  }

  const raccourci = creerRaccourci({
    globalShortcut,
    plateforme,
    fichier: () => path.join(dossier(), "dicter.json"),
    defaut: regles.raccourciDicteeParDefaut(plateforme),
    appuyer,
    nom: "dicter",
  });
  app.on("will-quit", raccourci.lacher);
  const etat = () => ({ ...raccourci.etat(), wayland, accessibilite: accessibilite() });

  /* ---------------------------------- IPC --------------------------------- */

  ipcMain.on("helix:dicter-initial", (event) => {
    if (!depuisPastille(event)) {
      event.returnValue = { disponible: false, valeurs: {} };
      return;
    }
    const tout = coffre.lire();
    event.returnValue = {
      disponible: coffre.disponible(),
      valeurs: Object.fromEntries(SECRETS.filter((c) => typeof tout[c] === "string").map((c) => [c, tout[c]])),
    };
  });

  const texteRecu = (v) => typeof v === "string" && v.trim() !== "" && v.length <= TEXTE_MAX;

  ipcMain.handle("helix:dicter-ecrire", async (event, texte) => {
    if (!depuisPastille(event)) throw new Error("Refusé.");
    if (!texteRecu(texte) || colle) return { ok: false, motif: "fenetre" };
    const f = fenetre;
    colle = true;
    try {
      const ou = await cible;
      if (!accessibilite()) return { ok: false, motif: "accessibilite" };
      if (wayland) return { ok: false, motif: "wayland" };
      if (ou && regles.estTerminal(ou.application)) return { ok: false, motif: "terminal" };
      // Une espace à la suite, sauf en chinois et en japonais : deux phrases dictées l'une après l'autre ne se touchent pas.
      const net = regles.texteAColler("", texte);
      const r = await echange.remplacer(ou, /[\u3000-\u9fff\uff00-\uffef]$/.test(net) ? net : `${net} `);
      if (r.ok && !r.motif) setImmediate(() => fenetre === f && fermer());
      return r;
    } finally {
      colle = false;
    }
  });

  ipcMain.handle("helix:dicter-copier", async (event, texte) => {
    if (!depuisPastille(event)) throw new Error("Refusé.");
    if (!texteRecu(texte)) return { ok: false };
    try {
      await clipboard.writeText(texte);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  /** Plus rien en cours : la pastille s'agrandit pour montrer le texte ou l'erreur. */
  ipcMain.on("helix:dicter-fini", (event, avecTexte) => {
    if (!depuisPastille(event) || libre) return;
    libre = true;
    fenetre.setBounds(place(avecTexte === true ? TEXTE : ERREUR));
  });
  ipcMain.on("helix:dicter-fermer", (event) => {
    if (depuisPastille(event)) fermer();
  });
  ipcMain.on("helix:dicter-application", (event) => {
    if (!depuisPastille(event)) return;
    fermer();
    montrerApplication();
  });

  ipcMain.handle("helix:dicter-etat", (event) => {
    if (!depuisLaFenetre(event)) throw new Error("Refusé.");
    return etat();
  });
  ipcMain.handle("helix:dicter-reglage", (event, demande) => {
    if (!depuisLaFenetre(event)) throw new Error("Refusé.");
    const refus = raccourci.regler(demande);
    if (!raccourci.actif()) fermer();
    return refus ? { ...etat(), refus } : etat();
  });

  return {
    demarrer: () => raccourci.demarrer(),
    /** Le micro s'ouvre aussi pour cette fenêtre (main.cjs, permissions). */
    estPastille: (wc) => vivante(fenetre) && wc === fenetre.webContents,
  };
}

module.exports = { installerDicter };
