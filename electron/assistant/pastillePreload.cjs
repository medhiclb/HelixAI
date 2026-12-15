/**
 * Préchargement de la pastille de l'assistant de bureau (15/12/2026).
 *
 * Volontairement minimal : la pastille peut demander d'ouvrir ou de réduire
 * l'assistant, et recevoir ce qu'elle affiche (nom, bulle, écoute en cours).
 * Rien d'autre : ni coffre, ni Chats, ni fichiers, ni réseau. Le processus
 * principal vérifie de son côté que la demande vient bien de cette fenêtre
 * (electron/assistant.cjs, `depuisLaPastille`). Contrôlé par
 * scripts/securite.mjs (section 84).
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pastille", {
  basculer: () => ipcRenderer.send("helix:pastille-basculer"),
  surEtat: (rappel) => {
    if (typeof rappel !== "function") return;
    ipcRenderer.on("helix:pastille-etat", (_evenement, etat) => rappel(etat));
  },
});
