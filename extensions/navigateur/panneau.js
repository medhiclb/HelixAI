/*
 * Panneau latéral de l'extension de navigateur (14/12/2026).
 *
 * Ce qu'il fait : lire la page de l'onglet actif quand la personne le demande
 * (bouton « Résumer », « Poser la question », ou menu contextuel), et
 * l'envoyer à son instance Helix, avec une clé d'API créée dans Helix
 * (Réglages, API développeur). La clé n'ouvre que l'API compatible OpenAI
 * (`/v1/models`, `/v1/chat/completions`) : ni les Chats, ni les fichiers, ni
 * les outils de l'instance (SECURITE.md § 23 et § 78).
 *
 * Règle d'affichage : aucun texte venu du modèle ou de la page ne passe par
 * `innerHTML`. La réponse est découpée en blocs (logique.js) puis construite
 * nœud par nœud, avec `textContent`. scripts/securite.mjs le vérifie.
 */
import {
  ADRESSE_PAR_DEFAUT,
  ErreurInstance,
  FORME_CLE,
  SELECTION_MAX,
  TEXTE_MAX,
  blocsMarkdown,
  demander,
  extrairePage,
  lireAdresse,
  listerModeles,
  messagesPour,
  motifHote,
} from "./logique.js";

/** @param {string} cle @param {...string} substitutions */
const m = (cle, ...substitutions) => chrome.i18n.getMessage(cle, substitutions) || cle;
const LANGUES = ["fr", "en", "zh", "ja", "es", "de", "ar", "ru", "hi"];
const langue = (() => {
  const l = chrome.i18n.getUILanguage().slice(0, 2).toLowerCase();
  return LANGUES.includes(l) ? l : "en";
})();

/** @param {string} id */
const el = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const champAdresse = /** @type {HTMLInputElement} */ (el("champ-adresse"));
const champCle = /** @type {HTMLInputElement} */ (el("champ-cle"));
const champQuestion = /** @type {HTMLTextAreaElement} */ (el("champ-question"));
const choixModele = /** @type {HTMLSelectElement} */ (el("choix-modele"));

/**
 * Réglages gardés dans `chrome.storage.local` : sur ce poste seulement, jamais
 * dans `storage.sync`, qui recopierait la clé dans le compte du navigateur et
 * sur chacun de ses appareils.
 * @type {{ adresse: string, cle: string, modele: string }}
 */
let reglages = { adresse: ADRESSE_PAR_DEFAUT, cle: "", modele: "" };
/** Sélection reçue du menu contextuel, en attente d'une question. */
let selection = null;
/** @type {AbortController | null} */
let enCours = null;
let texteReponse = "";

/** Erreur dont le message est déjà écrit pour la personne (page illisible, vide…). */
class ErreurPanneau extends Error {}

/* ------------------------------------------------------------------ */
/* Textes                                                               */
/* ------------------------------------------------------------------ */

function traduire() {
  document.documentElement.lang = langue;
  document.documentElement.dir = chrome.i18n.getMessage("@@bidi_dir") || "ltr";
  document.title = m("nomExtension");
  for (const n of document.querySelectorAll("[data-i18n]")) n.textContent = m(n.getAttribute("data-i18n") ?? "");
  champAdresse.placeholder = ADRESSE_PAR_DEFAUT;
  champQuestion.placeholder = m("champQuestionExemple");
}

/**
 * @param {string} texte
 * @param {{ erreur?: boolean, cible?: string }} [o]
 */
function dire(texte, o = {}) {
  const n = el(o.cible ?? "etat");
  n.textContent = texte;
  n.classList.toggle("erreur", Boolean(o.erreur));
}

/* ------------------------------------------------------------------ */
/* Réglages                                                             */
/* ------------------------------------------------------------------ */

async function chargerReglages() {
  const lu = await chrome.storage.local.get(["adresse", "cle", "modele"]);
  reglages = {
    adresse: typeof lu.adresse === "string" && lu.adresse ? lu.adresse : ADRESSE_PAR_DEFAUT,
    cle: typeof lu.cle === "string" ? lu.cle : "",
    modele: typeof lu.modele === "string" ? lu.modele : "",
  };
}

function montrerReglages(ouvert) {
  el("reglages").hidden = !ouvert;
  el("principal").hidden = ouvert || !reglages.cle;
  if (ouvert) {
    champAdresse.value = reglages.adresse;
    champCle.value = "";
    champCle.placeholder = reglages.cle ? m("cleEnregistree", reglages.cle.slice(-4)) : "hlx_…";
    el("bouton-oublier").hidden = !reglages.cle;
  }
}

/** @param {unknown} err */
function messageErreur(err) {
  if (err instanceof ErreurInstance) {
    if (err.statut === 401) return m("erreurCle");
    if (err.message) return err.message;
    return m("erreurInstance", String(err.statut));
  }
  if (err instanceof DOMException && err.name === "AbortError") return m("etatArrete");
  return m("erreurInjoignable", reglages.adresse);
}

async function remplirModeles() {
  choixModele.replaceChildren(new Option(m("modeleAuto"), ""));
  try {
    const liste = await listerModeles(reglages.adresse, reglages.cle, langue);
    for (const x of liste) choixModele.append(new Option(x.nom, x.id));
    choixModele.value = liste.some((x) => x.id === reglages.modele) ? reglages.modele : "";
  } catch (err) {
    dire(messageErreur(err), { erreur: true });
  }
}

async function enregistrer() {
  const lu = lireAdresse(champAdresse.value || ADRESSE_PAR_DEFAUT);
  if (!lu.ok) {
    return dire(m(lu.raison === "http-distant" ? "erreurHttpDistant" : lu.raison === "pas-une-origine" ? "erreurPasUneOrigine" : "erreurAdresse"), {
      erreur: true,
      cible: "etat-reglages",
    });
  }
  const cle = champCle.value.trim() || (lu.adresse === reglages.adresse ? reglages.cle : "");
  if (!FORME_CLE.test(cle)) return dire(m("erreurFormeCle"), { erreur: true, cible: "etat-reglages" });
  /*
   * La permission d'hôte se demande d'abord, pendant le geste (le clic) :
   * après une attente, le navigateur refuserait d'ouvrir sa fenêtre. Pour une
   * instance distante, la personne voit l'adresse exacte. L'instance de cet
   * ordinateur est déclarée dans le manifeste, donc accordée à l'installation :
   * on le vérifie seulement (Chrome refuse `request` hors d'un vrai geste,
   * même pour ce qui est déjà accordé, essai du 14/12/2026), et on ne la
   * demande que si la personne l'a retirée.
   */
  const motif = { origins: [motifHote(lu.adresse)] };
  let permis = false;
  try {
    permis = lu.locale
      ? (await chrome.permissions.contains(motif)) || (await chrome.permissions.request(motif))
      : await chrome.permissions.request(motif);
  } catch {
    permis = false;
  }
  if (!permis) return dire(m("erreurPermission"), { erreur: true, cible: "etat-reglages" });
  dire(m("etatVerification"), { cible: "etat-reglages" });
  try {
    await listerModeles(lu.adresse, cle, langue);
  } catch (err) {
    const ancien = reglages.adresse;
    reglages.adresse = lu.adresse;
    const message = messageErreur(err);
    reglages.adresse = ancien;
    return dire(message, { erreur: true, cible: "etat-reglages" });
  }
  // Une ancienne instance distante perd la permission qu'on lui avait donnée : l'extension ne garde que ce qui sert.
  const ancienne = lireAdresse(reglages.adresse);
  if (ancienne.ok && !ancienne.locale && ancienne.adresse !== lu.adresse) {
    await chrome.permissions.remove({ origins: [motifHote(ancienne.adresse)] }).catch(() => false);
  }
  reglages = { adresse: lu.adresse, cle, modele: lu.adresse === reglages.adresse ? reglages.modele : "" };
  await chrome.storage.local.set(reglages);
  dire(m("etatEnregistre"), { cible: "etat-reglages" });
  montrerReglages(false);
  await remplirModeles();
}

async function oublier() {
  const lu = lireAdresse(reglages.adresse);
  if (lu.ok && !lu.locale) await chrome.permissions.remove({ origins: [motifHote(lu.adresse)] }).catch(() => false);
  await chrome.storage.local.remove(["cle", "modele"]);
  reglages = { ...reglages, cle: "", modele: "" };
  montrerReglages(true);
  dire(m("etatOublie"), { cible: "etat-reglages" });
}

/* ------------------------------------------------------------------ */
/* Lecture de la page                                                   */
/* ------------------------------------------------------------------ */

/**
 * Lit l'onglet actif de cette fenêtre. N'est appelée que depuis un geste de
 * la personne (un bouton, ou le menu contextuel). La permission vient
 * d'`activeTab` : accordée par le clic sur l'icône ou sur le menu, pour cet
 * onglet seulement, jusqu'à ce qu'il change de page.
 */
async function lirePage() {
  const [onglet] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!onglet?.id) throw new ErreurPanneau(m("erreurPageInaccessible"));
  let resultat;
  try {
    [resultat] = await chrome.scripting.executeScript({ target: { tabId: onglet.id }, func: extrairePage, args: [TEXTE_MAX, SELECTION_MAX] });
  } catch {
    throw new ErreurPanneau(m("erreurPageInaccessible"));
  }
  const page = resultat?.result;
  if (!page || typeof page.texte !== "string") throw new ErreurPanneau(m("erreurPageInaccessible"));
  if (!page.texte.trim()) throw new ErreurPanneau(m("erreurPageVide"));
  return page;
}

/* ------------------------------------------------------------------ */
/* Réponse                                                              */
/* ------------------------------------------------------------------ */

/**
 * @param {import("./logique.js").Morceau[]} morceaux
 * @param {HTMLElement} parent
 */
function ajouterMorceaux(morceaux, parent) {
  for (const x of morceaux) {
    if (x.type === "texte") {
      parent.append(document.createTextNode(x.texte));
      continue;
    }
    const n = document.createElement(x.type === "gras" ? "strong" : x.type === "italique" ? "em" : "code");
    n.textContent = x.texte;
    parent.append(n);
  }
  return parent;
}

/** @param {import("./logique.js").Bloc} b */
function noeudBloc(b) {
  if (b.type === "code") {
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    code.textContent = b.texte;
    pre.dir = "ltr";
    pre.append(code);
    return pre;
  }
  if (b.type === "titre") return ajouterMorceaux(b.morceaux, document.createElement(`h${Math.min(6, Math.max(1, b.niveau))}`));
  if (b.type === "citation") return ajouterMorceaux(b.morceaux, document.createElement("blockquote"));
  if (b.type === "liste") {
    const liste = document.createElement(b.ordonnee ? "ol" : "ul");
    for (const e of b.elements) liste.append(ajouterMorceaux(e, document.createElement("li")));
    return liste;
  }
  return ajouterMorceaux(b.morceaux, document.createElement("p"));
}

let rendreDemande = false;
function rendreReponse() {
  if (rendreDemande) return;
  rendreDemande = true;
  requestAnimationFrame(() => {
    rendreDemande = false;
    el("reponse").replaceChildren(...blocsMarkdown(texteReponse).map(noeudBloc));
  });
}

function occupe(oui) {
  for (const id of ["bouton-resumer", "bouton-poser", "bouton-expliquer", "bouton-reglages"]) /** @type {HTMLButtonElement} */ (el(id)).disabled = oui;
  el("bouton-arreter").hidden = !oui;
}

/**
 * @param {"resumer" | "question" | "expliquer"} genre
 * @param {() => Promise<{ titre: string, adresse: string, texte: string, coupe?: boolean }>} obtenir
 * @param {string} [question]
 */
async function lancer(genre, obtenir, question = "") {
  enCours?.abort();
  const controle = new AbortController();
  enCours = controle;
  occupe(true);
  texteReponse = "";
  el("reponse").replaceChildren();
  el("reponse").hidden = true;
  el("actions-reponse").hidden = true;
  el("source").hidden = true;
  dire(m("etatLecture"));
  try {
    const source = await obtenir();
    el("source-texte").textContent = m(
      source.coupe ? "sourceLueCoupee" : "sourceLue",
      source.titre || m("modeleSansTitre"),
      String(source.texte.length),
    );
    el("source").hidden = false;
    dire(m("etatEnvoi"));
    el("reponse").hidden = false;
    const debut = Date.now();
    await demander(
      { ...reglages, langue },
      messagesPour(m, genre, source, question),
      {
        signal: controle.signal,
        surTexte(t) {
          texteReponse += t;
          dire("");
          rendreReponse();
        },
        surReflexion() {
          if (!texteReponse) dire(m("etatReflexion", String(Math.round((Date.now() - debut) / 1000))));
        },
        surRequalifier(n) {
          texteReponse = texteReponse.slice(0, Math.max(0, texteReponse.length - n));
          rendreReponse();
        },
      },
    );
    dire(texteReponse ? "" : m("etatReponseVide"));
    el("actions-reponse").hidden = !texteReponse;
  } catch (err) {
    if (err instanceof ErreurInstance && err.statut === 401) montrerReglages(true);
    dire(err instanceof ErreurPanneau ? err.message : messageErreur(err), { erreur: true });
    el("actions-reponse").hidden = !texteReponse;
  } finally {
    if (enCours === controle) enCours = null;
    occupe(false);
  }
}

/* ------------------------------------------------------------------ */
/* Sélection reçue du menu contextuel                                   */
/* ------------------------------------------------------------------ */

function montrerSelection() {
  el("selection").hidden = !selection;
  el("selection-texte").textContent = selection?.texte ?? "";
  el("libelle-question").textContent = m(selection ? "champQuestionSelection" : "champQuestion");
}

/**
 * Le service de fond dépose la demande du menu contextuel dans
 * `storage.session` (en mémoire, jamais sur le disque) et ouvre le panneau.
 * Une demande de plus de 30 secondes est ignorée : le panneau rouvert plus
 * tard ne relance pas une lecture que personne n'a redemandée.
 */
async function prendreDemande() {
  const { demande } = await chrome.storage.session.get("demande");
  if (!demande || typeof demande !== "object") return;
  await chrome.storage.session.remove("demande");
  if (typeof demande.le !== "number" || Date.now() - demande.le > 30_000) return;
  if (!reglages.cle) return;
  if (demande.genre === "selection" && typeof demande.texte === "string" && demande.texte.trim()) {
    selection = {
      titre: String(demande.titre ?? "").slice(0, 300),
      adresse: String(demande.adresse ?? ""),
      texte: demande.texte.slice(0, SELECTION_MAX),
      coupe: demande.texte.length > SELECTION_MAX,
    };
    montrerSelection();
    champQuestion.focus();
  } else if (demande.genre === "resumer") {
    void lancer("resumer", lirePage);
  }
}

/* ------------------------------------------------------------------ */
/* Démarrage                                                            */
/* ------------------------------------------------------------------ */

traduire();
el("bouton-reglages").addEventListener("click", () => montrerReglages(el("reglages").hidden));
el("bouton-enregistrer").addEventListener("click", () => void enregistrer());
el("bouton-oublier").addEventListener("click", () => void oublier());
el("bouton-resumer").addEventListener("click", () => void lancer("resumer", lirePage));
el("bouton-poser").addEventListener("click", () => {
  const question = champQuestion.value.trim();
  if (!question) return dire(m("erreurQuestionVide"), { erreur: true });
  const choisie = selection;
  void lancer("question", choisie ? async () => choisie : lirePage, question);
});
champQuestion.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    el("bouton-poser").click();
  }
});
el("bouton-expliquer").addEventListener("click", () => {
  const choisie = selection;
  if (choisie) void lancer("expliquer", async () => choisie);
});
el("bouton-oublier-selection").addEventListener("click", () => {
  selection = null;
  montrerSelection();
});
el("bouton-arreter").addEventListener("click", () => enCours?.abort());
el("bouton-copier").addEventListener("click", () => {
  void navigator.clipboard.writeText(texteReponse).then(
    () => dire(m("etatCopie")),
    () => dire(m("erreurCopie"), { erreur: true }),
  );
});
choixModele.addEventListener("change", () => {
  reglages.modele = choixModele.value;
  void chrome.storage.local.set({ modele: reglages.modele });
});
chrome.storage.onChanged.addListener((changes, zone) => {
  if (zone === "session" && changes.demande?.newValue) void prendreDemande();
});

await chargerReglages();
montrerReglages(!reglages.cle);
montrerSelection();
if (reglages.cle) await remplirModeles();
await prendreDemande();
