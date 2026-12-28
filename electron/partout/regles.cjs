/**
 * « Helix partout » (28/12/2026) : ce qui se décide sans toucher au système.
 *
 * Module pur, sans Electron : `scripts/essai-raccourci.mjs` l'exerce tel quel.
 * Le raccourci est-il acceptable, peut-on simuler Copier, le presse-papiers
 * contient-il un secret, peut-on remplacer la sélection, où poser la fenêtre.
 */

/** La fenêtre, en points ; bornée à l'écran par `placerPresDuPointeur`. */
const TAILLE = { width: 460, height: 560 };

/** Texte sélectionné transmis à la fenêtre : au-delà, on le dit au lieu de couper sans prévenir. */
const TEXTE_MAX = 30_000;

/* ------------------------------- raccourci -------------------------------- */

/*
 * Ni Alt+Espace ni Cmd+Maj+Espace, pris par des lanceurs et des gestionnaires
 * de mots de passe ; ni Alt seul sous Windows, qui ouvre le menu de la fenêtre.
 */
const raccourciParDefaut = (plateforme) => (plateforme === "darwin" ? "Control+Alt+H" : "Control+Shift+Y");

/** La dictée (dicter.cjs). Sous Linux, Ctrl+Maj+U sert déjà à saisir un caractère par son code. */
const raccourciDicteeParDefaut = (plateforme) => (plateforme === "darwin" ? "Control+Alt+D" : plateforme === "win32" ? "Control+Shift+U" : "Control+Shift+F9");

const ORDRE = ["Control", "Alt", "Shift", "Command", "Super"];
const MODIFICATEURS = {
  control: "Control",
  ctrl: "Control",
  alt: "Alt",
  option: "Alt",
  shift: "Shift",
  command: "Command",
  cmd: "Command",
  super: "Super",
  meta: "Super",
};

/** Pris par le système : l'enregistrement réussirait parfois, et la personne perdrait une capture d'écran ou sa session. */
const RESERVES = {
  darwin: ["Shift+Command+3", "Shift+Command+4", "Shift+Command+5", "Shift+Command+Q", "Control+Command+Q", "Control+Command+F", "Control+Command+Space", "Control+Alt+Space", "Command+Space", "Control+Space", "Alt+Command+Space", "Alt+Command+H"],
  win32: ["Alt+F4", "Alt+Space", "Control+Space", "Shift+Super+S"],
  linux: ["Alt+Space", "Super+Space", "Alt+F4", "Alt+F2"],
};

/**
 * Le raccourci tel qu'Electron l'attend, ou pourquoi il est refusé :
 *  - `format` : pas un raccourci ;
 *  - `faible` : il gênerait la frappe partout (⌘C, Maj+A…) ;
 *  - `altgr` : sous Windows et Linux, Ctrl+Alt vaut AltGr, qui écrit des caractères ;
 *  - `reserve` : déjà au système.
 */
function validerRaccourci(brut, plateforme) {
  if (typeof brut !== "string" || brut.length > 60) return { ok: false, motif: "format" };
  const morceaux = brut.split("+").map((m) => m.trim());
  const touche = morceaux.pop() ?? "";
  const mods = new Set();
  for (const m of morceaux) {
    const connu = MODIFICATEURS[m.toLowerCase()];
    if (!connu || mods.has(connu)) return { ok: false, motif: "format" };
    if ((connu === "Command") !== (plateforme === "darwin") && (connu === "Command" || connu === "Super")) return { ok: false, motif: "format" };
    mods.add(connu);
  }
  const fonction = /^F([1-9]|1\d|2[0-4])$/i.exec(touche);
  const espace = /^space$/i.test(touche);
  if (!fonction && !espace && !/^[A-Z0-9]$/i.test(touche)) return { ok: false, motif: "format" };
  const fortes = [...mods].filter((m) => m !== "Shift").length;
  if (fonction) {
    // F13 à F24 n'existent que sur les claviers étendus, où elles ne servent à rien d'autre.
    if (Number(fonction[1]) < 13 && fortes === 0) return { ok: false, motif: "faible" };
  } else if (fortes === 0 || (mods.size < 2 && !espace)) {
    return { ok: false, motif: "faible" };
  }
  if (plateforme !== "darwin" && !fonction && !espace && mods.has("Control") && mods.has("Alt")) return { ok: false, motif: "altgr" };
  const raccourci = [...ORDRE.filter((m) => mods.has(m)), espace ? "Space" : touche.toUpperCase()].join("+");
  if ((RESERVES[plateforme] ?? RESERVES.linux).includes(raccourci)) return { ok: false, motif: "reserve" };
  return { ok: true, raccourci };
}

/* ------------------------------- stratégie -------------------------------- */

/** Une session Wayland ne laisse aucune application taper à la place de la personne. */
const estWayland = (plateforme, env) =>
  plateforme === "linux" && (String(env?.XDG_SESSION_TYPE ?? "").toLowerCase() === "wayland" || Boolean(env?.WAYLAND_DISPLAY));

/**
 * Comment lire la sélection :
 *  - `copie` : simuler Copier, puis remettre le presse-papiers (macOS avec
 *    l'autorisation Accessibilité, Windows) ;
 *  - `selection` : X11 tient la sélection à part, rien à simuler ;
 *  - `manuel` : la personne copie d'abord, puis tape le raccourci.
 */
function choisirStrategie({ plateforme, wayland, accessibilite }) {
  if (plateforme === "darwin") return accessibilite ? { mode: "copie" } : { mode: "manuel", motif: "accessibilite" };
  if (plateforme === "win32") return { mode: "copie" };
  if (wayland) return { mode: "manuel", motif: "wayland" };
  return { mode: "selection" };
}

/* ----------------------------- presse-papiers ----------------------------- */

/**
 * Les marques posées par les gestionnaires de mots de passe (et la navigation
 * privée des navigateurs) pour dire « ne pas garder, ne pas lire ».
 * nspasteboard.org pour macOS ; formats documentés par Microsoft ; KDE.
 */
const MARQUES_SECRETES = [
  "org.nspasteboard.ConcealedType",
  "org.nspasteboard.TransientType",
  "org.nspasteboard.AutoGeneratedType",
  "com.agilebits.onepassword",
  "de.petermaurer.TransientPasteboardType",
  "com.typeit4me.clipping",
  "Pasteboard generator type",
  "ExcludeClipboardContentFromMonitorProcessing",
  "CanIncludeInClipboardHistory",
  "Clipboard Viewer Ignore",
  "x-kde-passwordManagerHint",
];
const secretes = new Set(MARQUES_SECRETES.map((m) => m.toLowerCase()));
const estConfidentiel = (types) => types.some((t) => secretes.has(String(t).toLowerCase()));

/** Fichiers copiés : Electron ne saurait pas les remettre. */
const FICHIERS = /^(public\.file-url|NSFilenamesPboardType|com\.apple\.pasteboard\.promised-file.*|CF_HDROP|FileGroupDescriptor(W)?|Shell IDList Array|FileContents)$/i;
/** Texte, HTML, texte enrichi, image : ce que `pressePapiers.cjs` sait remettre. */
const REMETTABLE = /^(public\.(utf8-plain-text|utf16-plain-text|utf16-external-plain-text|plain-text|text|html|rtf|png|tiff|jpeg)|NSStringPboardType|com\.apple\.traditional-mac-plain-text|CF_(UNICODETEXT|TEXT|OEMTEXT|BITMAP|DIB|DIBV5)|HTML Format|Rich Text Format|PNG|text\/plain.*|text\/html.*|text\/rtf.*|image\/.*|UTF8_STRING|STRING|TEXT)$/i;

/** Peut-on écraser le presse-papiers le temps d'une copie ? `{ ok }`, ou le motif du refus. */
function peutEcraser(types) {
  if (estConfidentiel(types)) return { ok: false, motif: "confidentiel" };
  if (types.some((t) => FICHIERS.test(t))) return { ok: false, motif: "irremplacable" };
  if (types.length > 0 && !types.some((t) => REMETTABLE.test(t))) return { ok: false, motif: "irremplacable" };
  return { ok: true };
}

/* -------------------------------- remplacer ------------------------------- */

/*
 * Jamais dans un terminal : la réponse d'un modèle, collée à l'invite, peut
 * s'exécuter dès son premier retour à la ligne.
 */
const TERMINAUX =
  /^(com\.apple\.terminal|com\.googlecode\.iterm2|dev\.warp\..*|com\.mitchellh\.ghostty|net\.kovidgoyal\.kitty|(org|io)\.alacritty|com\.github\.wez\.wezterm|co\.zeit\.hyper|org\.tabby|consolewindowclass|pseudoconsolewindow|cascadia_hosting_window_class|mintty|putty|kitty|virtualconsoleclass|alacritty|org\.wezfurlong\.wezterm|window class|gnome-terminal.*|org\.gnome\.(terminal|console|ptyxis)|konsole|xterm|uxterm|urxvt|xfce4-terminal|tilix|terminator|com\.mitchellh\.ghostty|foot|st-256color|guake|yakuake)$/i;
const estTerminal = (application) => typeof application === "string" && TERMINAUX.test(application);

/** Une cible où coller : une fenêtre reconnue, et pas un terminal. */
const peutRemplacer = (cible) => Boolean(cible && cible.fenetre && !estTerminal(cible.application));

/**
 * Le texte à coller : sans caractère de contrôle (une touche Échap dans un
 * collage sort du mode d'un éditeur), avec les espaces et sauts de ligne qui
 * entouraient la sélection, que les modèles perdent.
 */
function texteAColler(original, reponse) {
  const net = String(reponse)
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "")
    .trim();
  const avant = /^\s*/.exec(original)?.[0] ?? "";
  const apres = original.trim() ? (/\s*$/.exec(original)?.[0] ?? "") : "";
  return avant + net + apres;
}

/* ------------------------------- placement -------------------------------- */

/** Près du pointeur, entière dans la zone utile de son écran. */
function placerPresDuPointeur(point, zone, taille = TAILLE) {
  const width = Math.min(taille.width, zone.width);
  const height = Math.min(taille.height, zone.height);
  const borner = (v, min, max) => Math.round(Math.min(Math.max(v, min), max));
  return {
    x: borner(point.x + 12, zone.x, zone.x + zone.width - width),
    y: borner(point.y + 12, zone.y, zone.y + zone.height - height),
    width,
    height,
  };
}

module.exports = {
  TAILLE,
  TEXTE_MAX,
  MARQUES_SECRETES,
  raccourciParDefaut,
  raccourciDicteeParDefaut,
  validerRaccourci,
  estWayland,
  choisirStrategie,
  estConfidentiel,
  peutEcraser,
  estTerminal,
  peutRemplacer,
  texteAColler,
  placerPresDuPointeur,
};
