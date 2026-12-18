/*
 * Les captures du README, refaites d'une commande (28/09/2026).
 *
 * Mode d'emploi
 * ─────────────
 *   node scripts/captures/capturer.mjs --langue ja            les 8 images et l'animation
 *   node scripts/captures/capturer.mjs --langue en            (en : docs/images/, sinon docs/images/<langue>/)
 *   node scripts/captures/capturer.mjs --langue fr --seulement chat,home
 *   node scripts/captures/capturer.mjs --langue zh --sortie /tmp/essai
 *   … --explorer                                              garde le dossier temporaire (journaux, écrans d'échec)
 *   node scripts/captures/capturer.mjs --langue fr --seulement demo-gaspard --sortie /tmp/gaspard [--portrait <image>]
 *                                                             la vidéo de Gaspard (MP4) et trois PNG, voir plus bas
 *
 * Langues : en, fr, zh, ja, es, de, ar (scenes/<langue>.mjs). Sorties : agents, chat,
 * code, compare, home, knowledge, training, usage (PNG 2560 × 1600, fenêtre
 * 1280 × 800 en densité 2, thème clair) et demo (GIF 1280 × 800, 18,6 s,
 * moins de 500 Ko, avec ffmpeg). Il faut Google Chrome (ou `CHROME`), ffmpeg
 * pour l'animation, et les dépendances du dépôt installées (`npm install`).
 *
 * Ce qui tourne, tout sur 127.0.0.1, sur des ports libres :
 *  - une passerelle d'essai (gateway/src/index.ts) : dossier personnel,
 *    données et profil jetables (`"chiffrement": "fichier"`), faux
 *    `security`, `lms`, `rtk` et `opencode` en tête du PATH, et un module
 *    préalable (prealable.mjs) qui l'empêche de sortir de la machine ;
 *  - le faux modèle de la scène (faux-modele.mjs), en guise de LM Studio et
 *    de Mistral AI (clé factice) ;
 *  - un faux OpenCode (faux-opencode.mjs) qui joue la séance de Helix Code ;
 *  - le serveur de développement de l'interface (Vite), relié à cette passerelle ;
 *  - un Chrome sans fenêtre, au profil jetable (cdp.mjs).
 * Rien ne touche au LM Studio de la machine, à ~/.lmstudio, ni aux ports
 * 1234, 41343, 18789, 18800 et 8787. L'application empaquetée n'est jamais lancée.
 *
 * Les données sont fictives : la boulangerie Maple & Rye, Alex Morgan,
 * Priya, le moulin Millstone Mills, leurs documents, sous une adresse en
 * `.example` et un mot de passe écrit dans la scène. Tout est créé par la
 * passerelle elle-même, par son API ou par l'écran (compte, documents et
 * base de connaissances indexée, Chats, agents, exemples d'entraînement, clé
 * Mistral factice, question de la démonstration, séance de Code), sauf une
 * chose qui ne peut pas tourner ici et que Chrome reçoit de la scène à la
 * place de la réponse de la passerelle : la fiche des agents toujours actifs
 * et leurs comptes rendus (ils vivent dans OpenClaw, qu'on ne lance pas).
 * Voir `intercepter` plus bas.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer as serveurNet } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { enJs, lancerChrome } from "./cdp.mjs";
import { demarrerFauxModele } from "./faux-modele.mjs";
import { demarrerFauxImap } from "./faux-imap.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = join(ICI, "..", "..");

/* ── Arguments ─────────────────────────────────────────────────────────── */

const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i > 0 ? process.argv[i + 1] : defaut;
};
const LANGUE = arg("langue", "en");
const LANGUES = ["en", "fr", "zh", "ja", "es", "de", "ar", "ru", "hi"];
if (!LANGUES.includes(LANGUE)) throw new Error(`Langue inconnue : ${LANGUE} (${LANGUES.join(", ")})`);
const SORTIE = arg("sortie", join(RACINE, "docs", "images", ...(LANGUE === "en" ? [] : [LANGUE])));
const TOUTES = ["home", "chat", "compare", "knowledge", "agents", "code", "training", "usage", "demo"];
const SEULEMENT = arg("seulement", TOUTES.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const EXPLORER = process.argv.includes("--explorer");
const { default: scene } = await import(`./scenes/${LANGUE}.mjs`);
/*
 * La démonstration de Gaspard (15/12/2026), en français seulement : sa scène
 * (scenes/gaspard.fr.mjs) complète celle de la boulangerie. `--portrait`
 * remplace le portrait de Gaspard (pastille et vue compacte) par un autre
 * fichier, SVG, PNG, JPEG ou WebP, sans toucher au dépôt.
 */
const DEMO_GASPARD = SEULEMENT.includes("demo-gaspard") || SEULEMENT.includes("gaspard-helix");
if (DEMO_GASPARD && LANGUE !== "fr") throw new Error("La démonstration de Gaspard n'existe qu'en français (--langue fr).");
const gaspard = DEMO_GASPARD ? (await import("./scenes/gaspard.fr.mjs")).default : null;
const PORTRAIT = arg("portrait", "");
if (PORTRAIT && !existsSync(PORTRAIT)) throw new Error(`Portrait introuvable : ${PORTRAIT}`);

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () =>
  new Promise((ok) => {
    const s = serveurNet();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
const INTERDITS = new Set([1234, 41343, 18789, 18800, 8787]);
const port = async () => {
  for (;;) {
    const p = await portLibre();
    if (!INTERDITS.has(p)) return p;
  }
};
const journal = (...m) => console.log(`[captures ${LANGUE}]`, ...m);

/* ── L'environnement jetable ───────────────────────────────────────────── */

const TMP = realpathSync(mkdtempSync(join(tmpdir(), `helix-captures-${LANGUE}-`)));
const MAISON = join(TMP, "maison");
const BIN = join(TMP, "bin");
const DONNEES = join(TMP, "donnees");
const ESPACE = join(TMP, "espace");
const PROJETS = join(TMP, "projets");
for (const d of [MAISON, BIN, DONNEES, ESPACE, PROJETS, join(TMP, "Applications")]) mkdirSync(d, { recursive: true });

const PORT_MODELE = await port();
const PORT_PASSERELLE = await port();
const PORT_VITE = await port();
const FAUX = `http://127.0.0.1:${PORT_MODELE}`;
const G = `http://127.0.0.1:${PORT_PASSERELLE}`;

/*
 * Faux `lms` : ce que LM Studio dirait de ses modèles (`ls`, `ps`), et rien
 * d'autre. Il ne charge rien, ne démarre aucun serveur : le « serveur » est
 * le faux modèle, déjà en marche.
 */
const LMS = `#!/bin/sh
case "$1" in
  ls) echo '${JSON.stringify([
    { modelKey: scene.modeleChat, path: `${scene.modeleChat}/model.gguf`, type: "llm", sizeBytes: 6_600_000_000, paramsString: "9B", architecture: "qwen35", trainedForToolUse: true, vision: false, maxContextLength: 262144 },
    { modelKey: scene.modeleEmbed, path: "nomic-ai/nomic-embed-text-v1.5.gguf", type: "embedding", sizeBytes: 84_000_000, architecture: "nomic-bert" },
  ])}' ;;
  ps) echo '${JSON.stringify([{ modelKey: scene.modeleChat, identifier: scene.modeleChat, contextLength: 32768 }])}' ;;
  version|--version) echo "lms 0.0.47" ;;
  *) exit 0 ;;
esac
`;
for (const [nom, corps] of [
  ["security", "#!/bin/sh\nexit 44\n"],
  ["lms", LMS],
  ["rtk", "#!/bin/sh\ncase \"$1\" in --version) echo rtk 0.50.0 ;; rewrite) exit 1 ;; *) exec \"$@\" ;; esac\n"],
  ["opencode", `#!/bin/sh\nexec "${process.execPath}" "${join(ICI, "faux-opencode.mjs")}" "$@" --scene "${join(TMP, "code.json")}"\n`],
  ["node", `#!/bin/sh\nexec "${process.execPath}" "$@"\n`],
]) {
  writeFileSync(join(BIN, nom), corps);
  chmodSync(join(BIN, nom), 0o755);
}
/*
 * La séance de Helix Code que joue le faux OpenCode : liste de tâches, deux
 * lectures, une recherche, deux modifications, puis la commande de tests,
 * laissée en cours (c'est pendant qu'elle tourne que la capture est prise).
 */
const PROJET = join(PROJETS, scene.code.projet);
mkdirSync(PROJET, { recursive: true });
const taches = (k) => scene.code.taches.map((content, i) => ({ id: String(i + 1), content, status: i < k ? "completed" : i === k ? "in_progress" : "pending", priority: "high" }));
const fichierCode = join(PROJET, "src", "orders", "deliverySlot.ts");
const fichierTest = join(PROJET, "src", "orders", "deliverySlot.test.ts");
writeFileSync(
  join(TMP, "code.json"),
  JSON.stringify({
    avantMs: 900,
    reflexion: scene.code.reflexion,
    etapes: [
      { outil: "todowrite", entree: { todos: taches(0) }, dureeMs: 120 },
      { outil: "read", entree: { filePath: fichierCode }, dureeMs: 180, sortie: scene.code.fichiers["src/orders/deliverySlot.ts"] },
      { outil: "read", entree: { filePath: fichierTest }, dureeMs: 160, sortie: scene.code.fichiers["src/orders/deliverySlot.test.ts"] },
      { outil: "grep", entree: { pattern: "CUTOFF_HOUR", path: PROJET }, dureeMs: 140, sortie: "src/orders/deliverySlot.ts:2" },
      { outil: "todowrite", entree: { todos: taches(1) }, dureeMs: 120 },
      { outil: "edit", entree: { filePath: fichierCode, oldString: "slot.setDate(slot.getDate() + 1);", newString: "slot.setDate(slot.getDate() + (orderedAt.getHours() >= CUTOFF_HOUR ? 2 : 1));" }, dureeMs: 1150 },
      { outil: "todowrite", entree: { todos: taches(2) }, dureeMs: 120 },
      { outil: "edit", entree: { filePath: fichierTest, oldString: "});\n", newString: `});\n\ntest(${JSON.stringify(scene.code.nouveauTest)}, () => {});\n` }, dureeMs: 1150 },
      { outil: "todowrite", entree: { todos: taches(3) }, dureeMs: 120 },
      { outil: "bash", entree: { command: "npm test -- deliverySlot", description: "npm test -- deliverySlot" }, enCours: true },
    ],
  }),
);
/*
 * Le profil de l'instance jetable : chiffrement dans un fichier (pas de
 * trousseau), exo coupé, et OpenClaw sur un port libre où rien n'écoute :
 * la passerelle ne sonde ni ne touche jamais l'OpenClaw de Helix (18800).
 */
writeFileSync(
  join(TMP, "profil.json"),
  JSON.stringify({ chiffrement: "fichier", backends: [{ id: "exo", enabled: false }], openclaw: { port: await port() } }),
);
const SORTIES = join(TMP, "sorties.log");

const processus = [];
const arreterTout = async () => {
  for (const p of processus.reverse()) {
    try {
      p.kill("SIGTERM");
    } catch {
      /* déjà parti */
    }
  }
  await attendre(1500);
  for (const p of processus) if (p.exitCode === null && p.signalCode === null) p.kill("SIGKILL");
};

/* ── Démarrage ─────────────────────────────────────────────────────────── */

/*
 * Démonstration de Gaspard : les réponses de sa scène rejoignent celles du
 * faux modèle (la demande faite à Gaspard en flux ; sans flux, le tri de
 * chaque courriel et la fiche du rendez-vous), et le faux serveur IMAP de la
 * boîte de réception démarre avant la passerelle, qui doit connaître son port.
 */
let imap = null;
if (gaspard) {
  scene.reponses.unshift(
    gaspard.gaspard.reponse,
    { declencheur: `« ${gaspard.rendezVous.titre} »`, horsFlux: true, avantMs: 800, texte: JSON.stringify(gaspard.rendezVous.fiche) },
    ...gaspard.boite.courriels.map((c) => ({ declencheur: `Objet : ${c.objet}`, horsFlux: true, avantMs: 350, texte: JSON.stringify(c.tri) })),
  );
  imap = await demarrerFauxImap(RACINE, { hote: gaspard.boite.serveur, adresse: gaspard.boite.adresse, courriels: gaspard.boite.courriels });
}

const faux = await demarrerFauxModele(scene, PORT_MODELE);

let journalPasserelle = "";
const passerelle = spawn(process.execPath, ["--import", join(ICI, "prealable.mjs"), join(RACINE, "gateway", "src", "index.ts")], {
  cwd: TMP,
  env: {
    PATH: [BIN, "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":"),
    HOME: MAISON,
    LANG: "C",
    TMPDIR: join(TMP, "tmp"),
    HELIX_CONFIG: join(TMP, "profil.json"),
    HELIX_DATA_DIR: DONNEES,
    HELIX_GATEWAY_PORT: String(PORT_PASSERELLE),
    HELIX_GATEWAY_HOST: "127.0.0.1",
    HELIX_WORKSPACE: ESPACE,
    HELIX_CODE_DIR: PROJET,
    HELIX_MOTEUR: "lmstudio",
    HELIX_LMSTUDIO_URL: `${FAUX}/v1`,
    HELIX_EXO_URL: "http://127.0.0.1:9/v1",
    HELIX_APPS_DIR: join(TMP, "Applications"),
    HELIX_OPENCODE_BIN: join(BIN, "opencode"),
    HELIX_RTK_BIN: join(BIN, "rtk"),
    HELIX_CAPTURES_FAUX: FAUX,
    HELIX_CAPTURES_SORTIES: SORTIES,
    HELIX_CAPTURES_SCENE: join(ICI, "scenes", `${LANGUE}.mjs`),
    ...(imap ? { HELIX_CAPTURES_IMAP: JSON.stringify({ hote: gaspard.boite.serveur, ip: gaspard.boite.ip, port: imap.port, ca: imap.ca }) } : {}),
  },
  stdio: ["ignore", "pipe", "pipe"],
});
mkdirSync(join(TMP, "tmp"), { recursive: true });
processus.push(passerelle);
passerelle.stdout.on("data", (b) => (journalPasserelle += b));
passerelle.stderr.on("data", (b) => (journalPasserelle += b));

let JETON = "";
for (let i = 0; i < 200 && !JETON; i++) {
  try {
    await fetch(`${G}/health`);
    JETON = readFileSync(join(DONNEES, "instance-token"), "utf8").trim();
  } catch {
    await attendre(250);
  }
}
if (!JETON) {
  console.log(journalPasserelle.slice(-3000));
  await arreterTout();
  throw new Error("La passerelle d'essai ne répond pas.");
}
journal(`passerelle ${G}, faux modèle ${FAUX}`);

/** Appel à la passerelle, avec le jeton d'instance et, s'il y en a une, la séance. */
let SEANCE = "";
async function api(chemin, corps, methode) {
  const r = await fetch(`${G}${chemin}`, {
    method: methode ?? (corps === undefined ? "GET" : "POST"),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${JETON}`,
      "X-Helix-Langue": LANGUE,
      ...(SEANCE ? { "X-Helix-Session": SEANCE } : {}),
    },
    ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${methode ?? "POST"} ${chemin} → ${r.status} ${JSON.stringify(json).slice(0, 400)}`);
  return json;
}

/* ── Le serveur de l'interface ─────────────────────────────────────────── */

/*
 * Le bureau de la démonstration de Gaspard (15/12/2026). La pastille n'existe
 * que dans l'application de bureau (electron/assistant.cjs) : le bureau est
 * reconstitué dans une page servie ici, et lui seul. Dessus, la vraie
 * pastille (electron/assistant/pastille.html, ses styles et son portrait,
 * servis tels quels sous /__pastille/) et, au clic, la vraie vue compacte de
 * l'interface (`?vue=assistant`), dans un cadre de la taille et à la place
 * de la fenêtre compacte (placement.cjs).
 *
 * Place de la pastille : celle du premier lancement (`positionParDefaut`, en
 * bas à droite de la zone utile, à 24 points des bords, choix de Medhi du
 * 15/12/2026) ; la fenêtre compacte s'ouvre au-dessus (`placerFenetre`).
 * L'écran filmé fait 1280 × 800 ; une barre de 28 points en haut tient lieu
 * de barre des menus.
 */
const placement = createRequire(import.meta.url)(join(RACINE, "electron", "assistant", "placement.cjs"));
const ZONE = { x: 0, y: 28, width: 1280, height: 772 };
const PASTILLE = { ...placement.positionParDefaut(ZONE), ...placement.PASTILLE };
const COMPACTE = placement.placerFenetre(PASTILLE, ZONE);
const TYPES_IMAGES = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const typeImage = (f) => TYPES_IMAGES[f.split(".").pop().toLowerCase()] ?? "application/octet-stream";

function pageBureau(avecHelix = false) {
  // Les couleurs sont celles de l'interface (tokens.css), lues telles quelles.
  const jetons = readFileSync(join(RACINE, "src", "styles", "tokens.css"), "utf8");
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>Bureau</title>
<style>${jetons}</style>
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; }
  body {
    background:
      radial-gradient(110% 80% at 15% 5%, hsl(var(--accent) / 0.5), transparent 60%),
      radial-gradient(90% 70% at 95% 100%, hsl(var(--info) / 0.3), transparent 60%),
      hsl(var(--avatar-encre));
  }
  .barre { position: fixed; inset: 0 0 auto 0; height: ${ZONE.y}px; background: hsl(var(--background) / 0.14); }
  #pastille { position: fixed; left: ${PASTILLE.x}px; top: ${PASTILLE.y}px; width: ${PASTILLE.width}px; height: ${PASTILLE.height}px; border: 0; background: transparent; }
  #compacte {
    position: fixed; left: ${COMPACTE.x}px; top: ${COMPACTE.y}px; width: ${COMPACTE.width}px; height: ${COMPACTE.height}px;
    border: 0; border-radius: 12px; background: hsl(var(--background));
    box-shadow: 0 22px 60px hsl(var(--overlay) / 0.5), 0 0 0 1px hsl(var(--overlay) / 0.25);
    opacity: 0; transform: translateY(10px) scale(0.98); transform-origin: 85% 100%;
    transition: opacity 180ms ease, transform 180ms ease; pointer-events: none;
  }
  #compacte.ouverte { opacity: 1; transform: none; pointer-events: auto; }
  /*
   * Avec ?fond=helix : la fenêtre principale de Helix au premier plan, comme sur un vrai bureau
   * (15/12/2026). La pastille du bureau s'efface alors (electron/assistant.cjs, majPresence) :
   * c'est la tête de la fenêtre, en bas à droite (TeteAssistant.tsx), qui se voit.
   */
  body.avec-helix #pastille { visibility: hidden; }
  #principale { position: fixed; left: 0; top: ${ZONE.y}px; width: ${ZONE.width}px; height: ${ZONE.height}px; border: 0; background: hsl(var(--background)); }
</style></head>
<body${avecHelix ? ' class="avec-helix"' : ""}>
  <div class="barre"></div>
  ${avecHelix ? '<iframe id="principale" src="/" title="principale"></iframe>' : ""}
  <iframe id="compacte" src="/?vue=assistant" title="compacte"></iframe>
  <iframe id="pastille" src="/__pastille/pastille.html" title="pastille"></iframe>
</body></html>`;
}

function pagesDeGaspard() {
  const dossier = join(RACINE, "electron", "assistant");
  const servir = (res, type, corps) => {
    res.setHeader("Content-Type", type);
    res.setHeader("Cache-Control", "no-store");
    res.end(corps);
  };
  return {
    name: "captures-gaspard",
    configureServer(serveur) {
      serveur.middlewares.use((req, res, suite) => {
        const chemin = (req.url ?? "").split("?")[0];
        if (chemin === "/__bureau-gaspard") return servir(res, "text/html; charset=utf-8", pageBureau(/[?&]fond=helix\b/.test(req.url ?? "")));
        // Le portrait : celui du dépôt, ou celui de `--portrait`, pour la pastille comme pour l'interface.
        if (PORTRAIT && /^\/(?:__pastille|electron\/assistant)\/gaspard\.(?:png|svg)$/.test(chemin)) return servir(res, typeImage(PORTRAIT), readFileSync(PORTRAIT));
        const m = /^\/__pastille\/(pastille\.html|pastille\.css|pastille\.js|gaspard\.png)$/.exec(chemin);
        if (m) return servir(res, { html: "text/html; charset=utf-8", css: "text/css", js: "text/javascript", png: "image/png" }[m[1].split(".").pop()], readFileSync(join(dossier, m[1])));
        suite();
      });
    },
  };
}

process.env.HELIX_GATEWAY_URL = G;
const { createServer: serveurVite } = await import("vite");
const vite = await serveurVite({
  configFile: join(RACINE, "vite.config.ts"),
  root: RACINE,
  cacheDir: join(TMP, "vite"),
  logLevel: "warn",
  server: { port: PORT_VITE, strictPort: true, host: "127.0.0.1" },
  plugins: gaspard ? [pagesDeGaspard()] : [],
});
await vite.listen();
const V = `http://127.0.0.1:${PORT_VITE}`;
journal(`interface ${V}`);

/* ── La scène ──────────────────────────────────────────────────────────── */

/** Connexion par l'écran, comme une personne : le compte, puis son mot de passe (valeurs de la scène, factices). */
async function connecter() {
  await chrome.attendreTexte(scene.personne.email);
  await chrome.cliquer(scene.personne.email, { contient: true });
  await chrome.attendreQue(`document.querySelector('input[type=password]')`);
  await chrome.cliquerSelecteur("input[type=password]");
  await chrome.taper(scene.personne.motDePasse);
  await chrome.touche("Enter");
  await chrome.attendreQue(`!document.querySelector('input[type=password]')`, { quoi: "fin de la connexion" });
}

/** Le libellé affiché d'un texte de l'interface (la clé est la phrase française, src/lib/i18n.ts). */
// Les clés gardent les espaces insécables du français (« travailler ? ») : on les compare sans elles.
const sansInsecable = (s) => s.replace(/[  ]/g, " ");
const CATALOGUE = Object.fromEntries(
  Object.entries(LANGUE === "fr" ? {} : JSON.parse(readFileSync(join(RACINE, "src", "i18n", `${LANGUE}.json`), "utf8"))).map(([k, v]) => [sansInsecable(k), v]),
);
const T = (fr) => CATALOGUE[sansInsecable(fr)] ?? fr.replace(/ ([?!:;])/g, " $1");

/** Dépose un document dans « Fichiers », comme l'écran (src/lib/televersement.ts) : [longueur][en-tête JSON][fichier]. */
async function deposer(nom, texte) {
  const octets = Buffer.from(texte, "utf8");
  const entete = Buffer.from(JSON.stringify({ nom, taille: octets.length, texte, parentId: null, visibilite: "organisation", groupes: [] }), "utf8");
  const longueur = Buffer.alloc(4);
  longueur.writeUInt32BE(entete.length);
  const r = await fetch(`${G}/helix/bibliotheque/documents`, {
    method: "POST",
    headers: { "Content-Type": "application/x-helix-document", Authorization: `Bearer ${JETON}`, "X-Helix-Session": SEANCE, "X-Helix-Langue": LANGUE },
    body: Buffer.concat([longueur, entete, octets]),
  });
  const json = await r.json();
  if (!r.ok) throw new Error(`dépôt de ${nom} : ${JSON.stringify(json)}`);
  return json.element;
}

/** L'agent toujours actif de la démonstration, puis les autres, avec leurs identifiants. */
const agentsDeLaScene = () =>
  [{ ...scene.agents.employe, instructions: scene.agents.employe.poste, visibility: "organisation", principal: true }, ...scene.agents.autres].map((a, i) => ({
    ...a,
    id: `agent_scene_${i}`,
  }));

/** Tout ce que la passerelle peut créer elle-même, par son API, avant d'ouvrir l'écran. */
async function preparer(utilisateur) {
  const ids = {};
  // La base de connaissances et ses documents, indexés par le faux modèle d'embeddings.
  const documents = [];
  for (const d of scene.base.documents) documents.push(await deposer(d.nom, d.texte));
  const { base } = await api("/helix/connaissances", { nom: scene.base.nom, description: scene.base.description, visibilite: "organisation", groupes: [] });
  await api(`/helix/connaissances/${base.id}/documents`, { documents: documents.map((d) => d.id) });
  for (let i = 0; i < 120; i++) {
    const { bases } = await api("/helix/connaissances");
    const b = bases.find((x) => x.id === base.id);
    if (b && b.documents.length === documents.length && b.documents.every((d) => d.etat === "pret")) break;
    if (b?.documents.some((d) => d.etat === "erreur")) throw new Error(`indexation : ${JSON.stringify(b.documents)}`);
    await attendre(250);
  }
  ids.base = base.id;
  const essai = await api("/helix/connaissances/chercher", { bases: [base.id], question: scene.demo.question, nombre: 5 });
  journal("recherche de la question :", essai.passages.map((p) => `[${p.n}] ${p.document} ${p.similarite}`).join(", "));

  // Les Chats plus anciens, rangés comme l'écran les range (src/lib/store/sessions.ts).
  const maintenant = Date.now();
  const sessions = scene.chats.map((c, i) => {
    const quand = new Date(maintenant - c.ilYaHeures * 3600_000).toISOString();
    const apres = new Date(maintenant - c.ilYaHeures * 3600_000 + 9000).toISOString();
    const propre = c.question.trim().replace(/\s+/g, " ");
    return {
      id: `sess_scene_${i}`,
      title: propre.length <= 48 ? propre : `${propre.slice(0, 48).trimEnd()}...`,
      ownerId: utilisateur.id,
      visibility: "prive",
      sharedGroupIds: [],
      sharedWith: [],
      organisationId: utilisateur.organisationId,
      origin: "local",
      messages: [
        { id: `msg_scene_${i}_q`, role: "user", content: c.question, createdAt: quand },
        { id: `msg_scene_${i}_r`, role: "assistant", content: c.reponse, createdAt: apres, durees: { premierMot: 900, reponse: 4200 } },
      ],
      createdAt: quand,
      updatedAt: apres,
    };
  });
  await api("/helix/data/sessions", { value: sessions }, "PUT");

  /*
   * Les agents (collection « agents »), avec le modèle de la machine et la
   * base de connaissances. Chacun est aussi un agent toujours actif : sa
   * fiche d'OpenClaw vient de la scène (`intercepter`), sans quoi l'écran des
   * agents lancerait sa mise en service (installation d'OpenClaw). Rangés du
   * plus récent au plus ancien, comme l'écran les montre.
   */
  const { models } = await api("/helix/models");
  const qwen = models.find((m) => (m.uid ?? m.id).endsWith(scene.modeleChat));
  await api(
    "/helix/data/agents",
    {
      value: agentsDeLaScene().map((a, i) => {
        const quand = new Date(maintenant - (30 + i * 24) * 3600_000).toISOString();
        return {
          id: a.id,
          name: a.nom,
          description: a.description,
          instructions: a.instructions,
          visibility: a.visibility,
          hidePrompt: false,
          ownerId: utilisateur.id,
          organisationId: utilisateur.organisationId,
          toolsEnabled: true,
          ...(qwen ? { modelUid: qwen.uid } : {}),
          connaissances: [base.id],
          createdAt: quand,
          updatedAt: quand,
        };
      }),
    },
    "PUT",
  );

  // La clé Mistral factice : la passerelle croit parler à api.mistral.ai, le module préalable la renvoie au faux modèle.
  // Seul « Mon usage » en a besoin : sans lui (outils métier, démonstration), un Mistral factice qui ne répond pas n'arrête pas la scène (15/12/2026).
  const sansMistral = !SEULEMENT.includes("usage");
  await api("/helix/fournisseurs", { fournisseur: "mistral", cle: "captures-cle-factice-0000", modeles: scene.modelesMistral, portee: "moi" }).catch((e) => {
    if (!sansMistral) throw e;
    journal(`Mistral factice laissé de côté : ${e instanceof Error ? e.message : e}`);
  });

  // Le jeu d'exemples de l'entraînement.
  const projet = await api("/helix/entrainement/projets", { nom: scene.entrainement.nom });
  await api("/helix/entrainement/exemples", { projet: projet.id, exemples: scene.entrainement.exemples.map(([question, reponse]) => ({ question, reponse })) });
  ids.projet = projet.id;

  // Le projet de Helix Code (quelques fichiers, jamais exécutés).
  for (const [chemin, contenu] of Object.entries(scene.code.fichiers)) {
    const f = join(PROJET, chemin);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, contenu);
  }
  return ids;
}

/** Une question à Mistral (faux serveur), au nom de la personne : la ligne « distant » de « Mon usage ». */
async function questionMistral() {
  const { models } = await api("/helix/models");
  const m = models.find((x) => /mistral-medium-latest$/.test(x.uid ?? x.id));
  if (!m) throw new Error(`modèle Mistral absent : ${models.map((x) => x.uid).join(", ")}`);
  const qwen = models.find((x) => (x.uid ?? x.id).endsWith(scene.modeleChat));
  const demander = async (modele, question) => {
    const r = await fetch(`${G}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${JETON}`, "X-Helix-Session": SEANCE },
      body: JSON.stringify({ model: modele, stream: true, messages: [{ role: "user", content: question }] }),
    });
    await r.text();
  };
  await demander(m.uid, scene.questionMistral);
  // Les quatre Chats plus anciens, posés au modèle de la machine : avec la démonstration, « Mon usage » compte six requêtes, comme ailleurs.
  if (qwen) for (const c of scene.chats) await demander(qwen.uid, c.question);
}

/*
 * Ce que Chrome reçoit de la scène à la place de la réponse de la passerelle.
 *
 * Seulement l'agent toujours actif : il vit dans OpenClaw (le port 18800 de
 * Helix), qu'on ne lance pas pour une capture, et ses comptes rendus datent
 * des jours passés. La vraie réponse de la passerelle est lue d'abord (les
 * modèles, les canaux, les familles d'outils restent les siens) ; la scène y
 * ajoute l'agent, OpenClaw en service, et son activité.
 */
async function intercepter(utilisateur, ids) {
  const cree = new Date(Date.now() - 6 * 86400_000).toISOString();
  await chrome.intercepter(/\/api\/helix\/employes(\?.*)?$/, (url, reelle, methode) => {
    if (methode !== "GET" || !reelle) return undefined;
    const modele = (reelle.modeles ?? []).find((m) => m.nom === scene.modeleChat || m.uid?.endsWith(scene.modeleChat));
    return {
      ...reelle,
      moteur: { ...reelle.moteur, installe: true, version: "2026.9.4", enMarche: true, gere: true, installation: { etape: "termine", message: "" }, plateforme: "darwin" },
      employes: agentsDeLaScene().map((a) => ({
        id: `emp_${a.id}`,
        nom: a.nom,
        poste: a.poste ?? a.instructions,
        description: a.description,
        outils: a.principal ? ["courrier", "bibliotheque", "fichiers"] : ["bibliotheque"],
        missions: (a.missions ?? []).map((m, i) => ({ id: `mis_${i}`, planifiee: true, ...m })),
        enPause: false,
        autonome: Boolean(a.principal),
        liberte: "encadre",
        canaux: [],
        agentId: a.id,
        visibilite: a.visibility,
        groupes: [],
        toutesLesFamilles: true,
        connaissances: [ids.base],
        ownerId: utilisateur.id,
        createdAt: cree,
        updatedAt: cree,
        modele: modele?.uid ?? scene.modeleChat,
        modeleEtat: { nom: scene.modeleChat, disponible: true, origine: "local" },
        proprietaire: utilisateur.fullName,
        estProprietaire: true,
        jetons30Jours: 0,
      })),
    };
  });
  // Ce qui touche à l'agent lui-même ne part jamais vers la passerelle : elle irait le chercher chez OpenClaw.
  await chrome.intercepter(
    /\/api\/helix\/employes\/[^?]+/,
    (url) => {
      const chemin = new URL(url).pathname.replace(/^\/api\/helix\/employes\/[^/]+/, "");
      if (chemin === "/activite") {
        const principal = /\/employes\/emp_agent_scene_0\//.test(url);
        return { executions: principal ? scene.agents.activite.map((x) => ({ statut: "ok", ...x })) : [] };
      }
      if (chemin === "/echanges") return { echanges: [], enCours: null };
      if (chemin.startsWith("/canaux")) return { canaux: [] };
      if (chemin.startsWith("/memoire")) return { copies: [] };
      if (chemin.startsWith("/documents")) return { documents: [] };
      if (chemin.startsWith("/demandes")) return { demandes: [] };
      journal("agent : demande non prévue par la scène", chemin);
      return {};
    },
    { sansPasserelle: true },
  );
  await chrome.activerInterceptions([
    { urlPattern: "*/api/helix/employes", requestStage: "Response" },
    { urlPattern: "*/api/helix/employes?*", requestStage: "Response" },
    { urlPattern: "*/api/helix/employes/*", requestStage: "Request" },
  ]);
}

const pause = (ms) => attendre(ms);

/** Capture PNG de la fenêtre (2560 × 1600), rangée sous son nom. */
const produites = [];
async function prendre(nom) {
  const f = join(SORTIE, `${nom}.png`);
  // La souris hors de tout bouton : sans quoi le dernier élément cliqué garde son survol sur l'image.
  await chrome.envoyer("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1279, y: 799 });
  await pause(250);
  const brute = join(TMP, `${nom}-brute.png`);
  const image = await chrome.capture();
  /*
   * Une page encore blanche donne un PNG de quelques Ko : c'est ce qui a été
   * publié pour « Entraîner un modèle » en français le 29/09/2026 (8 Ko, au
   * lieu de 160). En dessous de 40 Ko, la capture est refusée plutôt que
   * posée dans le README.
   */
  if (image.length < 40_000) throw new Error(`capture ${nom} : page vide ou pas encore affichée (${Math.round(image.length / 1024)} Ko)`);
  writeFileSync(brute, image);
  // En 256 couleurs, comme les images des autres langues (deux fois plus légères, rien de visible perdu sur une interface).
  const palette = await new Promise((ok) => {
    const p = spawn("ffmpeg", ["-v", "error", "-y", "-i", brute, "-vf", "split[a][b];[a]palettegen=max_colors=256:reserve_transparent=0[p];[b][p]paletteuse=dither=none", "-pix_fmt", "pal8", f], { stdio: ["ignore", "ignore", "inherit"] });
    p.on("exit", (code) => ok(code === 0));
    p.on("error", () => ok(false));
  });
  if (!palette) copyFileSync(brute, f);
  produites.push(f);
  journal(`→ ${f} (${Math.round(statSync(f).size / 1024)} Ko)`);
}

/**
 * Une étape de la scène. Un échec : l'étape est rejouée une fois, dans un
 * Chrome relancé. Au second échec, une capture de l'écran, son texte et les
 * requêtes de la page restées sans réponse, pour comprendre.
 */
async function etape(nom, travail) {
  if (!SEULEMENT.includes(nom)) return;
  journal(`étape ${nom}`);
  try {
    await travail();
    return;
  } catch (err) {
    journal(`étape ${nom} : ${err instanceof Error ? err.message : err} ; nouvel essai`);
    await nouveauChrome();
  }
  try {
    await travail();
  } catch (err) {
    const f = join(TMP, `echec-${nom}.png`);
    writeFileSync(f, await chrome.capture().catch(() => Buffer.alloc(0)));
    journal(`échec de l'étape ${nom} (écran : ${f}) :`, (await chrome.eval("document.body.innerText").catch(() => "")).slice(0, 1200));
    // La passerelle, d'ici puis depuis la page : si seule la page reste sans réponse, c'est Chrome qui retient ses requêtes.
    const sante = await fetch(`${G}/health`, { signal: AbortSignal.timeout(5000) }).then((r) => r.status, (e) => String(e));
    const depuisLaPage = await chrome
      .eval(`fetch("/api/health", { signal: AbortSignal.timeout(5000) }).then((r) => r.status, (e) => String(e))`)
      .catch((e) => String(e));
    journal(`la passerelle répond-elle ? d'ici : ${sante} ; depuis la page : ${depuisLaPage}`);
    const requetes = chrome.requetes ?? [];
    const depuis = requetes.findLastIndex((r) => r.navigation);
    journal(
      "requêtes de cette page sans réponse, ou en flux :\n" +
        requetes
          .slice(depuis + 1)
          .filter((r) => !r.statut || /evenements|events|stream|flux=/.test(r.quoi))
          .map((r) => `  ${r.statut || "…"} ${r.quoi}`)
          .join("\n"),
    );
    throw err;
  }
}

/*
 * Filme l'écran pendant `action` : des captures en densité 1 (1280 × 800),
 * aussi vite que Chrome les rend, chacune datée. `marque(nom)` note un
 * instant (l'envoi) pour caler le minutage de l'animation.
 */
async function enregistrer(action, dureeMs) {
  const dossier = join(TMP, "film");
  mkdirSync(dossier, { recursive: true });
  const images = [];
  const marques = {};
  const debut = Date.now();
  let fini = false;
  const film = (async () => {
    while (!fini) {
      const t = Date.now() - debut;
      const f = join(dossier, `${String(images.length).padStart(5, "0")}.png`);
      writeFileSync(f, await chrome.capture({ densite: 1 }));
      images.push({ t, f });
    }
  })();
  try {
    await action((nom) => (marques[nom] = Date.now() - debut));
  } finally {
    fini = true;
    await film;
  }
  journal(`film : ${images.length} images en ${((Date.now() - debut) / 1000).toFixed(1)} s, envoi à ${((marques.envoi ?? 0) / 1000).toFixed(1)} s`);
  return { images, marques, dureeMs };
}

/*
 * L'animation, à cadence fixe (95/12 images par seconde, celle des autres
 * langues) : chaque image montre la dernière capture prise à cet instant, la
 * dernière est tenue jusqu'à la fin. Palette de 256 couleurs, puis moins
 * jusqu'à passer sous 500 Ko.
 */
async function fabriquerGif({ images, dureeMs }, sortie) {
  const cadence = 95 / 12;
  const n = Math.round((dureeMs / 1000) * cadence);
  const seq = join(TMP, "sequence");
  mkdirSync(seq, { recursive: true });
  let j = 0;
  for (let k = 0; k < n; k++) {
    const t = (k / cadence) * 1000;
    while (j + 1 < images.length && images[j + 1].t <= t) j++;
    copyFileSync(images[j].f, join(seq, `${String(k).padStart(5, "0")}.png`));
  }
  for (const couleurs of [256, 192, 128, 96, 64]) {
    await new Promise((ok, ko) => {
      const p = spawn("ffmpeg", [
        "-v", "error", "-y", "-framerate", "95/12", "-i", join(seq, "%05d.png"),
        "-vf", `split[a][b];[a]palettegen=max_colors=${couleurs}:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`,
        "-loop", "0", sortie,
      ], { stdio: ["ignore", "ignore", "inherit"] });
      p.on("exit", (code) => (code === 0 ? ok() : ko(new Error(`ffmpeg : ${code}`))));
      p.on("error", ko);
    });
    const poids = statSync(sortie).size;
    journal(`→ ${sortie} (${n} images, ${couleurs} couleurs, ${Math.round(poids / 1024)} Ko)`);
    if (poids < 500 * 1024) break;
  }
  produites.push(sortie);
  // `--mp4` (15/12/2026) : la même séquence en vidéo H.264, pour une publication (LinkedIn n'accepte pas les GIF animés en vidéo).
  if (process.argv.includes("--mp4")) {
    const mp4 = sortie.replace(/\.gif$/, ".mp4");
    await new Promise((ok, ko) => {
      const p = spawn("ffmpeg", ["-v", "error", "-y", "-framerate", "95/12", "-i", join(seq, "%05d.png"), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-r", "30", "-movflags", "+faststart", mp4], { stdio: ["ignore", "ignore", "inherit"] });
      p.on("exit", (code) => (code === 0 ? ok() : ko(new Error(`ffmpeg : ${code}`))));
      p.on("error", ko);
    });
    journal(`→ ${mp4} (${Math.round(statSync(mp4).size / 1024)} Ko)`);
    produites.push(mp4);
  }
}

/*
 * Un Chrome neuf (profil jetable), connecté au compte de la scène. Au
 * départ, et pour rejouer une étape qui a échoué.
 *
 * Vu le 28/09/2026 : au fil des écrans, les requêtes de la page vers
 * l'interface ne partaient plus (« Entraîner un modèle » et Code restés à
 * « Chargement », la passerelle répondant tout de suite aux mêmes requêtes
 * envoyées d'ici, un autre Chrome aussi). Chrome gardait les pages quittées
 * dans son cache de navigation, avec leurs flux (EventSource) ouverts, et
 * les six connexions qu'il ouvre au plus vers une même adresse finissaient
 * prises. Ce cache est coupé au lancement (cdp.mjs) : deux passages complets
 * sans échec ensuite, là où « Entraîner un modèle » échouait presque à coup sûr.
 */
/*
 * Démonstration de Gaspard (15/12/2026) : un Chrome sans fenêtre ne dessine
 * pas la souris. Un curseur est donc posé par-dessus la page principale (pas
 * dans ses cadres), déplacé par la scène vers ce qu'elle va cliquer ; le clic
 * lui-même est un vrai clic (CDP), au même endroit.
 */
const CURSEUR = `(() => {
  if (window.top !== window) return;
  const poser = () => {
    if (document.getElementById("__curseur")) return document.getElementById("__curseur");
    const c = document.createElement("div");
    c.id = "__curseur";
    c.style.cssText = "position:fixed;left:0;top:0;width:24px;height:24px;z-index:2147483647;pointer-events:none;will-change:transform;transition-property:transform;transition-timing-function:cubic-bezier(.45,.05,.25,1);transition-duration:0ms";
    c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M5 3v16l4.4-4 3 6.6 2.6-1.2-3-6.4H18z" fill="hsl(30 8% 9%)" stroke="hsl(0 0% 100%)" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    let p = { x: -40, y: -40 };
    try { p = JSON.parse(sessionStorage.getItem("__curseur") || "null") || p; } catch {}
    c.style.transform = "translate(" + (p.x - 5) + "px," + (p.y - 3) + "px)";
    document.documentElement.appendChild(c);
    return c;
  };
  window.__curseur = (x, y, ms) => {
    const c = poser();
    c.style.transitionDuration = ms + "ms";
    c.style.transform = "translate(" + (x - 5) + "px," + (y - 3) + "px)";
    try { sessionStorage.setItem("__curseur", JSON.stringify({ x, y })); } catch {}
  };
  window.__clic = () => {
    let p = { x: 0, y: 0 };
    try { p = JSON.parse(sessionStorage.getItem("__curseur") || "null") || p; } catch {}
    const o = document.createElement("div");
    o.style.cssText = "position:fixed;width:34px;height:34px;border-radius:9999px;pointer-events:none;z-index:2147483646;background:hsl(162 70% 38% / .35);left:" + (p.x - 17) + "px;top:" + (p.y - 17) + "px";
    document.documentElement.appendChild(o);
    o.animate([{ transform: "scale(.3)", opacity: 1 }, { transform: "scale(1.4)", opacity: 0 }], { duration: 420, easing: "ease-out" }).onfinish = () => o.remove();
  };
  window.__cacherCurseur = (cache) => { poser().style.visibility = cache ? "hidden" : "visible"; };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", poser); else poser();
})();`;

let curseur = { x: 700, y: 430 };
/** Le curseur glisse jusqu'à `cible` (durée selon la distance), puis la souris y est vraiment (survol). */
async function viser(cible, ms) {
  const duree = ms ?? Math.round(Math.min(1000, Math.max(420, 320 + Math.hypot(cible.x - curseur.x, cible.y - curseur.y) * 0.75)));
  await chrome.eval(`window.__curseur && window.__curseur(${cible.x}, ${cible.y}, ${duree})`);
  await pause(duree + 60);
  await chrome.envoyer("Input.dispatchMouseEvent", { type: "mouseMoved", x: cible.x, y: cible.y });
  curseur = cible;
}
async function cliquerVers(cible, ms) {
  await viser(cible, ms);
  await chrome.eval("window.__clic && window.__clic()");
  await pause(90);
  await chrome.cliquerEn(cible);
}
/** Centre d'un élément d'un cadre (même origine), en coordonnées de la page. */
async function centreDansCadre(cadre, selecteur) {
  const r = await chrome.eval(`(() => {
    const f = document.querySelector(${enJs(cadre)});
    const e = f?.contentDocument?.querySelector(${enJs(selecteur)});
    if (!e) return null;
    const a = f.getBoundingClientRect(), b = e.getBoundingClientRect();
    return { x: Math.round(a.left + b.left + b.width / 2), y: Math.round(a.top + b.top + b.height / 2) };
  })()`);
  if (!r) throw new Error(`Rien dans le cadre ${cadre} : ${selecteur}`);
  return r;
}
const texteDuCadre = (cadre) => `(document.querySelector(${enJs(cadre)})?.contentDocument?.body?.innerText ?? "")`;

/*
 * Filme par le « screencast » de Chrome : une image chaque fois que la page
 * change (jusqu'à 60 par seconde), datée à réception. `film.couper()` arrête
 * l'horloge (changement de page, capture PNG) et `film.reprendre()` la
 * relance : les coupes sont franches, sans page blanche ni chargement.
 */
let filmCourant = null;
async function filmer(action) {
  const dossier = join(TMP, "film-gaspard");
  rmSync(dossier, { recursive: true, force: true });
  mkdirSync(dossier, { recursive: true });
  const images = [];
  const debut = Date.now();
  let coupeDepuis = Date.now();
  let decalage = 0;
  const horloge = () => (coupeDepuis ?? Date.now()) - debut - decalage;
  const jeton = {};
  filmCourant = jeton;
  chrome.sur("Page.screencastFrame", (p) => {
    chrome.envoyer("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
    if (filmCourant !== jeton || coupeDepuis !== null) return;
    const f = join(dossier, `${String(images.length).padStart(5, "0")}.jpg`);
    writeFileSync(f, Buffer.from(p.data, "base64"));
    images.push({ t: horloge(), f });
  });
  const film = {
    async couper() {
      if (coupeDepuis !== null) return;
      coupeDepuis = Date.now();
      await chrome.envoyer("Page.stopScreencast").catch(() => {});
    },
    async reprendre() {
      if (coupeDepuis === null) return;
      const avant = images.length;
      decalage += Date.now() - coupeDepuis;
      coupeDepuis = null;
      await chrome.envoyer("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 });
      // Une image de la page reprise avant toute suite : sinon la dernière d'avant la coupe serait tenue.
      await chrome.eval(`window.__curseur && window.__curseur(${curseur.x}, ${curseur.y}, 0)`).catch(() => {});
      for (let i = 0; i < 40 && images.length === avant; i++) await attendre(50);
    },
  };
  try {
    await action(film);
    await film.couper();
  } finally {
    filmCourant = null;
    await chrome.envoyer("Page.stopScreencast").catch(() => {});
  }
  const dureeMs = horloge();
  journal(`film : ${images.length} images, ${(dureeMs / 1000).toFixed(1)} s`);
  return { images, dureeMs };
}

/** La vidéo, à 30 images par seconde : chaque image du film tenue jusqu'à la suivante (H.264, pour une publication). */
async function fabriquerMp4({ images, dureeMs }, sortie) {
  if (images.length < 10) throw new Error(`film trop court : ${images.length} images`);
  const liste = join(TMP, "film-gaspard.txt");
  const lignes = ["ffconcat version 1.0"];
  images.forEach((im, i) => {
    const fin = i + 1 < images.length ? images[i + 1].t : dureeMs;
    lignes.push(`file '${im.f}'`, `duration ${Math.max(0.001, (fin - im.t) / 1000).toFixed(3)}`);
  });
  lignes.push(`file '${images.at(-1).f}'`);
  writeFileSync(liste, lignes.join("\n") + "\n");
  await new Promise((ok, ko) => {
    const p = spawn("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", liste, "-vf", "fps=30,scale=1280:800:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-r", "30", "-movflags", "+faststart", sortie], { stdio: ["ignore", "ignore", "inherit"] });
    p.on("exit", (code) => (code === 0 ? ok() : ko(new Error(`ffmpeg : ${code}`))));
    p.on("error", ko);
  });
  produites.push(sortie);
  journal(`→ ${sortie} (${(dureeMs / 1000).toFixed(1)} s, ${Math.round(statSync(sortie).size / 1024)} Ko)`);
}

/*
 * Ce que la démonstration de Gaspard trouve en arrivant, créé par l'API de
 * l'instance jetable : les documents du rendez-vous (avec un du manuel), le
 * rendez-vous de demain, ses éléments reliés et une note ; la boîte de
 * réception branchée sur le faux serveur IMAP, pas encore relevée.
 */
async function preparerGaspard() {
  const rdv = gaspard.rendezVous;
  for (const d of rdv.documents) await deposer(d.nom, d.texte);
  const { documents } = await api("/helix/rendez-vous/sources");
  const ids = [...rdv.documents.map((d) => d.nom), rdv.documentDuManuel].map((nom) => {
    const d = documents.find((x) => x.nom === nom);
    if (!d) throw new Error(`document introuvable pour le rendez-vous : ${nom}`);
    return d.id;
  });
  const debut = new Date();
  debut.setDate(debut.getDate() + 1);
  debut.setHours(rdv.heure, 0, 0, 0);
  const fin = new Date(debut.getTime() + 3600_000);
  const { rendezVous } = await api("/helix/rendez-vous", { titre: rdv.titre, debut: debut.toISOString(), fin: fin.toISOString(), lieu: rdv.lieu, participants: rdv.participants, gabarit: "client" });
  await api(`/helix/rendez-vous/${rendezVous.id}`, { liens: ids.map((id) => ({ type: "document", id })), notesAvant: rdv.notes });
  const b = gaspard.boite;
  await api("/helix/boite-reception/brancher", { adresse: b.adresse, serveur: b.serveur, port: 993, chiffrement: "tls", identifiant: b.adresse, motDePasse: imap.motDePasse });
  journal("démonstration de Gaspard : rendez-vous et boîte de réception prêts");
}

let chrome = null;
async function nouveauChrome() {
  if (chrome) await chrome.fermerTout();
  chrome = await lancerChrome({ langue: scene.localeNavigateur });
  await chrome.noterRequetes();
  await chrome.avantChaquePage(`try {
    localStorage.setItem("helix:langue", ${JSON.stringify(LANGUE)});
    localStorage.setItem("helix:apparence", "clair");
    if (!localStorage.getItem("helix:instance")) localStorage.setItem("helix:instance", ${JSON.stringify(JSON.stringify({ url: G, remote: false, token: JETON }))});
  } catch {}`);
  if (gaspard) await chrome.avantChaquePage(CURSEUR);
  await chrome.aller(`${V}/?token=${JETON}`);
  await connecter();
  await chrome.attendreTexte(scene.chats[0].question.slice(0, 6));
  // Rouvert une fois les données relues : les suggestions de l'accueil tiennent alors compte des agents.
  await pause(1500);
  await chrome.aller(`${V}/`);
  await chrome.attendreTexte(scene.chats[0].question.slice(0, 6));
  await pause(1500);
}

try {
  mkdirSync(SORTIE, { recursive: true });
  const compte = await api("/helix/auth/create", { fullName: scene.personne.nom, email: scene.personne.email, password: scene.personne.motDePasse });
  SEANCE = compte.session?.token ?? "";
  const ids = await preparer(compte.account);
  if (SEULEMENT.includes("usage")) await questionMistral();
  if (gaspard) await preparerGaspard();
  journal("données de la scène prêtes");
  await nouveauChrome();

  // Le modèle de la machine plutôt que « Auto », comme sur les captures d'origine.
  await chrome.cliquer(T("Auto"), { selecteur: "button" });
  await pause(600);
  await chrome.cliquer(scene.modeleChat, { selecteur: "button, [role=option], li", contient: true });
  await pause(600);

  /*
   * L'animation : la base choisie et le devis joint, la question tapée, la
   * réponse qui arrive avec ses sources. Même minutage que les autres
   * langues (18,6 s, 7,9 images par seconde).
   */
  /** La base choisie dans la zone de saisie et le devis joint, prêts à envoyer. */
  const preparerQuestion = async () => {
    await chrome.cliquer(T("Connaissances"), { selecteur: "button" });
    await pause(600);
    await chrome.cliquer(scene.base.nom, { selecteur: "button, label, li, [role=menuitemcheckbox], [role=option]", contient: true });
    await pause(400);
    await chrome.touche("Escape");
    const pj = join(TMP, scene.demo.pieceJointe.nom);
    writeFileSync(pj, scene.demo.pieceJointe.texte);
    await chrome.fichiers("input[type=file]", [pj]);
    await pause(1200);
    await chrome.cliquerSelecteur("textarea");
  };
  const attendreReponse = async () => {
    await chrome.attendreTexte(T("Sources"), 30_000);
    // La fin de la réponse : le bouton d'arrêt redevient « Envoyer ».
    await chrome.attendreQue(`!document.querySelector('[aria-label=${JSON.stringify(T("Arrêter la génération"))}]')`, { delai: 30_000, quoi: "fin de la réponse" });
  };
  const poserQuestion = async () => {
    await preparerQuestion();
    await chrome.taper(scene.demo.question);
    await chrome.touche("Enter");
    await attendreReponse();
    await pause(800);
  };
  /** Le Chat de la démonstration à l'écran : déjà ouvert, rouvert depuis la barre latérale, ou posé (sans l'animation). */
  const ouvrirChatDemo = async () => {
    const sources = `document.body.innerText.includes(${JSON.stringify(T("Sources"))})`;
    if (await chrome.eval(sources).catch(() => false)) return;
    await chrome.aller(`${V}/`);
    await chrome.attendreTexte(T("Sur quoi voulez-vous travailler ?"));
    await pause(1000);
    const debut = scene.demo.question.slice(0, 8);
    if (await chrome.eval(`[...document.querySelectorAll("aside li button, nav li button, li button")].some((b) => (b.getAttribute("title") ?? "").startsWith(${enJs(debut)}))`)) {
      await chrome.cliquerSelecteur(`li button[title^=${JSON.stringify(debut)}]`);
      await chrome.attendreQue(sources, { quoi: "le Chat de la démonstration" });
      await pause(800);
    } else {
      await poserQuestion();
    }
  };

  await etape("demo", async () => {
    if (!(await chrome.eval(`document.body.innerText.includes(${JSON.stringify(T("Sur quoi voulez-vous travailler ?"))})`).catch(() => false))) await chrome.aller(`${V}/`);
    await chrome.attendreTexte(T("Sur quoi voulez-vous travailler ?"));
    await preparerQuestion();
    const images = await enregistrer(async (marque) => {
      await pause(700);
      await chrome.taper(scene.demo.question, Math.round(4300 / [...scene.demo.question].length));
      await pause(450);
      await chrome.touche("Enter");
      marque("envoi");
      await attendreReponse();
      await pause(1200);
    }, 18_610);
    await fabriquerGif(images, join(SORTIE, "demo.gif"));
  });

  // Le Chat de la démonstration, fini (sans l'animation, il est posé de la même façon, sans filmer).
  await etape("chat", async () => {
    await ouvrirChatDemo();
    await chrome.eval(`document.querySelectorAll(".overflow-y-auto").forEach((e) => (e.scrollTop = 0))`);
    await pause(800);
    await prendre("chat");
  });

  // « Comparer intelligence et prix », ouvert depuis le choix du modèle, par-dessus le Chat.
  await etape("compare", async () => {
    await ouvrirChatDemo();
    await chrome.cliquer(scene.modeleChat, { selecteur: "button", contient: true });
    await pause(700);
    await chrome.cliquer(T("Comparer intelligence et prix"), { selecteur: "button" });
    await chrome.attendreTexte(T("Comparer les modèles"));
    await pause(2500);
    await prendre("compare");
    await chrome.touche("Escape");
    await pause(500);
  });

  // L'accueil, après un « Nouveau Chat ».
  await etape("home", async () => {
    // Depuis l'application, comme une personne ; après un nouvel essai (page vide), en rouvrant l'accueil.
    if (await chrome.eval(`location.protocol.startsWith("http")`)) await chrome.cliquer(T("Nouveau Chat"), { selecteur: "button, a" });
    else await chrome.aller(`${V}/`);
    await chrome.attendreTexte(T("Sur quoi voulez-vous travailler ?"));
    await pause(1500);
    await prendre("home");
  });

  // « Fichiers », vue des bases de connaissances, la base ouverte.
  await etape("knowledge", async () => {
    await chrome.aller(`${V}/bibliotheque?vue=connaissances`);
    await chrome.attendreTexte(scene.base.nom);
    await pause(800);
    await chrome.cliquer(scene.base.nom, { selecteur: "li button", contient: true });
    await chrome.attendreTexte(scene.base.documents.at(-1).nom);
    await pause(1200);
    await prendre("knowledge");
  });

  // « Entraîner un modèle » : le jeu d'exemples de la scène.
  await etape("training", async () => {
    await chrome.aller(`${V}/parametres/entrainement`);
    await chrome.attendreTexte(scene.entrainement.nom);
    await pause(600);
    await chrome.cliquer(scene.entrainement.nom, { selecteur: "button, a, p, span, div", contient: true });
    await chrome.attendreQue(`[...document.querySelectorAll("textarea, input")].some((e) => e.value === ${enJs(scene.entrainement.exemples[0][0])})`, { quoi: "les exemples" });
    await pause(1000);
    // Même cadrage que les autres langues : « Tous les modèles » en haut, le titre de la page au-dessus, hors champ.
    await chrome.eval(`(() => {
      const retour = [...document.querySelectorAll("button, a")].find((e) => e.textContent.trim() === ${JSON.stringify(T("Tous les modèles"))});
      const boite = retour?.closest(".overflow-y-auto");
      if (retour && boite) boite.scrollTop += retour.getBoundingClientRect().top - 62;
    })()`);
    await pause(600);
    await prendre("training");
  });

  // « Mon usage » : les compteurs en haut de l'écran, comme sur les autres langues.
  await etape("usage", async () => {
    await chrome.aller(`${V}/parametres/usage`);
    await chrome.attendreTexte(T("Par modèle"));
    await pause(1500);
    await chrome.eval(`(() => {
      const titre = [...document.querySelectorAll("p, span, div")].find((e) => e.childElementCount === 0 && e.textContent.trim() === ${JSON.stringify(T("Requêtes"))});
      const boite = titre?.closest(".overflow-y-auto");
      if (titre && boite) boite.scrollTop += titre.getBoundingClientRect().top - 114;
    })()`);
    await pause(800);
    await prendre("usage");
  });

  /*
   * Les outils métier (15/12/2026), hors de la série du README : seulement à la
   * demande (`--seulement outils,outil-medecin`), pour une publication.
   */
  await etape("outils", async () => {
    await chrome.aller(`${V}/services/outils-metier`);
    await chrome.attendreTexte(T("Des outils prêts pour votre métier."));
    await pause(1500);
    await prendre("outils");
  });
  await etape("outil-medecin", async () => {
    await chrome.aller(`${V}/services/outils-metier`);
    await chrome.attendreTexte(T("Des outils prêts pour votre métier."));
    await pause(1200);
    await chrome.eval(`(() => {
      const b = [...document.querySelectorAll("button, [role=button], a, article")].find((e) => /confr[eè]re/i.test(e.textContent || "") && e.textContent.length < 400);
      b?.click();
    })()`);
    await chrome.attendreTexte(T("Ce qui sera installé"));
    await pause(1200);
    await prendre("outil-medecin");
  });

  /*
   * La démonstration de Gaspard (15/12/2026), pour une publication : une vidéo
   * MP4 de 1280 × 800 et trois PNG (gaspard, rendez-vous, boite-reception).
   * Tout ce qui est filmé est l'écran de l'interface, servi par l'instance
   * jetable, sauf le bureau reconstitué autour de la pastille (`pageBureau`).
   */
  /*
   * Gaspard devant Helix (15/12/2026, demande de Medhi) : deux PNG, la
   * fenêtre principale avec la pastille en bas à droite, puis la même avec la
   * fenêtre compacte ouverte au-dessus et une réponse.
   */
  await etape("gaspard-helix", async () => {
    const nom = "Gaspard";
    await chrome.aller(`${V}/__bureau-gaspard?fond=helix`);
    await chrome.attendreQue(`${texteDuCadre("#principale")}.includes(${enJs(T("Sur quoi voulez-vous travailler ?"))}) && ${texteDuCadre("#compacte")}.includes(${enJs(`Bonjour, je suis ${nom}.`)}) && document.querySelector("#pastille")?.contentDocument?.querySelector("#portrait img")?.complete`, { quoi: "Helix, la pastille et la vue compacte" });
    await chrome.eval("window.__cacherCurseur && window.__cacherCurseur(true)");
    await pause(1500);
    await prendre("gaspard-helix-pastille");
    await chrome.eval(`(() => {
      document.querySelector("#compacte").classList.add("ouverte");
      document.querySelector("#pastille").contentDocument.querySelector("#portrait").classList.add("ouverte");
    })()`);
    await pause(500);
    await cliquerVers(await centreDansCadre("#compacte", "textarea"));
    await chrome.taper(gaspard.gaspard.demande, 5);
    await chrome.touche("Enter");
    await chrome.attendreQue(`${texteDuCadre("#compacte")}.includes(${enJs(gaspard.gaspard.fin)})`, { delai: 30_000, quoi: "la réponse de Gaspard" });
    // Toute la conversation remonte en haut : la demande se lit en entier au-dessus de la réponse.
    // Après la fin du flux (la vue suit encore le bas un instant), comme dans la démonstration filmée.
    await pause(2000);
    await chrome.eval(`document.querySelector("#compacte").contentDocument.querySelector(".overflow-y-auto")?.scrollTo({ top: 0, behavior: "smooth" })`);
    await chrome.eval("window.__cacherCurseur && window.__cacherCurseur(true)");
    await pause(1600);
    await prendre("gaspard-helix");
  });

  await etape("demo-gaspard", async () => {
    /** PNG pris film coupé, sans le curseur. */
    const photo = async (film, nom) => {
      await film.couper();
      await chrome.eval("window.__cacherCurseur && window.__cacherCurseur(true)");
      await prendre(nom);
      await chrome.eval("window.__cacherCurseur && window.__cacherCurseur(false)");
      await chrome.envoyer("Input.dispatchMouseEvent", { type: "mouseMoved", x: curseur.x, y: curseur.y });
      await pause(200);
      await film.reprendre();
    };
    /** Défilement doux du conteneur de la page jusqu'à ce que l'élément au texte donné arrive à `haut` pixels. */
    const defilerVers = async (texte, haut, ms = 900, { debut = false, selecteur = "h1, h2, h3, p, span, button" } = {}) => {
      await chrome.eval(`(() => {
        const e = [...document.querySelectorAll(${enJs(selecteur)})].find((x) => ${debut} ? x.textContent.trim().startsWith(${enJs(texte)}) : x.textContent.trim() === ${enJs(texte)});
        let boite = e?.parentElement;
        while (boite && !(boite.scrollHeight > boite.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(boite).overflowY))) boite = boite.parentElement;
        if (!e || !boite) return;
        const depart = boite.scrollTop, delta = e.getBoundingClientRect().top - ${haut}, t0 = performance.now();
        const pas = (t) => { const k = Math.min(1, (t - t0) / ${ms}); boite.scrollTop = depart + delta * (k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2); if (k < 1) requestAnimationFrame(pas); };
        requestAnimationFrame(pas);
      })()`);
      await pause(ms + 100);
    };
    const ouvrir = async (film, chemin, texte) => {
      await film.couper();
      await chrome.aller(`${V}${chemin}`);
      await chrome.attendreTexte(texte);
      await pause(1200);
    };

    const nom = "Gaspard";
    await chrome.aller(`${V}/__bureau-gaspard`);
    await chrome.attendreQue(`${texteDuCadre("#compacte")}.includes(${enJs(`Bonjour, je suis ${nom}.`)}) && document.querySelector("#pastille")?.contentDocument?.querySelector("#portrait img")?.complete`, { quoi: "le bureau, la pastille et la vue compacte" });
    curseur = { x: 700, y: 430 };
    await chrome.eval(`window.__curseur(${curseur.x}, ${curseur.y}, 0)`);
    await pause(1500);

    const film = await filmer(async (film) => {
      /* 1. Gaspard, sur le bureau. */
      await film.reprendre();
      await pause(900);
      await cliquerVers(await centreDansCadre("#pastille", "#portrait"));
      await chrome.eval(`(() => {
        document.querySelector("#compacte").classList.add("ouverte");
        document.querySelector("#pastille").contentDocument.querySelector("#portrait").classList.add("ouverte");
      })()`);
      await pause(700);
      await cliquerVers(await centreDansCadre("#compacte", "textarea"));
      await pause(250);
      await chrome.taper(gaspard.gaspard.demande, 28);
      await pause(450);
      await chrome.touche("Enter");
      await chrome.attendreQue(`${texteDuCadre("#compacte")}.includes(${enJs(gaspard.gaspard.fin)})`, { delai: 30_000, quoi: "la réponse de Gaspard" });
      await viser({ x: 760, y: 560 });
      // La conversation remonte doucement : la demande, coupée en haut par la réponse, se lit de nouveau en entier.
      await chrome.eval(`document.querySelector("#compacte").contentDocument.querySelector(".overflow-y-auto")?.scrollTo({ top: 0, behavior: "smooth" })`);
      await pause(1300);
      await photo(film, "gaspard");

      /* 2. Les outils métier : le catalogue, une profession, un outil installé, puis appelé par « / » dans le Chat. */
      await ouvrir(film, "/services/outils-metier", T("Des outils prêts pour votre métier."));
      curseur = { x: 900, y: 330 };
      await film.reprendre();
      await pause(700);
      await defilerVers(T("Toutes les professions"), 150, 800);
      await pause(300);
      await cliquerVers(await chrome.centre(T("Médecins et cabinets médicaux"), { selecteur: "button" }).then(async () =>
        chrome.eval(`(() => { const b = [...document.querySelectorAll("button")].filter((x) => x.textContent.trim() === ${enJs(T("Médecins et cabinets médicaux"))}).at(-1).getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })()`)));
      await pause(700);
      await defilerVers(T("Médecins et cabinets médicaux"), 90, 900, { selecteur: "h2" });
      await pause(700);
      await cliquerVers(await chrome.centre(T("Courrier à un confrère"), { selecteur: "button, [role=button], article, h2, h3, p, span", contient: false }));
      await chrome.attendreTexte(T("Ce qui sera installé"));
      await pause(1300);
      await defilerVers(T("Installer"), 640, 1000);
      await cliquerVers(await chrome.centre(T("Installer"), { selecteur: "button" }));
      await chrome.attendreQue(`document.body.innerText.includes(${enJs(T("Réinstaller"))})`, { delai: 30_000, quoi: "l'outil installé" });
      // Le compte rendu de l'installation s'affiche sous la ligne de flottaison de la fenêtre : elle descend jusqu'à lui.
      await defilerVers(T("Réinstaller"), 690, 500);
      await pause(800);
      await ouvrir(film, "/", T("Sur quoi voulez-vous travailler ?"));
      curseur = { x: 900, y: 520 };
      await film.reprendre();
      await pause(500);
      await cliquerVers(await chrome.centre(T("Sur quoi voulez-vous travailler ?"), { selecteur: "h1, h2, p" }).then((c) => ({ x: c.x, y: c.y + 110 })).catch(async () => chrome.eval(`(() => { const b = document.querySelector("textarea").getBoundingClientRect(); return { x: Math.round(b.left + 120), y: Math.round(b.top + b.height / 2) }; })()`)));
      await chrome.cliquerSelecteur("textarea");
      await pause(300);
      await chrome.taper("/");
      await chrome.attendreTexte(T("Courrier d'adressage"));
      await pause(1100);
      await cliquerVers(await chrome.centre(T("Courrier d'adressage"), { selecteur: "button, [role=option], li", contient: true }));
      await pause(1400);

      /* 3. Le rendez-vous de demain, et sa fiche de préparation. */
      await ouvrir(film, "/reunions", T("Enregistrements"));
      curseur = { x: 760, y: 300 };
      await film.reprendre();
      await pause(500);
      await cliquerVers(await chrome.centre(T("Rendez-vous"), { selecteur: "button, [role=tab]" }));
      await chrome.attendreTexte(gaspard.rendezVous.titre);
      await pause(500);
      await cliquerVers(await chrome.centre(gaspard.rendezVous.titre, { selecteur: "button", contient: true }));
      await chrome.attendreTexte(T("Relier des éléments"));
      await pause(700);
      // Le bouton est sous la ligne de flottaison : la page descend jusqu'à lui (« Préparer la fiche », ou « Préparer de nouveau » après un premier essai).
      await defilerVers(T("Préparer"), 560, 700, { debut: true });
      await cliquerVers(await chrome.centre(T("Préparer"), { selecteur: "button", contient: true }));
      await chrome.attendreTexte(gaspard.rendezVous.fiche.points[0], 30_000);
      await pause(300);
      await defilerVers(T("Historique"), 120, 900);
      await viser({ x: 1150, y: 420 });
      await pause(1400);
      await photo(film, "rendez-vous");

      /* 4. La boîte de réception, relevée et triée. */
      await ouvrir(film, "/services/boite-reception", T("Relever maintenant"));
      curseur = { x: 900, y: 420 };
      await film.reprendre();
      await pause(500);
      await cliquerVers(await chrome.centre(T("Relever maintenant"), { selecteur: "button", contient: true }));
      await chrome.attendreTexte(gaspard.boite.courriels.at(-1).tri.resume, 30_000);
      await chrome.attendreQue(`!document.body.innerText.includes(${enJs(T("Relève en cours…"))})`, { quoi: "fin de la relève" });
      await viser({ x: 1180, y: 520 });
      await pause(1000);
      await photo(film, "boite-reception");
      await pause(300);
    });
    await fabriquerMp4(film, join(SORTIE, "demo-gaspard.mp4"));
  });

  /*
   * Les agents : l'agent toujours actif (reçu de la scène, voir `intercepter`),
   * son activité. Le seul écran intercepté.
   */
  await etape("agents", async () => {
    await intercepter(compte.account, ids);
    await chrome.aller(`${V}/agents`);
    await chrome.attendreTexte(scene.agents.employe.nom);
    if (EXPLORER) writeFileSync(join(TMP, "agents-liste.png"), await chrome.capture());
    // La carte ne s'ouvre qu'une fois la fiche d'OpenClaw arrivée (bouton actif, « Ouvrir … »).
    const carte = `button[aria-label=${JSON.stringify(T("Ouvrir {0}").replace("{0}", scene.agents.employe.nom))}]:not([disabled])`;
    await chrome.attendreQue(`document.querySelector(${JSON.stringify(carte)})`, { quoi: "la carte de l'agent" });
    await pause(800);
    await chrome.cliquerSelecteur(carte);
    await chrome.attendreTexte(T("Activité"));
    await chrome.cliquer(T("Activité"), { selecteur: "button, [role=tab]" });
    await chrome.attendreTexte(scene.agents.activite[0].mission);
    await pause(1200);
    await prendre("agents");
  });
  // Helix Code, pendant que la commande de tests tourne (faux OpenCode).
  await etape("code", async () => {
    await chrome.aller(`${V}/code`);
    await chrome.attendreQue("document.querySelector('textarea')", { quoi: "zone de saisie de Code" });
    await pause(1500);
    await chrome.cliquerSelecteur("textarea");
    await chrome.taper(scene.code.demande);
    await pause(300);
    await chrome.touche("Enter");
    await chrome.attendreTexte("npm test -- deliverySlot", 40_000);
    // La commande tourne depuis 6 à 7 secondes, comme sur les captures des autres langues.
    await chrome.attendreQue(`Number((/deliverySlot\\s*(\\d+)/.exec(document.body.innerText) ?? [])[1] ?? 0) >= 6`, { quoi: "six secondes de commande" });
    await pause(400);
    await prendre("code");
  });

  journal(`${produites.length} fichier(s) :\n${produites.map((f) => `  ${f}  ${Math.round(statSync(f).size / 1024)} Ko`).join("\n")}`);

} catch (err) {
  console.log(err instanceof Error ? err.stack : err);
  console.log(journalPasserelle.slice(-3000));
  process.exitCode = 1;
} finally {
  if (chrome) await chrome.fermerTout();
  await vite.close();
  faux.serveur.close();
  imap?.serveur.close();
  await arreterTout();
  if (existsSync(SORTIES)) journal("adresses refusées à la passerelle :\n" + readFileSync(SORTIES, "utf8"));
  if (!EXPLORER && !process.exitCode) rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
