/**
 * Le son de l'ordinateur (28/12/2026) : ce que disent les autres dans une
 * réunion en ligne, même avec un casque, sans bot. L'interface le demande par
 * `getDisplayMedia` ; ce fichier décide si elle l'obtient.
 *
 * Ce qui est accordé : le son du système (« loopback »), et rien d'autre. La
 * norme oblige à demander aussi une image : on donne celle de la fenêtre de
 * Helix elle-même, jamais l'écran ni une autre application, et la page
 * l'arrête aussitôt (src/lib/sonOrdinateur.ts). Sur macOS, cela évite en plus
 * l'autorisation « Enregistrement de l'écran », qui donnerait bien davantage.
 *
 * Quand : une seule fois, dans les cinq secondes qui suivent un clic, depuis la
 * page principale de la fenêtre principale. Tout le reste est refusé.
 *
 * Où (documentation d'Electron 44, desktopCapturer et session) : Windows, et
 * macOS à partir de 14.2, à condition que l'application déclare
 * `NSAudioCaptureUsageDescription` ; sans cette ligne macOS rend un son muet
 * sans rien dire. Linux n'est pas pris en charge : l'option n'y paraît pas.
 */
const fs = require("node:fs");
const path = require("node:path");

const DELAI_MS = 5_000;

/** Pur : ce système sait-il donner son propre son ? `declare` : la ligne d'Info.plist est là (macOS). */
function sonPossible(plateforme, version, declare) {
  if (plateforme === "win32") return true;
  if (plateforme !== "darwin" || !declare) return false;
  const [majeure, mineure = 0] = String(version).split(".").map(Number);
  return majeure > 14 || (majeure === 14 && mineure >= 2);
}

function macDeclareLeSon() {
  if (process.platform !== "darwin") return false;
  try {
    return fs.readFileSync(path.join(path.dirname(process.execPath), "..", "Info.plist")).includes("NSAudioCaptureUsageDescription");
  } catch {
    return false;
  }
}

/**
 * @param {{ ipcMain: import("electron").IpcMain, contenuPrincipal: () => import("electron").WebContents | null, possible?: boolean, source?: () => unknown, maintenant?: () => number }} o
 *   `source` et `possible` : pour l'essai, qui met un son connu à la place de celui du poste.
 */
function installerSonOrdinateur({ ipcMain, contenuPrincipal, possible, source = () => "loopback", maintenant = Date.now }) {
  const disponible = possible ?? sonPossible(process.platform, process.getSystemVersion?.() ?? "", macDeclareLeSon());
  let jusqua = 0;
  const attendu = () => maintenant() < jusqua;
  const pagePrincipale = (cadre) => {
    const contenu = contenuPrincipal();
    return Boolean(contenu && !contenu.isDestroyed() && cadre && cadre === contenu.mainFrame);
  };

  ipcMain.handle("helix:son-ordinateur-etat", (event) => disponible && pagePrincipale(event.senderFrame));
  ipcMain.handle("helix:son-ordinateur-preparer", (event) => {
    if (!disponible || !pagePrincipale(event.senderFrame)) return false;
    jusqua = maintenant() + DELAI_MS;
    return true;
  });

  return {
    /** Pour `setPermissionRequestHandler` : Electron y annonce cette demande comme « media » sans aucun type. */
    accepte: (contenu, permission, details) =>
      permission === "media" && Array.isArray(details?.mediaTypes) && details.mediaTypes.length === 0 && attendu() && contenu === contenuPrincipal(),
    brancher(session) {
      session.setDisplayMediaRequestHandler((demande, repondre) => {
        const accord = attendu() && demande.userGesture === true && demande.audioRequested === true && pagePrincipale(demande.frame);
        jusqua = 0;
        if (!accord) return repondre(null);
        repondre({ video: demande.frame, audio: source(demande) });
      });
    },
  };
}

module.exports = { installerSonOrdinateur, sonPossible };
