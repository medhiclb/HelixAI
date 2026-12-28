/**
 * Sous-titres en direct (28/12/2026, gateway/src/sousTitres.ts), sans Whisper :
 * un faux interpréteur répond à sa place.
 *  - un seul processus pour plusieurs phrases, réponses dans l'ordre, fermé au
 *    repos et relancé ensuite, relancé aussi s'il meurt en route ;
 *  - ce qui n'est pas du WAV, trop long, dans une langue inconnue, ou de trop
 *    dans la file est refusé ; aucun son ne reste sur le disque ;
 *  - la traduction refuse une langue inconnue et un texte vide ou énorme ;
 *  - l'écran regroupe les phrases en retard sans en perdre.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-sous-titres-"));
process.env.HELIX_DATA_DIR = d;
process.env.HELIX_CONFIG = join(d, "profil.json");
process.env.HELIX_SOUS_TITRES_REPOS_MS = "400";
const charger = createRequire(import.meta.url);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
let S;
try {
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [] }));
  const commun = { bundle: true, platform: "node", format: "cjs", logLevel: "error" };
  await Promise.all([
    build({ ...commun, entryPoints: [join(root, "gateway/src/sousTitres.ts")], outfile: join(d, "st.cjs") }),
    build({ ...commun, entryPoints: [join(root, "src/lib/sousTitres.ts")], outfile: join(d, "ecran.cjs"), alias: { "@": join(root, "src") }, define: { "import.meta.env": "{}", __HELIX_VERSION__: '"0"' }, loader: { ".svg": "text", ".png": "text" } }),
  ]);

  const E = charger(join(d, "ecran.cjs"));
  const file = [new Float32Array([1, 2]), new Float32Array([3]), new Float32Array([4, 5, 6])];
  assert.deepEqual([...E.regrouper(file, 3)], [1, 2, 3]);
  assert.deepEqual([...E.regrouper(file, 1)], [4, 5, 6], "une phrase plus longue que la borne part quand même");
  assert.equal(file.length, 0);
  assert.equal(E.enTexte([{ id: 1, texte: "Bonjour" }, { id: 2, texte: "Oui", traduction: "Yes" }]), "Bonjour\nOui\nYes\n\n");
  ok("écran : phrases en retard regroupées sans perte, texte exporté");

  S = charger(join(d, "st.cjs"));
  const wav = (texte, taille = 100) => Buffer.concat([Buffer.from("RIFF0000WAVE"), Buffer.alloc(40), Buffer.from(texte), Buffer.alloc(taille)]);
  const refus = (p, statut) => assert.rejects(p, (e) => e.statut === statut, String(statut));
  await refus(S.transcrirePhrase(wav("x"), "fr"), 409);
  await refus(S.transcrirePhrase(Buffer.from("pas du son"), "fr"), 415);
  await refus(S.transcrirePhrase(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(100)]), "fr"), 415);
  await refus(S.transcrirePhrase(wav("x"), "klingon"), 400);
  await refus(S.transcrirePhrase(wav("x", S.SON_MAX), "fr"), 413);
  for (const [corps, nom] of [[{ texte: "", vers: "en" }, "vide"], [{ texte: "Oui", vers: "constructor" }, "langue"], [{ texte: "a".repeat(S.TEXTE_MAX + 1), vers: "en" }, "énorme"], [{ texte: 3, vers: ["en"] }, "types"]]) assert.equal((await S.traduirePhrase(corps, "u")).statut, 400, nom);
  ok("refus : sans transcription installée, autre format, trop long, langue inconnue, traduction mal formée");

  // Un script tient lieu de Python : Windows ne lance pas un fichier texte nommé python.exe.
  if (process.platform !== "win32") {
    const cowork = join(d, "cowork");
    mkdirSync(join(cowork, "python", "bin"), { recursive: true });
    mkdirSync(join(cowork, "python", "lib", "python3.12", "site-packages", "faster_whisper"), { recursive: true });
    const catalogue = readFileSync(join(root, "gateway/src/atelier.ts"), "utf8");
    const cles = [...catalogue.matchAll(/cle: "([\w.-]+)"/g)].map((m) => m[1]);
    for (const c of cles) { mkdirSync(join(cowork, "dictee", `modele-${c}`), { recursive: true }); writeFileSync(join(cowork, "dictee", `modele-${c}`, "model.bin"), ""); }
    writeFileSync(join(cowork, "dictee", "pret.json"), "{}");
    const python = join(cowork, "python", "bin", "python3");
    writeFileSync(python, `#!${process.execPath}
const fs = require("node:fs");
fs.appendFileSync(${JSON.stringify(join(d, "lances"))}, process.pid + "\\n");
require("node:readline").createInterface({ input: process.stdin }).on("line", (l) => {
  const q = JSON.parse(l);
  const texte = fs.readFileSync(q.fichier).subarray(52).toString().replace(/\\0/g, "");
  if (texte === "MORT") process.exit(1);
  console.log("bruit d'une bibliothèque");
  setTimeout(() => console.log("@@HELIX@@" + JSON.stringify(texte === "PANNE" ? { erreur: "illisible" } : { texte: " " + texte + " ", langue: q.langue || "de" })), 30);
});
`);
    chmodSync(python, 0o755);
    const lances = () => (existsSync(join(d, "lances")) ? readFileSync(join(d, "lances"), "utf8").trim().split("\n") : []);
    const vit = (pid) => { try { process.kill(Number(pid), 0); return true; } catch { return false; } };

    const r = await Promise.all(["un", "deux", "trois"].map((x) => S.transcrirePhrase(wav(x), "")));
    assert.deepEqual(r.map((x) => x.texte), ["un", "deux", "trois"]);
    assert.equal(r[0].langue, "de");
    assert.equal(lances().length, 1);
    const foule = await Promise.allSettled(Array.from({ length: 7 }, () => S.transcrirePhrase(wav("x"), "fr")));
    assert.equal(foule.filter((x) => x.status === "rejected" && x.reason.statut === 429).length, 3);
    await refus(S.transcrirePhrase(wav("PANNE"), "fr"), 422);
    assert.equal((await S.transcrirePhrase(wav("encore"), "fr")).texte, "encore");
    assert.equal(lances().length, 1, "une phrase illisible n'arrête pas le processus");
    ok("un seul processus, réponses dans l'ordre, file bornée");

    await refus(S.transcrirePhrase(wav("MORT"), "fr"), 422);
    assert.equal((await S.transcrirePhrase(wav("revenu"), "fr")).texte, "revenu");
    assert.equal(lances().length, 2);
    await pause(900);
    assert.equal(vit(lances()[1]), false, "fermé au repos");
    assert.equal((await S.transcrirePhrase(wav("reprise"), "fr")).texte, "reprise");
    S.arreterEnPartant();
    await pause(200);
    assert.equal(lances().filter(vit).length, 0);
    assert.deepEqual(readdirSync(join(d, "dictee")), []);
    ok("relancé s'il meurt, fermé au repos et à l'arrêt, aucun son gardé");
  }
  console.log(`${n} groupes ok`);
} finally {
  S?.arreterEnPartant();
  await pause(100);
  rmSync(d, { recursive: true, force: true, maxRetries: 5 });
}
