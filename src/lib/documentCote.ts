/**
 * Document ouvert à côté du Chat (10/12/2026), à la manière du « Canvas » de
 * ChatGPT ou des « Artifacts » de Claude : une réponse (ou son bloc de code)
 * passe dans un panneau où la personne la modifie à la main, ou la fait
 * réviser par le modèle depuis la zone de saisie. Chaque changement fait une
 * version ; le document et ses versions sont gardés avec le Chat
 * (`Session.document`, store/sessions.ts).
 *
 * Ce module est pur (ni écran, ni stockage, ni traduction) : l'essai
 * `scripts/essai-document-cote.mjs` le charge tel quel.
 *
 * Révision par le modèle : on lui demande le document **entier** entre deux
 * lignes de repère, et l'on ne touche au document que si on les retrouve
 * toutes les deux, avec quelque chose entre elles. Un petit modèle local qui
 * oublie un repère, s'arrête en route ou répond à côté laisse le document tel
 * quel : sa réponse s'affiche dans le Chat comme une autre.
 */

/** Un caractère par unité : 1 Mo de texte par version, comme demandé. */
export const TAILLE_MAX = 1_000_000;
/** Versions gardées par document : au-delà, les plus anciennes partent. */
export const VERSIONS_MAX = 50;
/**
 * Poids de toutes les versions ensemble. Cinquante versions d'un document de
 * 1 Mo feraient 50 Mo dans un seul Chat, envoyés à l'instance à chaque
 * enregistrement : au-delà de 4 Mo, les plus anciennes partent aussi (la
 * version affichée reste toujours).
 */
export const TOTAL_MAX = 4_000_000;
/**
 * Au-delà, le modèle n'est plus prié de réécrire le document entier : sa
 * réponse devrait faire autant, et un modèle local de 8 000 jetons de contexte
 * n'y arriverait pas (40 000 caractères, environ 10 000 jetons). La personne
 * sélectionne alors le passage à modifier.
 */
export const REVISION_ENTIERE_MAX = 40_000;
/** Texte gardé autour d'un passage sélectionné, de chaque côté, pour le contexte. */
export const CONTEXTE_PASSAGE = 1_500;

export type GenreDocument = "texte" | "code";
export type OrigineVersion = "reponse" | "main" | "ia";

export interface VersionDocument {
  texte: string;
  genre: GenreDocument;
  /** Langage du bloc de code (« python »), pour l'export et l'affichage. */
  langage?: string;
  /** D'où vient la version : une réponse ouverte à côté, la main de la personne, ou une révision du modèle. */
  origine: OrigineVersion;
  /** Date ISO de la version. */
  le: string;
}

export interface DocumentCote {
  versions: VersionDocument[];
  /** Rang de la version affichée (annuler / rétablir s'y déplacent). */
  courante: number;
  /** Le panneau était ouvert : rouvrir le Chat le rouvre. */
  ouvert: boolean;
}

const GENRES: readonly string[] = ["texte", "code"];
const ORIGINES: readonly string[] = ["reponse", "main", "ia"];

/**
 * Lit le document gardé avec un Chat. `null` : il n'y en a pas ;
 * `"illisible"` : il y a quelque chose, mais rien qui se lise comme un
 * document. Dans ce cas l'écran n'écrit rien par-dessus (CLAUDE.md : jamais
 * une liste vide sur des données qu'on n'a pas pu lire).
 *
 * Une version abîmée (texte absent, trop long, genre inconnu) est écartée à
 * la lecture ; les autres restent.
 */
export function lireDocument(brut: unknown): DocumentCote | null | "illisible" {
  if (brut === undefined || brut === null) return null;
  if (typeof brut !== "object" || Array.isArray(brut)) return "illisible";
  const d = brut as { versions?: unknown; courante?: unknown; ouvert?: unknown };
  if (!Array.isArray(d.versions)) return "illisible";
  const versions: VersionDocument[] = [];
  for (const v of d.versions as unknown[]) {
    if (!v || typeof v !== "object") continue;
    const x = v as Record<string, unknown>;
    if (typeof x.texte !== "string" || x.texte.length > TAILLE_MAX) continue;
    if (typeof x.genre !== "string" || !GENRES.includes(x.genre)) continue;
    const origine = typeof x.origine === "string" && ORIGINES.includes(x.origine) ? (x.origine as OrigineVersion) : "main";
    versions.push({
      texte: x.texte,
      genre: x.genre as GenreDocument,
      ...(typeof x.langage === "string" && /^[\w+#.-]{1,30}$/.test(x.langage) ? { langage: x.langage } : {}),
      origine,
      le: typeof x.le === "string" ? x.le.slice(0, 40) : "",
    });
  }
  if (versions.length === 0) return "illisible";
  const gardees = versions.slice(-VERSIONS_MAX);
  const perdues = versions.length - gardees.length;
  const rang = typeof d.courante === "number" && Number.isInteger(d.courante) ? d.courante - perdues : gardees.length - 1;
  return {
    versions: gardees,
    courante: Math.min(Math.max(rang, 0), gardees.length - 1),
    ouvert: d.ouvert === true,
  };
}

/** La version affichée. */
export const versionCourante = (doc: DocumentCote): VersionDocument => doc.versions[doc.courante] ?? doc.versions[doc.versions.length - 1]!;

/** Poids de toutes les versions, en caractères. */
export const poidsTotal = (doc: DocumentCote): number => doc.versions.reduce((n, v) => n + v.texte.length, 0);

/**
 * Ajoute une version, qui devient l'affichée. Rien ne s'efface quand on
 * ajoute après être revenu en arrière : la nouvelle version va au bout de la
 * liste, les suivantes restent consultables. Un texte identique à la version
 * affichée ne fait pas de version. Trop long : `"trop-long"`, rien ne change.
 */
export function ajouterVersion(
  doc: DocumentCote | null,
  version: Omit<VersionDocument, "le"> & { le?: string },
): DocumentCote | "trop-long" {
  if (version.texte.length > TAILLE_MAX) return "trop-long";
  const v: VersionDocument = {
    texte: version.texte,
    genre: version.genre,
    ...(version.langage ? { langage: version.langage } : {}),
    origine: version.origine,
    le: version.le ?? new Date().toISOString(),
  };
  if (!doc) return { versions: [v], courante: 0, ouvert: true };
  const actuelle = versionCourante(doc);
  if (actuelle.texte === v.texte && actuelle.genre === v.genre) return doc;
  const versions = [...doc.versions, v];
  while (versions.length > VERSIONS_MAX) versions.shift();
  let total = versions.reduce((n, x) => n + x.texte.length, 0);
  while (versions.length > 1 && total > TOTAL_MAX) total -= versions.shift()!.texte.length;
  return { ...doc, versions, courante: versions.length - 1 };
}

/** Se place sur une version (annuler, rétablir, liste des versions). */
export function allerA(doc: DocumentCote, rang: number): DocumentCote {
  const r = Math.min(Math.max(Math.trunc(rang), 0), doc.versions.length - 1);
  return r === doc.courante ? doc : { ...doc, courante: r };
}

/* ------------------------------------------------------------------------ */
/* Ouvrir une réponse à côté                                                 */
/* ------------------------------------------------------------------------ */

const CLOTURE = /^[ \t]*(`{3,}|~{3,})[ \t]*([\w+#.-]*)[^\n]*$/;

/** Les blocs de code clos d'un texte Markdown. */
export function blocsDeCode(texte: string): { langage: string; code: string }[] {
  const lignes = texte.replace(/\r\n?/g, "\n").split("\n");
  const blocs: { langage: string; code: string }[] = [];
  for (let i = 0; i < lignes.length; i++) {
    const ouverture = CLOTURE.exec(lignes[i] ?? "");
    if (!ouverture) continue;
    const marque = ouverture[1]!;
    const corps: string[] = [];
    let j = i + 1;
    for (; j < lignes.length; j++) {
      const l = lignes[j] ?? "";
      if (l.trim().startsWith(marque[0]!.repeat(marque.length)) && l.trim().replace(/[`~]/g, "") === "") break;
      corps.push(l);
    }
    // Un bloc ouvert et jamais refermé (réponse coupée) ne compte pas.
    if (j >= lignes.length) break;
    blocs.push({ langage: (ouverture[2] ?? "").toLowerCase(), code: corps.join("\n") });
    i = j;
  }
  return blocs;
}

/**
 * Ce que le panneau reçoit d'une réponse : son bloc de code quand elle en a
 * un seul et qu'il en fait l'essentiel (au moins 40 % du texte, la phrase
 * d'introduction et l'explication autour ne comptant pas), sinon la réponse
 * entière, en Markdown.
 */
export function versionDepuisReponse(reponse: string): Omit<VersionDocument, "le"> {
  const texte = reponse.replace(/\r\n?/g, "\n").trim();
  const blocs = blocsDeCode(texte);
  if (blocs.length === 1 && blocs[0]!.code.trim() && blocs[0]!.code.length >= texte.length * 0.4) {
    return { texte: blocs[0]!.code, genre: "code", ...(blocs[0]!.langage ? { langage: blocs[0]!.langage } : {}), origine: "reponse" };
  }
  return { texte, genre: "texte", origine: "reponse" };
}

/** Le texte à exporter (PDF, Word) : le code dans son bloc, pour qu'il reste du code. */
export function texteAExporter(v: Pick<VersionDocument, "texte" | "genre" | "langage">): string {
  if (v.genre === "texte") return v.texte;
  const longue = Math.max(3, ...[...v.texte.matchAll(/`{3,}/g)].map((m) => m[0].length + 1));
  const cloture = "`".repeat(longue);
  return `${cloture}${v.langage ?? ""}\n${v.texte}\n${cloture}`;
}

/* ------------------------------------------------------------------------ */
/* Rendu d'une page HTML (14/12/2026)                                        */
/* ------------------------------------------------------------------------ */

/*
 * Une réponse qui est une page HTML (un petit outil HTML/JS, un graphique
 * SVG) s'affiche en vrai dans le mode « Rendu » du panneau. Elle s'exécute,
 * donc elle est enfermée trois fois (SECURITE.md § 73) :
 *  - un cadre `sandbox="allow-scripts"`, sans `allow-same-origin` : origine
 *    opaque, ni stockage, ni cookies, ni accès à la page de l'application
 *    (où vivent le jeton de séance et les données déchiffrées) ;
 *  - la page de chargement `public/apercu-html.html`, servie avec la politique
 *    ci-dessous (balise et, dans l'application, en-tête posé par
 *    electron/main.cjs) : aucun accès réseau, rien ne sort, rien ne revient
 *    vers l'instance ;
 *  - la même politique écrite en tête de la page elle-même.
 *
 * Pourquoi une page de chargement plutôt que `srcdoc` : un cadre `srcdoc` (ou
 * `blob:`, ou `data:`) hérite de la politique de l'application, dont
 * `script-src 'self'` bloque tout script en ligne. Mesuré le 14/12/2026 dans
 * Electron 44.9.3 : avec `srcdoc`, aucun script de la page ne tournait dans
 * l'application livrée. La page de chargement a sa propre politique et
 * reçoit la page par `postMessage`.
 */

/** Politique de la page rendue : aucun réseau, scripts et styles en ligne seulement. */
export const POLITIQUE_APERCU_HTML =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'";

/** Adresse de la page de chargement, depuis la racine de l'interface (`helix://app` dans l'application). */
export const ADRESSE_APERCU_HTML = "/apercu-html.html";

const LANGAGES_PAGE: readonly string[] = ["html", "htm", "xhtml", "svg"];

/** La version se rend comme une page : du code HTML ou SVG (langage du bloc, ou début du texte faute de langage). */
export function estPageHtml(v: Pick<VersionDocument, "texte" | "genre" | "langage">): boolean {
  if (v.genre !== "code") return false;
  if (v.langage) return LANGAGES_PAGE.includes(v.langage.toLowerCase());
  return /^\s*(<!doctype html|<html[\s>]|<svg[\s>])/i.test(v.texte);
}

/**
 * La page telle qu'elle part au cadre : la politique écrite avant tout le
 * reste (juste après `<!doctype>`, qui doit rester en tête). Une politique que
 * la page porterait déjà ne peut que s'ajouter à celle-ci : les politiques se
 * cumulent, aucune n'en élargit une autre.
 */
export function pageApercuHtml(texte: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${POLITIQUE_APERCU_HTML}">`;
  const t = texte.replace(/^\ufeff/, "");
  const doctype = /^\s*<!doctype[^>]*>/i.exec(t);
  return doctype ? `${doctype[0]}${meta}${t.slice(doctype[0].length)}` : `${meta}${t}`;
}

/* ------------------------------------------------------------------------ */
/* Demander une révision au modèle                                           */
/* ------------------------------------------------------------------------ */

/**
 * Lignes de repère. En capitales, sans accent, sur leur propre ligne : un
 * petit modèle les recopie plus sûrement qu'une balise. À la lecture, on
 * tolère l'accent (« DÉBUT ») et des signes « = » en nombre variable.
 */
export const REPERES = {
  document: { debut: "=====DEBUT DU DOCUMENT=====", fin: "=====FIN DU DOCUMENT=====" },
  passage: { debut: "=====DEBUT DU PASSAGE=====", fin: "=====FIN DU PASSAGE=====" },
} as const;

type Quoi = keyof typeof REPERES;

const motifDebut = (quoi: Quoi) => new RegExp(`=+[ \\t]*D[ÉE]BUT[ \\t]+DU[ \\t]+${quoi === "document" ? "DOCUMENT" : "PASSAGE"}[ \\t]*=+`, "i");
const motifFin = (quoi: Quoi) => new RegExp(`=+[ \\t]*FIN[ \\t]+DU[ \\t]+${quoi === "document" ? "DOCUMENT" : "PASSAGE"}[ \\t]*=+`, "i");

/** Un passage sélectionné dans la version affichée : ses bornes, et son texte au moment du choix. */
export interface Passage {
  debut: number;
  fin: number;
  texte: string;
}

function decrire(v: VersionDocument, titre: string): string {
  const genre = v.genre === "code" ? `du code${v.langage ? ` (${v.langage})` : ""}` : "un texte en Markdown";
  return titre ? `Document « ${titre} », ${genre}` : `Document : ${genre}`;
}

/**
 * Le message que reçoit le modèle à la place de la demande tapée (l'écran,
 * lui, ne montre que la demande). Les consignes sont en français, comme les
 * autres consignes que l'écran ajoute (useChat.ts) ; le modèle répond dans la
 * langue de la demande.
 */
export function consigneRevision(v: VersionDocument, titre: string, demande: string, passage?: Passage): string {
  if (passage) {
    const avant = v.texte.slice(Math.max(0, passage.debut - CONTEXTE_PASSAGE), passage.debut);
    const apres = v.texte.slice(passage.fin, passage.fin + CONTEXTE_PASSAGE);
    const r = REPERES.passage;
    return [
      `${decrire(v, titre)}. La personne a sélectionné un passage de ce document et demande de le modifier. Le texte autour est donné pour le contexte seulement.`,
      "",
      "Texte juste avant le passage :",
      avant ? avant : "(début du document)",
      "",
      r.debut,
      passage.texte,
      r.fin,
      "",
      "Texte juste après le passage :",
      apres ? apres : "(fin du document)",
      "",
      `Demande de la personne : ${demande}`,
      "",
      `Réponds ainsi : une phrase courte qui dit ce que tu as changé, puis le passage révisé seul, en entier, entre les deux mêmes lignes de repère (${r.debut} puis ${r.fin}), chacune sur sa propre ligne. Ne recopie pas le texte autour. Si la demande est une question sur le passage et non une modification, réponds simplement, sans les lignes de repère.`,
    ].join("\n");
  }
  const r = REPERES.document;
  return [
    `${decrire(v, titre)}. La personne travaille sur ce document avec toi.`,
    "",
    r.debut,
    v.texte,
    r.fin,
    "",
    `Demande de la personne : ${demande}`,
    "",
    `Réponds ainsi : une phrase courte qui dit ce que tu as changé, puis le document révisé complet, du début à la fin, entre les deux mêmes lignes de repère (${r.debut} puis ${r.fin}), chacune sur sa propre ligne. Recopie tel quel tout ce qui ne change pas : n'abrège rien, ne remplace aucun passage par « ... ». Si la demande est une question sur le document et non une modification, réponds simplement, sans les lignes de repère.`,
  ].join("\n");
}

export type Lecture =
  | { ok: true; texte: string; avant: string; apres: string }
  | { ok: false; raison: "absent" | "tronque" | "vide" | "trop-long" };

/** Retire une clôture de code qui enveloppe tout le texte (un modèle l'ajoute souvent). */
function sansEnveloppe(texte: string): string {
  const m = /^[ \t]*(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n[ \t]*\1[ \t]*$/.exec(texte);
  if (!m) return texte;
  const interieur = m[2]!;
  // Une autre clôture au même niveau à l'intérieur : ce n'est pas une enveloppe, c'est un document avec plusieurs blocs.
  if (new RegExp(`^[ \\t]*${m[1]![0] === "`" ? "`" : "~"}{${m[1]!.length},}`, "m").test(interieur)) return texte;
  return interieur;
}

/**
 * Retrouve le document (ou le passage) révisé dans la réponse du modèle.
 *
 *  - les deux repères, du texte entre eux : `ok`, avec ce qui précède et ce
 *    qui suit (la phrase d'explication, affichée dans le Chat) ;
 *  - aucun repère : `absent` (le modèle a répondu sans réviser) ;
 *  - le début sans la fin : `tronque` (réponse coupée, ou repère oublié) ;
 *    on ne garde surtout pas un document à moitié écrit ;
 *  - rien entre les repères : `vide`.
 *
 * `enveloppeAttendue` : le document d'origine commence lui-même par une
 * clôture de code ; on ne la retire alors pas.
 */
export function lireRevision(reponse: string, quoi: Quoi = "document", enveloppeAttendue = false): Lecture {
  const texte = reponse.replace(/\r\n?/g, "\n").replace(/<think>[\s\S]*?(?:<\/think>|$)/g, "");
  const d = motifDebut(quoi).exec(texte);
  if (!d) return { ok: false, raison: motifFin(quoi).test(texte) ? "tronque" : "absent" };
  const suite = texte.slice(d.index + d[0].length);
  const f = motifFin(quoi).exec(suite);
  if (!f) return { ok: false, raison: "tronque" };
  let corps = suite.slice(0, f.index);
  // Les sauts de ligne qui entourent le texte appartiennent aux repères, pas au document.
  corps = corps.replace(/^[ \t]*\n/, "").replace(/\n[ \t]*$/, "");
  if (!enveloppeAttendue) corps = sansEnveloppe(corps);
  if (!corps.trim()) return { ok: false, raison: "vide" };
  if (corps.length > TAILLE_MAX) return { ok: false, raison: "trop-long" };
  return {
    ok: true,
    texte: corps,
    avant: texte.slice(0, d.index).trim(),
    apres: suite.slice(f.index + f[0].length).trim(),
  };
}

/**
 * Remet un passage révisé à sa place. Le passage doit être encore là où il a
 * été choisi ; s'il a bougé (le document a changé entre-temps), on le cherche
 * une fois, et seulement s'il n'y est qu'une fois. Sinon `null` : rien ne
 * change, plutôt que de remplacer le mauvais endroit.
 */
export function remplacerPassage(texte: string, passage: Passage, nouveau: string): string | null {
  if (texte.slice(passage.debut, passage.fin) === passage.texte) {
    return texte.slice(0, passage.debut) + nouveau + texte.slice(passage.fin);
  }
  const i = texte.indexOf(passage.texte);
  if (i < 0 || texte.indexOf(passage.texte, i + 1) >= 0) return null;
  return texte.slice(0, i) + nouveau + texte.slice(i + passage.texte.length);
}
