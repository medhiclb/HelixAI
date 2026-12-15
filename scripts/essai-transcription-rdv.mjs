/**
 * Transcription locale d'un rendez-vous ou d'une réunion (15/12/2026,
 * SECURITE.md § 84), sans vrai modèle : une instance jetable, un faux Whisper
 * posé dans un vrai venv de l'instance (même chemin, même script, même
 * environnement hors ligne que le vrai), un faux moteur de la machine et un
 * faux fournisseur distant compatibles OpenAI, et un audio WAV court généré ici.
 *
 * Vérifié :
 *  - rien ne sort de la machine : le fournisseur distant ne reçoit rien tant
 *    qu'on ne le choisit pas ; Whisper tourne avec HF_HUB_OFFLINE=1 sur un
 *    fichier du dossier de l'instance ; le compte rendu par défaut va au moteur
 *    de la machine ;
 *  - morceaux chiffrés au repos : ni l'en-tête ni les octets du son ne se
 *    retrouvent sur le disque, la transcription non plus ;
 *  - effacement réel : après la transcription, plus aucun fichier de son, et
 *    les octets de l'ancien fichier (vus par un lien physique posé avant) ont
 *    été recouverts ; le fichier temporaire en clair a disparu ; l'écran reçoit
 *    la date d'effacement ; l'audio gardé N jours est effacé à l'échéance, ou
 *    tout de suite sur demande ;
 *  - reprise : une instance arrêtée net pendant un enregistrement le retrouve
 *    ouvert ; une nouvelle partie le continue ; les deux parties sont
 *    transcrites à la suite, horodatages décalés ;
 *  - comptes rendus : gabarit consultation (rubriques, consigne de brouillon),
 *    gabarit client, réunion ; changement de modèle à la demande ;
 *  - droits : la réunion d'Alice est invisible à Bruno (liste, détail, audio,
 *    partie, effacement, rédaction).
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer as serveurNet } from "node:net";
import { createServer as serveurHttp } from "node:http";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-rdv-"));
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((okp) => { const s = serveurNet(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
let p = null;
let journal = "";
const fauxServeurs = [];

/** Un WAV mono 16 kHz de `secondes`, une note de `frequence` Hz. */
function wav(secondes, frequence) {
  const taux = 16000;
  const n = Math.round(secondes * taux);
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0, "latin1");
  b.writeUInt32LE(36 + n * 2, 4);
  b.write("WAVEfmt ", 8, "latin1");
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(taux, 24);
  b.writeUInt32LE(taux * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36, "latin1");
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * frequence * i) / taux) * 12000 + ((i * 7919) % 97)), 44 + i * 2);
  return b;
}

/* ---- Faux Whisper : un vrai venv, un module faster_whisper écrit ici ------ */
const data = join(d, "data");
const venv = join(data, "cowork", "python");
execFileSync("python3", ["-m", "venv", "--without-pip", venv], { stdio: "pipe" });
const lib = join(venv, "lib");
const sitePackages = join(lib, readdirSync(lib).find((x) => x.startsWith("python")), "site-packages");
mkdirSync(join(sitePackages, "faster_whisper"), { recursive: true });
const traceWhisper = join(d, "home", "faux-whisper.jsonl");
writeFileSync(
  join(sitePackages, "faster_whisper", "__init__.py"),
  `
import json, os, wave
from types import SimpleNamespace

PHRASES = [
    "Bonjour, je viens pour une toux qui dure depuis dix jours.",
    "Pas de fievre, un peu de fatigue, je prends du paracetamol.",
    "A l'auscultation, les poumons sont clairs.",
    "On fait une radio si ca dure encore une semaine, et on se revoit apres.",
]

class WhisperModel:
    def __init__(self, modele, device="cpu", compute_type="int8", cpu_threads=1, local_files_only=False):
        self.modele = modele
        self.local = local_files_only

    def transcribe(self, fichier, language=None, **kw):
        with open(fichier, "rb") as f:
            entete = f.read(4)
        with wave.open(fichier, "rb") as w:
            duree = w.getnframes() / w.getframerate()
        with open(${JSON.stringify(traceWhisper)}, "a") as t:
            t.write(json.dumps({"fichier": fichier, "entete": entete.decode("latin1"), "hors_ligne": os.environ.get("HF_HUB_OFFLINE"),
                                "local": self.local, "langue": language, "duree": duree, "env": sorted(os.environ.keys())}) + "\\n")
        def segments():
            debut = 0.0
            i = 0
            while debut < duree - 0.01:
                fin = min(duree, debut + 1.0)
                yield SimpleNamespace(start=debut, end=fin, text=" " + PHRASES[i % len(PHRASES)])
                debut = fin
                i += 1
        return segments(), SimpleNamespace(duration=duree, language=language or "fr")
`,
);
mkdirSync(join(data, "cowork", "dictee", "modele-small"), { recursive: true });
writeFileSync(join(data, "cowork", "dictee", "modele-small", "model.bin"), "faux");
writeFileSync(join(data, "cowork", "dictee", "pret.json"), JSON.stringify({ modele: "Systran/faster-whisper-small" }));

try {
  /* ---- Faux moteurs : celui de la machine, un fournisseur distant ---------- */
  const recus = { local: [], distant: [] };
  const fauxMoteur = (ou, modeles) =>
    serveurHttp(async (req, res) => {
      let brut = "";
      for await (const b of req) brut += b;
      const corps = brut ? JSON.parse(brut) : {};
      if (req.url?.endsWith("/models")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ object: "list", data: modeles.map((id) => ({ id, object: "model" })) }));
      }
      if (!req.url?.endsWith("/chat/completions")) {
        res.writeHead(404);
        return res.end("{}");
      }
      recus[ou].push(corps);
      const consigne = corps.messages?.[0]?.content ?? "";
      const reponse = consigne.includes("consultation médicale")
        ? { resume: "Toux depuis dix jours.", rubriques: { motif: ["Toux depuis dix jours"], contexte: ["Paracétamol"], examen: ["Poumons clairs"], conduite: ["Radio si persistance"], aVerifier: [], inventee: ["ne doit pas sortir"] }, actions: [{ tache: "Radio si la toux dure", echeance: "dans une semaine" }] }
        : consigne.includes("avocat, expert-comptable")
          ? { resume: "Rendez-vous client.", rubriques: { faits: ["Fait exposé"], objectif: [], pieces: ["Bail signé"], questions: [] }, actions: [] }
          : { resume: `Réunion résumée par ${ou}.`, points: ["Point"], decisions: [], actions: [] };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(reponse) }, finish_reason: "stop" }] }));
    });
  const ecouter = async (s) => {
    const port = await portLibre();
    await new Promise((okp) => s.listen(port, "127.0.0.1", okp));
    fauxServeurs.push(s);
    return port;
  };
  const portMoteur = await ecouter(fauxMoteur("local", ["essai-local"]));
  const portDistant = await ecouter(fauxMoteur("distant", ["essai-distant"]));

  /* ---- Instance jetable --------------------------------------------------- */
  const port = await portLibre();
  mkdirSync(join(d, "home"), { recursive: true });
  writeFileSync(
    join(d, "profil.json"),
    JSON.stringify({
      chiffrement: "fichier",
      autoProvision: false,
      backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }, { id: "distant", label: "Distant", baseUrl: `http://127.0.0.1:${portDistant}/v1` }],
    }),
  );
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  const env = {
    ...process.env,
    HOME: join(d, "home"),
    USERPROFILE: join(d, "home"),
    HELIX_CONFIG: join(d, "profil.json"),
    HELIX_DATA_DIR: data,
    HELIX_WORKSPACE: join(d, "espace"),
    HELIX_GATEWAY_HOST: "127.0.0.1",
    HELIX_GATEWAY_PORT: String(port),
    HELIX_MEMOIRE_RESUME: "non",
    HELIX_MOTEUR_URL: `http://127.0.0.1:${portMoteur}/v1`,
    HELIX_MOTEUR_NOM: "Moteur d'essai",
    HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1",
    HELIX_EXO_URL: "http://127.0.0.1:9/v1",
  };
  const adresse = `http://127.0.0.1:${port}`;
  const demarrer = async () => {
    p = spawn(process.execPath, [join(d, "gateway.cjs")], { cwd: root, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    p.stdout.on("data", (b) => (journal += b));
    p.stderr.on("data", (b) => (journal += b));
    for (let i = 0; i < 150; i++) { try { await fetch(adresse + "/health"); return; } catch { await attendre(100); } }
    throw new Error("l'instance ne répond pas");
  };
  const arreter = async (signal = "SIGTERM") => {
    if (!p) return;
    const fin = new Promise((okp) => p.once("exit", okp));
    try { process.kill(-p.pid, signal); } catch {}
    await Promise.race([fin, attendre(4000)]);
    p = null;
  };
  await demarrer();
  const token = readFileSync(join(data, "instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const appel = (chemin, entete, corps) =>
    fetch(adresse + chemin, { method: corps === undefined ? "GET" : "POST", headers: entete, body: corps === undefined ? undefined : Buffer.isBuffer(corps) ? corps : JSON.stringify(corps) });
  const json = async (r) => ({ statut: r.status, corps: await r.json().catch(() => ({})) });

  const a = await (await appel("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const Al = { ...h, "X-Helix-Session": a.session.token };
  const MDP_B = "Bruno2PasseSolide!57";
  const creeB = await (await appel("/helix/auth/create", Al, { fullName: "Bruno", email: "bruno@example.test", password: "Provisoire2Passe!11" })).json();
  const cB = await (await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: creeB.account.id, password: "Provisoire2Passe!11", nouveau: MDP_B })).json();
  assert.ok(cB.session?.token, JSON.stringify(cB));
  const Br = { ...h, "X-Helix-Session": cB.session.token };
  const sonAl = { ...Al, "Content-Type": "application/octet-stream" };
  const sonBr = { ...Br, "Content-Type": "application/octet-stream" };

  const etat = async () => (await json(await appel("/helix/reunions", Al))).corps;
  const dossierReunions = join(data, "reunions");
  const fichiersDe = (id) => (existsSync(dossierReunions) ? readdirSync(dossierReunions).filter((f) => f.startsWith(`${id}.`)) : []);
  const attendreStatut = async (id, statuts, ms = 60_000) => {
    for (let i = 0; i < ms / 200; i++) {
      const r = (await json(await appel(`/helix/reunions/${id}`, Al))).corps;
      if (statuts.includes(r.reunion?.statut)) return r;
      await attendre(200);
    }
    throw new Error(`statut attendu ${statuts.join("/")} pour ${id}`);
  };
  assert.equal((await etat()).transcription.installee, true, "le faux Whisper passe le diagnostic comme le vrai");

  /* ---- 1. Consultation au micro, en deux parties ----------------------------- */
  const son1 = wav(3, 440);
  const son2 = wav(2, 660);
  let r = (await json(await appel("/helix/reunions", Al, { source: "micro", titre: "Consultation essai", gabarit: "consultation", langue: "fr" }))).corps.reunion;
  assert.equal(r.gabarit, "consultation");
  const id1 = r.id;
  // Deux morceaux, comme l'enregistreur toutes les dix secondes.
  assert.equal((await appel(`/helix/reunions/${id1}/audio`, sonAl, son1.subarray(0, 20000))).status, 200);
  assert.equal((await appel(`/helix/reunions/${id1}/audio`, sonAl, son1.subarray(20000))).status, 200);
  const disque1 = readFileSync(join(dossierReunions, `${id1}.audio`));
  assert.ok(!disque1.includes(Buffer.from("RIFF")) && !disque1.includes(Buffer.from("WAVEfmt")) && !disque1.includes(son1.subarray(1000, 1064)), "le son est chiffré sur le disque");
  ok("morceaux du son chiffrés au repos (ni en-tête, ni échantillons en clair)");

  // Bruno ne voit rien de la réunion d'Alice, et n'y écrit rien.
  assert.ok(!(await json(await appel("/helix/reunions", Br))).corps.reunions.some((x) => x.id === id1));
  for (const [chemin, corps, entete] of [
    [`/helix/reunions/${id1}`, undefined, Br],
    [`/helix/reunions/${id1}/audio`, undefined, Br],
    [`/helix/reunions/${id1}/audio`, son2, sonBr],
    [`/helix/reunions/${id1}/piste`, {}, Br],
    [`/helix/reunions/${id1}/effacer-audio`, {}, Br],
    [`/helix/reunions/${id1}/resumer`, {}, Br],
    [`/helix/reunions/${id1}/terminer`, {}, Br],
  ]) {
    const s = (await appel(chemin, entete, corps)).status;
    assert.equal(s, 404, `${chemin} pour Bruno : ${s}`);
  }
  assert.equal((await appel(`/helix/reunions/${id1}/piste`, { ...h }, {})).status, 401, "sans séance : 401");
  ok("droits : la réunion d'Alice est invisible à Bruno (liste, détail, audio, partie, effacement, rédaction, fin), 401 sans séance");

  // L'instance s'arrête net pendant l'enregistrement, puis repart : l'enregistrement est toujours ouvert.
  const copie1 = readFileSync(join(dossierReunions, `${id1}.audio`));
  await arreter("SIGKILL");
  await demarrer();
  r = (await json(await appel(`/helix/reunions/${id1}`, Al))).corps.reunion;
  assert.equal(r.statut, "enregistrement", "un enregistrement au micro récent reste ouvert après un arrêt");
  r = (await json(await appel(`/helix/reunions/${id1}/piste`, Al, {}))).corps.reunion;
  assert.equal(r.audio.pistes, 2);
  assert.equal((await appel(`/helix/reunions/${id1}/audio`, sonAl, son2)).status, 200);
  assert.ok(existsSync(join(dossierReunions, `${id1}.p1.audio`)), "la seconde partie est rangée à part");
  assert.deepEqual(readFileSync(join(dossierReunions, `${id1}.audio`)), copie1, "la première partie n'est pas touchée");
  ok("reprise après un arrêt net : l'enregistrement reste ouvert, une nouvelle partie le continue sans toucher à la première");

  // Lien physique posé avant l'effacement : il montre ce que deviennent les octets du fichier retiré.
  const lien = join(d, "lien-audio");
  linkSync(join(dossierReunions, `${id1}.audio`), lien);
  const avantEffacement = readFileSync(lien);
  const distantsAvant = recus.distant.length;
  assert.equal((await appel(`/helix/reunions/${id1}/terminer`, Al, {})).status, 200);
  let detail = await attendreStatut(id1, ["prete", "erreur"]);
  assert.equal(detail.reunion.statut, "prete", detail.reunion.message);
  const segs = detail.segments;
  assert.ok(segs.length >= 5, `segments des deux parties : ${segs.length}`);
  assert.ok(segs.some((s) => s.debut >= 3) && segs.some((s) => s.debut < 3), "la seconde partie est décalée de la durée de la première");
  assert.equal(detail.reunion.dureeSecondes, 5);
  ok("deux parties transcrites à la suite, horodatages décalés (5 s en tout)");

  const traces = readFileSync(traceWhisper, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(traces.length, 2, "une transcription par partie");
  for (const t of traces) {
    assert.equal(t.hors_ligne, "1", "Whisper tourne avec HF_HUB_OFFLINE=1");
    assert.equal(t.local, true, "local_files_only");
    assert.equal(t.entete, "RIFF", "Whisper lit le son déchiffré");
    assert.ok(t.fichier.startsWith(data), `fichier de l'instance : ${t.fichier}`);
    assert.ok(!existsSync(t.fichier), "le fichier temporaire en clair a disparu");
    assert.ok(!t.env.some((k) => /^HELIX_|SECRET|API_KEY|PASSWORD/i.test(k)), `environnement réduit : ${t.env.join(",")}`);
  }
  assert.equal(recus.distant.length, distantsAvant, "le fournisseur distant n'a rien reçu");
  assert.ok(recus.local.length >= 1 && JSON.stringify(recus.local.at(-1)).includes("toux"), "le compte rendu est rédigé par le moteur de la machine, à partir de la transcription");
  ok("rien ne sort : Whisper hors ligne sur un fichier de l'instance, environnement réduit, compte rendu par le moteur de la machine, fournisseur distant muet");

  assert.deepEqual(fichiersDe(id1), [`${id1}.transcription`], `plus aucun son sur le disque : ${fichiersDe(id1)}`);
  const apres = readFileSync(lien);
  assert.equal(apres.length, avantEffacement.length);
  assert.ok(!apres.equals(avantEffacement) && !apres.includes(avantEffacement.subarray(0, 64)), "les octets de l'ancien fichier ont été recouverts");
  assert.ok(detail.reunion.audio.effaceLe && Math.abs(Date.parse(detail.reunion.audio.effaceLe) - Date.now()) < 120_000, "la date d'effacement est rendue à l'écran");
  assert.equal(detail.reunion.audio.octets, 0);
  const temporaires = existsSync(join(data, "dictee")) ? readdirSync(join(data, "dictee")).filter((f) => f.startsWith("reunion-")) : [];
  assert.deepEqual(temporaires, [], "aucun fichier temporaire de réunion");
  const transcriptionDisque = readFileSync(join(dossierReunions, `${id1}.transcription`));
  assert.ok(!transcriptionDisque.toString("latin1").includes("toux"), "la transcription est chiffrée sur le disque");
  ok("effacement réel : plus de fichier de son, octets recouverts (vus par un lien physique), temporaire disparu, date d'effacement rendue, transcription chiffrée");

  const cr = detail.reunion.compteRendu;
  assert.equal(cr.gabarit, "consultation");
  assert.deepEqual(cr.rubriques.map((x) => x.cle), ["motif", "contexte", "examen", "conduite", "aVerifier"], "seules les rubriques du gabarit, dans l'ordre");
  assert.deepEqual(cr.rubriques[0].elements, ["Toux depuis dix jours"]);
  assert.equal(cr.origine, "local");
  const consigne = recus.local.at(-1).messages[0].content;
  assert.ok(consigne.includes("Tu ne poses aucun diagnostic") && consigne.includes("Rédige en français."), "la consigne du gabarit médical");
  assert.equal(cr.actions[0].echeance, "dans une semaine");
  ok("compte rendu de consultation : rubriques du gabarit (clé inventée écartée), consigne de brouillon sans diagnostic, suites");

  // Bruno ne lit toujours rien de la transcription.
  assert.equal((await appel(`/helix/reunions/${id1}`, Br)).status, 404);

  /* ---- 2. Rendez-vous client importé, audio gardé un jour -------------------- */
  const reglages = (await json(await appel("/helix/reunions/reglages", Al, { conserverAudio: true, joursAudio: 1, gabarit: "client" }))).corps.reglages;
  assert.equal(reglages.joursAudio, 1);
  assert.equal(reglages.gabarit, "client");
  r = (await json(await appel("/helix/reunions", Al, { source: "import", titre: "Rendez-vous client" }))).corps.reunion;
  assert.equal(r.gabarit, "client", "le gabarit des réglages est proposé d'abord");
  const id2 = r.id;
  assert.equal((await appel(`/helix/reunions/${id2}/audio`, sonAl, son1)).status, 200);
  assert.equal((await appel(`/helix/reunions/${id2}/terminer`, Al, {})).status, 200);
  detail = await attendreStatut(id2, ["prete", "erreur"]);
  assert.equal(detail.reunion.statut, "prete", detail.reunion.message);
  assert.equal(detail.reunion.compteRendu.gabarit, "client");
  assert.deepEqual(detail.reunion.compteRendu.rubriques.find((x) => x.cle === "pieces").elements, ["Bail signé"]);
  const garder = Date.parse(detail.reunion.audio.garderJusquA);
  assert.ok(Math.abs(garder - (Date.now() + 86_400_000)) < 120_000, "l'audio est gardé un jour");
  const ecoute = Buffer.from(await (await appel(`/helix/reunions/${id2}/audio`, Al)).arrayBuffer());
  assert.ok(ecoute.equals(son1), "l'audio gardé se relit à l'identique");
  assert.equal((await appel(`/helix/reunions/${id2}/audio`, Br)).status, 404);
  ok("rendez-vous client : gabarit des réglages, pièces demandées, audio gardé un jour et relu à l'identique par Alice seule");

  // Changer de modèle : le fournisseur distant ne reçoit la transcription que lorsqu'on le choisit.
  const modeles = (await json(await appel("/helix/models", Al))).corps.models ?? [];
  const distant = modeles.find((m) => /essai-distant/.test(m.id));
  assert.ok(distant, JSON.stringify(modeles.map((m) => m.id)));
  const avant = recus.distant.length;
  assert.equal((await appel(`/helix/reunions/${id2}/resumer`, Al, { gabarit: "reunion", modele: distant.uid })).status, 200);
  detail = await attendreStatut(id2, ["prete"]);
  assert.ok(recus.distant.length > avant, "le modèle choisi rédige");
  assert.equal(detail.reunion.compteRendu.gabarit, "reunion");
  assert.equal(detail.reunion.compteRendu.origine, "agence", "l'écran sait que le texte est parti chez un fournisseur");
  assert.equal(detail.reunion.modeleCompteRendu, distant.uid);
  assert.equal((await appel(`/helix/reunions/${id2}/resumer`, Al, { modele: "" })).status, 200);
  detail = await attendreStatut(id2, ["prete"]);
  assert.equal(detail.reunion.compteRendu.origine, "local");
  assert.equal(detail.reunion.modeleCompteRendu, undefined);
  ok("modèle choisi pour le compte rendu : distant seulement sur demande, retour au modèle de la machine");

  // Effacer tout de suite.
  const lien2 = join(d, "lien-audio-2");
  linkSync(join(dossierReunions, `${id2}.audio`), lien2);
  const avant2 = readFileSync(lien2);
  r = (await json(await appel(`/helix/reunions/${id2}/effacer-audio`, Al, {}))).corps.reunion;
  assert.ok(r.audio.effaceLe && !r.audio.conserve);
  assert.deepEqual(fichiersDe(id2), [`${id2}.transcription`]);
  assert.ok(!readFileSync(lien2).equals(avant2), "octets recouverts");
  assert.equal((await appel(`/helix/reunions/${id2}/audio`, Al)).status, 404);
  ok("« Effacer l'audio maintenant » : fichier recouvert et retiré, date rendue, plus rien à écouter");

  /* ---- 3. Audio gardé un jour, effacé à l'échéance --------------------------- */
  r = (await json(await appel("/helix/reunions", Al, { source: "import", titre: "Réunion gardée", gabarit: "reunion", langue: "auto" }))).corps.reunion;
  const id3 = r.id;
  assert.equal((await appel(`/helix/reunions/${id3}/audio`, sonAl, son2)).status, 200);
  assert.equal((await appel(`/helix/reunions/${id3}/terminer`, Al, {})).status, 200);
  detail = await attendreStatut(id3, ["prete", "erreur"]);
  assert.equal(detail.reunion.langueDetectee, "fr", "la langue détectée est rendue");
  assert.ok(fichiersDe(id3).includes(`${id3}.audio`));
  await arreter();
  // La purge de l'instance, appelée comme au démarrage, avec deux jours d'avance sur l'horloge.
  await build({
    stdin: { contents: `const r = require("./gateway/src/reunions.ts"); r.purgerAudiosEchus(Date.now() + 2 * 86400000).then((n) => { console.log("purge:" + n); process.exit(0); });`, resolveDir: root, loader: "js" },
    outfile: join(d, "purge.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent",
  });
  const sortie = execFileSync(process.execPath, [join(d, "purge.cjs")], { env, encoding: "utf8" });
  assert.match(sortie, /purge:1/, sortie);
  assert.deepEqual(fichiersDe(id3), [`${id3}.transcription`]);
  await demarrer();
  detail = (await json(await appel(`/helix/reunions/${id3}`, Al))).corps;
  assert.ok(detail.reunion.audio.effaceLe && !detail.reunion.audio.garderJusquA, "la date d'effacement remplace l'échéance");
  assert.ok(detail.segments.length > 0, "la transcription reste");
  ok("audio gardé N jours : effacé à l'échéance par la purge, transcription gardée, date rendue");

  // Supprimer la réunion efface aussi la transcription.
  assert.equal((await appel(`/helix/reunions/${id1}/supprimer`, Br, {})).status, 404);
  assert.equal((await appel(`/helix/reunions/${id1}/supprimer`, Al, {})).status, 200);
  assert.deepEqual(fichiersDe(id1), []);
  ok("supprimer : Bruno ne peut pas, Alice oui, plus aucun fichier");

  console.log(`\n${n} essais de la transcription de rendez-vous : réussis.`);
} catch (e) {
  if (journal) console.error(journal.slice(-3000));
  throw e;
} finally {
  if (p) { const fin = new Promise((okp) => p.once("exit", okp)); try { process.kill(-p.pid, "SIGTERM"); } catch {} await Promise.race([fin, new Promise((okp) => setTimeout(okp, 4000))]); }
  for (const s of fauxServeurs) s.close();
  try { rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
}
