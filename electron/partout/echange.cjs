/**
 * Lire la sélection, et la remplacer (« Helix partout », 28/12/2026).
 *
 * Les deux empruntent le presse-papiers de la personne et le rendent. Tout ce
 * qui touche au système est fourni par l'appelant (presse-papiers, frappe,
 * attente) : `scripts/essai-raccourci.mjs` joue ces scènes avec des doublures.
 *
 * Aucun texte n'est journalisé ni retenu ici : `lire` le rend, et l'oublie.
 */
const regles = require("./regles.cjs");
const { sauvegarder, restaurer, marqueConfidentielle } = require("./pressePapiers.cjs");

/** Temps laissé à l'application pour lire ce qu'on lui colle avant de rendre le presse-papiers. */
const DELAI_COLLAGE_MS = 700;

function creerEchange({ clipboard, ClipboardItem, systeme, plateforme, wayland, accessibilite, attendre = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  /** Ce que la personne a copié elle-même. */
  async function lireCopie(motif, cible = null) {
    if (await marqueConfidentielle(clipboard)) return { texte: "", motif: "confidentiel", cible };
    const texte = String((await clipboard.readText()) ?? "");
    return { texte, motif, cible };
  }

  async function lireParCopie() {
    const etat = await systeme.inspecter();
    // Le système n'a pas répondu (PowerShell bridé par l'entreprise, par exemple) : rien n'est simulé.
    if (!etat) return lireCopie("systeme");
    const { cible } = etat;
    const permis = regles.peutEcraser(etat.types);
    if (!permis.ok) return { texte: "", motif: permis.motif, cible };
    let avant;
    try {
      avant = await sauvegarder(clipboard);
    } catch {
      return { texte: "", motif: "irremplacable", cible };
    }
    const copie = await systeme.copier();
    /*
     * `null` : l'outil a échoué, peut-être après la frappe. On remet dans le
     * doute, sans lire. Pas de changement : rien n'était sélectionné, et le
     * presse-papiers n'a pas bougé.
     */
    if (copie && !copie.change) return { texte: "", motif: "vide", cible };
    let texte = "";
    let motif = copie ? undefined : "systeme";
    try {
      if (copie) {
        if (regles.estConfidentiel(copie.types)) motif = "confidentiel";
        else texte = String((await clipboard.readText()) ?? "");
      }
    } catch {
      motif = "systeme";
    }
    try {
      await restaurer(clipboard, ClipboardItem, avant);
    } catch {
      return { texte, motif: "nonRemis", cible };
    }
    return { texte, motif: motif ?? (texte.trim() ? undefined : "vide"), cible };
  }

  async function lireParSelection() {
    const { cible } = (await systeme.inspecter()) ?? { cible: null };
    if (!clipboard.selection) return lireCopie("vide", cible);
    if (await marqueConfidentielle(clipboard.selection)) return { texte: "", motif: "confidentiel", cible };
    const texte = String((await clipboard.selection.readText()) ?? "");
    // Quelques applications ne tiennent pas la sélection de X11 : ce que la personne a copié sert alors.
    return texte.trim() ? { texte, cible } : lireCopie("vide", cible);
  }

  return {
    strategie: () => regles.choisirStrategie({ plateforme, wayland, accessibilite: accessibilite() }),

    /** `{ texte, motif?, remplacer, cible }` ; ne lève jamais. */
    async lire() {
      const { mode, motif } = this.strategie();
      let r;
      try {
        r = mode === "copie" ? await lireParCopie() : mode === "selection" ? await lireParSelection() : await lireCopie(motif);
      } catch {
        r = { texte: "", motif: "systeme", cible: null };
      }
      if (r.texte.length > regles.TEXTE_MAX) r = { ...r, texte: "", motif: "long" };
      if (!r.texte.trim()) r = { ...r, texte: "", motif: r.motif ?? "vide" };
      // Un texte copié à la main n'est peut-être plus sélectionné : on ne propose de remplacer que ce qu'on vient de lire.
      const lu = Boolean(r.texte) && (!r.motif || r.motif === "nonRemis");
      return { ...r, remplacer: lu && regles.peutRemplacer(r.cible) };
    },

    /** Colle `texte` dans la fenêtre d'origine. `{ ok }`, ou `{ ok: false, motif }`. */
    async remplacer(cible, texte) {
      if (!regles.peutRemplacer(cible)) return { ok: false, motif: "fenetre" };
      if (this.strategie().mode === "manuel") return { ok: false, motif: "systeme" };
      let avant;
      try {
        const etat = await systeme.inspecter();
        if (!etat) return { ok: false, motif: "systeme" };
        const permis = etat.types ? regles.peutEcraser(etat.types) : (await marqueConfidentielle(clipboard)) ? { ok: false, motif: "confidentiel" } : { ok: true };
        if (!permis.ok) return permis;
        avant = await sauvegarder(clipboard);
      } catch {
        return { ok: false, motif: "systeme" };
      }
      let ok = false;
      try {
        await clipboard.writeText(texte);
        ok = (await systeme.coller(cible)).ok;
        if (ok) await attendre(DELAI_COLLAGE_MS);
      } catch {
        ok = false;
      }
      try {
        // Autre chose copié entre-temps : c'est à la personne, on n'y touche pas.
        const la = String((await clipboard.readText()) ?? "").replace(/\r\n/g, "\n");
        if (la === texte) await restaurer(clipboard, ClipboardItem, avant);
      } catch {
        return ok ? { ok: true, motif: "nonRemis" } : { ok: false, motif: "nonRemis" };
      }
      return ok ? { ok: true } : { ok: false, motif: "fenetre" };
    },
  };
}

module.exports = { creerEchange, DELAI_COLLAGE_MS };
