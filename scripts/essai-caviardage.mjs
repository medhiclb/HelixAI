/**
 * Caviarder un document (28/12/2026, src/lib/caviardage, gateway/src/caviardage.ts),
 * avec le vrai code de l'écran dans Chrome et une instance jetable.
 *
 * Les secrets sont écrits en rouge dans les PDF d'essai, le reste en bleu : si
 * un seul pixel rouge survit, un cache est trop court ou manque ; si le bleu
 * disparaît, on cache trop. C'est un contrôle qui ne dépend pas des positions
 * que le code calcule. Les octets du résultat sont ensuite fouillés, flux
 * décompressés compris, et le fichier relu par pdf.js sous Node.
 *
 *   node scripts/essai-caviardage.mjs                 un instant
 *   HELIX_ESSAI_OCR=<dossier des *.traineddata>       essaie aussi une page scannée
 *   HELIX_ESSAI_GARDER=<dossier>                      garde les PDF et une image de chaque page
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer as serveurHttp } from "node:http";
import { createServer as serveurNet } from "node:net";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { deflateSync, inflateSync } from "node:zlib";
import { build } from "esbuild";
import { chromePresent, lancerChrome } from "./captures/cdp.mjs";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-caviardage-"));
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((okp) => { const s = serveurNet(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });

/* ---- Un PDF écrit à la main ------------------------------------------------- */
function pdfDe(objets, plus = "") {
  const parts = [Buffer.from("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  let position = parts[0].length;
  const places = [];
  const ecrire = (b) => { const x = Buffer.isBuffer(b) ? b : Buffer.from(b, "latin1"); parts.push(x); position += x.length; };
  objets.forEach((o, i) => {
    places.push(position);
    ecrire(`${i + 1} 0 obj\n`);
    if (typeof o === "string") ecrire(o);
    else {
      const donnees = o.brut ? Buffer.from(o.flux) : deflateSync(Buffer.from(o.flux, "latin1"));
      ecrire(`<< ${o.dico ?? ""} /Length ${donnees.length} ${o.brut ? "" : "/Filter /FlateDecode"} >>\nstream\n`);
      ecrire(donnees);
      ecrire("\nendstream");
    }
    ecrire("\nendobj\n");
  });
  const table = position;
  ecrire(`xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${places.map((x) => `${String(x).padStart(10, "0")} 00000 n \n`).join("")}`);
  ecrire(`trailer\n<< /Size ${objets.length + 1} /Root 1 0 R ${plus} >>\nstartxref\n${table}\n%%EOF\n`);
  return Buffer.concat(parts);
}
const ROUGE = "1 0 0 rg";
const BLEU = "0 0 1 rg";
const ligne = (x, y, ...bouts) => `BT /F1 12 Tf 1 0 0 1 ${x} ${y} Tm ${bouts.join(" ")} ET\n`;
const bleu = (s) => `${BLEU} (${s}) Tj`;
const rouge = (s) => `${ROUGE} (${s}) Tj`;

const MAIN = [
  // Coupés en deux fragments, avec changement de police au milieu, ou par un crénage.
  ligne(60, 780, bleu("Contact : "), rouge("claire.mar"), "/F2 12 Tf", rouge("tin@exemple.fr"), "/F1 12 Tf", bleu(" ou par courrier")),
  ligne(60, 760, bleu("Portable "), `${ROUGE} [(06 1) 40 (2 3) -20 (4 56) -300 (78)] TJ`, bleu(" le soir")),
  // Sur deux lignes.
  ligne(60, 740, bleu("Compte bancaire "), rouge("FR76 3000 6000 0112")),
  ligne(60, 725, rouge("3456 7890 189"), bleu(" chez nous")),
  ligne(60, 700, rouge("12 rue des Lilas")),
  ligne(60, 685, rouge("69003 Lyon")),
  ligne(60, 660, bleu("Assurance maladie "), rouge("2 69 05 49 588 157 80"), bleu(" et carte "), rouge("4111 1111 1111 1111")),
  ligne(60, 640, bleu("Dossier de Madame "), rouge("H\\351l\\350ne Dupont"), bleu(" suivi par nos soins")),
  // Le nom seul, plus loin, sans civilité et en capitales.
  ligne(60, 620, bleu("Relance de "), rouge("DUPONT"), bleu(" en mars")),
  // Le nom de famille dessiné avant le prénom ; le nom de la liste.
  `BT ${ROUGE} /F1 12 Tf 1 0 0 1 98 600 Tm (Martin) Tj 1 0 0 1 60 600 Tm (Claire) Tj ET\n`,
  // Faux gras : dessiné deux fois.
  ligne(60, 580, rouge("Karim Benali")) + ligne(60.3, 580, rouge("Karim Benali")),
  // Une lettre par case.
  [..."0612345678"].map((c, i) => ligne(60 + i * 18, 555, rouge(c))).join(""),
  // En diagonale, étiré, et à l'envers.
  `q 0.7071 0.7071 -0.7071 0.7071 330 480 cm BT /F1 14 Tf ${BLEU} (Suivi : ) Tj ${ROUGE} (paul.durand@exemple.fr) Tj ET Q\n`,
  `BT /F1 12 Tf 60 Tz 1.5 Tc 1 0 0 1 60 530 Tm ${BLEU} (Fixe ) Tj ${ROUGE} (04 78 00 00 01) Tj ET\n`,
  `q -1 0 0 -1 260 500 cm BT /F1 12 Tf ${ROUGE} (lea@exemple.fr) Tj ET Q\n`,
  // Coupé par un trait d'union en fin de ligne.
  ligne(60, 470, bleu("Le rapport remis par "), rouge("Karim Be-")),
  ligne(60, 455, rouge("nali"), bleu(" est joint")),
  // Montants, dates et numéros qui doivent rester.
  ligne(60, 420, bleu("Total 1 284,50 euros le 12/03/2026, facture 2026-0147, page 3 sur 8")),
].join("");

const annexe = `BT /F1 12 Tf 0 5 Td ${ROUGE} (annexe.secrete@exemple.fr) Tj ET`;
const SECRETS = [
  "claire.mar", "tin@exemple.fr", "3000 6000", "3456 7890", "FR76", "rue des Lilas", "69003", "588 157", "4111", "DUPONT", "Dupont", "Martin", "Claire", "Benali",
  "paul.durand", "04 78 00", "lea@", "annexe.secrete", "annot.secret", "champ.secret", "bulle-secrete", "titre-secret", "auteur-secret", "piece-secrete", "signet-secret", "xmp-secret", "calque-secret", "js-secret",
];
const pdfPiege = () => pdfDe([
  `<< /Type /Catalog /Pages 2 0 R /Outlines 14 0 R /Metadata 16 0 R /Names << /EmbeddedFiles << /Names [(piece-secrete.txt) 17 0 R] >> /JavaScript << /Names [(a) << /S /JavaScript /JS (app.alert\\("js-secret"\\)) >>] >> >> /AcroForm << /Fields [12 0 R] /DA (/F1 12 Tf 0 g) /DR << /Font << /F1 4 0 R >> >> >> /OCProperties << /OCGs [19 0 R] /D << /ON [19 0 R] >> >> >>`,
  "<< /Type /Pages /Count 3 /Kids [3 0 R 7 0 R 9 0 R] >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
  { flux: MAIN },
  // Page tournée, au bord coupé, avec un formulaire dessiné par sa propre matrice.
  "<< /Type /Page /Parent 2 0 R /Rotate 90 /MediaBox [0 0 595 842] /CropBox [20 30 575 812] /Resources << /Font << /F1 4 0 R >> /XObject << /X 11 0 R >> >> /Contents 8 0 R >>",
  { flux: ligne(60, 700, bleu("Page tournee, appeler le "), rouge("+33 6 12 34 56 78"), bleu(" avant midi")) + "q 1.5 0 0 1.5 60 500 cm /X Do Q\n" },
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> /Properties << /MC 19 0 R >> >> /Contents 10 0 R /Annots [12 0 R 13 0 R 18 0 R] >>",
  { flux: ligne(60, 700, bleu("Page avec annotations, sans rien d'autre a cacher ici")) + `/OC /MC BDC ${ligne(60, 640, bleu("Calque : "), rouge("calque-secret@exemple.fr"))} EMC\n` },
  { dico: "/Type /XObject /Subtype /Form /BBox [0 0 300 40] /Matrix [1 0 0 1 10 10] /Resources << /Font << /F1 4 0 R >> >>", flux: annexe },
  "<< /Type /Annot /Subtype /Widget /FT /Tx /T (champ) /V (champ.secret@exemple.fr) /DA (/F1 12 Tf 1 0 0 rg) /Rect [60 560 300 580] /P 9 0 R /F 4 /AP << /N 20 0 R >> >>",
  "<< /Type /Annot /Subtype /FreeText /Contents (annot.secret@exemple.fr) /DA (/F1 12 Tf 1 0 0 rg) /Rect [60 500 300 520] /P 9 0 R /F 4 /AP << /N 21 0 R >> >>",
  "<< /Type /Outlines /First 15 0 R /Last 15 0 R /Count 1 >>",
  "<< /Title (signet-secret) /Parent 14 0 R /Dest [3 0 R /Fit] >>",
  { brut: true, dico: "/Type /Metadata /Subtype /XML", flux: '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>xmp-secret</dc:title></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>' },
  "<< /Type /Filespec /F (piece-secrete.txt) /EF << /F 22 0 R >> >>",
  "<< /Type /Annot /Subtype /Text /Contents (bulle-secrete) /Rect [400 700 420 720] /P 9 0 R >>",
  "<< /Type /OCG /Name (calque-secret) >>",
  { dico: "/Type /XObject /Subtype /Form /BBox [0 0 240 20] /Resources << /Font << /F1 4 0 R >> >>", flux: `BT /F1 12 Tf 2 5 Td ${ROUGE} (champ.secret@exemple.fr) Tj ET` },
  { dico: "/Type /XObject /Subtype /Form /BBox [0 0 240 20] /Resources << /Font << /F1 4 0 R >> >>", flux: `BT /F1 12 Tf 2 5 Td ${ROUGE} (annot.secret@exemple.fr) Tj ET` },
  { dico: "/Type /EmbeddedFile", flux: "piece-secrete : le contenu" },
  "<< /Title (titre-secret) /Author (auteur-secret) /Producer (auteur-secret) >>",
], "/Info 23 0 R /ID [<00112233445566778899AABBCCDDEEFF> <00112233445566778899AABBCCDDEEFF>]");

/** Un document comme les gens en ont : polices embarquées, ligatures, justification, arabe, texte tourné. */
const PAGE_WEB = `<!doctype html><meta charset="utf-8"><style>@page{margin:15mm}body{font:15px "Times New Roman",Times,serif;color:rgb(0,0,255)}b{font-weight:normal;color:rgb(255,0,0)}p{margin:0 0 10px}.l{font-family:"Hoefler Text",Palatino,serif;font-variant-ligatures:common-ligatures;font-size:22px}</style>
<p class="l">Affaire de Mme <b>Griffith Fiaschi</b>, officier. Puis <b>Fiaschi</b> seul.</p>
<p style="text-align:justify;width:300px">Un texte justifié où figure <b>Karim Benali</b>, puis encore des mots, puis <b>karim.benali@exemple.fr</b> et la fin du paragraphe, assez longue pour bien étirer les espaces.</p>
<p style="letter-spacing:3px">Espacé : <b>Claire Martin</b> ici</p>
<p dir="rtl" lang="ar" style="font-size:20px">اسم الزبون <b>محمد العلوي</b> في المدينة</p>
<p style="font-style:italic;font-size:20px">Italique <b>Claire Martin</b> fin</p>
<div style="transform:rotate(-18deg);width:300px;margin-top:80px">Tourné <b>06 98 76 54 32</b> fin</div>
<p style="writing-mode:vertical-rl;position:absolute;right:20px;top:200px">Vertical <b>claire@exemple.fr</b> fin</p>
<p style="page-break-before:always">Une page sans rien à cacher.</p>`;

/** Tous les octets d'un PDF, flux décompressés compris. */
function octetsEnClair(pdf) {
  const parts = [pdf];
  for (let i = pdf.indexOf("stream"); i >= 0; i = pdf.indexOf("stream", i + 6)) {
    const debut = pdf[i + 6] === 13 ? i + 8 : i + 7;
    try { parts.push(inflateSync(pdf.subarray(debut), { finishFlush: 2 })); } catch { /* pas un flux compressé ainsi */ }
  }
  return Buffer.concat(parts);
}
function chercherSecrets(pdf, secrets) {
  const tout = octetsEnClair(pdf);
  const trouves = [];
  for (const s of secrets) {
    const formes = [Buffer.from(s, "latin1"), Buffer.from(s, "utf8"), Buffer.from(s, "utf16le"), Buffer.from(s, "utf16le").swap16(), Buffer.from(Buffer.from(s, "latin1").toString("hex")), Buffer.from(Buffer.from(s, "latin1").toString("hex").toUpperCase())];
    if (formes.some((f) => tout.includes(f))) trouves.push(s);
  }
  return trouves;
}

let p, chrome, local;
let journal = "";
try {
  /* ---- Les règles, sans écran --------------------------------------------------- */
  await build({ entryPoints: [join(root, "gateway/src/caviardageRegles.ts")], outfile: join(d, "regles.cjs"), bundle: true, platform: "node", format: "cjs", logLevel: "error" });
  const R = createRequire(import.meta.url)(join(d, "regles.cjs"));
  const vus = (texte, noms = []) => R.reperer(texte, R.variantes(noms)).map((r) => texte.slice(r.debut, r.fin));
  assert.deepEqual(vus("Compte FR76 3000 6000 0112\n3456 7890 189 ici"), ["FR76 3000 6000 0112\n3456 7890 189"]);
  assert.deepEqual(vus("Écrire à claire.martin@exemple\n.fr demain"), ["claire.martin@exemple\n.fr"]);
  assert.deepEqual(vus("E-mail\nclaire@exemple.fr\nTél."), ["claire@exemple.fr"], "deux lignes ne se recollent pas pour rien");
  assert.deepEqual(vus("12 rue des Lilas\n69003 Lyon"), ["12 rue des Lilas\n69003 Lyon"]);
  assert.deepEqual(vus("12 rue des Lilas\n69003 Lyon\nAssurance"), ["12 rue des Lilas\n69003 Lyon"]);
  assert.deepEqual(vus("de Mar-\ntin, hier", ["Martin"]), ["Mar-\ntin"]);
  assert.deepEqual(vus("Jean-\nPierre Roux", ["Jean-Pierre Roux"]), ["Jean-\nPierre", "Roux"]);
  assert.deepEqual(vus("HELENE MARTIN et Martin", ["Hélène Martin"]), ["HELENE MARTIN", "Martin"]);
  assert.deepEqual(vus("Tél. 06\u202f12\u202f34\u202f56\u202f78 ou 06‑12‑34‑56‑78"), ["06\u202f12\u202f34\u202f56\u202f78", "06‑12‑34‑56‑78"]);
  assert.deepEqual(vus("F R 7 6 3 0 0 0 6 0 0 0 0 1 1 2 3 4 5 6 7 8 9 0 1 8 9"), ["F R 7 6 3 0 0 0 6 0 0 0 0 1 1 2 3 4 5 6 7 8 9 0 1 8 9"]);
  assert.deepEqual(vus("Total 1 284,50 € le 12/03/2026, page 3 sur 8"), []);
  assert.deepEqual(R.nomsAnnonces(["Madame La Directrice", "Mme Claire Durand"]), ["Claire Durand", "Durand"]);
  const long = "Un paragraphe ordinaire avec des mots 12 34 et des chiffres.\n".repeat(1600);
  const t0 = Date.now();
  R.reperer(long, R.variantes(Array.from({ length: 300 }, (_, i) => `Prenom${i} Nomdefamille${i}`)));
  assert.ok(Date.now() - t0 < 3000, `page de 100 000 caractères : ${Date.now() - t0} ms`);
  ok("règles : deux lignes, trait d'union, une lettre par case, casse et accents, sans recoller à tort ni s'emballer");

  /* ---- L'instance ------------------------------------------------------------------ */
  const recuLocal = [];
  let reponseLocale = '["Zoé Quelconque", "Personne Inventée"]';
  local = serveurHttp(async (req, res) => {
    let b = "";
    for await (const m of req) b += m;
    const langue = /\/([a-z_]{3,12})\.traineddata$/.exec(req.url)?.[1];
    if (langue) {
      const f = join(process.env.HELIX_ESSAI_OCR ?? "", `${langue}.traineddata`);
      if (!process.env.HELIX_ESSAI_OCR || !existsSync(f)) return res.writeHead(404).end();
      return res.end(readFileSync(f));
    }
    res.setHeader("Content-Type", "application/json");
    if (req.url.endsWith("/models")) return res.end(JSON.stringify({ object: "list", data: [{ id: "essai-local", object: "model" }] }));
    recuLocal.push(b);
    res.end(JSON.stringify({ choices: [{ index: 0, message: { role: "assistant", content: reponseLocale }, finish_reason: "stop" }] }));
  });
  const recuDistant = [];
  const distant = serveurHttp(async (req, res) => {
    let b = "";
    for await (const m of req) b += m;
    if (b) recuDistant.push(b);
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ object: "list", data: [{ id: "essai-distant", object: "model" }] }));
  });
  for (const s of [local, distant]) await new Promise((r) => s.listen(0, "127.0.0.1", r));
  distant.unref();
  const ecran = join(d, "ecran");
  mkdirSync(ecran);
  await Promise.all([
    build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" }),
    build({
      stdin: { contents: 'import * as D from "./src/lib/caviardage/document.ts"; import { setSessionToken } from "./src/lib/endpoint.ts"; Object.assign(window, { D, setSessionToken });', resolveDir: root, loader: "ts" },
      outdir: join(ecran, "assets"), entryNames: "essai", bundle: true, splitting: true, platform: "browser", format: "esm", alias: { "@": join(root, "src") },
      define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' }, loader: { ".png": "empty", ".svg": "empty", ".css": "empty" }, logLevel: "error",
    }),
  ]);
  writeFileSync(join(ecran, "index.html"), '<!doctype html><html><head><meta charset="utf-8"><script type="module" src="./assets/essai.js"></script></head><body></body></html>');
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }, { id: "distant", label: "Distant", baseUrl: `http://127.0.0.1:${distant.address().port}/v1`, pays: "FR" }] }));
  const lancer = async (moteur) => {
    const port = await portLibre();
    p = spawn(process.execPath, [join(d, "gateway.cjs")], {
      cwd: root,
      env: {
        ...process.env, HOME: join(d, "h"), USERPROFILE: join(d, "h"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "data"), HELIX_WORKSPACE: join(d, "e"), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(port),
        HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1", HELIX_EXO_URL: "http://127.0.0.1:9/v1", HELIX_SANS_MISE_A_JOUR: "1", HELIX_INTERFACE_DIR: ecran, HELIX_OCR_URL: `http://127.0.0.1:${local.address().port}`,
        ...(moteur ? { HELIX_MOTEUR_URL: `http://127.0.0.1:${local.address().port}/v1`, HELIX_MOTEUR_NOM: "Moteur d'essai" } : {}),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    p.stdout.on("data", (b) => (journal += b));
    p.stderr.on("data", (b) => (journal += b));
    const G = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 100; i++) { try { await fetch(`${G}/health`); return G; } catch { await attendre(100); } }
    throw new Error(`la passerelle ne démarre pas\n${journal.slice(-2000)}`);
  };
  let G = await lancer(true);
  const jeton = readFileSync(join(d, "data/instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${jeton}`, "X-Helix-Langue": "fr" };
  const compte = await (await fetch(`${G}/helix/auth/create`, { method: "POST", headers: h, body: JSON.stringify({ fullName: "Alice Essai", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" }) })).json();
  const A = { ...h, "X-Helix-Session": compte.session.token };
  const appel = async (chemin, corps, entetes = A) => { const r = await fetch(G + chemin, { method: "POST", headers: entetes, body: typeof corps === "string" ? corps : JSON.stringify(corps) }); return { statut: r.status, corps: await r.json().catch(() => ({})) }; };
  assert.equal((await appel("/helix/anonymisation/noms", { noms: ["Claire Martin", "Karim Benali", "محمد العلوي"] })).statut, 200);

  assert.equal((await appel("/helix/caviardage/reperer", { pages: [["x"]] }, h)).statut, 401);
  assert.equal((await appel("/helix/caviardage/noms", { texte: "x" }, h)).statut, 401);
  assert.equal((await fetch(`${G}/helix/caviardage/reperer`, { headers: A })).status, 404);
  for (const mauvais of ["{", "[]", {}, { pages: "x" }, { pages: ["x"] }, { pages: [[1]] }, { pages: [["x"]], noms: [3] }]) assert.equal((await appel("/helix/caviardage/reperer", mauvais)).statut, 400, JSON.stringify(mauvais));
  assert.equal((await appel("/helix/caviardage/reperer", { pages: Array.from({ length: 201 }, () => ["x"]) })).statut, 413);
  assert.equal((await appel("/helix/caviardage/reperer", { pages: [["x".repeat(100_001)]] })).statut, 413);
  const deux = await appel("/helix/caviardage/reperer", { pages: [["Bonjour Mme Zélie Tartempion"], ["Rappeler Tartempion"]] });
  assert.deepEqual(deux.corps.elements.map((e) => [e.page, e.categorie]), [[0, "PERSONNE"], [1, "PERSONNE"]], "un nom annoncé page 1 est cherché page 2");
  assert.ok(!JSON.stringify(deux.corps).includes("Tartempion"), "la réponse ne porte que des positions");
  // Le modèle est relevé après le démarrage : quelques essais.
  let lu;
  for (let i = 0; i < 40; i++) { lu = await appel("/helix/caviardage/noms", { texte: "Vu avec Zoé Quelconque." }); if (lu.corps.modele !== "absent") break; await attendre(250); }
  assert.deepEqual(lu.corps, { modele: "lu", noms: ["Zoé Quelconque"] }, "un nom absent du texte n'est pas gardé");
  reponseLocale = "Je ne sais pas.";
  assert.equal((await appel("/helix/caviardage/noms", { texte: "Vu avec Zoé Quelconque." })).corps.modele, "echec", "une lecture ratée se dit");
  assert.equal(recuDistant.length, 0, "un modèle distant ne reçoit jamais le texte");
  ok("instance : séance exigée, demandes bornées, positions seulement, modèle de l'instance seulement");

  if (!chromePresent()) console.log("SAUTÉ : Chrome absent, le dessin des pages ne peut pas être essayé");
  else {
    chrome = await lancerChrome({ langue: "fr", densite: 1 });
    const garder = process.env.HELIX_ESSAI_GARDER;
    if (garder) mkdirSync(garder, { recursive: true });
    await chrome.aller("about:blank");
    await chrome.eval(`document.documentElement.innerHTML = ${JSON.stringify(PAGE_WEB)}`);
    await attendre(300);
    const web = Buffer.from((await chrome.envoyer("Page.printToPDF", { preferCSSPageSize: true, printBackground: true })).data, "base64");
    await chrome.avantChaquePage(`try { localStorage.setItem("helix:langue", "fr"); localStorage.setItem("helix:instance", ${JSON.stringify(JSON.stringify({ url: G, remote: false, token: jeton }))}); } catch {}`);
    const ouvrirPage = async () => { await chrome.aller(`${G}/`); await chrome.attendreQue("window.D"); await chrome.eval(`setSessionToken(${JSON.stringify(compte.session.token)})`); };
    await ouvrirPage();

    /** Le vrai parcours : ouvrir, lire, repérer, produire. Rend le PDF, les zones, et le décompte de couleurs avant et après. */
    const caviarder = async (pdf, { noms = [], mots = [], scans = false, sansZones = false } = {}) => {
      const r = await chrome.eval(`(async () => {
        const octets = Uint8Array.from(atob(${JSON.stringify(pdf.toString("base64"))}), (c) => c.charCodeAt(0));
        const fichier = new File([octets], "essai.pdf");
        const doc = await D.ouvrir(fichier);
        const pages = [];
        for (let n = 1; n <= doc.nombre; n++) {
          let page = await D.lirePage(doc, n);
          if (${scans} && page.scan) page = (await D.lireLeScan(doc, page)) ?? page;
          pages.push(page);
        }
        const zones = ${sansZones} ? [] : [...await D.reperer(pages, ${JSON.stringify(noms)}), ...${JSON.stringify(mots)}.flatMap((m) => D.chercherPartout(pages, m))];
        const caches = new Map();
        for (const z of zones) caches.set(z.page, [...(caches.get(z.page) ?? []), ...z.quads]);
        const compter = (canvas) => {
          const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
          let rouge = 0, bleu = 0;
          for (let i = 0; i < data.length; i += 4) { const [r, v, b] = [data[i], data[i + 1], data[i + 2]]; if (r > 110 && r - b > 70 && r - v > 70) rouge++; if (b > 110 && b - r > 70 && b - v > 70) bleu++; }
          return { rouge, bleu };
        };
        const avant = [];
        for (let n = 1; n <= doc.nombre; n++) { const { canvas } = await D.dessiner(doc, n, 200 / 72); avant.push(compter(canvas)); }
        const sortie = await D.produire(doc, caches);
        const relu = await D.ouvrir(new File([sortie], "sortie.pdf"));
        const apres = [], images = [];
        for (let n = 1; n <= relu.nombre; n++) { const { canvas } = await D.dessiner(relu, n, 200 / 72); apres.push(compter(canvas)); images.push(${Boolean(garder)} ? canvas.toDataURL("image/png") : ""); }
        const lus = new Uint8Array(await sortie.arrayBuffer());
        let binaire = ""; for (let i = 0; i < lus.length; i += 32768) binaire += String.fromCharCode(...lus.subarray(i, i + 32768));
        return { pdf: btoa(binaire), zones: zones.map((z) => ({ page: z.page, categorie: z.categorie, texte: z.texte, quads: z.quads })), avant, apres, images, tailles: pages.map((x) => [x.largeur, x.hauteur]), scans: pages.map((x) => x.scan), images0: pages.map((x) => x.images), vues: pages.map((x) => x.vues.map((v) => v.texte)) };
      })()`);
      return { ...r, sortie: Buffer.from(r.pdf, "base64") };
    };
    const garderTout = (nom, avant, r) => {
      if (!garder) return;
      writeFileSync(join(garder, `${nom}-avant.pdf`), avant);
      writeFileSync(join(garder, `${nom}-apres.pdf`), r.sortie);
      r.images.forEach((im, i) => writeFileSync(join(garder, `${nom}-${i + 1}.png`), Buffer.from(im.split(",")[1], "base64")));
      writeFileSync(join(garder, `${nom}.json`), JSON.stringify({ zones: r.zones, vues: r.vues }, null, 1));
    };
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const controler = async (nom, avant, r, pages) => {
      garderTout(nom, avant, r);
      const decompte = JSON.stringify({ avant: r.avant, apres: r.apres });
      r.avant.forEach((c, i) => {
        assert.equal(r.apres[i].rouge, 0, `${nom}, page ${i + 1} : ${r.apres[i].rouge} pixel(s) de secret encore visibles\n${decompte}\n${JSON.stringify(r.zones.map((z) => [z.page, z.texte]))}`);
        if (c.bleu > 0) assert.ok(r.apres[i].bleu > c.bleu * 0.85, `${nom}, page ${i + 1} : trop caché\n${decompte}`);
      });
      const chargement = pdfjs.getDocument({ data: new Uint8Array(r.sortie), verbosity: 0 });
      const doc = await chargement.promise;
      assert.equal(doc.numPages, pages);
      for (let i = 1; i <= pages; i++) {
        const page = await doc.getPage(i);
        assert.equal((await page.getTextContent()).items.length, 0);
        assert.equal((await page.getAnnotations()).length, 0);
        const { width, height } = page.getViewport({ scale: 1 });
        assert.ok(Math.abs(width - r.tailles[i - 1][0]) < 1 && Math.abs(height - r.tailles[i - 1][1]) < 1, "même format de page");
      }
      assert.equal(await doc.getAttachments(), null);
      assert.equal(await doc.getOutline(), null);
      assert.ok(!r.sortie.includes("/Info") && !r.sortie.includes("/Metadata") && !r.sortie.includes("/Font"));
      await chargement.destroy();
    };

    const piege = pdfPiege();
    const absents = SECRETS.filter((s) => !chercherSecrets(piege, [s]).length);
    assert.deepEqual(absents, [], "l'essai cherche des secrets qui sont bien dans l'original");
    const r1 = await caviarder(piege);
    await controler("piege", piege, r1, 3);
    assert.deepEqual(chercherSecrets(r1.sortie, SECRETS), []);
    assert.ok(r1.avant.every((c) => c.rouge > 100), "chaque page d'essai porte du rouge");
    ok("PDF piégé : fragments, deux lignes, ordre inversé, faux gras, diagonale, page tournée, formulaire, annotations ; plus un pixel de secret, plus un octet");

    const temoin = await caviarder(piege, { sansZones: true });
    assert.ok(temoin.apres[0].rouge > 1000, "sans cache, les secrets se voient : l'essai mesure bien quelque chose");
    assert.deepEqual(chercherSecrets(temoin.sortie, SECRETS), [], "même sans cache, aucun texte ni métadonnée ne passe");

    const r2 = await caviarder(web, { mots: ["griffith fiaschi", "محمد العلوي"] });
    await controler("web", web, r2, 2);
    ok("PDF d'un navigateur : ligatures, justification, lettres espacées, italique, arabe, texte tourné et vertical");

    const mots = await chrome.eval(`(async () => {
      const octets = Uint8Array.from(atob(${JSON.stringify(piege.toString("base64"))}), (c) => c.charCodeAt(0));
      const doc = await D.ouvrir(new File([octets], "essai.pdf"));
      const pages = [await D.lirePage(doc, 1)];
      const n = (m) => D.chercherPartout(pages, m).map((z) => z.texte);
      return { accents: n("helene dupont"), partiel: n("Mart"), coupe: n("karim benali"), vide: n("  "), nom: D.nomPropose("CV_Hélène DUPONT-2026.pdf", ["Hélène Dupont", "de"]), seul: D.nomPropose("Dupont.pdf", ["Dupont"]) };
    })()`);
    assert.deepEqual(mots.accents, ["Hélène Dupont"]);
    assert.deepEqual(mots.partiel, []);
    assert.equal(mots.coupe.length, 2, JSON.stringify(mots.coupe));
    assert.deepEqual(mots.vide, []);
    assert.equal(mots.nom, "CV_2026 (caviardé).pdf");
    assert.equal(mots.seul, "document (caviardé).pdf");
    ok("un mot à soi : accents, casse et coupures sans importance, mots entiers ; le nom du fichier perd ce qui est masqué");

    const refus = await chrome.eval(`(async () => {
      const essayer = async (octets) => { try { await D.ouvrir(new File([octets], "x.pdf")); return "ouvert"; } catch (e) { return e.message; } };
      const bon = new Blob([Uint8Array.from(atob(${JSON.stringify(piege.toString("base64"))}), (c) => c.charCodeAt(0))]);
      return { faux: await essayer("pas un pdf"), relu: await D.relire(bon, 3), pages: await D.relire(new Blob([Uint8Array.from(atob(${JSON.stringify(r1.pdf)}), (c) => c.charCodeAt(0))]), 2) };
    })()`);
    assert.match(refus.faux, /illisible/);
    assert.equal(refus.relu, false, "la relecture refuse un PDF qui garde du texte");
    assert.equal(refus.pages, false, "et un mauvais nombre de pages");
    ok("la relecture finale refuse un fichier qui garde du texte ou perd une page");

    if (process.env.HELIX_ESSAI_OCR) {
      // Un scan : la même page, en image seulement.
      const scan = Buffer.from((await caviarder(web, { sansZones: true })).pdf, "base64");
      const r3 = await caviarder(scan, { scans: true, mots: ["Griffith Fiaschi"] });
      garderTout("scan", scan, r3);
      assert.deepEqual(r3.scans, [true, true]);
      assert.ok(r3.zones.some((z) => /Karim/.test(z.texte)) && r3.zones.some((z) => /karim.benali@/.test(z.texte)), JSON.stringify(r3.zones.map((z) => z.texte)));
      assert.ok(r3.apres[0].rouge < r3.avant[0].rouge * 0.75, JSON.stringify([r3.avant, r3.apres]));
      ok(`page scannée lue par l'instance : ${r3.zones.length} éléments proposés`);
    } else console.log("SAUTÉ : page scannée (HELIX_ESSAI_OCR non donné)");
  }

  /* ---- Ce qui reste derrière ----------------------------------------------------------- */
  const fichiers = (dossier) => readdirSync(dossier).flatMap((f) => { const x = join(dossier, f); return statSync(x).isDirectory() ? fichiers(x) : [x]; });
  const traces = ["Tartempion", "Quelconque", "claire.mar", "3000 6000", "Fiaschi", "annexe.secrete"];
  for (const f of fichiers(join(d, "data"))) { const b = readFileSync(f); for (const s of traces) assert.ok(!b.includes(s), `${s} dans ${f}`); }
  for (const s of traces) assert.ok(!journal.includes(s), `${s} dans la sortie de l'instance`);
  const audit = fichiers(join(d, "data")).filter((f) => /journal|audit/.test(f)).map((f) => readFileSync(f, "utf8")).join("\n");
  assert.match(audit, /caviardage\.repere/);
  assert.equal(recuDistant.length, 0);
  ok("rien n'est gardé : ni texte ni nom dans les données, le journal ou la sortie de l'instance");
  console.log(`\n${n} contrôles réussis`);
} catch (err) {
  console.error(journal.slice(-1500));
  throw err;
} finally {
  await chrome?.fermerTout();
  local?.close();
  p?.kill();
  await attendre(200);
  rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(0);
