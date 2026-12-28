/**
 * Savoir qui parle, et le son de l'ordinateur (28/12/2026), sans vrai modèle ni
 * vrai micro. `node scripts/essai-voix.mjs`, moins d'une minute.
 *
 *  - attribution des paroles (gateway/src/voix.ts) : coupure au changement de
 *    personne, calée sur la fin de phrase, voix fantôme écartée ;
 *  - une instance jetable avec un faux Whisper, un faux pip, un faux sherpa-onnx
 *    et de faux modèles servis en local : accord exigé, fichier altéré refusé,
 *    paquets figés, personnes gardées d'une partie à l'autre, noms, consigne et
 *    transcription reçues par le modèle, droits, échec sans perte, réunion
 *    d'avant inchangée, aucun son ni mot en clair laissé ;
 *  - le son de l'ordinateur dans un vrai Electron, avec des sons fabriqués.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-voix-"));
const exiger = createRequire(import.meta.url);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const ok = (nom) => console.log(`ok  ${(n++, nom)}`);
const serveurs = [];
const servir = async (f) => {
  const s = createServer(f);
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  serveurs.push(s);
  return s.address().port;
};
let p = null;
let journal = "";

/** Un WAV mono 16 kHz : une note par seconde, chaque voix a la sienne. */
function wav(notes) {
  const taux = 16000;
  const b = Buffer.alloc(44 + notes.length * taux * 2);
  b.write("RIFF", 0, "latin1"); b.writeUInt32LE(b.length - 8, 4); b.write("WAVEfmt ", 8, "latin1");
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(taux, 24); b.writeUInt32LE(taux * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36, "latin1"); b.writeUInt32LE(b.length - 44, 40);
  notes.forEach((f, s) => { for (let i = 0; i < taux; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * f * i) / taux) * 12000), 44 + (s * taux + i) * 2); });
  return b;
}

try {
  /* ---- 1. Attribution, pure ------------------------------------------------- */
  await build({ entryPoints: [join(root, "gateway/src/voix.ts")], outfile: join(d, "voix.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  const { attribuer } = exiger(join(d, "voix.cjs"));
  const mots = (debut, texte) => texte.split(" ").map((m, i) => [debut + i * 0.4, debut + i * 0.4 + 0.35, ` ${m}`]);
  {
    const m = [...mots(0, "On commence par le budget. Merci, les ventes ont baissé.")];
    // La machine place le changement un mot trop tôt : « budget. » passerait à la seconde personne.
    const tours = [{ debut: 0, fin: 1.55, voix: 7 }, { debut: 1.55, fin: 4, voix: 3 }, { debut: 2.2, fin: 2.8, voix: 9 }];
    const r = attribuer([{ debut: 0, fin: 4, texte: "x", mots: m }], tours);
    assert.deepEqual(r.passages.map((x) => [x.qui, x.texte]), [[1, "On commence par le budget."], [2, "Merci, les ventes ont baissé."]]);
    assert.equal(r.personnes, 2);
    assert.ok(r.passages.every((x) => !("mots" in x)));
    ok("un passage à deux voix est coupé à la fin de la phrase ; numéros dans l'ordre d'apparition ; voix de 0,6 s écartée");
    const seul = attribuer([{ debut: 0, fin: 1, texte: "Oui." }, { debut: 60, fin: 61, texte: "Loin." }], tours);
    assert.deepEqual(seul.passages, [{ debut: 0, fin: 1, texte: "Oui.", qui: 1 }, { debut: 60, fin: 61, texte: "Loin." }]);
    assert.deepEqual(attribuer([{ debut: 0, fin: 1, texte: "Oui." }], []), { passages: [{ debut: 0, fin: 1, texte: "Oui." }], personnes: 0 });
    ok("sans mots : le passage entier ; loin de toute voix, ou sans aucune voix : personne n'est inventé");
  }

  /* ---- 2. Une instance jetable ------------------------------------------------ */
  const data = join(d, "data");
  const venv = join(data, "cowork", "python");
  execFileSync("python3", ["-m", "venv", "--without-pip", venv], { stdio: "pipe" });
  const site = join(venv, "lib", readdirSync(join(venv, "lib")).find((x) => x.startsWith("python")), "site-packages");
  mkdirSync(join(site, "faster_whisper"), { recursive: true });
  const trace = join(d, "whisper.jsonl");
  writeFileSync(join(site, "faster_whisper", "__init__.py"), `
import json, wave
from types import SimpleNamespace as N
class WhisperModel:
    def __init__(self, *a, **k): pass
    def transcribe(self, fichier, word_timestamps=False, **k):
        open(${JSON.stringify(trace)}, "a").write(json.dumps({"mots": word_timestamps}) + "\\n")
        with wave.open(fichier) as w: duree = w.getnframes() / w.getframerate()
        def segs():
            for i in range(0, int(duree), 2):
                mots = [N(start=i + j * .5, end=i + j * .5 + .45, word=" " + m) for j, m in enumerate(["Mot%d" % i, "fin%d." % i, "Mot%d" % (i + 1), "fin%d." % (i + 1)])]
                yield N(start=float(i), end=float(i + 2), text="".join(m.word for m in mots), words=mots if word_timestamps else None)
        return segs(), N(duration=duree, language="fr")
`);
  // numpy n'est pas dans ce venv : juste ce que le script demande, sur des listes.
  writeFileSync(join(site, "numpy.py"), "float32 = float\ndef concatenate(l):\n    return [x for a in l for x in a]\ndef zeros(n, dtype=None):\n    return [0.0] * n\n");
  writeFileSync(join(site, "faster_whisper", "audio.py"), "import array, wave\ndef decode_audio(f, sampling_rate=16000):\n    with wave.open(f) as w:\n        return array.array('h', w.readframes(w.getnframes()))\n");
  // Le faux sherpa-onnx : une voix par note, et le nombre de voix demandé noté dans un fichier. 999 Hz : il tombe.
  const FAUX_SHERPA = `
from types import SimpleNamespace as N
def _c(**k): return N(validate=lambda: True, **k)
OfflineSpeakerDiarizationConfig = OfflineSpeakerSegmentationModelConfig = OfflineSpeakerSegmentationPyannoteModelConfig = SpeakerEmbeddingExtractorConfig = FastClusteringConfig = _c
class OfflineSpeakerDiarization:
    def __init__(self, c): self.c = c
    def process(self, son, callback=None):
        tours = []
        for s in range(len(son) // 16000):
            b = son[s * 16000:(s + 1) * 16000]
            f = sum(1 for i in range(1, len(b)) if b[i - 1] < 0 <= b[i])
            if f > 950: raise RuntimeError("panne voulue")
            if callback: callback(s + 1, len(son) // 16000)
            if f: tours.append(N(start=float(s), end=s + 1.0, speaker=f // 100))
        open(${JSON.stringify(join(d, "nombre"))}, "w").write(str(self.c.clustering.num_clusters))
        return N(sort_by_start_time=lambda: tours)
`;
  const pip = join(venv, "bin", "pip");
  writeFileSync(join(d, "faux-sherpa.py"), FAUX_SHERPA);
  writeFileSync(pip, `#!/bin/sh\necho "$@" > ${join(d, "pip-args")}\nfor a; do dernier=$a; done\ncp "$dernier" ${join(d, "pip-exigences")}\nmkdir -p ${join(site, "sherpa_onnx")}\ncp ${join(d, "faux-sherpa.py")} ${join(site, "sherpa_onnx", "__init__.py")}\n`);
  chmodSync(pip, 0o755);
  mkdirSync(join(data, "cowork", "dictee", "modele-small"), { recursive: true });
  writeFileSync(join(data, "cowork", "dictee", "modele-small", "model.bin"), "faux");
  writeFileSync(join(data, "cowork", "dictee", "pret.json"), JSON.stringify({ modele: "Systran/faster-whisper-small" }));

  const modeles = { decoupage: Buffer.from("faux modèle de découpage"), empreinte: Buffer.from("faux modèle d'empreinte") };
  let altere = true;
  const portModeles = await servir((q, s) => {
    const b = q.url.includes("segmentation") ? modeles.decoupage : modeles.empreinte;
    s.end(altere ? Buffer.from(b).fill(65, 0, 1) : b);
  });
  const recus = [];
  const portMoteur = await servir(async (q, s) => {
    let brut = "";
    for await (const b of q) brut += b;
    s.setHeader("Content-Type", "application/json");
    if (q.url.endsWith("/models")) return s.end(JSON.stringify({ object: "list", data: [{ id: "essai-local", object: "model" }] }));
    recus.push(JSON.parse(brut || "{}"));
    s.end(JSON.stringify({ choices: [{ index: 0, message: { role: "assistant", content: '{"resume":"Fait.","points":[],"decisions":[],"actions":[]}' }, finish_reason: "stop" }] }));
  });
  const portLibre = await servir(() => {});
  serveurs.pop().close();
  mkdirSync(join(d, "home"));
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  // Les empreintes attendues deviennent celles des faux modèles : le contrôle, lui, reste celui du produit.
  let code = readFileSync(join(d, "gateway.cjs"), "utf8");
  for (const [vraie, octets, faux] of [
    ["220ad67ca923bef2fa91f2390c786097bf305bceb5e261d4af67b38e938e1079", "5992913", modeles.decoupage],
    ["53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b", "28281165", modeles.empreinte],
  ]) {
    const avant = code;
    code = code.replace(vraie, createHash("sha256").update(faux).digest("hex")).replace(new RegExp(`octets: (${octets}|${octets.replace(/\B(?=(\d{3})+$)/g, "_")})`), `octets: ${faux.length}`);
    assert.notEqual(code, avant);
  }
  writeFileSync(join(d, "gateway.cjs"), code);
  p = spawn(process.execPath, [join(d, "gateway.cjs")], {
    cwd: root, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: data, HELIX_WORKSPACE: join(d, "espace"),
      HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(portLibre), HELIX_MEMOIRE_RESUME: "non", HELIX_VOIX_URL: `http://127.0.0.1:${portModeles}`,
      HELIX_MOTEUR_URL: `http://127.0.0.1:${portMoteur}/v1`, HELIX_MOTEUR_NOM: "Essai", HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1", HELIX_EXO_URL: "http://127.0.0.1:9/v1" },
  });
  for (const f of [p.stdout, p.stderr]) f.on("data", (b) => (journal += b));
  const adresse = `http://127.0.0.1:${portLibre}`;
  for (let i = 0; ; i++) { try { await fetch(`${adresse}/health`); break; } catch { if (i > 150) throw new Error("l'instance ne répond pas"); await attendre(100); } }
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${readFileSync(join(data, "instance-token"), "utf8").trim()}`, "X-Helix-Langue": "fr" };
  const appel = async (chemin, entete, corps) => {
    const r = await fetch(adresse + chemin, { method: corps === undefined ? "GET" : "POST", headers: entete, body: corps === undefined ? undefined : Buffer.isBuffer(corps) ? corps : JSON.stringify(corps) });
    const t = await r.text();
    let j = {};
    try { j = JSON.parse(t); } catch { /* flux d'événements */ }
    return { statut: r.status, texte: t, ...j };
  };
  const alice = await appel("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" });
  const Al = { ...h, "X-Helix-Session": alice.session.token };
  const bruno = await appel("/helix/auth/create", Al, { fullName: "Bruno", email: "bruno@example.test", password: "Provisoire2Passe!11" });
  const b2 = await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: bruno.account.id, password: "Provisoire2Passe!11", nouveau: "Bruno2PasseSolide!57" });
  const Br = { ...h, "X-Helix-Session": b2.session.token };

  const reunion = async (parties, corps = {}) => {
    const { reunion: r } = await appel("/helix/reunions", Al, { source: "micro", titre: "Essai", langue: "fr", ...corps });
    for (const [i, notes] of parties.entries()) {
      if (i) assert.equal((await appel(`/helix/reunions/${r.id}/piste`, Al, {})).statut, 200);
      assert.equal((await appel(`/helix/reunions/${r.id}/audio`, { ...Al, "Content-Type": "application/octet-stream" }, wav(notes))).statut, 200);
    }
    await appel(`/helix/reunions/${r.id}/terminer`, Al, {});
    for (let i = 0; i < 150; i++) {
      const x = await appel(`/helix/reunions/${r.id}`, Al);
      if (x.reunion.statut === "prete") return x;
      assert.notEqual(x.reunion.statut, "erreur", x.reunion.message);
      await attendre(150);
    }
    throw new Error("réunion jamais prête");
  };

  let e = await appel("/helix/reunions", Al);
  assert.deepEqual([e.transcription.installee, e.voix.installee], [true, false]);
  const avant = await reunion([[200, 400]]);
  assert.deepEqual([avant.reunion.personnes, avant.reunion.voix, avant.segments[0].qui, avant.segments.length], [undefined, undefined, undefined, 1]);
  assert.match(recus.at(-1).messages[0].content, /ne distingue pas les personnes/);
  assert.match(readFileSync(trace, "utf8"), /"mots": false/);
  ok("pas installée : la transcription et la consigne restent celles d'avant");

  const installer = (entete, corps) => appel("/helix/reunions/voix/installer", entete, corps);
  assert.equal((await installer(h, { accord: true })).statut, 401);
  assert.equal((await installer(Al, {})).statut, 400);
  assert.ok(!existsSync(join(d, "pip-args")));
  let i = await installer(Al, { accord: true });
  assert.match(i.texte, /"type":"erreur","message":"Le fichier téléchargé ne correspond pas/);
  assert.deepEqual(readdirSync(join(data, "cowork", "voix")), []);
  assert.equal((await appel("/helix/reunions", Al)).voix.installee, false);
  ok("installation : séance et accord exigés ; un modèle altéré est refusé, rien n'est gardé");
  altere = false;
  i = await installer(Al, { accord: true });
  assert.match(i.texte, /"type":"fini"/, i.texte);
  assert.match(readFileSync(join(d, "pip-args"), "utf8"), /--require-hashes --no-deps --only-binary=:all:/);
  const exigences = readFileSync(join(d, "pip-exigences"), "utf8").trim().split("\n");
  assert.ok(exigences.length === 2 && exigences.every((l) => /^sherpa-onnx(-core)?==2\.0\.4 .*--hash=sha256:[0-9a-f]{64}/.test(l)));
  assert.equal((await appel("/helix/reunions", Al)).voix.installee, true);
  ok("installée : deux paquets figés avec leurs empreintes, essai hors ligne passé");

  // Première partie : deux voix ; seconde : la même que la première en second, puis une troisième.
  const r1 = await reunion([[200, 400], [400, 600]]);
  assert.deepEqual(r1.segments.map((s) => [s.debut, s.qui, s.texte]), [[0, 1, "Mot0 fin0."], [1, 2, "Mot1 fin1."], [2, 2, "Mot0 fin0."], [3, 3, "Mot1 fin1."]]);
  assert.deepEqual(r1.reunion.voix, { personnes: 3 });
  assert.ok(r1.segments.every((s) => !("mots" in s)) && !r1.reunion.etape);
  assert.equal(readFileSync(join(d, "nombre"), "utf8"), "-1");
  let demande = recus.at(-1).messages;
  assert.match(demande[1].content, /\[0:01\] Personne 2 : Mot1 fin1\./);
  assert.ok(demande[0].content.includes("Chaque passage commence par la personne") && !demande[0].content.includes("ne distingue pas"));
  ok("trois personnes sur deux parties : la même voix garde son numéro d'une partie à l'autre ; le modèle le sait");
  assert.deepEqual(readdirSync(join(data, "dictee")).filter((f) => f.startsWith("reunion-")), []);
  assert.ok(!readdirSync(join(data, "reunions")).some((f) => f.endsWith(".audio")));
  ok("aucun son laissé, ni chiffré ni en clair");

  const chemin = `/helix/reunions/${r1.reunion.id}`;
  let m = await appel(chemin, Al, { noms: { 1: "  Sophie\n[Martin] ", 2: "Karim", 9: "Intrus", __proto__: "x" } });
  assert.deepEqual(m.reunion.voix, { personnes: 3, noms: { 1: "Sophie Martin", 2: "Karim" } });
  m = await appel(chemin, Al, { noms: { 2: "" } });
  assert.deepEqual(m.reunion.voix.noms, { 1: "Sophie Martin" });
  assert.equal((await appel(chemin, Br, { noms: { 1: "Pirate" } })).statut, 404);
  await appel(chemin, Al, { visibilite: "organisation" });
  assert.equal((await appel(chemin, Br, { noms: { 1: "Pirate" } })).statut, 403);
  await appel(`${chemin}/resumer`, Al, {});
  for (let k = 0; k < 50 && !recus.at(-1).messages[1].content.includes("Sophie"); k++) await attendre(100);
  assert.match(recus.at(-1).messages[1].content, /\[0:00\] Sophie Martin : Mot0 fin0\.\n\[0:01\] Personne 2 :/);
  ok("noms : nettoyés, bornés aux personnes de la réunion, repris par le compte rendu ; seul l'auteur les change");

  const r2 = await reunion([[200, 400]], { personnes: 2 });
  assert.equal(readFileSync(join(d, "nombre"), "utf8"), "2");
  assert.equal(r2.reunion.voix.personnes, 2);
  const r3 = await reunion([[200, 400]], { personnes: null });
  assert.equal(r3.reunion.voix, undefined);
  assert.equal(r3.reunion.voixEchec, undefined);
  ok("nombre de personnes transmis ; « ne pas les distinguer » est respecté");
  const r4 = await reunion([[200, 999]]);
  assert.deepEqual([r4.reunion.voixEchec, r4.reunion.voix, r4.segments.length], [true, undefined, 1]);
  assert.ok(!("mots" in r4.segments[0]) && r4.reunion.compteRendu);
  assert.deepEqual(readdirSync(join(data, "dictee")).filter((f) => f.startsWith("reunion-")), []);
  ok("la séparation tombe : la transcription et le compte rendu restent, l'écran le saura, aucun son laissé");
  p.kill();
  p = null;

  /* ---- 3. Le son de l'ordinateur ------------------------------------------------ */
  const { sonPossible } = exiger(join(root, "electron", "sonOrdinateur.cjs"));
  assert.deepEqual(
    [["win32", "10.0.19045", false], ["darwin", "14.2", true], ["darwin", "27.0", true], ["darwin", "14.1.2", true], ["darwin", "13.6", true], ["darwin", "15.0", false], ["linux", "6.8", true]].map((x) => sonPossible(...x)),
    [true, true, true, false, false, false, false],
  );
  ok("proposé sous Windows et macOS 14.2 ou plus récent (si l'application le déclare), jamais sous Linux");

  writeFileSync(join(d, "page.ts"), `
import { ouvrirSonOrdinateur } from "@/lib/sonOrdinateur";
import { EnregistreurReunion } from "@/lib/reunions";
const note = (c, f, vers) => { const o = c.createOscillator(); o.frequency.value = f; o.connect(vers); o.start(); return o; };
const decrire = (f) => ({ video: f.getVideoTracks().length, audio: f.getAudioTracks().length });
window.essai = {
  brut: async () => decrire(await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })),
  ouvrir: async () => decrire(await ouvrirSonOrdinateur()),
  enregistrer: async () => {
    const c = new AudioContext();
    const faux = c.createMediaStreamDestination();
    note(c, 300, faux);
    let contraintes;
    navigator.mediaDevices.getUserMedia = async (x) => { contraintes = x.audio; return faux.stream; };
    const envois = [];
    window.fetch = async (u, o) => { if (o?.body instanceof Blob) envois.push(o.body); return new Response(JSON.stringify({ reunion: {} }), { headers: { "Content-Type": "application/json" } }); };
    const flux = await ouvrirSonOrdinateur();
    const pistes = decrire(flux);
    const e = new EnregistreurReunion("reu_essai", flux);
    await e.demarrer();
    await new Promise((r) => setTimeout(r, 700));
    const muetAvant = e.muet;
    const joue = note(c, 1000, c.destination);
    let muetApres = true;
    for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 100)); muetApres = e.muet; }
    joue.stop();
    await e.terminer();
    const son = await c.decodeAudioData(await new Blob(envois).arrayBuffer());
    const x = son.getChannelData(0);
    const force = (f, a, b) => { let s = 0, k = 0; for (let i = a; i < b; i++) { s += x[i] * Math.sin(2 * Math.PI * f * i / son.sampleRate); k += x[i] * Math.cos(2 * Math.PI * f * i / son.sampleRate); } return Math.hypot(s, k) / (b - a); };
    const de = Math.round(son.sampleRate * 1.4), a = de + Math.round(son.sampleRate * 0.5);
    return { pistes, contraintes, muetAvant, muetApres, voies: son.numberOfChannels, micro: force(300, de, a), ordinateur: force(1000, de, a), rien: force(1700, de, a), relache: flux.getTracks().every((t) => t.readyState === "ended") };
  },
};`);
  await build({ entryPoints: [join(d, "page.ts")], outfile: join(d, "page.js"), bundle: true, platform: "browser", format: "iife", alias: { "@": join(root, "src") }, define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' }, nodePaths: [join(root, "node_modules")], loader: { ".css": "empty", ".png": "dataurl" }, logLevel: "error" });
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const sortie = execFileSync(exiger("electron"), [join(root, "scripts", "essai-son-ordinateur-electron.cjs"), root, join(d, "page.js")], { env, encoding: "utf8", timeout: 45_000, stdio: ["ignore", "pipe", process.argv.includes("--detail") ? "inherit" : "pipe"] });
  const r = JSON.parse(sortie.trim().split("\n").findLast((l) => l.startsWith("{")));
  assert.ok(!r.plantage, r.plantage);
  if (process.argv.includes("--detail")) console.log(r);
  for (const k of ["sansPreparer", "autreFenetre", "tropTard", "secondeFois"]) assert.match(String(r[k]), /^refus : (Permission denied|Le son de l.ordinateur)/, `${k} : ${JSON.stringify(r[k])}`);
  assert.deepEqual([r.etat, r.autreEtat, r.avantOuverture, r.ouvertures], [true, false, 0, 1]);
  ok("vrai Electron : refusé sans clic préparé, trop tard, une seconde fois, et depuis une autre fenêtre");
  const x = r.enregistrement;
  assert.deepEqual(x.pistes, { video: 0, audio: 1 }, JSON.stringify(x));
  assert.equal(x.contraintes.echoCancellation, false);
  assert.ok(x.micro > 0.02 && x.ordinateur > 0.02 && x.rien < 0.005, JSON.stringify(x));
  assert.deepEqual([x.muetAvant, x.muetApres, x.voies, x.relache], [true, false, 1, true]);
  ok("vrai Electron : micro et ordinateur dans le même enregistrement, aucune image gardée, silence de l'ordinateur reconnu, tout est relâché à la fin");
  console.log(`\n${n} contrôles réussis.`);
} catch (err) {
  console.error(err, "\n", journal.split("\n").slice(-15).join("\n"));
  process.exitCode = 1;
} finally {
  p?.kill();
  for (const s of serveurs) s.close();
  rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
