/**
 * Assistant de bureau « Gaspard » (15/12/2026) : ce qui se vérifie sans
 * écran, sans micro et sans Electron.
 *  - placement de la fenêtre compacte près de la pastille, aux bords et aux
 *    coins de l'écran, sur un second écran, sur un écran trop petit ;
 *  - position de la pastille par défaut et position retenue invalide ;
 *  - nom : vide → Gaspard, 32 caractères, caractères invisibles retirés, même
 *    règle côté interface et côté processus principal ;
 *  - filtre de l'appel vocal (« Salut/Hello/Hey + nom »), nom renommé, accents,
 *    langues sans espace ;
 *  - détection de voix et son en WAV ;
 *  - mode compact servi par l'interface, préchargement de la pastille minimal.
 * Lancé par `npm run securite` (section 55).
 */
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (...p) => readFileSync(join(RACINE, ...p), "utf8");
const exiger = createRequire(import.meta.url);
const placement = exiger(join(RACINE, "electron", "assistant", "placement.cjs"));

const code = (await transform(lire("src", "lib", "appelVocal.ts"), { loader: "ts", format: "cjs" })).code;
const m = { exports: {} };
vm.runInNewContext(code, { module: m, exports: m.exports, DataView, Uint8Array, Float32Array, Math, Array });
const { nomAssistant, extraireDemande, lireEntendu, SUITE_MS, DetecteurVoix, niveau, encoderWav, reechantillonner, NOM_ASSISTANT_DEFAUT } = m.exports;

let n = 0;
const ok = (nom, f) => {
  f();
  n++;
  console.log("ok  " + nom);
};

/* ------------------------------- placement -------------------------------- */

const ECRAN = { x: 0, y: 25, width: 1440, height: 875 }; // un Mac : barre des menus en haut, Dock en bas
const P = placement.PASTILLE;
const dedans = (r, z) => r.x >= z.x && r.y >= z.y && r.x + r.width <= z.x + z.width && r.y + r.height <= z.y + z.height;
const chevauche = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

ok("pastille par défaut : en bas à droite, entière à l'écran", () => {
  const p = placement.positionParDefaut(ECRAN);
  assert.equal(p.x, ECRAN.x + ECRAN.width - P.width - 24);
  assert.equal(p.y, ECRAN.y + ECRAN.height - P.height - 24);
  assert.ok(dedans({ ...p, ...P }, ECRAN));
});

ok("fenêtre compacte : au-dessus de la pastille à sa position par défaut, en bas à droite", () => {
  const pastille = { ...placement.positionParDefaut(ECRAN), ...P };
  const f = placement.placerFenetre(pastille, ECRAN);
  assert.equal(f.cote, "dessus");
  assert.ok(dedans(f, ECRAN) && !chevauche(f, pastille));
});

ok("position retenue : gardée si la pastille tient sur un écran branché, oubliée sinon", () => {
  const second = { x: 1440, y: 0, width: 1920, height: 1080 };
  assert.equal(placement.positionValide({ x: 2000, y: 500 }, [ECRAN, second]), true);
  assert.equal(placement.positionValide({ x: 2000, y: 500 }, [ECRAN]), false, "écran débranché depuis");
  assert.equal(placement.positionValide({ x: 1420, y: 100 }, [ECRAN]), false, "à moitié hors de l'écran");
  assert.equal(placement.positionValide({ x: 10, y: 0 }, [ECRAN]), false, "sous la barre des menus");
  assert.equal(placement.positionValide(null, [ECRAN]), false);
  assert.equal(placement.positionValide({ x: Number.NaN, y: 3 }, [ECRAN]), false);
});

ok("fenêtre compacte : au-dessus de la pastille quand la place y est, alignée à droite, sans la couvrir", () => {
  const pastille = { x: 1300, y: 700, ...P };
  const f = placement.placerFenetre(pastille, ECRAN);
  assert.equal(f.cote, "dessus");
  assert.equal(f.y + f.height + placement.ECART, pastille.y);
  assert.equal(f.x + f.width, pastille.x + pastille.width);
  assert.ok(dedans(f, ECRAN) && !chevauche(f, pastille));
});

ok("fenêtre compacte : en dessous quand la pastille est en haut de l'écran", () => {
  const pastille = { x: ECRAN.x + ECRAN.width - P.width - 16, y: ECRAN.y + 20, ...P };
  const f = placement.placerFenetre(pastille, ECRAN);
  assert.equal(f.cote, "dessous");
  assert.equal(f.y, pastille.y + pastille.height + placement.ECART);
  assert.ok(dedans(f, ECRAN) && !chevauche(f, pastille));
});

ok("fenêtre compacte : à gauche quand ni le dessus ni le dessous n'ont la place", () => {
  const bas = { x: 0, y: 0, width: 1366, height: 728 };
  const pastille = { x: 1290, y: 330, ...P };
  const f = placement.placerFenetre(pastille, bas);
  assert.equal(f.cote, "gauche");
  assert.equal(f.x + f.width + placement.ECART, pastille.x);
  assert.ok(dedans(f, bas) && !chevauche(f, pastille));
});

ok("fenêtre compacte : à droite quand la pastille est collée au bord gauche et que rien d'autre ne tient", () => {
  const bas = { x: 0, y: 0, width: 1366, height: 728 };
  const pastille = { x: 0, y: 330, ...P };
  const f = placement.placerFenetre(pastille, bas);
  assert.equal(f.cote, "droite");
  assert.ok(dedans(f, bas) && !chevauche(f, pastille));
});

ok("fenêtre compacte : jamais hors de l'écran, aux quatre coins et sur un second écran à coordonnées négatives", () => {
  const ecrans = [ECRAN, { x: -1920, y: -200, width: 1920, height: 1080 }, { x: 0, y: 0, width: 800, height: 600 }];
  for (const z of ecrans) {
    const coins = [
      { x: z.x, y: z.y },
      { x: z.x + z.width - P.width, y: z.y },
      { x: z.x, y: z.y + z.height - P.height },
      { x: z.x + z.width - P.width, y: z.y + z.height - P.height },
      { x: z.x + Math.round(z.width / 2), y: z.y + Math.round(z.height / 2) },
    ];
    for (const c of coins) {
      const f = placement.placerFenetre({ ...c, ...P }, z);
      assert.ok(dedans(f, z), `${JSON.stringify(c)} sur ${JSON.stringify(z)} : ${JSON.stringify(f)}`);
      assert.ok(Number.isInteger(f.x) && Number.isInteger(f.y));
    }
  }
});

ok("fenêtre compacte : réduite à l'écran quand il est plus petit qu'elle", () => {
  const minuscule = { x: 0, y: 0, width: 360, height: 480 };
  const f = placement.placerFenetre({ x: 290, y: 200, ...P }, minuscule);
  assert.equal(f.width, 360);
  assert.equal(f.height, 480);
  assert.equal(f.cote, "dedans");
  assert.ok(dedans(f, minuscule));
});

/* ---------------------------------- nom ----------------------------------- */

ok("nom : vide ou blanc → Gaspard, des deux côtés", () => {
  for (const vide of [undefined, null, "", "   ", "\u200f\u202e", "\n\t"]) {
    assert.equal(nomAssistant(vide), "Gaspard");
    assert.equal(placement.nomPropre(vide), "Gaspard");
  }
  assert.equal(NOM_ASSISTANT_DEFAUT, placement.NOM_PAR_DEFAUT);
});

ok("nom : 32 caractères au plus, espaces resserrés, caractères invisibles et de direction retirés, même résultat des deux côtés", () => {
  const essais = ["  Léa  ", "Marie   Claire", "x".repeat(40), "Éloïse\u202e", "a\u0000b", "ガスパール", "😀".repeat(40), "Jean-Luc"];
  for (const e of essais) assert.equal(nomAssistant(e), placement.nomPropre(e), e);
  assert.equal(nomAssistant("  Léa  "), "Léa");
  assert.equal(nomAssistant("Marie   Claire"), "Marie Claire");
  assert.equal(Array.from(nomAssistant("x".repeat(40))).length, 32);
  assert.equal(Array.from(nomAssistant("😀".repeat(40))).length, 32, "compté en caractères, pas en unités UTF-16");
  assert.equal(nomAssistant("Éloïse\u202e"), "Éloïse");
});

/* ------------------------------ appel vocal ------------------------------- */

ok("appel : « Salut/Hello/Hey + Gaspard » puis la demande, ponctuation de Whisper comprise", () => {
  assert.equal(extraireDemande("Salut Gaspard, quelle heure est-il ?", ""), "quelle heure est-il ?");
  assert.equal(extraireDemande("Hello Gaspard. What's the weather like?", undefined), "What's the weather like?");
  assert.equal(extraireDemande("Hey, Gaspard ! Résume mon dernier mail.", "Gaspard"), "Résume mon dernier mail.");
  assert.equal(extraireDemande("  salut gaspard ouvre le rapport", null), "ouvre le rapport");
  assert.equal(extraireDemande("Hé Gaspard: rappelle-moi la réunion", ""), "rappelle-moi la réunion");
});

ok("appel seul : la fenêtre s'ouvre, aucune demande ne part", () => {
  assert.equal(extraireDemande("Salut Gaspard.", ""), "");
  assert.equal(extraireDemande("Hey Gaspard !", ""), "");
});

ok("une phrase qui ne commence pas par l'appel est ignorée", () => {
  assert.equal(extraireDemande("Quelle heure est-il, Gaspard ?", ""), null);
  assert.equal(extraireDemande("Je disais salut Gaspard tout à l'heure", ""), null);
  assert.equal(extraireDemande("Salut tout le monde, on commence ?", ""), null);
  assert.equal(extraireDemande("Bonjour à tous", ""), null);
  assert.equal(extraireDemande("Gaspard, quelle heure ?", ""), null, "le nom seul ne suffit pas");
  assert.equal(extraireDemande("", ""), null);
  assert.equal(extraireDemande("Salut", ""), null);
});

ok("Whisper écrit le nom à une ou deux lettres près : admis pour un nom long, refusé pour un autre nom", () => {
  assert.equal(extraireDemande("Salut Gaspar, ouvre mes notes", ""), "ouvre mes notes");
  assert.equal(extraireDemande("Hey Gaspart quelle heure", ""), "quelle heure");
  assert.equal(extraireDemande("Salut Jasper, ouvre mes notes", ""), null);
  assert.equal(extraireDemande("Salut Gaston, ça va ?", ""), null);
});

ok("nom renommé : l'appel suit le nouveau nom, accents et majuscules indifférents, l'ancien ne répond plus", () => {
  assert.equal(extraireDemande("Salut Léa, lis-moi l'agenda", "Léa"), "lis-moi l'agenda");
  assert.equal(extraireDemande("salut lea lis-moi l'agenda", "Léa"), "lis-moi l'agenda");
  assert.equal(extraireDemande("Hey Éloïse, un résumé", "Eloise"), "un résumé");
  assert.equal(extraireDemande("Hello eloise un résumé", "Éloïse"), "un résumé");
  assert.equal(extraireDemande("Salut Gaspard, l'heure ?", "Léa"), null);
  // Nom court : pas de tolérance, une lettre change le nom.
  assert.equal(extraireDemande("Salut Léon, l'heure ?", "Léo"), null);
  assert.equal(extraireDemande("Salut Léo, l'heure ?", "Léo"), "l'heure ?");
});

ok("nom en plusieurs mots, coupé ou recollé par la transcription", () => {
  assert.equal(extraireDemande("Salut Marie Claire, la météo", "Marie-Claire"), "la météo");
  assert.equal(extraireDemande("Salut Marie-Claire, la météo", "Marie Claire"), "la météo");
  assert.equal(extraireDemande("Hey Jean Luc ouvre le devis", "Jean-Luc"), "ouvre le devis");
});

ok("langues de l'interface : la salutation proposée à l'écran est reconnue, y compris collée au nom (chinois, japonais)", () => {
  assert.equal(extraireDemande("Hola Gaspard, ¿qué hora es?", ""), "¿qué hora es?");
  assert.equal(extraireDemande("Hallo Gaspard, wie spät ist es?", ""), "wie spät ist es?");
  assert.equal(extraireDemande("Привет, Gaspard, который час?", ""), "который час?");
  assert.equal(extraireDemande("你好Gaspard，现在几点？", ""), "现在几点？");
  assert.equal(extraireDemande("こんにちはGaspard、今何時？", ""), "今何時？");
  assert.equal(extraireDemande("مرحبا Gaspard، كم الساعة؟", ""), "كم الساعة؟");
  assert.equal(extraireDemande("नमस्ते Gaspard, कितने बजे हैं?", ""), "कितने बजे हैं?");
});

/* --------------------------- détection de voix ---------------------------- */

const jouer = (det, niveaux, pas = 85) => {
  const evenements = [];
  niveaux.forEach((v, i) => {
    const e = det.observer(v, i * pas);
    if (e) evenements.push([e, i * pas]);
  });
  return evenements;
};

ok("détection de voix : le silence et un clic bref ne déclenchent rien", () => {
  const d = new DetecteurVoix();
  assert.deepEqual(jouer(d, Array(200).fill(0.003)), []);
  assert.deepEqual(jouer(new DetecteurVoix(), [0.003, 0.003, 0.2, 0.003, 0.003, 0.003]), []);
});

ok("détection de voix : une phrase ouvre un passage, 1,1 s de silence le ferme", () => {
  const d = new DetecteurVoix();
  const ev = jouer(d, [...Array(20).fill(0.004), ...Array(12).fill(0.08), ...Array(20).fill(0.004)]);
  assert.deepEqual(ev.map((e) => e[0]), ["debut", "fin"]);
});

ok("détection de voix : une fenêtre d'écoute courte (12 s au plus) même si l'on parle sans arrêt", () => {
  const d = new DetecteurVoix();
  const ev = jouer(d, Array(200).fill(0.1));
  assert.equal(ev[0][0], "debut");
  assert.equal(ev[1][0], "fin");
  assert.ok(ev[1][1] - ev[0][1] <= 12_000 + 85);
});

ok("détection de voix : le seuil suit le bruit de fond (ventilateur) sans le prendre pour une voix", () => {
  const d = new DetecteurVoix();
  assert.deepEqual(jouer(d, Array(400).fill(0.015)), []);
  assert.ok(d.seuil() > 0.02 - 1e-9);
});

/* -------------------------------- son WAV --------------------------------- */

ok("son : ramené à 16 kHz et écrit en WAV mono 16 bits que la dictée reconnaît", () => {
  const source = new Float32Array(48_000).map((_, i) => Math.sin(i / 10) * 0.5);
  const r = reechantillonner(source, 48_000, 16_000);
  assert.equal(r.length, 16_000);
  const wav = encoderWav(r, 16_000);
  const txt = (a, b) => String.fromCharCode(...wav.slice(a, b));
  assert.equal(txt(0, 4), "RIFF");
  assert.equal(txt(8, 12), "WAVE");
  const vue = new DataView(wav.buffer);
  assert.equal(vue.getUint16(22, true), 1);
  assert.equal(vue.getUint32(24, true), 16_000);
  assert.equal(vue.getUint16(34, true), 16);
  assert.equal(vue.getUint32(40, true), 32_000);
  assert.equal(wav.length, 44 + 32_000);
  assert.ok(niveau(new Float32Array([0.5, -0.5])) === 0.5);
  // Même reconnaissance que la passerelle (gateway/src/dictee.ts) : « RIFF » puis « WAVE ».
  assert.match(lire("gateway", "src", "dictee.ts"), /texte\(0, 4\) === "RIFF" && texte\(8, 12\) === "WAVE"/);
});

/* ------------------------ mode compact et fenêtres ------------------------ */

ok("mode compact servi par l'interface : `?vue=assistant` rend la vue compacte, chargée par la fenêtre de l'assistant", () => {
  const principal = lire("src", "demarrage.tsx");
  const pont = lire("src", "lib", "assistantBureau.ts");
  const vue = lire("src", "pages", "VueAssistant.tsx");
  const assistant = lire("electron", "assistant.cjs");
  assert.match(pont, /get\("vue"\) === "assistant"/);
  assert.match(principal, /const vueAssistant = estVueAssistant\(\);/);
  assert.match(principal, /\{vueAssistant \? <AppAssistant \/> : <App \/>\}/);
  assert.match(assistant, /compacte\.loadURL\(adresseInterface\(\{ vue: "assistant" \}\)\)/);
  // Le même Chat : useChat, le modèle et les outils du profil, l'agent par défaut.
  assert.match(vue, /const chat = useChat\(\{\s*model: modelUid,/);
  assert.match(vue, /const modelUid = profile\.preferredModelUid;/);
  // Entrée envoie, Maj+Entrée passe à la ligne : le composeur du Chat, tel quel.
  assert.match(vue, /<Composer\s/);
  assert.match(lire("src", "components", "chat", "Composer.tsx"), /if \(e\.key === "Enter" && !e\.shiftKey\) \{/);
  assert.match(vue, /placeholder=\{tf\("Écrire à \{0\}…", nom\)\}/);
});

ok("fenêtre compacte : même préchargement que la principale ; pastille : un préchargement à trois fonctions (basculer, se déplacer, recevoir son état)", () => {
  const assistant = lire("electron", "assistant.cjs");
  assert.match(assistant, /preload: path\.join\(__dirname, "preload\.cjs"\)/);
  assert.match(assistant, /preload: path\.join\(__dirname, "assistant", "pastillePreload\.cjs"\)/);
  const pre = lire("electron", "assistant", "pastillePreload.cjs");
  const exposees = /exposeInMainWorld\("pastille", \{([\s\S]*?)\n\}\);/.exec(pre)?.[1] ?? "";
  assert.deepEqual([...exposees.matchAll(/^ {2}(\w+):/gm)].map((x) => x[1]), ["basculer", "deplacer", "surEtat"]);
  assert.deepEqual([...new Set([...pre.matchAll(/"(helix:[^"]+)"/g)].map((x) => x[1]))].sort(), ["helix:pastille-basculer", "helix:pastille-deplacer", "helix:pastille-etat"]);
});

/* --------------------------- commandes rapides ---------------------------- */

const codeCommandes = (await transform(lire("src", "lib", "commandesRapides.ts"), { loader: "ts", format: "cjs" })).code;
const mc = { exports: {} };
vm.runInNewContext(codeCommandes, { module: mc, exports: mc.exports });
const { reconnaitreCommande } = mc.exports;
const R = (texte) => JSON.parse(JSON.stringify(reconnaitreCommande(texte, "Helix")));

ok("commandes rapides : défiler, en français et en anglais, avec ou sans politesse", () => {
  for (const p of ["descends", "Descends.", "fais défiler vers le bas", "peux-tu descendre stp", "Scroll down", "scroll down please"]) assert.deepEqual(R(p), { type: "defiler", direction: "bas" }, p);
  for (const p of ["monte", "Remonte !", "fais défiler vers le haut", "scroll up", "go up"]) assert.deepEqual(R(p), { type: "defiler", direction: "haut" }, p);
});

ok("commandes rapides : « ouvre X » garde le nom tel qu'écrit, et seulement un nom d'application court", () => {
  assert.deepEqual(R("ouvre Mail"), { type: "ouvrir_app", nom: "Mail" });
  assert.deepEqual(R("Lance Google Chrome."), { type: "ouvrir_app", nom: "Google Chrome" });
  assert.deepEqual(R("open Notes please"), { type: "ouvrir_app", nom: "Notes" });
  assert.deepEqual(R("peux-tu ouvrir Calendrier stp"), { type: "ouvrir_app", nom: "Calendrier" });
  assert.deepEqual(R("ouvre Helix"), { type: "ouvrir_helix" });
  // Une chose, pas une application, ou une demande plus longue : au modèle.
  for (const p of ["ouvre le contrat", "ouvre mon dossier client", "open my report", "ouvre la boîte de réception et trie", "ouvre Mail et écris à Paul", "ouvre"]) assert.equal(R(p), null, p);
  // Rien qui puisse sortir d'un nom d'application.
  for (const p of ["ouvre Mail;rm", "ouvre a/b", "open `x`", 'ouvre "Mail"']) assert.equal(R(p), null, p);
});

ok("commandes rapides : nouveau Chat, réduire ; tout le reste part au modèle", () => {
  assert.deepEqual(R("Nouveau Chat"), { type: "nouveau_chat" });
  assert.deepEqual(R("new chat"), { type: "nouveau_chat" });
  assert.deepEqual(R("réduis-toi"), { type: "reduire" });
  for (const p of ["descends dans le tableau et lis la ligne 3", "résume ce mail", "", "x".repeat(90), "Quelle heure est-il ?"]) assert.equal(R(p), null, p);
});

const lu = (...a) => JSON.parse(JSON.stringify(lireEntendu(...a)));
ok("appel seul : « Oui ? », puis la phrase suivante est la demande (19/12/2026)", () => {
  assert.deepEqual(lu("Salut Gaspard.", "", false), { genre: "appel" });
  assert.deepEqual(lu("Salut Gaspard, quelle heure est-il ?", "", false), { genre: "demande", demande: "quelle heure est-il ?" });
  // Hors de l'attente, une phrase sans appel est ignorée ; pendant l'attente, elle est la demande.
  assert.deepEqual(lu("Quelle heure est-il ?", "", false), { genre: "ignore" });
  assert.deepEqual(lu("  Quelle heure   est-il ? ", "", true), { genre: "demande", demande: "Quelle heure est-il ?" });
  // Pendant l'attente, un nouvel appel vaut comme d'ordinaire.
  assert.deepEqual(lu("Salut Gaspard, ouvre Mail", "", true), { genre: "demande", demande: "ouvre Mail" });
  assert.deepEqual(lu("Hey Gaspard", "", true), { genre: "appel" });
  // Un bruit transcrit n'est pas une demande.
  for (const bruit of ["…", "[Musique]", "(applaudissements)", "", "  "]) assert.deepEqual(lu(bruit, "", true), { genre: "ignore" }, bruit);
  assert.ok(SUITE_MS >= 5000 && SUITE_MS <= 15000);
});

console.log(`\n${n} essais réussis.`);
