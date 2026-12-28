/**
 * Assistant de bureau (15/12/2026, demande de Medhi) : une pastille ronde,
 * toujours au-dessus des autres fenêtres, qui ouvre un Chat compact. Son nom
 * par défaut est « Gaspard », chacun peut le renommer (profil, 32 caractères).
 *
 * Deux fenêtres, deux régimes :
 *
 *  - **la pastille** : une page du disque (electron/assistant/pastille.html),
 *    sans cadre, transparente, hors de la barre des tâches, dans une partition
 *    en mémoire à elle (aucun stockage partagé avec l'interface). Son
 *    préchargement (assistant/pastillePreload.cjs) n'ouvre que « ouvrir ou
 *    réduire » et la réception de ce qu'elle affiche. Toute permission lui est
 *    refusée ;
 *  - **la fenêtre compacte** : l'interface de l'application elle-même, en mode
 *    compact (`?vue=assistant`, src/main.tsx), avec le **même** préchargement,
 *    la même session et les mêmes protections que la fenêtre principale
 *    (isolation, bac à sable, navigation et nouvelles fenêtres refusées,
 *    micro seulement). C'est le même Chat : mêmes droits, même modèle, et la
 *    conversation entre dans la liste des Chats par la synchronisation.
 *
 * Fermer la fenêtre compacte la cache : la conversation reste. Le réveil vocal
 * vit dans cette fenêtre (src/hooks/useReveilVocal.ts) ; il est éteint à
 * chaque lancement, rien ne le rallume tout seul.
 *
 * Réglages de la machine (pastille au lancement, position, dernier nom vu)
 * dans `assistant.json`, à côté du profil de l'application.
 */

const fs = require("node:fs");
const path = require("node:path");
const { BrowserWindow, Menu, Tray, app, nativeImage, screen, session } = require("electron");
const placement = require("./assistant/placement.cjs");

const TEXTES = {
  fr: {
    ouvrirApp: "Ouvrir {0}",
    quitterApp: "Quitter {0}",
    ouvrirAssistant: "Ouvrir l'assistant",
    pastille: "Afficher la pastille de {0}",
    arreterEcoute: "Arrêter l'écoute de {0}",
    bulle: "{0} : un clic pour ouvrir ou réduire",
    bulleEcoute: "{0} écoute (réveil vocal). Un clic pour ouvrir ou réduire",
  },
  en: {
    ouvrirApp: "Open {0}",
    quitterApp: "Quit {0}",
    ouvrirAssistant: "Open the assistant",
    pastille: "Show {0}'s bubble",
    arreterEcoute: "Stop {0} listening",
    bulle: "{0}: click to open or minimize",
    bulleEcoute: "{0} is listening (voice wake-up). Click to open or minimize",
  },
  zh: {
    ouvrirApp: "打开 {0}",
    quitterApp: "退出 {0}",
    ouvrirAssistant: "打开助手",
    pastille: "显示 {0} 的悬浮头像",
    arreterEcoute: "停止 {0} 的聆听",
    bulle: "{0}：单击打开或收起",
    bulleEcoute: "{0} 正在聆听（语音唤醒）。单击打开或收起",
  },
  ja: {
    ouvrirApp: "{0} を開く",
    quitterApp: "{0} を終了",
    ouvrirAssistant: "アシスタントを開く",
    pastille: "{0} のバッジを表示",
    arreterEcoute: "{0} の聞き取りを停止",
    bulle: "{0}：クリックで開く・しまう",
    bulleEcoute: "{0} が聞き取り中（音声ウェイク）。クリックで開く・しまう",
  },
  es: {
    ouvrirApp: "Abrir {0}",
    quitterApp: "Salir de {0}",
    ouvrirAssistant: "Abrir el asistente",
    pastille: "Mostrar la burbuja de {0}",
    arreterEcoute: "Detener la escucha de {0}",
    bulle: "{0}: haz clic para abrir o minimizar",
    bulleEcoute: "{0} está escuchando (activación por voz). Haz clic para abrir o minimizar",
  },
  de: {
    ouvrirApp: "{0} öffnen",
    quitterApp: "{0} beenden",
    ouvrirAssistant: "Assistenten öffnen",
    pastille: "Symbol von {0} anzeigen",
    arreterEcoute: "Zuhören von {0} beenden",
    bulle: "{0}: Klicken zum Öffnen oder Minimieren",
    bulleEcoute: "{0} hört zu (Sprachaktivierung). Klicken zum Öffnen oder Minimieren",
  },
  ar: {
    ouvrirApp: "فتح {0}",
    quitterApp: "إنهاء {0}",
    ouvrirAssistant: "فتح المساعد",
    pastille: "إظهار أيقونة {0}",
    arreterEcoute: "إيقاف استماع {0}",
    bulle: "{0}: انقر للفتح أو التصغير",
    bulleEcoute: "{0} يستمع (التنبيه الصوتي). انقر للفتح أو التصغير",
  },
  ru: {
    ouvrirApp: "Открыть {0}",
    quitterApp: "Выйти из {0}",
    ouvrirAssistant: "Открыть ассистента",
    pastille: "Показать значок {0}",
    arreterEcoute: "Остановить прослушивание {0}",
    bulle: "{0}: нажмите, чтобы открыть или свернуть",
    bulleEcoute: "{0} слушает (голосовая активация). Нажмите, чтобы открыть или свернуть",
  },
  hi: {
    ouvrirApp: "{0} खोलें",
    quitterApp: "{0} बंद करें",
    ouvrirAssistant: "सहायक खोलें",
    pastille: "{0} का बैज दिखाएँ",
    arreterEcoute: "{0} का सुनना बंद करें",
    bulle: "{0}: खोलने या छोटा करने के लिए क्लिक करें",
    bulleEcoute: "{0} सुन रहा है (आवाज़ से जगाना)। खोलने या छोटा करने के लिए क्लिक करें",
  },
};

/** Partition de la pastille : sans « persist: », donc en mémoire, rien sur le disque, rien de commun avec l'interface. */
const PARTITION_PASTILLE = "helix-pastille";

/**
 * Pose l'assistant. Options :
 *  - `ipcMain`, `depuisLaFenetre` (fenêtre principale ou compacte, main.cjs) ;
 *  - `adresseInterface(extra)` : l'adresse de l'interface, jeton compris, comme pour la fenêtre principale ;
 *  - `verrouillerContenu(fenetre)` : les mêmes refus de navigation et de fenêtres que la principale ;
 *  - `fond()` : la couleur de fond du thème ; `icone` : l'image de la barre des menus (macOS) ;
 *  - `montrerApplication()`, `quitter()`, `nomApp`, `langue`, `dossier()` ;
 *  - `fenetrePrincipale()` : la fenêtre principale, pour effacer la pastille quand elle est devant ;
 *  - `surMenus()` : appelé quand les entrées de menu changent (zone de notification de Windows et Linux).
 */
function installerAssistant(options) {
  const { ipcMain, depuisLaFenetre, adresseInterface, verrouillerContenu, fond, icone, montrerApplication, quitter, nomApp, dossier } = options;
  let langue = TEXTES[options.langue] ? options.langue : "en";
  const tx = (cle, valeur) => (TEXTES[langue][cle] ?? TEXTES.fr[cle]).replaceAll("{0}", valeur);

  const fichier = () => path.join(dossier(), "assistant.json");
  const lire = () => {
    try {
      const brut = JSON.parse(fs.readFileSync(fichier(), "utf8"));
      const p = brut?.position;
      return {
        pastilleAuLancement: brut?.pastilleAuLancement !== false,
        position: p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: Math.round(p.x), y: Math.round(p.y) } : null,
        nom: typeof brut?.nom === "string" ? brut.nom : "",
      };
    } catch {
      // Absent au premier lancement : la pastille s'affiche, à sa place par défaut.
      return { pastilleAuLancement: true, position: null, nom: "" };
    }
  };
  const reglages = lire();
  const ecrire = () => {
    try {
      fs.mkdirSync(dossier(), { recursive: true });
      const provisoire = fichier() + ".tmp";
      fs.writeFileSync(provisoire, JSON.stringify(reglages), "utf8");
      fs.renameSync(provisoire, fichier());
    } catch (err) {
      console.error("[helix] réglages de l'assistant non enregistrés :", err?.message ?? err);
    }
  };

  let nom = placement.nomPropre(reglages.nom);
  /** @type {import("electron").BrowserWindow | null} */
  let pastille = null;
  /** @type {import("electron").BrowserWindow | null} */
  let compacte = null;
  let tray = null;
  /** Le micro du réveil vocal est ouvert (dit par la fenêtre compacte). */
  let ecoute = false;
  let quitte = false;
  app.on("before-quit", () => {
    quitte = true;
  });

  const vivante = (f) => Boolean(f && !f.isDestroyed());
  const compacteVisible = () => vivante(compacte) && compacte.isVisible();

  /* ------------------------------- pastille ------------------------------ */

  /** Seule la pastille parle sur son canal. */
  const depuisLaPastille = (event) => vivante(pastille) && event.sender === pastille.webContents;

  function envoyerEtat() {
    if (!vivante(pastille)) return;
    pastille.webContents.send("helix:pastille-etat", {
      bulle: tx(ecoute ? "bulleEcoute" : "bulle", nom),
      ouverte: compacteVisible(),
      ecoute,
    });
  }

  function creerPastille() {
    if (vivante(pastille)) return pastille;
    const zones = screen.getAllDisplays().map((d) => d.workArea);
    const position = placement.positionValide(reglages.position, zones)
      ? reglages.position
      : placement.positionParDefaut(screen.getPrimaryDisplay().workArea);
    const ses = session.fromPartition(PARTITION_PASTILLE);
    // Rien à demander : ni micro, ni notification, ni rien d'autre.
    ses.setPermissionRequestHandler((_wc, _permission, rappel) => rappel(false));
    ses.setPermissionCheckHandler(() => false);
    pastille = new BrowserWindow({
      ...placement.PASTILLE,
      x: position.x,
      y: position.y,
      show: false,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      ...(process.platform === "darwin" ? { type: "panel" } : {}),
      // macOS : le premier clic sur la pastille d'une application inactive compte.
      acceptFirstMouse: true,
      title: nom,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: path.join(__dirname, "assistant", "pastillePreload.cjs"),
        partition: PARTITION_PASTILLE,
        webSecurity: true,
        allowRunningInsecureContent: false,
        spellcheck: false,
      },
    });
    pastille.setAlwaysOnTop(true, "floating");
    /*
     * `skipTransformProcessType` : sans lui, macOS reclasse toute l'application
     * en accessoire, et son icône quitte le Dock dès que la pastille paraît
     * (signalé par Medhi et mesuré le 29/12/2026 : Foreground devient UIElement).
     * Le type « panel » garde la pastille par-dessus une application en plein écran.
     */
    if (process.platform === "darwin") pastille.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    pastille.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    pastille.webContents.on("will-navigate", (evenement) => evenement.preventDefault());
    pastille.webContents.on("did-finish-load", envoyerEtat);
    // Sans voler la main à l'application qu'on utilise.
    pastille.once("ready-to-show", () => {
      if (!vivante(pastille)) return;
      pastille.showInactive();
      majPresencePlusTard();
    });
    pastille.on("moved", garderPosition);
    pastille.on("closed", () => {
      pastille = null;
      clearTimeout(minuteriePosition);
      majMenus();
    });
    void pastille.loadFile(path.join(__dirname, "assistant", "pastille.html"));
    return pastille;
  }

  let minuteriePosition = null;
  /** Retient la position de la pastille, une fois le déplacement fini. */
  function garderPosition() {
    clearTimeout(minuteriePosition);
    minuteriePosition = setTimeout(() => {
      if (!vivante(pastille)) return;
      const [x, y] = pastille.getPosition();
      reglages.position = { x, y };
      ecrire();
    }, 400);
  }

  /**
   * On tire la tête (pastille.js) : la page envoie l'écart du pointeur, borné
   * ici à un pas raisonnable ; la pastille reste entière dans la zone utile de
   * l'écran le plus proche, pour qu'on puisse toujours la rattraper.
   */
  function deplacerPastille(dx, dy) {
    if (!vivante(pastille) || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    if (Math.abs(dx) > 2000 || Math.abs(dy) > 2000) return;
    const [x, y] = pastille.getPosition();
    const { width, height } = placement.PASTILLE;
    const zone = screen.getDisplayNearestPoint({ x: Math.round(x + dx + width / 2), y: Math.round(y + dy + height / 2) }).workArea;
    const nx = Math.round(Math.min(Math.max(x + dx, zone.x), zone.x + zone.width - width));
    const ny = Math.round(Math.min(Math.max(y + dy, zone.y), zone.y + zone.height - height));
    pastille.setPosition(nx, ny);
    garderPosition();
  }

  /*
   * Deux têtes au même endroit, non : quand la fenêtre principale est au
   * premier plan, sa propre tête (en bas à droite de la fenêtre, comme
   * Bernard dans Actelyo) suffit, et la pastille du bureau s'efface. Elle
   * revient dès qu'on passe à une autre application. 15/12/2026.
   */
  let effaceePourPrincipale = false;
  function majPresence() {
    if (!vivante(pastille)) {
      effaceePourPrincipale = false;
      return;
    }
    const principale = options.fenetrePrincipale?.();
    const active = BrowserWindow.getFocusedWindow();
    const devant = Boolean(principale && active && (active === principale || (active === compacte && effaceePourPrincipale)));
    if (devant && pastille.isVisible()) {
      pastille.hide();
      effaceePourPrincipale = true;
    } else if (!devant && effaceePourPrincipale) {
      effaceePourPrincipale = false;
      pastille.showInactive();
    }
  }
  let minuteriePresence = null;
  const majPresencePlusTard = () => {
    clearTimeout(minuteriePresence);
    minuteriePresence = setTimeout(majPresence, 120);
  };
  app.on("browser-window-focus", majPresencePlusTard);
  app.on("browser-window-blur", majPresencePlusTard);

  function afficherPastille(visible) {
    if (visible) {
      effaceePourPrincipale = false;
      if (vivante(pastille)) pastille.showInactive();
      else creerPastille();
    } else if (vivante(pastille)) {
      pastille.close();
    }
    majMenus();
  }

  /* --------------------------- fenêtre compacte -------------------------- */

  const depuisLaCompacte = (event) => vivante(compacte) && event.sender === compacte.webContents;

  function creerCompacte() {
    if (vivante(compacte)) return compacte;
    compacte = new BrowserWindow({
      ...placement.COMPACTE,
      minWidth: 340,
      minHeight: 420,
      show: false,
      frame: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      maximizable: false,
      fullscreenable: false,
      backgroundColor: fond(),
      title: nom,
      webPreferences: {
        // Exactement les réglages de la fenêtre principale (main.cjs, createWindow), préchargement compris.
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: path.join(__dirname, "preload.cjs"),
        webSecurity: true,
        allowRunningInsecureContent: false,
        // Cachée, elle doit pouvoir écouter l'appel si le réveil vocal est allumé.
        backgroundThrottling: false,
      },
    });
    compacte.setAlwaysOnTop(true, "floating");
    verrouillerContenu(compacte);
    compacte.on("close", (evenement) => {
      if (quitte) return;
      // Fermer réduit : la conversation reste.
      evenement.preventDefault();
      compacte.hide();
    });
    const visibilite = () => {
      if (!vivante(compacte)) return;
      compacte.webContents.send("helix:assistant-visible", compacte.isVisible());
      envoyerEtat();
    };
    compacte.on("show", visibilite);
    compacte.on("hide", visibilite);
    compacte.on("closed", () => {
      compacte = null;
      ecoute = false;
      envoyerEtat();
      majMenus();
    });
    void compacte.loadURL(adresseInterface({ vue: "assistant" }));
    return compacte;
  }

  /** Ouvre la fenêtre compacte près de la pastille (au-dessus, sinon en dessous, sinon à gauche). */
  function montrer() {
    const f = creerCompacte();
    let ancre;
    if (vivante(pastille)) ancre = pastille.getBounds();
    else {
      // Pas de pastille : là où elle serait, sur l'écran du pointeur.
      const zone = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
      ancre = { ...placement.positionParDefaut(zone), ...placement.PASTILLE };
    }
    const zone = screen.getDisplayMatching(ancre).workArea;
    const { x, y, width, height } = placement.placerFenetre(ancre, zone);
    f.setBounds({ x, y, width, height });
    f.show();
    f.focus();
  }

  function masquer() {
    if (vivante(compacte)) compacte.hide();
  }

  function basculer() {
    if (compacteVisible()) masquer();
    else montrer();
  }

  function arreterEcoute() {
    if (vivante(compacte)) compacte.webContents.send("helix:assistant-arreter-ecoute");
  }

  /* -------------------------------- menus -------------------------------- */

  /** Les entrées communes : menu de l'application, zone de notification, Dock. */
  function entreesMenu() {
    return [
      { label: tx("ouvrirAssistant", nom), click: montrer },
      {
        label: tx("pastille", nom),
        type: "checkbox",
        // Affichée, même effacée le temps que la fenêtre principale est devant.
        checked: vivante(pastille),
        click: (element) => afficherPastille(element.checked),
      },
      ...(ecoute ? [{ label: tx("arreterEcoute", nom), click: arreterEcoute }] : []),
    ];
  }

  /*
   * macOS n'avait ni icône dans la barre des menus ni menu propre (celui
   * d'Electron par défaut). On y pose, sobrement : une icône monochrome
   * (l'image de la zone de notification, en modèle), le menu de l'application
   * avec les mêmes rubriques standard, et le menu du Dock. Windows et Linux
   * gardent leur icône et leur menu (zoneNotification.cjs), qui reprennent
   * ces entrées.
   */
  function menusMac() {
    if (process.platform !== "darwin") return;
    try {
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          {
            label: nomApp,
            submenu: [
              { role: "about" },
              { type: "separator" },
              ...entreesMenu(),
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
          { role: "fileMenu" },
          { role: "editMenu" },
          { role: "viewMenu" },
          { role: "windowMenu" },
        ]),
      );
      app.dock?.setMenu(Menu.buildFromTemplate(entreesMenu()));
      if (!tray) {
        const image = nativeImage.createFromPath(icone);
        image.setTemplateImage(true);
        tray = new Tray(image);
      }
      tray.setToolTip(nomApp);
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: tx("ouvrirApp", nomApp), click: montrerApplication },
          ...entreesMenu(),
          { type: "separator" },
          { label: tx("quitterApp", nomApp), click: quitter },
        ]),
      );
    } catch (err) {
      console.error("[helix] menus de l'assistant :", err?.message ?? err);
    }
  }

  function majMenus() {
    menusMac();
    try {
      options.surMenus?.();
    } catch {
      /* zone de notification absente */
    }
  }

  function majTout() {
    if (vivante(pastille)) pastille.setTitle(nom);
    if (vivante(compacte)) compacte.setTitle(nom);
    envoyerEtat();
    majMenus();
  }

  /* --------------------------------- IPC --------------------------------- */

  ipcMain.on("helix:pastille-basculer", (event) => {
    if (!depuisLaPastille(event)) return;
    basculer();
  });
  ipcMain.on("helix:pastille-deplacer", (event, dx, dy) => {
    if (!depuisLaPastille(event)) return;
    deplacerPastille(dx, dy);
  });
  ipcMain.on("helix:assistant-ouvrir", (event) => {
    if (!depuisLaFenetre(event)) return;
    montrer();
  });
  ipcMain.on("helix:assistant-reduire", (event) => {
    if (!depuisLaFenetre(event)) return;
    masquer();
  });
  ipcMain.on("helix:assistant-application", (event) => {
    if (!depuisLaFenetre(event)) return;
    montrerApplication();
  });
  ipcMain.on("helix:assistant-nom", (event, brut) => {
    if (!depuisLaFenetre(event)) return;
    const propre = placement.nomPropre(brut);
    if (propre === nom) return;
    nom = propre;
    reglages.nom = propre;
    ecrire();
    majTout();
  });
  ipcMain.on("helix:assistant-ecoute", (event, actif) => {
    // Seule la fenêtre compacte écoute : la principale ne peut pas allumer le témoin.
    if (!depuisLaFenetre(event) || !depuisLaCompacte(event)) return;
    ecoute = actif === true;
    majTout();
  });
  const etat = (event) => ({
    pastilleAuLancement: reglages.pastilleAuLancement,
    pastilleVisible: vivante(pastille),
    compacte: depuisLaCompacte(event),
    visible: compacteVisible(),
  });
  ipcMain.handle("helix:assistant-etat", (event) => {
    if (!depuisLaFenetre(event)) throw new Error("Refusé.");
    return etat(event);
  });
  ipcMain.handle("helix:assistant-reglage", (event, demande) => {
    if (!depuisLaFenetre(event)) throw new Error("Refusé.");
    if (demande && typeof demande === "object") {
      if (typeof demande.pastilleAuLancement === "boolean") {
        reglages.pastilleAuLancement = demande.pastilleAuLancement;
        ecrire();
      }
      if (typeof demande.pastilleVisible === "boolean") afficherPastille(demande.pastilleVisible);
    }
    return etat(event);
  });

  return {
    /** Au lancement, après la fenêtre principale : la pastille, si le réglage le veut. */
    demarrer() {
      if (reglages.pastilleAuLancement) creerPastille();
      majMenus();
    },
    estCompacte: (wc) => vivante(compacte) && wc === compacte.webContents,
    entreesMenu,
    montrer,
    changerLangue(l) {
      if (!TEXTES[l] || l === langue) return;
      langue = l;
      majTout();
    },
  };
}

module.exports = { installerAssistant, TEXTES };
