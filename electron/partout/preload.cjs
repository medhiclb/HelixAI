/**
 * Préchargement de la fenêtre « Helix partout » (28/12/2026).
 *
 * Cette page affiche un texte venu de n'importe quelle application : elle
 * reçoit donc bien moins que la fenêtre principale. Ni Chats, ni dossiers, ni
 * mise à jour, ni bot : seulement de quoi parler à l'instance au nom de la
 * personne (lecture seule), recevoir la sélection, copier, remplacer, passer
 * la main au Chat et se fermer. Le processus principal vérifie que chaque
 * appel vient de cette fenêtre (electron/partout.cjs, `depuisPartout`).
 */
const { contextBridge, ipcRenderer } = require("electron");

const coffre = (() => {
  try {
    return ipcRenderer.sendSync("helix:partout-initial");
  } catch {
    return { disponible: false, valeurs: {} };
  }
})();

contextBridge.exposeInMainWorld("helix", {
  plateforme: process.platform,
  coffre: {
    disponible: coffre?.disponible === true,
    valeurs: coffre?.valeurs ?? {},
    // Lecture seule : ouvrir ou fermer une séance se fait dans la fenêtre principale.
    poser: () => Promise.resolve(false),
  },
  partout: {
    selection: () => ipcRenderer.invoke("helix:partout-selection"),
    copier: (texte) => ipcRenderer.invoke("helix:partout-copier", texte),
    remplacer: (texte) => ipcRenderer.invoke("helix:partout-remplacer", texte),
    ouvrirChat: (chat) => ipcRenderer.invoke("helix:partout-ouvrir-chat", chat),
    ouvrirApplication: () => ipcRenderer.send("helix:partout-application"),
    fermer: () => ipcRenderer.send("helix:partout-fermer"),
  },
});
