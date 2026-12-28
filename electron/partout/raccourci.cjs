/**
 * Un raccourci global et son réglage (28/12/2026), partagés par « Helix
 * partout » (partout.cjs) et la dictée dans toutes les applications
 * (dicter.cjs). Éteint par défaut ; réglage de cette machine, dans son fichier.
 */
const fs = require("node:fs");
const path = require("node:path");
const regles = require("./regles.cjs");

/**
 * @param {{ globalShortcut: any, plateforme: string, fichier: () => string, defaut: string, appuyer: () => void, nom: string }} options
 */
function creerRaccourci({ globalShortcut, plateforme, fichier, defaut, appuyer, nom }) {
  const reglages = (() => {
    try {
      const brut = JSON.parse(fs.readFileSync(fichier(), "utf8"));
      const v = regles.validerRaccourci(brut?.raccourci, plateforme);
      return { actif: brut?.actif === true, raccourci: v.ok ? v.raccourci : defaut };
    } catch {
      return { actif: false, raccourci: defaut };
    }
  })();
  const ecrire = () => {
    try {
      fs.mkdirSync(path.dirname(fichier()), { recursive: true });
      const provisoire = fichier() + ".tmp";
      fs.writeFileSync(provisoire, JSON.stringify(reglages), "utf8");
      fs.renameSync(provisoire, fichier());
      return true;
    } catch (err) {
      console.error(`[helix] réglage du raccourci « ${nom} » non enregistré :`, err?.message ?? err);
      return false;
    }
  };

  /** Le raccourci réellement tenu auprès du système, ou `null`. */
  let tenu = null;
  function lacher() {
    if (tenu) globalShortcut.unregister(tenu);
    tenu = null;
  }
  function tenir(raccourci) {
    if (tenu === raccourci) return true;
    let pose = false;
    try {
      // Déjà tenu par nous, pour l'autre fonction : le reprendre la rendrait muette.
      pose = !globalShortcut.isRegistered(raccourci) && globalShortcut.register(raccourci, () => void appuyer()) && globalShortcut.isRegistered(raccourci);
    } catch {
      pose = false;
    }
    // Le nouveau d'abord, l'ancien ensuite : un refus laisse le raccourci d'avant en place.
    if (!pose) return false;
    lacher();
    tenu = raccourci;
    return true;
  }

  return {
    lacher,
    actif: () => reglages.actif,
    etat: () => ({
      actif: reglages.actif,
      raccourci: reglages.raccourci,
      /** Allumé, mais une autre application (ou le système) tient déjà ce raccourci. */
      pris: reglages.actif && tenu !== reglages.raccourci,
    }),
    /** Applique une demande de l'écran ; rend le motif d'un refus, ou `null`. */
    regler(demande) {
      if (!demande || typeof demande !== "object") return "format";
      let raccourci = reglages.raccourci;
      if (demande.raccourci !== undefined) {
        const v = regles.validerRaccourci(demande.raccourci, plateforme);
        if (!v.ok) return v.motif;
        raccourci = v.raccourci;
      }
      const actif = typeof demande.actif === "boolean" ? demande.actif : reglages.actif;
      if (actif && !tenir(raccourci)) return "pris";
      if (!actif) lacher();
      reglages.actif = actif;
      reglages.raccourci = raccourci;
      return ecrire() ? null : "disque";
    },
    /** Au lancement : le raccourci, si le réglage le veut. */
    demarrer() {
      if (reglages.actif && !tenir(reglages.raccourci)) console.error(`[helix] raccourci « ${nom} » : déjà pris par une autre application.`);
    },
  };
}

module.exports = { creerRaccourci };
