/**
 * Word et PowerPoint écrits par la passerelle, sans l'atelier (08/12/2026) :
 * `node scripts/essai-ooxml.mjs`. Ni Electron, ni modèle, ni Python exigé.
 *
 *  - un .docx et un .pptx sont produits (gateway/src/ooxml.ts), puis relus :
 *    l'archive zip entrée par entrée (en-têtes, CRC32, tailles), le
 *    `[Content_Types].xml`, chaque relation interne qui doit viser une partie
 *    présente, chaque `r:id` qui doit exister, et chaque partie XML bien formée ;
 *  - le texte d'un modèle piégé (`<script>`, `&`, `]]>`, caractères de contrôle,
 *    lien `javascript:`) n'en sort qu'échappé ;
 *  - sans atelier, `bureau__creer_docx` et `bureau__creer_pptx` sont offerts et
 *    écrivent dans le dossier de travail seulement ; la route `POST /helix/docx`
 *    est sous séance, et l'écran a son bouton « Word ».
 *
 * Contrôles en plus quand la machine les a (facultatifs) : `unzip -t`,
 * `xmllint`, la relecture par le `zipfile` de Python, et une conversion en PDF
 * par LibreOffice (`soffice`).
 *
 * Vu le 08/12/2026 dans l'aperçu de macOS (qlmanage) : titres, listes
 * imbriquées et numérotées, tableau, code, arabe et japonais pour le .docx ;
 * diapositive de titre, puces, sous-points, diapositive chargée réduite, arabe
 * à droite pour le .pptx.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, posix } from "node:path";
import { pathToFileURL } from "node:url";
import { crc32 as crcNode, inflateRawSync } from "node:zlib";

const o = await import(pathToFileURL(resolve("gateway/src/ooxml.ts")).href);

/* ------------------------------ relire l'archive ------------------------------ */

/** Les entrées d'un zip, relues sans la bibliothèque qui l'a écrit : CRC et tailles vérifiés. */
function lireZip(zip) {
  const fin = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(fin >= 0, "fin de répertoire central présente");
  const nombre = zip.readUInt16LE(fin + 10);
  const tailleRep = zip.readUInt32LE(fin + 12);
  let p = zip.readUInt32LE(fin + 16);
  assert.equal(p + tailleRep, fin, "répertoire central juste avant la fin");
  const entrees = new Map();
  const ordre = [];
  for (let k = 0; k < nombre; k++) {
    assert.equal(zip.readUInt32LE(p), 0x02014b50, "entrée du répertoire central");
    const methode = zip.readUInt16LE(p + 10);
    const crc = zip.readUInt32LE(p + 16);
    const comprime = zip.readUInt32LE(p + 20);
    const brut = zip.readUInt32LE(p + 24);
    const lNom = zip.readUInt16LE(p + 28);
    const lExtra = zip.readUInt16LE(p + 30);
    const lComm = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const nom = zip.subarray(p + 46, p + 46 + lNom).toString("utf8");
    p += 46 + lNom + lExtra + lComm;

    assert.equal(zip.readUInt32LE(local), 0x04034b50, `en-tête local de ${nom}`);
    assert.equal(zip.readUInt32LE(local + 14), crc, `CRC identique dans les deux en-têtes (${nom})`);
    const debut = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const donnees = zip.subarray(debut, debut + comprime);
    assert.ok([0, 8].includes(methode), `méthode connue (${nom})`);
    const contenu = methode === 8 ? inflateRawSync(donnees) : Buffer.from(donnees);
    assert.equal(contenu.length, brut, `taille décompressée (${nom})`);
    assert.equal(crcNode(contenu) >>> 0, crc, `CRC32 juste (${nom})`);
    assert.ok(!entrees.has(nom), `pas de doublon (${nom})`);
    entrees.set(nom, contenu.toString("utf8"));
    ordre.push(nom);
  }
  return { entrees, ordre };
}

/**
 * XML bien formé, contrôlé à la main : balises équilibrées, attributs entre
 * guillemets et sans `<`, entités connues seulement, aucun `<` ni `]]>` dans le texte.
 */
function bienForme(xml, nom) {
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'), `déclaration XML (${nom})`);
  assert.doesNotMatch(xml, /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/u, `aucun caractère interdit (${nom})`);
  const corps = xml.slice(xml.indexOf("?>") + 2);
  const pile = [];
  const jeton = /<([^>]*)>|([^<]+)/g;
  let racines = 0;
  for (const m of corps.matchAll(jeton)) {
    if (m[2] !== undefined) {
      const texte = m[2];
      assert.doesNotMatch(texte, /]]>/, `pas de « ]]> » brut (${nom})`);
      assert.doesNotMatch(texte, /&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/, `entités valides dans le texte (${nom})`);
      if (!pile.length) assert.equal(texte.trim(), "", `aucun texte hors de la racine (${nom})`);
      continue;
    }
    const balise = m[1];
    assert.doesNotMatch(balise, /</, `pas de « < » dans une balise (${nom})`);
    if (balise.startsWith("/")) {
      assert.equal(pile.pop(), balise.slice(1).trim(), `fermeture attendue (${nom})`);
      continue;
    }
    const auto = balise.endsWith("/");
    const contenu = auto ? balise.slice(0, -1) : balise;
    const nomBalise = /^([A-Za-z_][\w.:-]*)/.exec(contenu)?.[1];
    assert.ok(nomBalise, `nom de balise (${nom}) : ${balise.slice(0, 60)}`);
    const attributs = contenu.slice(nomBalise.length);
    const reste = attributs.replace(/\s+[A-Za-z_][\w.:-]*="[^"<]*"/g, "").replace(/\s+[A-Za-z_][\w.:-]*='[^'<]*'/g, "");
    assert.equal(reste.trim(), "", `attributs bien écrits (${nom}) : ${balise.slice(0, 80)}`);
    for (const v of attributs.matchAll(/="([^"]*)"/g)) assert.doesNotMatch(v[1], /&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/, `entités valides dans un attribut (${nom})`);
    if (!pile.length) racines++;
    if (!auto) pile.push(nomBalise);
  }
  assert.equal(pile.length, 0, `toutes les balises fermées (${nom})`);
  assert.equal(racines, 1, `une seule racine (${nom})`);
}

/** Le paquet OPC : types, relations, cibles présentes, identifiants référencés. */
function paquet(zip, principal) {
  const { entrees, ordre } = lireZip(zip);
  assert.equal(ordre[0], "[Content_Types].xml", "[Content_Types].xml en tête");
  for (const [nom, xml] of entrees) if (/\.(xml|rels)$/.test(nom)) bienForme(xml, nom);

  const types = entrees.get("[Content_Types].xml");
  const defauts = new Map([...types.matchAll(/<Default Extension="([^"]+)" ContentType="([^"]+)"\/>/g)].map((m) => [m[1], m[2]]));
  const surcharges = new Map([...types.matchAll(/<Override PartName="([^"]+)" ContentType="([^"]+)"\/>/g)].map((m) => [m[1], m[2]]));
  assert.equal(defauts.get("rels"), "application/vnd.openxmlformats-package.relationships+xml");
  for (const partie of surcharges.keys()) assert.ok(entrees.has(partie.slice(1)), `partie déclarée présente : ${partie}`);
  for (const nom of entrees.keys()) {
    if (nom === "[Content_Types].xml") continue;
    assert.ok(surcharges.has(`/${nom}`) || defauts.has(nom.split(".").pop()), `type connu pour ${nom}`);
  }
  assert.ok(surcharges.has(`/${principal}`), `partie principale typée : ${principal}`);

  // Chaque fichier de relations : identifiants uniques, cibles internes présentes, r:id de la partie source existants.
  for (const [nom, xml] of entrees) {
    if (!nom.endsWith(".rels")) continue;
    const dossierRels = posix.dirname(nom);
    const source = posix.join(posix.dirname(dossierRels), posix.basename(nom, ".rels"));
    const base = nom === "_rels/.rels" ? "" : posix.dirname(source);
    const ids = new Set();
    for (const m of xml.matchAll(/<Relationship Id="([^"]+)" Type="([^"]+)" Target="([^"]+)"( TargetMode="External")?\/>/g)) {
      assert.ok(!ids.has(m[1]), `identifiant unique ${m[1]} (${nom})`);
      ids.add(m[1]);
      if (m[4]) {
        assert.match(m[3], /^(https?:\/\/|mailto:)/, `lien externe http, https ou mailto seulement (${nom})`);
        continue;
      }
      const cible = posix.normalize(posix.join(base, m[3]));
      assert.ok(entrees.has(cible), `cible présente : ${cible} (${nom})`);
    }
    if (nom !== "_rels/.rels") {
      assert.ok(entrees.has(source), `source des relations présente : ${source}`);
      for (const r of entrees.get(source).matchAll(/\br:(?:id|embed)="([^"]+)"/g)) assert.ok(ids.has(r[1]), `r:id ${r[1]} défini (${source})`);
    }
  }
  const racine = entrees.get("_rels/.rels");
  assert.match(racine, new RegExp(`/officeDocument" Target="${principal.replace(/\./g, "\\.")}"`), "relation officeDocument");
  return entrees;
}

/* ----------------------------------- Word ------------------------------------- */

const PIEGE = [
  "# Rapport <script>alert(1)</script>",
  "",
  "Texte **gras** et *italique* & ~~barré~~ avec `code <b>` et [lien](https://exemple.fr/?a=1&b=2) et [mal](javascript:alert(1)).",
  "Ligne deux ]]> fin \u0001 ￿ \uD800 <![CDATA[x]]>",
  "",
  "- un",
  "  - sous-un",
  "    1. profond",
  "- deux",
  "",
  "1. premier",
  "2. second",
  "",
  "1. repart",
  "",
  "| Nom | Valeur <x> |",
  "|---|---|",
  "| a & b | **1** |",
  "",
  "> Citation",
  "",
  "```",
  '  if (a < b && c) { return "]]>"; }',
  "```",
  "",
  "---",
  "",
  "هذا نص عربي **عريض**.",
  "",
  "日本語のテキスト。",
].join("\n");

const docx = o.markdownVersDocx('Titre "à part" & <co>', PIEGE, "fr");
const w = paquet(docx, "word/document.xml");
const doc = w.get("word/document.xml");
assert.doesNotMatch(doc, /<script|<b>|<x>|<co>|<!\[CDATA/i, "aucune balise du modèle dans le document");
assert.match(doc, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.match(doc, /\]\]&gt; fin/, "« ]]> » échappé");
assert.match(doc, /a &amp; b/);
assert.match(doc, /Titre "à part" &amp; &lt;co&gt;/);
assert.doesNotMatch(doc, /\u0001|￿/u, "caractères de contrôle retirés");
assert.match(doc, /\[mal\]\(javascript:alert\(1\)/, "un lien javascript: reste du texte");
assert.doesNotMatch(w.get("word/_rels/document.xml.rels"), /javascript:/i);
assert.match(w.get("word/_rels/document.xml.rels"), /Target="https:\/\/exemple\.fr\/\?a=1&amp;b=2" TargetMode="External"/);
assert.match(doc, /<w:hyperlink r:id="rIdLien1" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"\/><\/w:rPr><w:t xml:space="preserve">lien<\/w:t>/);
assert.match(doc, /<w:pStyle w:val="Title"\/>/, "titre à part en tête");
assert.match(doc, /<w:pStyle w:val="Heading1"\/>/);
assert.match(doc, /<w:b\/><w:bCs\/><\/w:rPr><w:t xml:space="preserve">gras/);
assert.match(doc, /<w:i\/><w:iCs\/><\/w:rPr><w:t xml:space="preserve">italique/);
assert.match(doc, /<w:strike\/>/);
assert.match(doc, /<w:rStyle w:val="CodeEnLigne"\/><\/w:rPr><w:t xml:space="preserve">code &lt;b&gt;/);
assert.match(doc, /<w:tbl>.*<w:tblHeader\/>.*a &amp; b.*<\/w:tbl>/s, "tableau avec ligne d'en-tête");
assert.match(doc, /<w:pStyle w:val="Code"\/><\/w:pPr><w:r><w:t xml:space="preserve">  if \(a &lt; b &amp;&amp; c\)/, "code gardé tel quel, retrait compris");
assert.match(doc, /<w:pStyle w:val="Quote"\/>/);
assert.match(doc, /<w:pStyle w:val="Separateur"\/>/);
assert.match(doc, /<w:numPr><w:ilvl w:val="1"\/><w:numId w:val="1"\/><\/w:numPr>/, "sous-puce au niveau 1");
assert.match(doc, /<w:numPr><w:ilvl w:val="2"\/><w:numId w:val="2"\/><\/w:numPr>/, "liste numérotée imbriquée");
// Deux listes numérotées séparées : chacune sa définition, donc chacune repart de 1.
const numerotation = w.get("word/numbering.xml");
assert.equal((numerotation.match(/<w:abstractNum /g) ?? []).length, 4, "puces + trois listes numérotées");
assert.match(doc, /<w:numId w:val="3"\/>.*<w:numId w:val="3"\/>.*<w:numId w:val="4"\/>/s);
assert.match(doc, /<w:pPr><w:bidi\/><\/w:pPr><w:r><w:t xml:space="preserve">هذا/, "paragraphe arabe de droite à gauche");
assert.doesNotMatch(doc.split("هذا")[0].slice(-200), /<w:bidi\/>.*<w:bidi\/>/s);
assert.doesNotMatch(doc, /<w:bidi\/><\/w:pPr><w:r><w:t xml:space="preserve">日本/, "le japonais reste de gauche à droite");
assert.match(doc, /<w:pgSz w:w="11906" w:h="16838"\/>/, "A4");
assert.match(w.get("word/styles.xml"), /<w:lang w:val="fr-FR" w:bidi="ar-SA"\/>/);
assert.match(w.get("docProps/core.xml"), /<dc:title>Titre "à part" &amp; &lt;co&gt;<\/dc:title>/);

// Un document arabe : section de droite à gauche, langue arabe, tableau dans le même sens.
const ar = paquet(o.markdownVersDocx("تقرير", "# تقرير\n\n| أ | ب |\n|---|---|\n| 1 | 2 |", "ar"), "word/document.xml");
assert.match(ar.get("word/document.xml"), /<w:bidi\/><\/w:sectPr>/);
assert.match(ar.get("word/document.xml"), /<w:bidiVisual\/>/);
assert.match(ar.get("word/styles.xml"), /w:val="ar-SA"/);
assert.equal((ar.get("word/document.xml").match(/تقرير/g) ?? []).length, 1, "titre déjà en tête non répété");
// Une langue inattendue ne passe pas dans le XML.
assert.match(paquet(o.markdownVersDocx("t", "x", '"><x'), "word/document.xml").get("word/styles.xml"), /w:val="fr-FR"/);

/* --------------------------------- PowerPoint ---------------------------------- */

const diapos = [
  { titre: "Contexte <script>", points: ["- Premier **gras** & ]]>", "  sous-point", "Code `x<y`"], notes: "Dire <bonjour>.\nPuis & conclure." },
  { titre: "Diapositive chargée", points: Array.from({ length: 16 }, (_v, i) => `Point ${i + 1} : un texte assez long pour remplir une bonne partie de la largeur, et même davantage.`) },
  { titre: "عنوان عربي", points: ["نقطة أولى"] },
  { titre: "Sans puces", points: [] },
];
const pptx = o.diapositivesVersPptx("Présentation & <démo>", diapos, "fr");
const p = paquet(pptx, "ppt/presentation.xml");
const pres = p.get("ppt/presentation.xml");
assert.match(pres, /<p:sldSz cx="12192000" cy="6858000"\/>/, "16:9");
assert.equal((pres.match(/<p:sldId /g) ?? []).length, 5, "titre + quatre diapositives");
assert.match(pres, /<p:notesMasterIdLst>/, "masque des notes déclaré");
assert.ok(p.has("ppt/notesSlides/notesSlide2.xml") && !p.has("ppt/notesSlides/notesSlide3.xml"), "notes sur la seule diapositive qui en a");
assert.match(p.get("ppt/slides/slide1.xml"), /<p:ph type="ctrTitle"\/>.*Présentation &amp; &lt;démo&gt;/s);
assert.match(p.get("ppt/slides/_rels/slide1.xml.rels"), /slideLayout1\.xml/);
const d2 = p.get("ppt/slides/slide2.xml");
assert.match(d2, /Contexte &lt;script&gt;/);
assert.match(d2, /<a:t>Premier <\/a:t><\/a:r><a:r><a:rPr lang="fr-FR" sz="\d+" b="1" dirty="0"\/><a:t>gras<\/a:t>/, "puce sans son tiret, gras gardé");
assert.match(d2, /<a:t> &amp; \]\]&gt;<\/a:t>/);
assert.match(d2, /<a:pPr lvl="1"\/>.*sous-point/s, "sous-point au niveau 1");
assert.match(d2, /<a:latin typeface="Consolas"\/>.*x&lt;y/s);
assert.match(p.get("ppt/notesSlides/notesSlide2.xml"), /Dire &lt;bonjour&gt;\..*Puis &amp; conclure\./s);
const taille = (xml) => Number(/<p:ph idx="1"\/>.*?sz="(\d+)"/s.exec(xml)?.[1]);
assert.ok(taille(p.get("ppt/slides/slide3.xml")) < taille(d2), "la diapositive chargée a des puces plus petites");
assert.ok(taille(p.get("ppt/slides/slide3.xml")) >= 1200);
assert.match(p.get("ppt/slides/slide4.xml"), /<a:pPr algn="r" rtl="1"\/>/, "arabe de droite à gauche");
assert.doesNotMatch(p.get("ppt/slides/slide5.xml"), /<p:ph idx="1"\/>/, "pas de zone de texte vide");
const sansNotes = paquet(o.diapositivesVersPptx("", [{ titre: "Seule", points: ["a"] }], "en"), "ppt/presentation.xml");
assert.ok(![...sansNotes.keys()].some((n) => n.includes("notes")), "sans notes, aucun masque de notes");
assert.equal((sansNotes.get("ppt/presentation.xml").match(/<p:sldId /g) ?? []).length, 1, "sans titre, pas de diapositive de titre");

/* -------------------------- outils, route et écran ------------------------------ */

const dossier = mkdtempSync(join(tmpdir(), "helix-ooxml-"));
try {
  const espace = join(dossier, "espace");
  mkdirSync(espace);
  mkdirSync(join(dossier, "donnees"));
  // Les outils, appelés comme par le modèle, dans un espace de travail jetable et sans atelier.
  const sortie = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `const b = await import(${JSON.stringify(pathToFileURL(resolve("gateway/src/bureau.ts")).href)});
       const r = {};
       r.noms = b.toolsForModel().map((x) => x.function.name);
       r.docx = await b.callTool("bureau__creer_docx", { chemin: "rapport", titre: "T", contenu: "# T\\n\\nBonjour <b>" });
       r.pptx = await b.callTool("bureau__creer_pptx", { chemin: "deck", diapositives: [{ titre: "A", points: "un\\ndeux" }] });
       r.dehors = await b.callTool("bureau__creer_docx", { chemin: "../dehors", contenu: "x" });
       r.vide = await b.callTool("bureau__creer_pptx", { chemin: "x", diapositives: [] });
       r.trop = await b.callTool("bureau__creer_pptx", { chemin: "x", diapositives: Array.from({ length: 201 }, () => ({ titre: "t", points: ["p"] })) });
       console.log(JSON.stringify(r));`,
    ],
    { env: { ...process.env, HELIX_WORKSPACE: espace, HELIX_DATA_DIR: join(dossier, "donnees"), HELIX_RENDU_URL: "", HELIX_RENDU_CLE: "" }, encoding: "utf8" },
  );
  const r = JSON.parse(sortie.trim().split("\n").pop());
  assert.deepEqual(r.noms, ["bureau__creer_docx", "bureau__creer_pptx"], "sans atelier ni navigateur : Word et PowerPoint seuls");
  assert.ok(r.docx.ok && /^Document Word écrit \(\d+ Ko\)\. Chemin : .*rapport\.docx$/.test(r.docx.content), r.docx.content);
  assert.ok(r.pptx.ok && /^Présentation PowerPoint écrite \(\d+ Ko\)\. Chemin : .*deck\.pptx$/.test(r.pptx.content), r.pptx.content);
  assert.ok(!r.dehors.ok && /hors de l'espace de travail/.test(r.dehors.content), "rien hors de l'espace de travail");
  assert.ok(!r.vide.ok && !r.trop.ok, "présentation vide ou trop longue refusée");
  const ecrit = paquet(readFileSync(join(espace, "rapport.docx")), "word/document.xml");
  assert.match(ecrit.get("word/document.xml"), /Bonjour &lt;b&gt;/);
  const deck = paquet(readFileSync(join(espace, "deck.pptx")), "ppt/presentation.xml");
  assert.match(deck.get("ppt/slides/slide1.xml"), /<a:t>un<\/a:t>.*<a:t>deux<\/a:t>/s, "puces données en une chaîne : une ligne, une puce");
  assert.ok(!existsSync(join(dossier, "dehors.docx")));

  // Contrôles facultatifs, avec les outils de la machine.
  writeFileSync(join(dossier, "essai.docx"), docx);
  writeFileSync(join(dossier, "essai.pptx"), pptx);
  const present = (cmd) => spawnSync("sh", ["-c", `command -v ${cmd}`]).status === 0;
  const faits = [];
  if (present("unzip")) {
    for (const f of ["essai.docx", "essai.pptx"]) assert.equal(spawnSync("unzip", ["-tq", join(dossier, f)]).status, 0, `unzip -t ${f}`);
    faits.push("unzip -t");
    if (present("xmllint")) {
      for (const f of ["essai.docx", "essai.pptx"]) {
        const cible = join(dossier, `x-${f}`);
        mkdirSync(cible);
        execFileSync("unzip", ["-q", join(dossier, f), "-d", cible]);
        const parties = execFileSync("find", [cible, "-name", "*.xml", "-o", "-name", "*.rels"], { encoding: "utf8" }).trim().split("\n");
        const v = spawnSync("xmllint", ["--noout", ...parties], { encoding: "utf8" });
        assert.equal(v.status, 0, `xmllint ${f} : ${v.stderr}`);
      }
      faits.push("xmllint");
    }
  }
  if (present("python3")) {
    const v = spawnSync(
      "python3",
      ["-I", "-c", "import sys, zipfile\nfor f in sys.argv[1:]:\n  z = zipfile.ZipFile(f)\n  assert z.testzip() is None, f\nprint('ok')", join(dossier, "essai.docx"), join(dossier, "essai.pptx")],
      { encoding: "utf8" },
    );
    if (v.status === 0) {
      assert.equal(v.stdout.trim(), "ok");
      faits.push("zipfile de Python");
    }
  }
  if (present("soffice")) {
    const v = spawnSync("soffice", ["--headless", "--convert-to", "pdf", "--outdir", dossier, join(dossier, "essai.docx"), join(dossier, "essai.pptx")], { timeout: 120_000 });
    if (v.status === 0) {
      assert.ok(existsSync(join(dossier, "essai.pdf")), "LibreOffice convertit le document en PDF");
      faits.push("LibreOffice");
    }
  }
  if (faits.length) console.log(`  (contrôles de la machine : ${faits.join(", ")})`);
} finally {
  rmSync(dossier, { recursive: true, force: true });
}

const bureau = readFileSync("gateway/src/bureau.ts", "utf8");
assert.match(bureau, /if \(!atelierPret\(\)\) return \[outilDocx\(\), outilPptx\(\), \.\.\.\(pdfDisponible\(\) \? \[outilPdf\(\)\] : \[\]\)\];/);
assert.match(bureau, /const verdict = await cheminSur\(args\.chemin, "\.docx"\);/, "le .docx reste dans le dossier de travail");
assert.match(bureau, /const verdict = await cheminSur\(args\.chemin, "\.pptx"\);/, "le .pptx reste dans le dossier de travail");
// Quand l'atelier est là, ses outils gardent leurs noms et leurs schémas.
assert.match(bureau, /fn\(\s*"creer_document",[\s\S]*\["chemin", "paragraphes"\],/);
assert.match(bureau, /fn\(\s*"creer_presentation",[\s\S]*\["chemin", "diapositives"\],/);
const index = readFileSync("gateway/src/index.ts", "utf8");
assert.match(index, /\{ methode: "POST", chemin: "\/helix\/docx" \}/);
assert.match(index, /path === "\/helix\/docx"\) return avecSeance\(req, res, url, \(\) => handleDocx\(req, res\)\);/);
assert.match(index, /readJson\(req, 4 \* 1024 \* 1024\)[\s\S]{0,600}contenu\.length > TEXTE_DOCX_MAX/, "corps et texte bornés");
const securite = readFileSync("scripts/securite.mjs", "utf8");
assert.ok((securite.match(/\["POST", "\/helix\/docx"\]/g) ?? []).length >= 2, "route dans les listes 401 de securite.mjs");
// Depuis le 10/12/2026, PDF et Word sont rangés dans le menu discret sous chaque réponse (PiedReponse).
assert.match(readFileSync("src/components/chat/MessageList.tsx", "utf8"), /else await exporterDocx\(exp\.texte\);[\s\S]*onClick=\{\(\) => void lancer\("word"\)\}[\s\S]*t\("Enregistrer en Word"\)/);
assert.match(readFileSync("src/lib/pdf.ts", "utf8"), /apiFetch\("\/helix\/docx"/);
assert.match(readFileSync("src/pages/CoworkPage.tsx", "utf8"), /atelierConnu\?\.ooxml\s*\? "\\n" \+ sansAtelierRole\(/);
assert.match(readFileSync("src/lib/store/profile.ts", "utf8"), /Ne dis jamais que tu ne peux pas produire de PDF, de document Word ou de présentation/);

console.log("Word et PowerPoint : archives relues (CRC, types, relations, XML bien formé), texte du modèle échappé, outils offerts sans atelier dans le dossier de travail, route sous séance, bouton Word.");
