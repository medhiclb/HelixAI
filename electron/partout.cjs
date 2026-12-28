/**
 * « Helix partout » (28/12/2026) : du texte sélectionné dans n'importe quelle
 * application, un raccourci global, et une petite fenêtre propose de le
 * corriger, le traduire, le résumer, le reformuler ou d'y répondre.
 *
 * Éteint par défaut. Le presse-papiers n'est lu qu'à l'appui sur le
 * raccourci ; la manière de lire la sélection, et ce qui l'interdit, sont dans
 * partout/regles.cjs et partout/echange.cjs, la frappe dans partout/systeme.cjs.
 *
 * La fenêtre charge l'interface (`?vue=partout`, src/pages/VuePartout.tsx)
 * avec son propre préchargement, plus étroit que celui de la fenêtre
 * principale. Elle est créée à chaque appui et détruite à la fermeture : rien
 * du texte ne reste en mémoire, et elle ne pèse rien le reste du temps.
 *
 * Réglage de la machine dans `partout.json`, à côté du profil de l'application.
 */
const fs = require("node:fs");
const path = require("node:path");
const { BrowserWindow, ClipboardItem, app, clipboard, globalShortcut, screen, systemPreferences } = require("electron");
const regles = require("./partout/regles.cjs");
const { creerEchange } = require("./partout/echange.cjs");
const { creerSysteme } = require("./partout/systeme.cjs");

/** Ce que la page peut renvoyer : au-delà, ce n'est plus une réponse. */
const REPONSE_MAX = 400_000;

/** Les seules valeurs du coffre dont cette fenêtre a besoin pour parler à l'instance. */
const SECRETS = ["helix:session-token", "helix:instance", "helix:identity:current"];

const wayland = regles.estWayland(process.platform, process.env);

/**
 * À appeler avant que l'application soit prête. Sous Wayland, un raccourci
 * global passe par le portail du bureau, qui demande son accord à la personne.
 */
function preparerWayland() {
  if (!wayland) return;
  const deja = app.commandLine.getSwitchValue("enable-features");
  app.commandLine.appendSwitch("enable-features", [deja, "GlobalShortcutsPortal"].filter(Boolean).join(","));
}

/**
 * Options :
 *  - `ipcMain`, `depuisLaFenetre` (les réglages viennent de l'interface) ;
 *  - `adresseInterface(extra)`, `fond()` : comme pour la fenêtre principale ;
 *  - `coffre` : lu seulement, et trois valeurs seulement ;
 *  - `fenetrePrincipale()`, `montrerApplication()`, `dossier()`, `nomApp`.
 */
function installerPartout({ ipcMain, depuisLaFenetre, adresseInterface, fond, coffre, fenetrePrincipale, montrerApplication, dossier, nomApp }) {
  const plateforme = process.platform;
  const accessibilite = () => plateforme !== "darwin" || systemPreferences.isTrustedAccessibilityClient(false);
  const echange = creerEchange({ clipboard, ClipboardItem, systeme: creerSysteme(), plateforme, wayland, accessibilite });

  /* ------------------------------- réglage ------------------------------- */

  const fichier = () => path.join(dossier(), "partout.json");
  const reglages = (() => {
    try {
      const brut = JSON.parse(fs.readFileSync(fichier(), "utf8"));
      const v = regles.validerRaccourci(brut?.raccourci, plateforme);
      return { actif: brut?.actif === true, raccourci: v.ok ? v.raccourci : regles.raccourciParDefaut(plateforme) };
    } catch {
      return { actif: false, raccourci: regles.raccourciParDefaut(plateforme) };
    }
  })();
  const ecrire = () => {
    try {
      fs.mkdirSync(dossier(), { recursive: true });
      const provisoire = fichier() + ".tmp";
      fs.writeFileSync(provisoire, JSON.stringify(reglages), "utf8");
      fs.renameSync(provisoire, fichier());
      return true;
    } catch (err) {
      console.error("[helix] réglage du raccourci non enregistré :", err?.message ?? err);
      return false;
    }
  };

  /** Le raccourci réellement tenu auprès du système, ou `null`. */
  let tenu = null;
  function tenir(raccourci) {
    if (tenu === raccourci) return true;
    let pose = false;
    try {
      pose = globalShortcut.register(raccourci, () => void appuyer()) && globalShortcut.isRegistered(raccourci);
    } catch {
      pose = false;
    }
    // Le nouveau d'abord, l'ancien ensuite : un refus laisse le raccourci d'avant en place.
    if (!pose) return false;
    lacher();
    tenu = raccourci;
    return true;
  }
  function lacher() {
    if (tenu) globalShortcut.unregister(tenu);
    tenu = null;
  }
  app.on("will-quit", lacher);

  const etat = () => ({
    actif: reglages.actif,
    raccourci: reglages.raccourci,
    /** Allumé, mais une autre application (ou le système) tient déjà ce raccourci. */
    pris: reglages.actif && tenu !== reglages.raccourci,
    wayland,
    accessibilite: accessibilite(),
  });

  /* -------------------------------- fenêtre ------------------------------- */

  /** @type {import("electron").BrowserWindow | null} */
  let fenetre = null;
  /** La sélection de cet appui : une promesse de `echange.lire()`, remise une fois à la page. */
  let lecture = null;
  let cible = null;
  let original = "";
  let occupe = false;
  let remplacement = false;
  const vivante = (f) => Boolean(f && !f.isDestroyed());
  const depuisPartout = (event) => vivante(fenetre) && event.sender === fenetre.webContents;

  function fermer() {
    if (vivante(fenetre)) fenetre.destroy();
    fenetre = null;
    lecture = null;
    cible = null;
    original = "";
  }

  function creer(point) {
    const place = regles.placerPresDuPointeur(point, screen.getDisplayNearestPoint(point).workArea);
    const f = new BrowserWindow({
      ...place,
      minWidth: 360,
      minHeight: 320,
      show: false,
      frame: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      // macOS : un panneau prend le clavier sans mettre l'application devant ; la fenêtre d'origine le reste.
      ...(plateforme === "darwin" ? { type: "panel" } : {}),
      backgroundColor: fond(),
      title: nomApp,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: path.join(__dirname, "partout", "preload.cjs"),
        webSecurity: true,
        allowRunningInsecureContent: false,
        // Des textes venus d'ailleurs : rien n'en est retenu, pas même un mot pour le correcteur.
        spellcheck: false,
      },
    });
    f.setAlwaysOnTop(true, "floating");
    // Plus strict que la fenêtre principale : aucun lien ne sort d'ici, et la page n'en quitte pas.
    f.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    f.webContents.on("will-navigate", (evenement) => evenement.preventDefault());
    f.on("closed", () => {
      if (fenetre === f) fermer();
    });
    return f;
  }

  /** L'appui sur le raccourci. */
  async function appuyer() {
    if (occupe || remplacement || !reglages.actif) return;
    // Déjà ouverte et devant : un second appui ne doit pas perdre une réponse en cours.
    if (vivante(fenetre) && fenetre.isFocused()) return;
    occupe = true;
    try {
      fermer();
      const f = creer(screen.getCursorScreenPoint());
      fenetre = f;
      /*
       * La fenêtre ne se montre qu'une fois la sélection lue : montrée avant,
       * elle prendrait le clavier, et c'est elle qui recevrait Copier. La page
       * se charge pendant ce temps. Sous Wayland, c'est l'inverse : seule une
       * fenêtre devant a le droit de lire le presse-papiers.
       */
      if (wayland) {
        lecture = new Promise((resolve) => {
          const lire = () => {
            clearTimeout(attente);
            setTimeout(() => resolve(echange.lire()), 60);
          };
          const attente = setTimeout(lire, 2000);
          f.once("focus", lire);
        });
        f.once("ready-to-show", () => montrer(f));
      } else {
        lecture = echange.lire();
      }
      void f.loadURL(adresseInterface({ vue: "partout" })).catch(() => {});
      const lue = await lecture;
      if (fenetre !== f || !vivante(f)) return;
      cible = lue.remplacer ? lue.cible : null;
      original = lue.remplacer ? lue.texte : "";
      if (!wayland) montrer(f);
    } catch (err) {
      // Jamais le texte : seulement la nature de la panne.
      console.error("[helix] raccourci partout :", err?.name ?? "erreur");
    } finally {
      occupe = false;
    }
  }

  function montrer(f) {
    if (!vivante(f)) return;
    f.show();
    f.focus();
  }

  /* ---------------------------------- IPC --------------------------------- */

  ipcMain.on("helix:partout-initial", (event) => {
    if (!depuisPartout(event)) {
      event.returnValue = { disponible: false, valeurs: {} };
      return;
    }
    const tout = coffre.lire();
    event.returnValue = {
      disponible: coffre.disponible(),
      valeurs: Object.fromEntries(SECRETS.filter((c) => typeof tout[c] === "string").map((c) => [c, tout[c]])),
    };
  });

  ipcMain.handle("helix:partout-selection", async (event) => {
    if (!depuisPartout(event)) throw new Error("Refusé.");
    const attente = lecture;
    const { texte, motif, remplacer } = (await attente) ?? { texte: "", motif: "vide", remplacer: false };
    // Remise une fois : le processus principal ne la garde que pour remplacer (`original`).
    if (lecture === attente) lecture = null;
    // La fenêtre a pu être fermée, puis rouverte sur autre chose, pendant la lecture.
    if (!depuisPartout(event)) throw new Error("Refusé.");
    return { texte, motif, remplacer };
  });

  const texteRecu = (v) => typeof v === "string" && v.trim() !== "" && v.length <= REPONSE_MAX;

  ipcMain.handle("helix:partout-copier", async (event, texte) => {
    if (!depuisPartout(event)) throw new Error("Refusé.");
    if (!texteRecu(texte)) return { ok: false };
    try {
      await clipboard.writeText(texte);
      return { ok: String(await clipboard.readText()).replace(/\r\n/g, "\n") === texte.replace(/\r\n/g, "\n") };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle("helix:partout-remplacer", async (event, texte) => {
    if (!depuisPartout(event)) throw new Error("Refusé.");
    if (!texteRecu(texte) || !cible || remplacement) return { ok: false, motif: "fenetre" };
    const f = fenetre;
    remplacement = true;
    try {
      // Cachée d'abord : le clavier revient à la fenêtre d'origine.
      f.hide();
      const r = await echange.remplacer(cible, regles.texteAColler(original, texte));
      if (fenetre !== f) return r;
      // Un presse-papiers non remis se dit : la fenêtre reste, au lieu de se fermer comme si tout allait bien.
      if (r.ok && !r.motif) setImmediate(() => fenetre === f && fermer());
      else montrer(f);
      return r;
    } finally {
      remplacement = false;
    }
  });

  ipcMain.on("helix:partout-fermer", (event) => {
    if (depuisPartout(event)) fermer();
  });
  ipcMain.on("helix:partout-application", (event) => {
    if (!depuisPartout(event)) return;
    fermer();
    montrerApplication();
  });

  /*
   * « Ouvrir dans un Chat » : c'est la fenêtre principale qui crée le Chat,
   * elle seule tient la liste (deux écrivains se perdraient des Chats). Gardé
   * ici le temps qu'elle soit prête, puis oublié.
   */
  let chatEnAttente = null;
  let prete = null;
  function transmettreChat() {
    const principale = fenetrePrincipale();
    if (!chatEnAttente || !vivante(principale) || prete !== principale.webContents) return;
    principale.webContents.send("helix:partout-chat", chatEnAttente);
    chatEnAttente = null;
  }
  ipcMain.handle("helix:partout-ouvrir-chat", (event, chat) => {
    if (!depuisPartout(event)) throw new Error("Refusé.");
    if (!chat || !texteRecu(chat.question) || !texteRecu(chat.reponse)) return { ok: false };
    chatEnAttente = {
      question: chat.question,
      reponse: chat.reponse,
      ...(typeof chat.modele === "string" && chat.modele.length <= 300 ? { modele: chat.modele } : {}),
      enLigne: chat.enLigne === true,
    };
    setImmediate(() => {
      fermer();
      montrerApplication();
      transmettreChat();
    });
    return { ok: true };
  });
  ipcMain.on("helix:partout-chat-pret", (event) => {
    if (!depuisLaFenetre(event)) return;
    const principale = fenetrePrincipale();
    if (!vivante(principale) || event.sender !== principale.webContents) return;
    prete = event.sender;
    transmettreChat();
  });

  ipcMain.handle("helix:partout-etat", (event) => {
    if (!depuisLaFenetre(event)) throw new Error("Refusé.");
    return etat();
  });
  ipcMain.handle("helix:partout-reglage", (event, demande) => {
    if (!depuisLaFenetre(event)) throw new Error("Refusé.");
    if (!demande || typeof demande !== "object") return { ...etat(), refus: "format" };
    let raccourci = reglages.raccourci;
    if (demande.raccourci !== undefined) {
      const v = regles.validerRaccourci(demande.raccourci, plateforme);
      if (!v.ok) return { ...etat(), refus: v.motif };
      raccourci = v.raccourci;
    }
    const actif = typeof demande.actif === "boolean" ? demande.actif : reglages.actif;
    if (actif && !tenir(raccourci)) return { ...etat(), refus: "pris" };
    if (!actif) {
      lacher();
      fermer();
    }
    reglages.actif = actif;
    reglages.raccourci = raccourci;
    return ecrire() ? etat() : { ...etat(), refus: "disque" };
  });
  /** macOS : la demande d'autorisation du système, seulement au clic. */
  ipcMain.handle("helix:partout-accessibilite", (event) => {
    if (!depuisLaFenetre(event)) throw new Error("Refusé.");
    if (plateforme === "darwin") systemPreferences.isTrustedAccessibilityClient(true);
    return etat();
  });

  return {
    /** Au lancement : le raccourci, si le réglage le veut. */
    demarrer() {
      if (reglages.actif && !tenir(reglages.raccourci)) console.error("[helix] raccourci partout : déjà pris par une autre application.");
    },
  };
}

module.exports = { installerPartout, preparerWayland };
