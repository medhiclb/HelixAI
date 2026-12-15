/**
 * Documents types remplis (15/12/2026), sans modèle d'IA ni application :
 *  - le relevé et le remplissage (gateway/src/docxChamps.ts) : un champ
 *    {{nom}} coupé en plusieurs runs par Word est trouvé et rempli dans le
 *    premier run, mise en forme gardée, le reste retiré des suivants ;
 *    contrôles de contenu, champs de fusion (simple et complexe), champs de
 *    formulaire ; valeurs avec caractères spéciaux XML échappées, sauts de
 *    ligne en sauts Word, aucune balise injectable ; champs sans valeur
 *    laissés tels quels ; parties et fichiers joints repris à l'identique ;
 *  - les archives piégées refusées : chemin qui remonte, chemin absolu,
 *    doublon, bombe (taille annoncée dépassée, ratio), entrées qui se
 *    chevauchent, trop d'entrées, chiffrement, méthode inconnue, DOCTYPE et
 *    entité, XML trop profond ou mal formé, macros, modèle attaché externe,
 *    CRC faux, trop gros ;
 *  - face à une instance jetable (gateway/src/documentsTypes.ts) : 401 sans
 *    séance ; déposer pour soi ; un modèle privé invisible des autres (liste,
 *    remplir, proposer, supprimer : 404) ; partager à toute l'instance réservé
 *    aux administrateurs (403) ; remplir rend un .docx rempli ; proposer sans
 *    modèle local répond 503 sans rien écrire ; un document de Fichiers d'un
 *    autre est refusé ; fichier chiffré sur le disque ; journal sans valeur ;
 *    supprimer ; zip piégé refusé à l'entrée (422) et rien gardé ; l'écran se
 *    monte (carte dans Services, page).
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { deflateRawSync } from "node:zlib";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-documents-types-"));
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
let p;
let journal = "";
try {
  await build({
    stdin: { contents: `export * from "./gateway/src/docxChamps.ts"; export { zipper, crc32 } from "./gateway/src/ooxml.ts";`, resolveDir: root, loader: "ts" },
    outfile: join(d, "docx.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "error",
  });
  const D = await import(join(d, "docx.mjs"));

  /* ---- Un modèle Word fait à la main --------------------------------------- */
  const TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>`;
  const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const DOC = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>` +
    // {{nom_client}} coupé en trois runs, le premier en gras ; deux champs dans le même run.
    `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Madame {{nom_</w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>cli</w:t></w:r><w:r><w:t>ent}}, le {{ date }} à {{ville}}.</w:t></w:r></w:p>` +
    // Champ de fusion complexe et champ simple.
    `<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> MERGEFIELD  </w:instrText></w:r><w:r><w:instrText>Montant \\* MERGEFORMAT </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>«Montant»</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>` +
    `<w:p><w:fldSimple w:instr=" MERGEFIELD Reference "><w:r><w:t>«Reference»</w:t></w:r></w:fldSimple></w:p>` +
    // Contrôle de contenu avec texte d'exemple.
    `<w:sdt><w:sdtPr><w:alias w:val="Objet du courrier"/><w:tag w:val="objet"/><w:showingPlcHdr/></w:sdtPr><w:sdtContent><w:p><w:r><w:rPr><w:rStyle w:val="PlaceholderText"/></w:rPr><w:t>Cliquez ici pour taper du texte.</w:t></w:r></w:p></w:sdtContent></w:sdt>` +
    // Champ de formulaire hérité.
    `<w:p><w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:name w:val="Signataire"/><w:enabled/><w:textInput/></w:ffData></w:fldChar></w:r><w:r><w:instrText xml:space="preserve"> FORMTEXT </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>     </w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>` +
    // Un champ laissé sans valeur, et un faux champ (nom refusé) qui reste du texte.
    `<w:p><w:r><w:t>{{non_rempli}} et {{&lt;pas un champ&gt;}}</w:t></w:r></w:p>` +
    `</w:body></w:document>`;
  const ENTETE = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${W}><w:p><w:r><w:t>Dossier {{reference_dossier}}</w:t></w:r></w:p></w:hdr>`;
  const IMAGE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8]);
  const entrees = (en = {}) => [
    { nom: "[Content_Types].xml", contenu: TYPES },
    { nom: "_rels/.rels", contenu: RELS },
    { nom: "word/document.xml", contenu: DOC },
    { nom: "word/header1.xml", contenu: ENTETE },
    { nom: "word/media/image1.png", contenu: IMAGE },
    ...Object.entries(en).map(([nom, contenu]) => ({ nom, contenu })),
  ];
  const modele = D.zipper(entrees());

  const m = D.ouvrirModele(modele);
  const noms = m.champs.map((c) => c.nom).sort();
  assert.deepEqual(noms, ["Montant", "Reference", "Signataire", "date", "nom_client", "non_rempli", "objet", "reference_dossier", "ville"].sort(), JSON.stringify(m.champs));
  const genre = (nom) => m.champs.find((c) => c.nom === nom).genres;
  assert.deepEqual(genre("nom_client"), ["accolades"]);
  assert.deepEqual(genre("Montant"), ["fusion"]);
  assert.deepEqual(genre("Reference"), ["fusion"]);
  assert.deepEqual(genre("objet"), ["controle"], "la balise du contrôle l'emporte sur son titre");
  assert.deepEqual(genre("Signataire"), ["formulaire"]);
  ok("relevé : {{champ}} coupé en trois runs, deux champs dans un run, en-tête, fusion complexe et simple, contrôle de contenu, formulaire ; un nom refusé reste du texte");

  const VALEUR = `Durand & Fils <SARL> "Bât. B" ]]></w:t><w:r><w:t>injecté`;
  const r = D.remplirModele(modele, {
    nom_client: VALEUR,
    date: "15/12/2026",
    ville: "Saint-Étienne",
    Montant: "1 200,50 €",
    Reference: "R-42",
    objet: "Ligne 1\nLigne 2\tsuite",
    Signataire: "Mᵐᵉ Noël",
    reference_dossier: "D-7",
    inconnu: "ignoré",
  });
  const sortie = D.lireArchive(r.docx);
  const xml = sortie.find((e) => e.nom === "word/document.xml").contenu.toString("utf8");
  assert.ok(xml.includes('<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Madame Durand &amp; Fils &lt;SARL&gt; "Bât. B" ]]&gt;&lt;/w:t&gt;&lt;w:r&gt;&lt;w:t&gt;injecté</w:t></w:r>'), "valeur dans le premier run, en gras, échappée");
  assert.ok(xml.includes('<w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve"></w:t></w:r>'), "le morceau du milieu est vidé, sa mise en forme laissée");
  assert.ok(xml.includes('<w:t xml:space="preserve">, le 15/12/2026 à Saint-Étienne.</w:t>'), "deux champs dans le même run");
  assert.ok(!xml.includes("<w:r><w:t>injecté"), "aucune balise injectée");
  assert.ok(xml.includes(">1 200,50 €</w:t>") && !xml.includes("MERGEFIELD") && !xml.includes("«Montant»") && !xml.includes('fldCharType="begin"/>'), "fusion complexe remplacée par du texte");
  assert.ok(xml.includes(">R-42</w:t>") && !xml.includes("fldSimple"), "fusion simple remplacée par du texte");
  assert.ok(xml.includes('Ligne 1</w:t><w:br/><w:t xml:space="preserve">Ligne 2</w:t><w:tab/><w:t xml:space="preserve">suite') && !xml.includes("showingPlcHdr") && !xml.includes("PlaceholderText"), "contrôle : saut de ligne et tabulation Word, texte d'exemple retiré");
  assert.ok(xml.includes(">Mᵐᵉ Noël</w:t>") && xml.includes("FORMTEXT"), "formulaire : valeur dans le résultat, champ gardé");
  assert.ok(xml.includes("{{non_rempli}}") && xml.includes("{{&lt;pas un champ&gt;}}"), "champ sans valeur et faux champ laissés tels quels");
  assert.ok(!xml.includes("ignoré"), "une valeur pour un champ inconnu n'est pas écrite");
  assert.ok(sortie.find((e) => e.nom === "word/header1.xml").contenu.toString("utf8").includes(">Dossier D-7</w:t>"), "en-tête rempli");
  assert.deepEqual(sortie.find((e) => e.nom === "word/media/image1.png").contenu, IMAGE, "image reprise à l'identique");
  assert.deepEqual(sortie.map((e) => e.nom), entrees().map((e) => e.nom), "mêmes entrées, même ordre");
  const relu = D.ouvrirModele(r.docx);
  assert.deepEqual(relu.champs.map((c) => c.nom).sort(), ["Signataire", "non_rempli", "objet"].sort(), "relu : restent le champ vide et les champs Word qui restent des champs");
  ok("remplissage : valeur dans le premier run avec sa mise en forme, caractères XML échappés sans balise possible, sauts de ligne Word, en-tête, image et ordre des entrées gardés");

  // Un gabarit (.dotx) devient un document.
  const gabarit = D.zipper(entrees().map((e) => (e.nom === "[Content_Types].xml" ? { ...e, contenu: TYPES.replace("document.main+xml", "template.main+xml") } : e)));
  const deGabarit = D.lireArchive(D.remplirModele(gabarit, { date: "x" }).docx).find((e) => e.nom === "[Content_Types].xml").contenu.toString("utf8");
  assert.ok(deGabarit.includes("document.main+xml") && !deGabarit.includes("template.main+xml"));
  ok("un gabarit .dotx rempli devient un document .docx");

  /* ---- Archives piégées ----------------------------------------------------- */
  const refuse = (nom, buf, motif) => {
    assert.throws(() => D.ouvrirModele(buf), (e) => e instanceof D.DocxRefuse && (!motif || motif.test(e.message)), nom);
  };
  // Un zip écrit à la main, pour forger ce que zipper n'écrit pas.
  const forger = (liste, { nombre, chiffre = false, methode } = {}) => {
    const locaux = [];
    const central = [];
    let decalage = 0;
    for (const e of liste) {
      const nomB = Buffer.from(e.nom, "utf8");
      const brut = Buffer.isBuffer(e.contenu) ? e.contenu : Buffer.from(e.contenu, "utf8");
      const donnees = e.donnees ?? deflateRawSync(brut);
      const meth = methode ?? 8;
      const crc = e.crc ?? D.crc32(brut);
      const taille = e.taille ?? brut.length;
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(chiffre ? 1 : 0, 6);
      local.writeUInt16LE(meth, 8);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(donnees.length, 18);
      local.writeUInt32LE(taille, 22);
      local.writeUInt16LE(nomB.length, 26);
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE(20, 4);
      c.writeUInt16LE(20, 6);
      c.writeUInt16LE(chiffre ? 1 : 0, 8);
      c.writeUInt16LE(meth, 10);
      c.writeUInt32LE(crc, 16);
      c.writeUInt32LE(donnees.length, 20);
      c.writeUInt32LE(taille, 24);
      c.writeUInt16LE(nomB.length, 28);
      c.writeUInt32LE(e.decalage ?? decalage, 42);
      if (e.decalage === undefined) {
        locaux.push(local, nomB, donnees);
        decalage += 30 + nomB.length + donnees.length;
      }
      central.push(c, nomB);
    }
    const rep = Buffer.concat(central);
    const fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0);
    fin.writeUInt16LE(nombre ?? liste.length, 8);
    fin.writeUInt16LE(nombre ?? liste.length, 10);
    fin.writeUInt32LE(rep.length, 12);
    fin.writeUInt32LE(decalage, 16);
    return Buffer.concat([...locaux, rep, fin]);
  };
  const base = entrees();
  assert.doesNotThrow(() => D.ouvrirModele(forger(base)), "le zip forgé sain passe");
  refuse("chemin qui remonte", forger([...base, { nom: "../../etc/passwd", contenu: "x" }]), /nom/);
  refuse("chemin absolu", forger([...base, { nom: "/etc/passwd", contenu: "x" }]), /nom/);
  refuse("barre oblique inverse", forger([...base, { nom: "word\\..\\x.xml", contenu: "x" }]), /nom/);
  refuse("lecteur Windows", forger([...base, { nom: "C:/x.xml", contenu: "x" }]), /nom/);
  refuse("entrée en double", forger([...base, { nom: "word/document.xml", contenu: DOC }]), /double/);
  const gros = Buffer.alloc(40 * 1024 * 1024, 0x41);
  refuse("bombe : plus grosse que la borne", forger([...base, { nom: "word/bombe.xml", contenu: gros }]), /grosse/);
  refuse("bombe : taille annoncée dépassée", forger([...base, { nom: "word/bombe.xml", contenu: Buffer.alloc(1024 * 1024, 0x41), taille: 100 }]), /annoncé|discordante/);
  refuse(
    "bombe : total décompressé au-delà de 64 Mo",
    forger([...base, ...[0, 1, 2].map((i) => ({ nom: `word/b${i}.xml`, contenu: Buffer.alloc(30 * 1024 * 1024, 0x41) }))]),
    /décompressée/,
  );
  {
    // Deux entrées du répertoire qui pointent sur les mêmes octets.
    const z = forger([...base, { nom: "word/copie.xml", contenu: DOC, decalage: 0 }]);
    refuse("entrées qui se chevauchent", z, /chevauchent|discordant/);
  }
  refuse("trop d'entrées", forger([...base, ...Array.from({ length: 1001 }, (_, i) => ({ nom: `x/${i}.txt`, contenu: "" }))]), /entrées/);
  refuse("entrée chiffrée", forger(base, { chiffre: true }), /chiffrée/);
  refuse("méthode inconnue", forger(base, { methode: 12 }), /méthode/);
  refuse("CRC faux", forger([...base.slice(0, 2), { ...base[2], crc: 1234 }, ...base.slice(3)]), /contrôle/);
  const avecDoc = (xmlDoc) => D.zipper(entrees().map((e) => (e.nom === "word/document.xml" ? { ...e, contenu: xmlDoc } : e)));
  refuse("DOCTYPE et entité externe", avecDoc(`<?xml version="1.0"?><!DOCTYPE w [<!ENTITY x SYSTEM "file:///etc/passwd">]><w:document ${W}><w:body><w:p><w:r><w:t>&x; {{a}}</w:t></w:r></w:p></w:body></w:document>`), /déclaration/);
  refuse("entité dans une autre partie", D.zipper([...entrees(), { nom: "word/settings.xml", contenu: `<?xml version="1.0"?><!DOCTYPE a [<!ENTITY lol "lol">]><a/>` }]), /déclaration/);
  refuse("XML trop profond", avecDoc(`<w:document ${W}>${"<w:x>".repeat(300)}${"</w:x>".repeat(300)}</w:document>`), /profond/);
  refuse("XML mal formé", avecDoc(`<w:document ${W}><w:body><w:p><w:r><w:t>a < b {{c}}</w:t></w:r></w:p></w:body></w:document>`), /mal formé/);
  refuse("macros", D.zipper([...entrees(), { nom: "word/vbaProject.bin", contenu: Buffer.from([1, 2, 3]) }]), /macros/);
  refuse(
    "modèle attaché externe",
    D.zipper([...entrees(), { nom: "word/_rels/settings.xml.rels", contenu: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="http://exemple.test/modele.dotm" TargetMode="External"/></Relationships>` }]),
    /externe/,
  );
  assert.doesNotThrow(
    () => D.ouvrirModele(D.zipper([...entrees(), { nom: "word/_rels/document.xml.rels", contenu: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://exemple.test" TargetMode="External"/></Relationships>` }])),
    "un lien hypertexte externe reste accepté",
  );
  refuse("pas un document Word", D.zipper([{ nom: "a.txt", contenu: "x" }]), /Word/);
  refuse("pas une archive", Buffer.from("bonjour tout le monde, ceci n'est pas un zip"), /archive/);
  refuse("trop gros", Buffer.alloc(11 * 1024 * 1024), /gros/);
  ok("archives piégées refusées : chemins (remontée, absolu, \\, lecteur), doublon, bombes (borne, taille annoncée, total), chevauchement, 1 001 entrées, chiffrement, méthode, CRC, DOCTYPE et entités, profondeur, XML mal formé, macros, modèle attaché externe ; un lien hypertexte reste accepté");

  /* ---- L'écran se monte : carte dans Services, page ------------------------ */
  writeFileSync(join(d, "globaux-rendu.cjs"), `
const magasin = new Map();
globalThis.localStorage = { getItem: (k) => (magasin.has(k) ? magasin.get(k) : null), setItem: (k, v) => void magasin.set(k, String(v)), removeItem: (k) => void magasin.delete(k), key: () => null, get length() { return 0; }, clear() {} };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.dispatchEvent = () => true;
globalThis.location = { protocol: "http:", search: "", href: "http://127.0.0.1/", hostname: "127.0.0.1" };
Object.defineProperty(globalThis, "navigator", { value: { language: "fr" }, configurable: true, writable: true });
const erreur = console.error;
console.error = (...a) => { if (!String(a[0]).includes("useLayoutEffect does nothing on the server")) erreur(...a); };
`);
  await build({
    stdin: {
      contents: `require(${JSON.stringify(join(d, "globaux-rendu.cjs"))});
        const { renderToStaticMarkup } = require("react-dom/server");
        const { createElement } = require("react");
        const { MemoryRouter } = require("react-router-dom");
        const { ServicesPage } = require("@/pages/ServicesPage");
        const { DocumentsTypesPage } = require("@/pages/DocumentsTypesPage");
        const dans = (e) => renderToStaticMarkup(createElement(MemoryRouter, null, e));
        exports.services = () => dans(createElement(ServicesPage));
        exports.page = () => dans(createElement(DocumentsTypesPage));`,
      resolveDir: root,
      loader: "tsx",
    },
    outfile: join(d, "rendu.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    alias: { "@": join(root, "src") },
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty" },
    logLevel: "error",
  });
  const E = createRequire(import.meta.url)(join(d, "rendu.cjs"));
  assert.match(E.services(), /href="\/services\/documents-types"/);
  const page = E.page();
  assert.match(page, /Documents types/);
  assert.match(page, /\{\{nom_client\}\}/);
  assert.match(page, /Chargement des modèles/);
  ok("l'écran se monte : carte « Documents types » dans Services, page avec la convention {{champ}}");

  /* ---- Instance jetable --------------------------------------------------- */
  const port = await new Promise((okp) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
  mkdirSync(join(d, "home"));
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  p = spawn(process.execPath, [join(d, "gateway.cjs")], { cwd: root, env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "data"), HELIX_WORKSPACE: join(d, "espace"), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(port), HELIX_MEMOIRE_RESUME: "non" }, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  p.stdout.on("data", (b) => (journal += b));
  p.stderr.on("data", (b) => (journal += b));
  const adresse = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(adresse + "/health"); break; } catch { await new Promise((okp) => setTimeout(okp, 100)); } }
  const token = readFileSync(join(d, "data/instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const appel = (chemin, entete, corps) => fetch(adresse + chemin, { method: corps === undefined ? "GET" : "POST", headers: entete, body: corps === undefined ? undefined : Buffer.isBuffer(corps) ? corps : JSON.stringify(corps) });
  const json = async (r) => ({ statut: r.status, corps: await r.json().catch(() => ({})) });

  const a = await (await appel("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const A = { ...h, "X-Helix-Session": a.session.token };
  const cree = await (await appel("/helix/auth/create", A, { fullName: "Bruno", email: "bruno@example.test", password: "Provisoire2Passe!11" })).json();
  const cb = await (await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: cree.account.id, password: "Provisoire2Passe!11", nouveau: "Bruno2PasseSolide!57" })).json();
  assert.ok(cb.session?.token, JSON.stringify(cb));
  const B = { ...h, "X-Helix-Session": cb.session.token };
  const Bbrut = { ...B, "Content-Type": "application/octet-stream" };
  const Abrut = { ...A, "Content-Type": "application/octet-stream" };

  for (const [chemin, corps] of [["/helix/documents-types", undefined], ["/helix/documents-types?nom=x", modele], ["/helix/documents-types/dt_abcdef123/remplir", { valeurs: {} }], ["/helix/documents-types/dt_abcdef123/proposer", { fiche: "x" }], ["/helix/documents-types/dt_abcdef123/supprimer", {}]]) {
    assert.equal((await appel(chemin, h, corps)).status, 401, `${chemin} avec le seul jeton d'instance`);
  }
  ok("401 sans séance (jeton d'instance seul), lecture comme écriture");

  // Bruno dépose pour lui.
  let r2 = await json(await appel("/helix/documents-types?nom=" + encodeURIComponent("Lettre client"), Bbrut, modele));
  assert.equal(r2.statut, 200, JSON.stringify(r2.corps));
  const docB = r2.corps.document;
  assert.match(docB.id, /^dt_/);
  assert.equal(docB.visibilite, "prive");
  assert.equal(docB.champs.length, 9);
  // Il ne peut pas le partager à toute l'instance ; Alice, administratrice, le peut.
  r2 = await json(await appel("/helix/documents-types?nom=Partage&visibilite=organisation", Bbrut, modele));
  assert.equal(r2.statut, 403, "Bruno ne partage pas à toute l'instance");
  r2 = await json(await appel("/helix/documents-types?nom=Mod%C3%A8le%20%C3%A9quipe&visibilite=organisation&outil=artisan-devis-detaille", Abrut, modele));
  assert.equal(r2.statut, 200, JSON.stringify(r2.corps));
  const docA = r2.corps.document;
  assert.equal(docA.outil, "artisan-devis-detaille");
  r2 = await json(await appel("/helix/documents-types?nom=x&outil=outil-inexistant", Bbrut, modele));
  assert.equal(r2.statut, 400, "outil métier inconnu refusé");
  // Ce que chacun voit.
  const vus = async (entete) => (await json(await appel("/helix/documents-types", entete))).corps.documents.map((x) => x.id).sort();
  assert.deepEqual(await vus(B), [docA.id, docB.id].sort());
  assert.deepEqual(await vus(A), [docA.id], "Alice ne voit pas le modèle privé de Bruno");
  for (const action of ["remplir", "proposer", "supprimer"]) {
    r2 = await json(await appel(`/helix/documents-types/${docB.id}/${action}`, A, action === "remplir" ? { valeurs: { date: "x" } } : action === "proposer" ? { fiche: "x" } : {}));
    assert.equal(r2.statut, 404, `Alice : ${action} sur le modèle privé de Bruno`);
  }
  r2 = await json(await appel(`/helix/documents-types/${docA.id}/supprimer`, B, {}));
  assert.equal(r2.statut, 403, "Bruno ne supprime pas le modèle partagé d'Alice");
  ok("droits : déposer pour soi ; partager à l'instance réservé aux administrateurs (403) ; modèle privé invisible des autres (liste, remplir, proposer, supprimer : 404) ; modèle partagé supprimé par son auteur ou un administrateur seulement");

  // Remplir.
  const reponse = await appel(`/helix/documents-types/${docB.id}/remplir`, B, { valeurs: { nom_client: "Durand & <Fils>", date: "15/12/2026", Montant: "42 €", inconnu: "x" } });
  assert.equal(reponse.status, 200);
  assert.match(reponse.headers.get("content-type"), /wordprocessingml\.document/);
  const rempli = Buffer.from(await reponse.arrayBuffer());
  const xmlRempli = D.lireArchive(rempli).find((e) => e.nom === "word/document.xml").contenu.toString("utf8");
  assert.ok(xmlRempli.includes("Madame Durand &amp; &lt;Fils&gt;") && xmlRempli.includes(">42 €</w:t>") && xmlRempli.includes("{{ville}}"), "rempli ; le champ sans valeur reste");
  ok("remplir : un .docx rempli revient, valeurs échappées, champs sans valeur laissés");

  // Proposer : aucun modèle local sur cette instance jetable → 503, rien d'écrit, et un document de Fichiers d'un autre est refusé.
  r2 = await json(await appel(`/helix/documents-types/${docB.id}/proposer`, B, { fiche: "Client : Durand, Lyon." }));
  assert.equal(r2.statut, 503, JSON.stringify(r2.corps));
  r2 = await json(await appel(`/helix/documents-types/${docB.id}/proposer`, B, {}));
  assert.equal(r2.statut, 400, "sans source");
  r2 = await json(await appel(`/helix/documents-types/${docB.id}/proposer`, B, { document: "doc_inexistant" }));
  assert.equal(r2.statut, 404, "document de Fichiers introuvable ou invisible");
  ok("proposer : sans modèle local, 503 et rien d'écrit ; source manquante 400 ; document de Fichiers non visible 404");

  // Zip piégé à l'entrée : 422, rien gardé.
  r2 = await json(await appel("/helix/documents-types?nom=piege", Bbrut, forger([...base, { nom: "../evasion.xml", contenu: "x" }])));
  assert.equal(r2.statut, 422, JSON.stringify(r2.corps));
  r2 = await json(await appel("/helix/documents-types?nom=sans-champ", Bbrut, D.zipper(entrees().map((e) => (e.nom === "word/document.xml" ? { ...e, contenu: `<w:document ${W}><w:body><w:p><w:r><w:t>Rien</w:t></w:r></w:p></w:body></w:document>` } : e.nom === "word/header1.xml" ? { ...e, contenu: `<w:hdr ${W}/>` } : e)))));
  assert.equal(r2.statut, 422, "un document sans champ est refusé, avec la convention rappelée");
  assert.match(r2.corps.error.message, /\{\{nom_client\}\}/);
  const trop = await fetch(adresse + "/helix/documents-types?nom=gros", { method: "POST", headers: Bbrut, body: Buffer.alloc(11 * 1024 * 1024) }).catch(() => null);
  assert.ok(!trop || trop.status === 413, "plus de 10 Mo : 413");
  assert.deepEqual(await vus(B), [docA.id, docB.id].sort(), "rien de gardé après les refus");
  ok("dépôt piégé : chemin qui remonte refusé (422), document sans champ refusé avec la convention, plus de 10 Mo : 413 ; rien gardé");

  // Sur le disque : chiffré, ni champ ni texte en clair.
  const fichiers = readdirSync(join(d, "data", "documentsTypes"));
  assert.equal(fichiers.length, 2);
  for (const f of fichiers) {
    const brut = readFileSync(join(d, "data", "documentsTypes", f));
    assert.equal(brut.subarray(0, 5).toString("latin1"), "HLXF1", "fichier chiffré");
    assert.ok(!brut.includes(Buffer.from("PK\u0003\u0004")) && !brut.includes(Buffer.from("word/document.xml")), "rien en clair");
  }
  ok("sur le disque : chaque modèle chiffré (HLXF1), rien du zip en clair");

  // Supprimer.
  r2 = await json(await appel(`/helix/documents-types/${docB.id}/supprimer`, B, {}));
  assert.equal(r2.statut, 200);
  r2 = await json(await appel(`/helix/documents-types/${docA.id}/supprimer`, A, {}));
  assert.equal(r2.statut, 200);
  assert.deepEqual(await vus(B), []);
  assert.equal(readdirSync(join(d, "data", "documentsTypes")).length, 0, "fichiers retirés du disque");
  ok("supprimer : le modèle et son fichier partent");

  // Journal : des identifiants et des nombres, jamais une valeur.
  const dossierAudit = join(d, "data", "audit");
  const lignes = existsSync(dossierAudit) ? readdirSync(dossierAudit).map((f) => readFileSync(join(dossierAudit, f), "utf8")).join("") : "";
  for (const action of ["document_type.depose", "document_type.rempli", "document_type.supprime"]) assert.ok(lignes.includes(`"${action}"`), `journal : ${action}`);
  assert.ok(!lignes.includes("Durand") && !lignes.includes("Lyon") && !lignes.includes("42 €"), "aucune valeur ni source au journal");
  ok("journal : dépôt, remplissage et suppression inscrits, sans aucune valeur ni source");
} catch (e) {
  console.error(journal.slice(-3000));
  throw e;
} finally {
  if (p) try { process.kill(-p.pid, "SIGTERM"); } catch {}
  rmSync(d, { recursive: true, force: true });
}
console.log(`\n${n} essai(s) réussi(s).`);
