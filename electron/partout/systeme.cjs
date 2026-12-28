/**
 * Ce que « Helix partout » demande au système (28/12/2026) : quelle fenêtre
 * est devant, quels **types** contient le presse-papiers (jamais son contenu),
 * taper Copier, taper Coller dans la fenêtre d'origine.
 *
 * Aucun programme ajouté : `osascript` sous macOS (comme computer.ts), Windows
 * PowerShell sous Windows. Sous Linux (X11), rien n'est simulé pour lire ; pour
 * remplacer, `xdotool` s'il est là, sinon le bouton n'est pas proposé.
 *
 * Les scripts sont fixes. Seuls s'y ajoutent deux nombres relevés ici même et
 * vérifiés (`lireCible`) : ni texte de la page, ni nom de fenêtre.
 *
 * Chaque fonction rend `null` ou `{ ok: false }` en cas d'échec, sans lever.
 */
const { execFile } = require("node:child_process");
const path = require("node:path");

function executer(commande, args, delai) {
  return new Promise((resolve) => {
    try {
      const enfant = execFile(commande, args, { timeout: delai, maxBuffer: 1 << 20, windowsHide: true }, (err, sortie) =>
        resolve({ ok: !err, sortie: String(sortie ?? "") }),
      );
      enfant.stdin?.end();
    } catch {
      resolve({ ok: false, sortie: "" });
    }
  });
}

/* --------------------------------- macOS ---------------------------------- */

/*
 * La fenêtre est désignée par son numéro (CGWindowList), qui se lit sans
 * l'autorisation d'enregistrer l'écran ; son titre, lui, n'est pas demandé.
 *
 * `touche` cherche où est la lettre sur le clavier de la personne : le code
 * matériel de « c » n'est pas le même en bépo ou en Dvorak, et ⌘ suivi d'une
 * autre lettre ferait autre chose que copier.
 */
const SCRIPT_MAC = `
ObjC.import('AppKit');
ObjC.import('CoreGraphics');
var pp = $.NSPasteboard.generalPasteboard;
function pause(s) { $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(s)); }
function types() { return ObjC.deepUnwrap(pp.types) || []; }
function devant() {
  var a = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  if (a.isNil()) return null;
  var pid = a.processIdentifier;
  var toutes = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, 0))) || [];
  var f = toutes.filter(function (w) { return w.kCGWindowOwnerPID === pid && w.kCGWindowLayer === 0 && w.kCGWindowAlpha !== 0 && w.kCGWindowBounds.Width > 40 && w.kCGWindowBounds.Height > 40; })[0];
  return { processus: pid, fenetre: f ? f.kCGWindowNumber : 0, application: ObjC.unwrap(a.bundleIdentifier) || '' };
}
function touche(lettre, defaut) {
  for (var k = 0; k < 51; k++) {
    var e = $.NSEvent.eventWithCGEvent($.CGEventCreateKeyboardEvent(null, k, true));
    if (e.isNil()) continue;
    var s = ObjC.unwrap(e.charactersByApplyingModifiers($.NSEventModifierFlagCommand));
    if (s && s.toLowerCase() === lettre) return k;
  }
  return defaut;
}
function relacher() {
  for (var i = 0; i < 40 && (Number($.CGEventSourceFlagsState($.kCGEventSourceStateHIDSystemState)) & 0x1E0000); i++) pause(0.02);
}
function commande(lettre, defaut) {
  var k = touche(lettre, defaut);
  [true, false].forEach(function (bas) {
    var e = $.CGEventCreateKeyboardEvent(null, k, bas);
    $.CGEventSetFlags(e, $.kCGEventFlagMaskCommand);
    $.CGEventPost($.kCGHIDEventTap, e);
    pause(0.02);
  });
}
function run(argv) {
  if (argv[0] === 'inspecter') return JSON.stringify({ cible: devant(), types: types() });
  if (argv[0] === 'copier') {
    var avant = String(pp.changeCount);
    relacher();
    commande('c', 8);
    for (var i = 0; i < 60 && String(pp.changeCount) === avant; i++) pause(0.025);
    var change = String(pp.changeCount) !== avant;
    if (change) pause(0.03);
    return JSON.stringify({ ok: true, change: change, types: types() });
  }
  if (argv[0] === 'coller') {
    var pid = Number(argv[1]), fenetre = Number(argv[2]);
    for (var j = 0; j < 15; j++) {
      var d = devant();
      if (d && d.processus === pid && d.fenetre === fenetre) {
        relacher();
        commande('v', 9);
        return JSON.stringify({ ok: true });
      }
      if (j === 1) {
        var a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
        if (a.isNil()) break;
        a.activateWithOptions($.NSApplicationActivateIgnoringOtherApps);
      }
      pause(0.08);
    }
    return JSON.stringify({ ok: false });
  }
}
`;

/* -------------------------------- Windows --------------------------------- */

/*
 * Ctrl+Inser plutôt que Ctrl+C : le même « Copier » partout sous Windows, sauf
 * dans une console, où Ctrl+C sans sélection arrête le programme en cours.
 *
 * Les modificateurs du raccourci sont encore enfoncés quand il part : on attend
 * qu'ils se relèvent, puis on les relève, sinon l'application recevrait
 * Ctrl+Maj+Inser.
 *
 * Un poste où la stratégie de l'entreprise interdit `Add-Type` fait échouer le
 * script : la fenêtre passe alors au repli (copier, puis le raccourci).
 */
const SCRIPT_WINDOWS = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Threading;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class Partout {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
  [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr h);
  [DllImport("user32.dll")] static extern bool CloseClipboard();
  [DllImport("user32.dll")] static extern uint EnumClipboardFormats(uint f);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClipboardFormatName(uint f, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  static readonly int[] Mods = { 0xA0, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0x5B, 0x5C };
  public static string Classe(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public static string[] Types() {
    bool ouvert = false;
    for (int i = 0; i < 10 && !(ouvert = OpenClipboard(IntPtr.Zero)); i++) Thread.Sleep(20);
    if (!ouvert) throw new Exception("clipboard");
    var l = new List<string>();
    try {
      for (uint f = EnumClipboardFormats(0); f != 0; f = EnumClipboardFormats(f)) {
        switch (f) {
          case 1: l.Add("CF_TEXT"); break;
          case 2: l.Add("CF_BITMAP"); break;
          case 7: l.Add("CF_OEMTEXT"); break;
          case 8: l.Add("CF_DIB"); break;
          case 13: l.Add("CF_UNICODETEXT"); break;
          case 15: l.Add("CF_HDROP"); break;
          case 17: l.Add("CF_DIBV5"); break;
          default:
            var s = new StringBuilder(256);
            l.Add(GetClipboardFormatName(f, s, 256) > 0 ? s.ToString() : "CF_" + f);
            break;
        }
      }
    } finally { CloseClipboard(); }
    return l.ToArray();
  }
  static void Relacher() {
    for (int i = 0; i < 40; i++) {
      bool enfonce = false;
      foreach (int k in Mods) if ((GetAsyncKeyState(k) & 0x8000) != 0) enfonce = true;
      if (!enfonce) return;
      Thread.Sleep(20);
    }
    foreach (int k in Mods) if ((GetAsyncKeyState(k) & 0x8000) != 0) keybd_event((byte)k, 0, 2, UIntPtr.Zero);
  }
  public static void AvecCtrl(byte vk, uint etendue) {
    Relacher();
    keybd_event(0xA2, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, etendue, UIntPtr.Zero);
    keybd_event(vk, 0, etendue | 2, UIntPtr.Zero);
    keybd_event(0xA2, 0, 2, UIntPtr.Zero);
  }
}
'@
$action = $env:HELIX_PARTOUT_ACTION
if ($action -eq 'inspecter') {
  $h = [Partout]::GetForegroundWindow()
  $p = [uint32]0
  [void][Partout]::GetWindowThreadProcessId($h, [ref]$p)
  @{ cible = @{ processus = $p; fenetre = $h.ToInt64(); application = [Partout]::Classe($h) }; types = @([Partout]::Types()) } | ConvertTo-Json -Compress -Depth 4
} elseif ($action -eq 'copier') {
  $avant = [Partout]::GetClipboardSequenceNumber()
  [Partout]::AvecCtrl(0x2D, 1)
  for ($i = 0; $i -lt 60 -and [Partout]::GetClipboardSequenceNumber() -eq $avant; $i++) { Start-Sleep -Milliseconds 25 }
  $change = [Partout]::GetClipboardSequenceNumber() -ne $avant
  if ($change) { Start-Sleep -Milliseconds 40 }
  @{ ok = $true; change = $change; types = @([Partout]::Types()) } | ConvertTo-Json -Compress
} elseif ($action -eq 'coller') {
  $h = [IntPtr][int64]$env:HELIX_PARTOUT_FENETRE
  $ok = $false
  for ($i = 0; $i -lt 15; $i++) {
    if ([Partout]::GetForegroundWindow() -eq $h) {
      $p = [uint32]0
      [void][Partout]::GetWindowThreadProcessId($h, [ref]$p)
      if ($p -eq [uint32]$env:HELIX_PARTOUT_PROCESSUS) { [Partout]::AvecCtrl(0x56, 0); $ok = $true }
      break
    }
    if ($i -eq 1) { [void][Partout]::SetForegroundWindow($h) }
    Start-Sleep -Milliseconds 80
  }
  @{ ok = $ok } | ConvertTo-Json -Compress
}
`;

/* --------------------------------- commun --------------------------------- */

const listeDeTextes = (v) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).filter((t) => typeof t === "string");

/** La cible telle que le système l'a rendue, ou `null` : rien d'autre qu'un nombre n'ira dans une commande. */
function lireCible(brut) {
  const processus = Number(brut?.processus);
  const fenetre = Number(brut?.fenetre);
  if (!Number.isSafeInteger(processus) || processus <= 0 || !Number.isSafeInteger(fenetre) || fenetre <= 0) return null;
  return { processus, fenetre, application: typeof brut.application === "string" ? brut.application.slice(0, 256) : "" };
}

/**
 * @param {{ plateforme?: string, lancer?: typeof executer }} options `lancer` : la doublure des essais.
 */
function creerSysteme({ plateforme = process.platform, lancer = executer } = {}) {
  const mac = (...args) => lancer("/usr/bin/osascript", ["-l", "JavaScript", "-e", SCRIPT_MAC, ...args], 6000);
  const windows = (action, cible) => {
    const ps = path.win32.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    // Les valeurs passent par des affectations en tête, faites ici de nombres vérifiés et d'un mot fixe.
    const tete =
      `$env:HELIX_PARTOUT_ACTION='${action}'\n` +
      (cible ? `$env:HELIX_PARTOUT_FENETRE='${cible.fenetre}'\n$env:HELIX_PARTOUT_PROCESSUS='${cible.processus}'\n` : "");
    return lancer(ps, ["-NoProfile", "-NonInteractive", "-Command", tete + SCRIPT_WINDOWS], 10_000);
  };
  const json = async (attente) => {
    const { ok, sortie } = await attente;
    if (!ok) return null;
    try {
      const v = JSON.parse(sortie.trim());
      return v && typeof v === "object" ? v : null;
    } catch {
      return null;
    }
  };
  const xdotool = async (...args) => {
    const r = await lancer("xdotool", args, 3000);
    return r.ok ? r.sortie.trim() : null;
  };

  return {
    /** La fenêtre de devant et les types du presse-papiers ; `types: null` quand le système ne sait pas les lister. */
    async inspecter() {
      if (plateforme === "linux") {
        const fenetre = await xdotool("getactivewindow");
        if (!fenetre) return { cible: null, types: null };
        const processus = await xdotool("getwindowpid", fenetre);
        const application = await xdotool("getwindowclassname", fenetre);
        // Sans le nom de la classe, impossible d'écarter un terminal : pas de remplacement.
        return { cible: application ? lireCible({ processus, fenetre, application }) : null, types: null };
      }
      const r = await json(plateforme === "darwin" ? mac("inspecter") : windows("inspecter"));
      return r && (Array.isArray(r.types) || typeof r.types === "string") ? { cible: lireCible(r.cible), types: listeDeTextes(r.types) } : null;
    },
    /** Tape Copier. `change` : le presse-papiers a bougé, il y avait donc une sélection. */
    async copier() {
      if (plateforme === "linux") return null;
      const r = await json(plateforme === "darwin" ? mac("copier") : windows("copier"));
      return r?.ok === true ? { change: r.change === true, types: listeDeTextes(r.types) } : null;
    },
    /** Tape Coller, seulement si la fenêtre d'origine est bien revenue devant. */
    async coller(cibleBrute) {
      const cible = lireCible(cibleBrute);
      if (!cible) return { ok: false };
      if (plateforme === "linux") {
        const f = String(cible.fenetre);
        await xdotool("windowactivate", "--sync", f);
        if ((await xdotool("getactivewindow")) !== f) return { ok: false };
        return { ok: (await xdotool("key", "--clearmodifiers", "ctrl+v")) !== null };
      }
      const r = await json(plateforme === "darwin" ? mac("coller", String(cible.processus), String(cible.fenetre)) : windows("coller", cible));
      return { ok: r?.ok === true };
    },
  };
}

module.exports = { creerSysteme, lireCible, SCRIPT_MAC, SCRIPT_WINDOWS };
