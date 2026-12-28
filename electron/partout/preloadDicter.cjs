/**
 * Préchargement de la pastille de dictée (28/12/2026, electron/dicter.cjs) :
 * parler à l'instance au nom de la personne (lecture seule), rendre le texte
 * dicté, et se fermer. Rien d'autre ; le processus principal vérifie que
 * chaque appel vient de cette fenêtre.
 */
const { contextBridge, ipcRenderer } = require("electron");

const coffre = (() => {
  try {
    return ipcRenderer.sendSync("helix:dicter-initial");
  } catch {
    return { disponible: false, valeurs: {} };
  }
})();

contextBridge.exposeInMainWorld("helix", {
  plateforme: process.platform,
  coffre: {
    disponible: coffre?.disponible === true,
    valeurs: coffre?.valeurs ?? {},
    poser: () => Promise.resolve(false),
  },
  dicter: {
    surAppui: (rappel) => {
      const ecouteur = () => rappel();
      ipcRenderer.on("helix:dicter-appui", ecouteur);
      return () => ipcRenderer.removeListener("helix:dicter-appui", ecouteur);
    },
    ecrire: (texte) => ipcRenderer.invoke("helix:dicter-ecrire", texte),
    copier: (texte) => ipcRenderer.invoke("helix:dicter-copier", texte),
    fini: (avecTexte) => ipcRenderer.send("helix:dicter-fini", avecTexte === true),
    ouvrirApplication: () => ipcRenderer.send("helix:dicter-application"),
    fermer: () => ipcRenderer.send("helix:dicter-fermer"),
  },
});
