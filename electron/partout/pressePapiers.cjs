/**
 * Emprunter le presse-papiers et le rendre (« Helix partout », 28/12/2026).
 *
 * Rien n'est gardé au-delà de l'emprunt, rien n'est écrit dans un journal, et
 * les messages d'erreur ne portent jamais le contenu. Le presse-papiers et le
 * constructeur `ClipboardItem` d'Electron sont fournis par l'appelant :
 * `scripts/essai-raccourci.mjs` met des doublures à leur place.
 *
 * Depuis Electron 44, tout ce qui lit ou écrit rend une promesse.
 */
const { MARQUES_SECRETES } = require("./regles.cjs");

/** Ce qu'on sait remettre. Le reste (formats propres à une application) est perdu : une forme de Photoshop revient en image. */
const TYPES = ["text/plain", "text/html", "text/rtf", "image/png"];

/**
 * Copie de ce que contient le presse-papiers, **entièrement lue** : un type
 * laissé en attente serait lu après la copie simulée, donc remplacé.
 * Lève une erreur si un type annoncé ne se lit pas : mieux vaut ne rien
 * simuler que de perdre la moitié du contenu.
 */
async function sauvegarder(clipboard) {
  const contenu = {};
  for (const element of await clipboard.read()) {
    for (const type of element.types) {
      const base = type.split(";")[0].trim().toLowerCase();
      if (!TYPES.includes(base) || contenu[base] !== undefined) continue;
      const donnee = await element.getType(type);
      // Une copie en mémoire, détachée du presse-papiers du système.
      contenu[base] = typeof donnee === "string" ? new Blob([donnee], { type: base }) : new Blob([await donnee.arrayBuffer()], { type: base });
    }
  }
  return contenu;
}

/** Remet la sauvegarde ; vide, elle rend un presse-papiers vide. */
async function restaurer(clipboard, ClipboardItem, contenu) {
  if (Object.keys(contenu).length === 0) await clipboard.clear();
  else await clipboard.write([new ClipboardItem(contenu)]);
}

/**
 * Sans outil du système pour lister les types (Linux, ou macOS sans
 * autorisation), on demande à Electron chaque marque connue. Une question
 * restée sans réponse vaut « oui » : dans le doute, on ne lit pas.
 */
async function marqueConfidentielle(clipboard) {
  try {
    for (const marque of MARQUES_SECRETES) {
      if (await clipboard.has(`electron application/osclipboard;format="${marque}"`)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

module.exports = { TYPES, sauvegarder, restaurer, marqueConfidentielle };
