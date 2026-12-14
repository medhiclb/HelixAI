/*
 * Extension de navigateur : la logique sans écran (14/12/2026).
 *
 * Pourquoi un module à part : le panneau (panneau.js) s'en sert dans le
 * navigateur, et scripts/essai-extension-navigateur.mjs l'importe tel quel
 * dans Node pour l'éprouver contre une instance jetable. Rien ici ne touche au
 * DOM du panneau ni aux API `chrome.*`, sauf `extrairePage`, qui est injectée
 * dans l'onglet lu et ne doit dépendre de rien (elle est sérialisée par
 * `chrome.scripting.executeScript`).
 *
 * Ce que l'extension envoie, et à qui : le texte visible de la page (ou la
 * sélection), son titre et son adresse sans paramètres, à l'instance Helix
 * que la personne a réglée, et à elle seule. Aucune autre adresse n'est
 * jamais appelée.
 */

/** L'application Helix de cet ordinateur, comme pour l'extension VS Code et la ligne de commande. */
export const ADRESSE_PAR_DEFAUT = "http://127.0.0.1:8787";

/*
 * Borne du texte lu (30 000 caractères, environ 8 000 jetons) : au-delà, un
 * modèle local de 8 192 jetons de contexte, la taille que l'instance suppose
 * pour un serveur de la machine, n'aurait plus la place de répondre. Le
 * modèle est prévenu que la page est coupée.
 */
export const TEXTE_MAX = 30_000;

/** Une sélection est une citation, pas un livre : au-delà, elle est coupée aussi. */
export const SELECTION_MAX = 12_000;

/** Forme exacte d'une clé d'API de Helix (gateway/src/clesApi.ts) : `hlx_` puis 43 caractères base64url. */
export const FORME_CLE = /^hlx_[A-Za-z0-9_-]{43}$/;

/*
 * Les adresses de cet ordinateur que le manifeste déclare (`host_permissions`).
 * `[::1]` n'y est pas : les motifs de permission ne le prennent pas partout de
 * la même façon, et l'application Helix écoute sur 127.0.0.1.
 */
const BOUCLES = new Set(["127.0.0.1", "localhost"]);

/**
 * Lit l'adresse d'instance saisie. Seule l'origine compte (schéma, hôte,
 * port) : un chemin, des paramètres ou un identifiant dans l'adresse sont
 * refusés plutôt que retirés en silence, pour que la personne voie ce qu'elle
 * a collé. `http` n'est admis que sur cet ordinateur, comme pour l'extension
 * VS Code : ailleurs, la clé et la page partiraient en clair sur le réseau.
 * @param {string} brut
 * @returns {{ ok: true, adresse: string, locale: boolean } | { ok: false, raison: "illisible" | "http-distant" | "pas-une-origine" }}
 */
export function lireAdresse(brut) {
  let url;
  try {
    url = new URL(String(brut ?? "").trim());
  } catch {
    return { ok: false, raison: "illisible" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { ok: false, raison: "illisible" };
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    return { ok: false, raison: "pas-une-origine" };
  }
  const locale = BOUCLES.has(url.hostname);
  if (url.protocol === "http:" && !locale) return { ok: false, raison: "http-distant" };
  return { ok: true, adresse: url.origin, locale };
}

/**
 * Motif de permission d'hôte pour l'adresse de l'instance. Sans port : Firefox
 * n'en accepte pas dans un motif, et Chrome l'ignorerait de toute façon pour
 * décider.
 * @param {string} adresse origine rendue par `lireAdresse`
 */
export function motifHote(adresse) {
  const url = new URL(adresse);
  return `${url.protocol}//${url.hostname}/*`;
}

/**
 * Injectée dans l'onglet que la personne a choisi de lire, au moment de son
 * geste (`activeTab`). Autonome : `executeScript` n'emporte que le texte de la
 * fonction. `innerText` est le texte **rendu** : ce qui est caché (styles
 * `display: none`, `<script>`, `<template>`) n'y est pas, ni la valeur des
 * champs de saisie (mots de passe compris). L'adresse perd ses paramètres et
 * son ancre : un jeton de connexion ou un identifiant de séance s'y trouve
 * souvent, et le modèle n'en a pas besoin.
 * @param {number} max
 * @param {number} maxSelection
 */
export function extrairePage(max, maxSelection) {
  const propre = (s) =>
    String(s ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t ]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  let adresse = "";
  try {
    const u = new URL(location.href);
    u.search = "";
    u.hash = "";
    u.username = "";
    u.password = "";
    adresse = u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
  } catch {
    adresse = "";
  }
  const texte = propre(document.body ? document.body.innerText : "");
  const selection = propre(typeof getSelection === "function" ? String(getSelection() ?? "") : "");
  return {
    titre: String(document.title ?? "").trim().slice(0, 300),
    adresse,
    texte: texte.slice(0, max),
    coupe: texte.length > max,
    selection: selection.slice(0, maxSelection),
  };
}

/**
 * Retire d'une adresse ses paramètres et son ancre (adresse d'un onglet lue
 * par le menu contextuel, qui n'a pas besoin d'injecter quoi que ce soit).
 * @param {string | undefined} brut
 */
export function adresseSansParametres(brut) {
  try {
    const u = new URL(String(brut ?? ""));
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    u.search = "";
    u.hash = "";
    u.username = "";
    u.password = "";
    return u.href;
  } catch {
    return "";
  }
}

/**
 * Les messages envoyés au modèle. La page est une donnée : la consigne le dit,
 * et la page est encadrée par des repères. Ce n'est pas une protection
 * absolue (un modèle peut se laisser conduire par une page piégée), mais une
 * clé d'API ne fait jamais agir l'instance (`tools: true` est refusé,
 * SECURITE.md § 23.2) : au pire, la réponse est fausse, rien n'est exécuté.
 *
 * @param {(cle: string, ...substitutions: string[]) => string} m traducteur (`chrome.i18n.getMessage`)
 * @param {"resumer" | "question" | "expliquer"} genre
 * @param {{ titre: string, adresse: string, texte: string, coupe?: boolean }} source page lue, ou sélection
 * @param {string} [question]
 * @returns {{ role: "system" | "user", content: string }[]}
 */
export function messagesPour(m, genre, source, question = "") {
  const entete = [
    `${m("modeleTitre")} ${source.titre || m("modeleSansTitre")}`,
    source.adresse ? `${m("modeleAdresse")} ${source.adresse}` : "",
    source.coupe ? m("modeleCoupe") : "",
  ]
    .filter(Boolean)
    .join("\n");
  const bloc = `${entete}\n\n<<<\n${source.texte}\n>>>`;
  const demande =
    genre === "resumer" ? m("modeleResumer") : genre === "expliquer" ? m("modeleExpliquer") : `${m("modeleQuestion")} ${question.trim()}`;
  return [
    { role: "system", content: m("modeleConsigne") },
    { role: "user", content: `${bloc}\n\n${demande}` },
  ];
}

/*
 * Réflexion écrite dans le texte, entre `<think>` et `</think>` : même
 * découpage que l'extension VS Code (extensions/vscode/extension.js,
 * `separateurReflexion`) et que la passerelle (reflexionEnLigne.ts). Recopié
 * plutôt que partagé : chaque extension est empaquetée seule, sans étape de
 * construction qui irait chercher un module ailleurs dans le dépôt.
 */
export function separateurReflexion() {
  const OUVRANTE = "<think>";
  const FERMANTE = "</think>";
  const debutDe = (tete, balise) => tete.length < balise.length && balise.startsWith(tete);
  const suffixe = (s, balise) => {
    for (let n = Math.min(balise.length - 1, s.length); n > 0; n--) if (balise.startsWith(s.slice(s.length - n))) return n;
    return 0;
  };
  let etat = "debut";
  let retenu = "";
  let rendus = 0;
  let vue = false;
  return {
    canalSepare() {
      if (etat === "debut" && rendus === 0) etat = "apres";
    },
    /** @param {string} morceau @returns {{texte: string, reflexion: string, requalifie?: number}} */
    ajouter(morceau) {
      const sortie = { texte: "", reflexion: "" };
      let reste = retenu + morceau;
      retenu = "";
      while (reste) {
        if (etat === "reponse") {
          sortie.texte += reste;
          reste = "";
        } else if (etat === "debut") {
          const tete = reste.trimStart();
          if (rendus === 0) {
            if (!tete || debutDe(tete, OUVRANTE) || debutDe(tete, FERMANTE)) {
              retenu = reste;
              break;
            }
            if (tete.startsWith(OUVRANTE) || tete.startsWith(FERMANTE)) {
              etat = tete.startsWith(OUVRANTE) ? "dedans" : "apres";
              reste = tete.slice(tete.startsWith(OUVRANTE) ? OUVRANTE.length : FERMANTE.length);
              continue;
            }
          }
          const i = reste.indexOf(FERMANTE);
          if (i >= 0) {
            if (rendus > 0) sortie.requalifie = rendus;
            sortie.reflexion += reste.slice(0, i);
            rendus = 0;
            etat = "apres";
            reste = reste.slice(i + FERMANTE.length);
            continue;
          }
          const n = suffixe(reste, FERMANTE);
          sortie.texte += reste.slice(0, reste.length - n);
          rendus += reste.length - n;
          retenu = reste.slice(reste.length - n);
          reste = "";
        } else if (etat === "dedans") {
          if (!vue) reste = reste.trimStart();
          if (!reste) break;
          const i = reste.indexOf(FERMANTE);
          if (i >= 0) {
            sortie.reflexion += reste.slice(0, i);
            etat = "apres";
            reste = reste.slice(i + FERMANTE.length);
            continue;
          }
          const n = suffixe(reste, FERMANTE);
          sortie.reflexion += reste.slice(0, reste.length - n);
          if (reste.length > n) vue = true;
          retenu = reste.slice(reste.length - n);
          reste = "";
        } else {
          const tete = reste.trimStart();
          if (!tete || debutDe(tete, FERMANTE)) {
            retenu = tete;
            break;
          }
          if (tete.startsWith(FERMANTE)) {
            reste = tete.slice(FERMANTE.length);
            continue;
          }
          etat = "reponse";
          reste = tete;
        }
      }
      return sortie;
    },
    finir() {
      const r = retenu;
      retenu = "";
      if (etat === "dedans") return { texte: "", reflexion: r };
      const t = r.trim();
      if ((etat === "debut" || etat === "apres") && rendus === 0 && (!t || OUVRANTE.startsWith(t) || FERMANTE.startsWith(t))) return { texte: "", reflexion: "" };
      return { texte: r, reflexion: "" };
    },
  };
}

/** Erreur rendue par l'instance, avec son statut, pour que le panneau dise quoi faire. */
export class ErreurInstance extends Error {
  /** @param {string} message @param {number} statut */
  constructor(message, statut) {
    super(message);
    this.statut = statut;
  }
}

/**
 * En-têtes d'un appel à l'instance. La clé ne voyage que dans
 * `Authorization: Bearer` : l'instance refuse une clé posée dans l'adresse
 * (SECURITE.md § 23.2), et elle finirait dans un historique.
 * @param {string} cle
 * @param {string} langue
 */
function entetes(cle, langue) {
  return { "Content-Type": "application/json", Authorization: `Bearer ${cle}`, "X-Helix-Langue": langue };
}

/**
 * Les modèles de conversation que la clé peut utiliser (`GET /v1/models`).
 * Sert aussi à vérifier l'adresse et la clé au moment de les enregistrer.
 * @param {string} adresse @param {string} cle @param {string} langue @param {typeof fetch} [f]
 * @returns {Promise<{ id: string, nom: string }[]>}
 */
export async function listerModeles(adresse, cle, langue, f = fetch) {
  const r = await f(`${adresse}/v1/models`, { headers: entetes(cle, langue), redirect: "error", credentials: "omit", cache: "no-store" });
  const corps = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErreurInstance(String(corps?.error?.message ?? ""), r.status);
  const liste = Array.isArray(corps?.data) ? corps.data : [];
  return liste
    .filter((x) => typeof x?.id === "string" && (!Array.isArray(x?.helix?.roles) || x.helix.roles.includes("chat")))
    .map((x) => ({ id: x.id, nom: typeof x?.helix?.name === "string" && x.helix.name ? x.helix.name : x.id }));
}

/**
 * Pose la question et rend la réponse au fil de l'eau. Jamais de redirection
 * suivie (`redirect: "error"`) : l'en-tête d'autorisation et la page
 * partiraient vers une autre adresse que celle de l'instance. Jamais de
 * cookie (`credentials: "omit"`).
 * @param {{ adresse: string, cle: string, modele?: string, langue: string }} reglages
 * @param {{ role: string, content: string }[]} messages
 * @param {{ surTexte: (texte: string) => void, surReflexion?: () => void, surRequalifier?: (n: number) => void, signal?: AbortSignal }} rappels
 * @param {typeof fetch} [f]
 */
export async function demander(reglages, messages, rappels, f = fetch) {
  const r = await f(`${reglages.adresse}/v1/chat/completions`, {
    method: "POST",
    headers: entetes(reglages.cle, reglages.langue),
    body: JSON.stringify({ messages, stream: true, ...(reglages.modele ? { model: reglages.modele } : {}) }),
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    signal: rappels.signal,
  });
  if (!r.ok || !r.body) {
    const corps = await r.json().catch(() => ({}));
    throw new ErreurInstance(String(corps?.error?.message ?? ""), r.status);
  }
  const separateur = separateurReflexion();
  const rendre = (x) => {
    if (x.requalifie) rappels.surRequalifier?.(x.requalifie);
    if (x.reflexion) rappels.surReflexion?.();
    if (x.texte) rappels.surTexte(x.texte);
  };
  const lecteur = r.body.getReader();
  const decodeur = new TextDecoder();
  let reste = "";
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    reste += decodeur.decode(value, { stream: true });
    const lignes = reste.split("\n");
    reste = lignes.pop() ?? "";
    for (const ligne of lignes) {
      const l = ligne.trim();
      if (!l.startsWith("data:")) continue;
      const donnee = l.slice(5).trim();
      if (donnee === "[DONE]") return rendre(separateur.finir());
      let evenement;
      try {
        evenement = JSON.parse(donnee);
      } catch {
        continue;
      }
      if (evenement?.error) throw new ErreurInstance(String(evenement.error.message ?? ""), 502);
      const delta = evenement?.choices?.[0]?.delta;
      if (delta?.reasoning_content || delta?.reasoning) {
        separateur.canalSepare();
        rappels.surReflexion?.();
      }
      if (typeof delta?.content === "string" && delta.content) rendre(separateur.ajouter(delta.content));
    }
  }
  rendre(separateur.finir());
}

/*
 * Markdown simple, lu en blocs. Le panneau les construit nœud par nœud avec
 * `textContent` : aucun texte du modèle (ni de la page, qu'il peut recopier)
 * ne passe jamais par `innerHTML`. Ce qui n'est pas reconnu reste du texte.
 * Les liens ne deviennent pas cliquables : une page piégée pourrait faire
 * écrire au modèle une adresse trompeuse.
 */

/**
 * @typedef {{ type: "texte" | "gras" | "italique" | "code", texte: string }} Morceau
 * @typedef {{ type: "titre", niveau: number, morceaux: Morceau[] }
 *   | { type: "paragraphe", morceaux: Morceau[] }
 *   | { type: "liste", ordonnee: boolean, elements: Morceau[][] }
 *   | { type: "code", texte: string }
 *   | { type: "citation", morceaux: Morceau[] }} Bloc
 */

/** @param {string} texte @returns {Morceau[]} */
export function morceauxEnLigne(texte) {
  /** @type {Morceau[]} */
  const sortie = [];
  const motif = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\*[^*\s][^*\n]*\*)/g;
  let dernier = 0;
  for (const t of texte.matchAll(motif)) {
    const i = t.index ?? 0;
    if (i > dernier) sortie.push({ type: "texte", texte: texte.slice(dernier, i) });
    const brut = t[0];
    if (t[1]) sortie.push({ type: "code", texte: brut.slice(1, -1) });
    else if (t[2] || t[3]) sortie.push({ type: "gras", texte: brut.slice(2, -2) });
    else sortie.push({ type: "italique", texte: brut.slice(1, -1) });
    dernier = i + brut.length;
  }
  if (dernier < texte.length) sortie.push({ type: "texte", texte: texte.slice(dernier) });
  return sortie;
}

/** @param {string} texte @returns {Bloc[]} */
export function blocsMarkdown(texte) {
  /** @type {Bloc[]} */
  const blocs = [];
  const lignes = String(texte ?? "").replace(/\r\n?/g, "\n").split("\n");
  let paragraphe = [];
  const finirParagraphe = () => {
    if (paragraphe.length) blocs.push({ type: "paragraphe", morceaux: morceauxEnLigne(paragraphe.join("\n")) });
    paragraphe = [];
  };
  for (let i = 0; i < lignes.length; i++) {
    const ligne = lignes[i];
    const cloture = /^\s*(```+|~~~+)/.exec(ligne);
    if (cloture) {
      finirParagraphe();
      const code = [];
      i++;
      while (i < lignes.length && !lignes[i].trimStart().startsWith(cloture[1])) code.push(lignes[i++]);
      blocs.push({ type: "code", texte: code.join("\n") });
      continue;
    }
    const titre = /^(#{1,6})\s+(.*)$/.exec(ligne);
    if (titre) {
      finirParagraphe();
      blocs.push({ type: "titre", niveau: titre[1].length, morceaux: morceauxEnLigne(titre[2].replace(/\s+#+\s*$/, "")) });
      continue;
    }
    const puce = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/.exec(ligne);
    if (puce) {
      finirParagraphe();
      const ordonnee = puce[1] !== undefined;
      const precedent = blocs.at(-1);
      if (precedent?.type === "liste" && precedent.ordonnee === ordonnee) precedent.elements.push(morceauxEnLigne(puce[2]));
      else blocs.push({ type: "liste", ordonnee, elements: [morceauxEnLigne(puce[2])] });
      continue;
    }
    const citation = /^\s*>\s?(.*)$/.exec(ligne);
    if (citation) {
      finirParagraphe();
      blocs.push({ type: "citation", morceaux: morceauxEnLigne(citation[1]) });
      continue;
    }
    if (!ligne.trim()) {
      finirParagraphe();
      continue;
    }
    paragraphe.push(ligne);
  }
  finirParagraphe();
  return blocs;
}
