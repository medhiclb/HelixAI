/*
 * Le rendu riche des réponses du Chat (24/12/2026) : couleurs du code, schémas
 * Mermaid, formules, tableaux à copier ou à enregistrer en Excel.
 *
 *   node scripts/essai-rendu-riche.mjs [--sans-chrome] [--captures dossier]
 *
 * Le texte d'un modèle est hostile par principe : la plupart des contrôles lui
 * font écrire ce qui ne doit rien faire (script dans un schéma, lien
 * `javascript:` dans une formule, formule de tableur dans une cellule, entrées
 * démesurées). Deux parties : la première dans Node, sans page ; la seconde
 * dans un vrai Chrome, avec les vrais ouvriers et la vraie politique de
 * contenu de vite.config.ts, sur une page qui ne porte que `TexteRiche`.
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (nom) => (process.argv.includes(`--${nom}`) ? process.argv[process.argv.indexOf(`--${nom}`) + 1] : null);
const CAPTURES = arg("captures");
// `realpath` : sur Mac, /var est un lien vers /private/var, et Vite refuse une page dont le chemin change en route.
const d = mkdtempSync(join(realpathSync(tmpdir()), "helix-rendu-riche-"));
let faits = 0;
const verifier = (nom, f) => {
  f();
  faits++;
  console.log(`  ✓ ${nom}`);
};
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const chrono = async (f) => {
  const depart = Date.now();
  const r = await f();
  return [Date.now() - depart, r];
};

/** Lit une archive zip sans compression, et vérifie au passage ses tailles et ses sommes. */
function lireZip(octets) {
  const b = Buffer.from(octets);
  const fin = b.length - 22;
  assert.equal(b.readUInt32LE(fin), 0x06054b50, "fin de l'archive");
  const fichiers = {};
  let ici = b.readUInt32LE(fin + 16);
  for (let n = b.readUInt16LE(fin + 10); n > 0; n--) {
    assert.equal(b.readUInt32LE(ici), 0x02014b50);
    const taille = b.readUInt32LE(ici + 24);
    const nom = b.toString("utf8", ici + 46, ici + 46 + b.readUInt16LE(ici + 28));
    const local = b.readUInt32LE(ici + 42);
    assert.equal(b.readUInt32LE(local), 0x04034b50);
    assert.equal(b.readUInt32LE(local + 14), b.readUInt32LE(ici + 16), "même somme aux deux endroits");
    const debut = local + 30 + b.readUInt16LE(local + 26);
    fichiers[nom] = b.toString("utf8", debut, debut + taille);
    ici += 46 + b.readUInt16LE(ici + 28);
  }
  return fichiers;
}
/** Les cellules d'une feuille : `{ A1: { t, s, v } }`. */
const cellulesDe = (feuille) =>
  Object.fromEntries([...feuille.matchAll(/<c r="([A-Z]+\d+)" s="(\d+)"(?: t="(\w+)")?>(?:<v>([^<]*)<\/v>|<is><t[^>]*>([^<]*)<\/t><\/is>)<\/c>/g)].map((m) => [m[1], { s: Number(m[2]), t: m[3] ?? "n", v: m[4] ?? m[5] }]));

const SCHEMA_PIEGE = `flowchart LR
  A["<img src=https://piege.test/a.png onerror=alert(1)><script>window.__pirate=1</script>"] --> B[fin]
  click A href "https://piege.test/lien"
  I@{ img: "https://piege.test/i.png", label: "L", w: 60, h: 60 }`;
const SCHEMA_REGLAGES = `%%{init: {"securityLevel":"loose","themeCSS":"@import url(https://piege.test/c.css); *{background:url(https://piege.test/f.png)}","fontFamily":"x;}</style><script>window.__pirate=1</script>"}}%%
flowchart LR
  A --> B`;
const TABLEAU_PIEGE = `| Poste | Montant | Part |
|---|---:|---:|
| =HYPERLINK("https://piege.test";"clic") | 1 234,5 | 12,5 % |
| +33612345678 | -20 | 0,3 % |
| @SUM(A1:A9) | 1,234 | 100 % |
| -cmd\\|'/c calc'!A1 | 2026 | n/a |
| 06000 | **7** | 3/4 |`;

try {
  /* ------------------------------------------------------------------ */
  console.log("Dans Node");
  await build({ entryPoints: [join(RACINE, "src/lib/rendu/formules.ts"), join(RACINE, "src/lib/rendu/tableau.ts"), join(RACINE, "src/lib/rendu/classeur.ts")], outdir: d, outExtension: { ".js": ".mjs" }, bundle: true, format: "esm", logLevel: "error" });
  const { lireFormule, MOTIF_FORMULE, formuleEnBloc } = await import(pathToFileURL(join(d, "formules.mjs")).href);
  const { enTabulations } = await import(pathToFileURL(join(d, "tableau.mjs")).href);
  const { classeurXlsx, lireNombre, usageDuTableau } = await import(pathToFileURL(join(d, "classeur.mjs")).href);
  const formules = (texte) => [...texte.matchAll(new RegExp(MOTIF_FORMULE.source, "g"))].map((m) => lireFormule(m[0])?.tex).filter(Boolean);

  verifier("les prix, chemins et variables restent du texte", () => {
    for (const texte of [
      "It costs $5 and $10.", "de $5 à 10$", "entre $5 et 10$ par mois", "$5-$10", "US$5, CA$6", "$HOME and $PATH", "$PATH:$HOME", "${a}${b}", "5$ ou 6$",
      "\\$5 et \\$6", "$ 5 $", "un seul $x", "$5/mo and $10/mo", "$20, then $30", "价格$5，然后10$", "\\[note importante\\]", "$$", "$$$$", "\\(\\)",
    ]) assert.deepEqual(formules(texte), [], texte);
  });
  verifier("les quatre écritures d'une formule sont reconnues", () => {
    assert.deepEqual(formules("Soit $x$, $E = mc^2$ et \\(a+b\\) ; puis \\[c^2\\] et $$d_1$$."), ["x", "E = mc^2", "a+b", "c^2", "d_1"]);
    assert.deepEqual(formules("これは$x+1$です"), ["x+1"]);
    assert.deepEqual(formules("coût $5, soit $c = 5$"), ["c = 5"]);
    assert.equal(formuleEnBloc(["$$", "a = b", "$$"], 0).tex, "a = b");
    assert.equal(formuleEnBloc(["\\[ a = b \\]."], 0).tex, "a = b .");
    for (const lignes of [["$$", "a = b"], ["$$a$$ et $$b$$"], ["\\[", "```"], ["$$", ...Array(200).fill("x"), "$$"]]) assert.equal(formuleEnBloc(lignes, 0), null);
  });

  verifier("nombres français, anglais et allemands ; le doute reste du texte", () => {
    const n = (x, usage = null) => lireNombre(x, usage)?.valeur ?? null;
    assert.deepEqual(["1 234,5", "1\u202f234,56", "1,234.5", "1.234,5", "1,234,567", "-20", "\u22125", "+5", "12.05", "0,125", "10 000"].map((x) => n(x)), [1234.5, 1234.56, 1234.5, 1234.5, 1234567, -20, -5, 5, 12.05, 0.125, 10000]);
    assert.deepEqual(["12,5 %", "100%", "12,3 %", "-1.5 %"].map((x) => n(x)), [0.125, 1, 0.123, -0.015]);
    assert.deepEqual(["06000", "0612345678", "+33612345678", "01/02/2026", "1.2.3", "12 34", "1,234", "1.234", "12345678901234567", "3 €", "", "1e5", "0x10", "1,2,3"].map((x) => n(x)), Array(14).fill(null));
    assert.deepEqual([n("1,234", "point"), n("1,234", "virgule"), n("1.234", "virgule"), n("1.234", "point")], [1234, 1.234, 1234, 1.234]);
    assert.equal(usageDuTableau(["a", "1,5", "2 000"]), "virgule");
    assert.equal(usageDuTableau(["1,5", "1.5"]), null, "des cellules qui se contredisent");
  });

  const cellules = (ligne) => ligne.replace(/^\| | \|$/g, "").split(" | ").map((c) => c.replace("\\|", "|"));
  const lignes = TABLEAU_PIEGE.split("\n").filter((_, i) => i !== 1).map(cellules);
  const tableau = { entete: lignes[0], rangees: lignes.slice(1) };
  verifier("Excel : aucune formule ne vient du texte, les nombres sont des nombres", () => {
    const zip = lireZip(classeurXlsx(tableau, "Feuille [1]: a/b"));
    const feuille = zip["xl/worksheets/sheet1.xml"];
    assert.doesNotMatch(feuille, /<f[ >]/, "une balise de formule");
    const c = cellulesDe(feuille);
    for (const ref of ["A2", "A3", "A4", "A5", "A6", "C5", "C6"]) assert.equal(c[ref].t, "inlineStr", `${ref} reste du texte`);
    assert.equal(c.A2.v, "=HYPERLINK(&quot;https://piege.test&quot;;&quot;clic&quot;)");
    assert.deepEqual([c.A2.s, c.A4.s, c.A5.s], [2, 2, 2], "marquées « texte », même quand on les modifie");
    assert.deepEqual([c.B2.v, c.C2.v, c.B3.v, c.B4.v, c.B5.v, c.B6.v].map(Number), [1234.5, 0.125, -20, 1.234, 2026, 7], "« 1,234 » suit l'usage du tableau");
    assert.match(zip["xl/styles.xml"], /formatCode="#,##0\.0"/);
    assert.match(zip["xl/styles.xml"], /formatCode="0\.0%"/);
    assert.match(zip["xl/workbook.xml"], /<sheet name="Feuille  1   a b"/);
  });
  verifier("Excel : caractères interdits, balises et cellules démesurées", () => {
    const f = lireZip(classeurXlsx({ entete: ["المبلغ", "b"], rangees: [["</t></is></c><f>1+1</f>\u0000\u0001\ud800", "_x000D_"], ["x".repeat(40_000), "\u{1f600}"]] }, "x"))["xl/worksheets/sheet1.xml"];
    assert.doesNotMatch(f, /<f>|\u0000|\u0001/);
    assert.match(f, /rightToLeft="1"/);
    const c = cellulesDe(f);
    assert.equal(c.B2.v, "_x005F_x000D_");
    assert.equal(c.A3.v.length, 32_767);
    assert.equal(c.B3.v, "\u{1f600}");
  });
  verifier("Copier : tabulations, et une apostrophe devant ce qu'un tableur calculerait", () => {
    const l = enTabulations({ ...tableau, rangees: [...tableau.rangees, ["a\tb\nc", "`code`", "*x*"]] }).split("\n");
    assert.equal(l.length, 7);
    assert.ok(l.every((x) => x.split("\t").length === 3));
    assert.equal(l[1].split("\t")[0], `'=HYPERLINK("https://piege.test";"clic")`);
    assert.deepEqual([l[3][0], l[4][0]], ["'", "'"]);
    assert.equal(l[2].split("\t")[1], "-20", "un nombre négatif n'est pas une formule");
    assert.equal(l[6], "a b c\tcode\tx");
  });

  /* Le rendu statique, sans page ni ouvrier : tout reste lisible, rien n'est interprété. */
  await build({
    stdin: { contents: `export { renderToStaticMarkup } from "react-dom/server"; export { createElement } from "react"; export { TexteRiche } from "@/components/ui/TexteRiche";`, resolveDir: RACINE, loader: "ts" },
    outfile: join(d, "texte.cjs"), bundle: true, platform: "node", format: "cjs", jsx: "automatic", logLevel: "error", tsconfig: join(RACINE, "tsconfig.json"),
  });
  const { renderToStaticMarkup, createElement, TexteRiche } = createRequire(import.meta.url)(join(d, "texte.cjs"));
  const rendre = (texte, options) => renderToStaticMarkup(createElement(TexteRiche, { texte, ...options }));
  const brut = (html) => html.replace(/<div data-hors-export[\s\S]*?<\/div>/g, "").replace(/<br\/>/g, "\n").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
  verifier("rendu statique : schéma, formule et code gardent leur texte", () => {
    const html = rendre("```mermaid\nflowchart LR\n A-->B\n```\n\n$$\nx^2\n$$\n\n**Résultat : $y^2$**\n\nprix : $5 and $10");
    assert.match(html, /<pre dir="ltr"[^>]*>flowchart LR\n A--&gt;B<\/pre>/);
    for (const x of ["$$\nx^2\n$$", "Résultat : $y^2$", "prix : $5 and $10"]) assert.ok(brut(html).includes(x), x);
    assert.match(html, /<strong[^>]*>Résultat : <span dir="ltr">\$y\^2\$<\/span>/);
  });
  verifier("blocs jamais refermés : le texte entier reste à l'écran", () => {
    for (const texte of ["```mermaid\nflowchart LR\n A--", "```js\nconst a = `", "$$\nx^2", "\\[ x^2", "Soit $x^2"]) {
      for (const enCours of [true, false]) assert.ok(brut(rendre(texte, { enCours })).includes(texte.replace(/^```\w+\n/, "")), texte);
    }
  });
  for (const [nom, texte] of [
    ["dollars", "$a ".repeat(40_000)], ["dollars doubles", "$$\n".repeat(30_001)], ["crochets ouverts", "\\[\n".repeat(40_000)], ["parenthèses ouvertes", "\\(".repeat(60_000)],
    ["prix à la chaîne", "$5 et ".repeat(30_000)], ["gras et dollars", "**$".repeat(40_000)], ["une cellule sans fin", `| a |\n|---|\n| ${"$x$".repeat(20_000)} |`],
  ]) {
    const [ms] = await chrono(() => rendre(texte, { enCours: true }));
    verifier(`${nom} : ${texte.length} caractères lus en ${ms} ms`, () => assert.ok(ms < 2_500, `${ms} ms`));
  }

  /* Les deux ouvriers, appelés directement. */
  const ouvrier = async (nom) => {
    await build({ entryPoints: [join(RACINE, `src/lib/rendu/${nom}.worker.ts`)], outfile: join(d, `${nom}.mjs`), bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], conditions: ["import"], logLevel: "error" });
    await import(pathToFileURL(join(d, `${nom}.mjs`)).href);
    const recevoir = globalThis.onmessage;
    return (data) => new Promise((ok) => {
      globalThis.postMessage = ok;
      recevoir({ data });
    });
  };
  const dessiner = await ouvrier("schemas");
  const couleurs = { fond: "hsl(40 16% 93%)", boite: "hsl(40 22% 97%)", texte: "hsl(30 8% 9%)", trait: "hsl(30 6% 38%)" };
  const schema = (texte) => dessiner({ texte, sombre: false, couleurs });
  for (const [nom, texte] of [["balises, lien et image extérieure", SCHEMA_PIEGE], ["réglages forcés par le texte", SCHEMA_REGLAGES]]) {
    const r = await schema(texte);
    verifier(`schéma piégé (${nom}) : ni script, ni lien, ni adresse, ni HTML`, () => {
      assert.ok(r?.svg.startsWith("<svg "), "le schéma est dessiné");
      assert.doesNotMatch(r.svg, /<(script|a|image|foreignObject|style|use|iframe)\b|\son\w+=|href=|url\(|@import/i, r.svg.replace(/<text[\s\S]*?<\/text>/g, ""));
    });
  }
  const types = {
    flowchart: "flowchart TD\n A[Début] --> B{Choix}", sequence: "sequenceDiagram\n Anna->>Bob: Bonjour", class: "classDiagram\n A <|-- B", state: "stateDiagram-v2\n [*] --> A",
    er: "erDiagram\n CLIENT ||--o{ COMMANDE : passe", gantt: "gantt\n dateFormat YYYY-MM-DD\n section S\n T1 :a1, 2026-01-01, 30d", pie: 'pie\n "A" : 40\n "B" : 60', mindmap: "mindmap\n root((Idée))\n  A\n  B",
    timeline: "timeline\n 2025 : début\n 2026 : fin", gitGraph: "gitGraph\n commit\n branch b\n commit", xychart: "xychart-beta\n x-axis [a, b]\n bar [1, 2]", quadrant: "quadrantChart\n A: [0.3, 0.6]",
    journey: "journey\n title J\n section S\n  Aller: 5: Moi", requirement: "requirementDiagram\n requirement r {\n id: 1\n text: t\n }", kanban: "kanban\n todo[À faire]\n  a[Tâche]",
  };
  const dessins = {};
  for (const [type, texte] of Object.entries(types)) dessins[type] = await schema(texte);
  verifier(`les ${Object.keys(types).length} types de schémas livrés se dessinent, avec une taille`, () => {
    for (const [type, r] of Object.entries(dessins)) assert.match(r?.svg ?? "", /^<svg [^>]*width="\d+" height="\d+"[^>]*style="background:hsl/, type);
  });
  const refuses = [];
  for (const texte of ["flowchart LR\n A --> --> [", "", "bonjour", "sankey-beta\nA,B,10", `flowchart LR\n${"A-->B\n".repeat(5_000)}`, `flowchart LR\n${Array.from({ length: 900 }, (_, i) => `N${i}-->M${i}`).join("\n")}`]) refuses.push(await schema(texte));
  verifier("schéma invalide, inconnu ou démesuré : refusé, sans erreur", () => assert.deepEqual(refuses, Array(6).fill(null)));

  const teinter = await ouvrier("couleurs");
  const langages = { js: "const a = 1;", tsx: "const a: string = <b>x</b>;", python: "def f():\n  return 1", bash: "if true; then echo a; fi", sql: "SELECT 1", json: '{"a": 1}', yaml: "a: 1", html: "<a href='x'>b</a>", css: "a { color: red }", "c++": "int a = 1;", "c#": "int a = 1;", java: "int a = 1;", go: "func f() {}", rust: "fn f() {}", php: "<?php echo 1;", ruby: "def a; end", swift: "let a = 1", kotlin: "val a = 1", dockerfile: "FROM node", diff: "-a\n+b", powershell: "Get-Item a", toml: "a = 1", lua: "local a = 1", r: "x <- 1", dart: "int a = 1;" };
  const teintes = {};
  for (const [l, texte] of Object.entries(langages)) teintes[l] = await teinter({ texte, langage: l });
  verifier(`${Object.keys(langages).length} langages en couleurs, sans changer un caractère`, () => {
    for (const [l, texte] of Object.entries(langages)) assert.equal(teintes[l]?.map((m) => m[0]).join(""), texte, l);
  });
  const sansCouleur = [];
  for (const langage of ["inconnu", "extend", "insertBefore", "DFS", "__proto__", "constructor", "text"]) sansCouleur.push(await teinter({ texte: "const a = 1;", langage }));
  verifier("un langage inconnu, ou un nom qui viserait l'intérieur de Prism : pas de couleurs", () => assert.deepEqual(sansCouleur, Array(7).fill(null)));

  /* ------------------------------------------------------------------ */
  if (process.argv.includes("--sans-chrome")) console.log("Chrome : partie passée (--sans-chrome).");
  else await dansChrome();
  console.log(`\nRendu riche : ${faits} contrôles, tout est bon.`);
} finally {
  rmSync(d, { recursive: true, force: true });
}
// L'ouvrier des schémas, chargé dans ce processus, peut garder une minuterie ouverte.
process.exit(0);

async function dansChrome() {
  console.log("Dans Chrome");
  const { build: construire } = await import("vite");
  const page = join(d, "page");
  mkdirSync(page);
  symlinkSync(join(RACINE, "node_modules"), join(page, "node_modules"), "junction");
  writeFileSync(join(page, "index.html"), `<!doctype html><html lang="fr"><head><meta charset="UTF-8" /></head><body><div class="overflow-y-auto" style="padding:24px;max-width:820px"><div id="root"></div></div><script type="module" src="./page.tsx"></script></body></html>`);
  writeFileSync(join(page, "page.tsx"), `
    import ${JSON.stringify(join(RACINE, "src/styles/index.css"))};
    import { createRoot } from "react-dom/client";
    import { TexteRiche } from "@/components/ui/TexteRiche";
    import { exporterPdf } from "@/lib/pdf";
    window.imprimer = () => exporterPdf("# Essai", document.getElementById("root").innerHTML);
    const racine = createRoot(document.getElementById("root"));
    window.montrer = (texte, enCours = false) => racine.render(<div className="text-[15px] leading-relaxed text-foreground"><TexteRiche texte={texte} enCours={enCours} /></div>);
  `);
  await construire({ configFile: join(RACINE, "vite.config.ts"), root: page, publicDir: join(RACINE, "public"), logLevel: "error", css: { postcss: RACINE }, build: { outDir: join(d, "construit"), emptyOutDir: true, chunkSizeWarningLimit: 5_000 } });
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
  const serveur = createServer((req, res) => {
    const chemin = join(d, "construit", new URL(req.url, "http://x").pathname === "/" ? "index.html" : new URL(req.url, "http://x").pathname);
    try {
      const contenu = readFileSync(chemin);
      res.setHeader("Content-Type", TYPES[extname(chemin)] ?? "application/octet-stream");
      res.end(contenu);
    } catch {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
  const origine = `http://127.0.0.1:${serveur.address().port}`;
  const { lancerChrome } = await import("./captures/cdp.mjs");
  const chrome = await lancerChrome({ langue: "fr", densite: 1, hauteur: 1000 });
  try {
    const dehors = [];
    const bruit = [];
    await chrome.envoyer("Network.enable");
    chrome.sur("Network.requestWillBeSent", ({ request }) => {
      if (!request.url.startsWith(origine) && !/^(data|blob):/.test(request.url)) dehors.push(request.url);
    });
    chrome.sur("Runtime.exceptionThrown", (e) => bruit.push(e.exceptionDetails.text));
    chrome.sur("Runtime.consoleAPICalled", (e) => ["error", "warning"].includes(e.type) && bruit.push(e.args.map((a) => a.value ?? a.description).join(" ")));
    await chrome.envoyer("Log.enable");
    chrome.sur("Log.entryAdded", ({ entry }) => entry.level === "error" && !/favicon/.test(entry.url ?? "") && bruit.push(`${entry.text} ${entry.url ?? ""}`));
    await chrome.avantChaquePage(`window.__ouvriers = []; window.Worker = class extends Worker { constructor(u, o) { super(u, o); window.__ouvriers.push(String(u)); } }; window.alert = () => { window.__pirate = 1; };`);
    await chrome.aller(origine);
    await chrome.attendreQue("window.montrer");
    const montrer = (texte, enCours = false) => chrome.eval(`(window.montrer(${JSON.stringify(texte)}, ${enCours}), 1)`);
    const capturer = async (nom) => {
      if (!CAPTURES) return;
      mkdirSync(CAPTURES, { recursive: true });
      writeFileSync(join(CAPTURES, `${nom}.png`), await chrome.capture());
    };
    const theme = async (sombre) => chrome.eval(`(document.documentElement.${sombre ? 'setAttribute("data-theme", "sombre")' : 'removeAttribute("data-theme")'}, 1)`);

    /* Rien ne se lance tant que le bloc s'écrit. */
    const JS = "```js\nconst a = 1; // un\n```";
    await montrer(`${JS}\n\n\`\`\`mermaid\nflowchart LR\n A-->B\n\`\`\`\n\nEt $x^2$`, true);
    await attendre(900);
    const pendant = await chrome.eval(`({ ouvriers: window.__ouvriers.length, formules: document.querySelectorAll("math").length, images: document.images.length, couleurs: document.querySelectorAll("pre span").length, fichiers: performance.getEntriesByType("resource").filter((r) => /katex/i.test(r.name)).length })`);
    verifier("pendant l'écriture : le code fini est en couleurs ; schéma, dernière formule et KaTeX attendent", () => {
      assert.ok(pendant.couleurs > 0);
      assert.deepEqual([pendant.ouvriers, pendant.formules, pendant.images, pendant.fichiers], [1, 0, 0, 0]);
    });
    await montrer(`${JS}\n\n\`\`\`mermaid\nflowchart LR\n A-->B\n\`\`\`\n\nEt $x^2$`);
    await chrome.attendreQue(`document.images.length === 1 && document.images[0].naturalWidth > 0 && document.querySelector("math msup")`, { quoi: "le schéma et la formule" });
    verifier("à la fin : le schéma est une image, la formule est dessinée", () => {});

    /* Voir le code, voir le schéma. */
    await chrome.cliquer("Voir le code", { selecteur: "button" });
    await chrome.attendreQue(`[...document.querySelectorAll("pre")].some((p) => p.textContent === "flowchart LR\\n A-->B") && !document.images.length`, { quoi: "le code du schéma" });
    await chrome.cliquer("Voir le schéma", { selecteur: "button" });
    await chrome.attendreQue("document.images.length === 1", { quoi: "le retour au schéma" });
    verifier("« Voir le code » puis « Voir le schéma »", () => {});

    /* Entrées hostiles, dans la vraie page. */
    const HREF = "\\href{javascript:window.__pirate=1}{clic}";
    await montrer([
      "```mermaid", SCHEMA_PIEGE, "```", "", "```mermaid", SCHEMA_REGLAGES, "```", "", "```mermaid\nflowchart LR\n A --> --> [\n```", "",
      `$$\n${HREF}\n$$`, "", `Ligne $\\includegraphics{https://piege.test/x.png} + 1$ et $\\htmlData{a=b}{x}$, $\\url{https://piege.test}$.`, "", "$$\n\\def\\a{\\a\\a}\\a\n$$", "", `$$\n\\hspace{-900em}\\rule{900em}{900em}\\kern{-90em} x\n$$`, "",
      "```html\n<img src=x onerror=alert(1)><script>window.__pirate=1</script>\n```", "", TABLEAU_PIEGE,
    ].join("\n"));
    await chrome.attendreQue(`document.images.length === 2 && document.querySelectorAll("math").length >= 1`, { quoi: "les blocs piégés" });
    await attendre(500);
    const piege = await chrome.eval(`({
      pirate: window.__pirate ?? null,
      interdits: [...document.querySelectorAll("#root :is(script, a, iframe, object, embed, foreignObject, svg image, [href], [src]:not(img))")].map((e) => e.outerHTML.slice(0, 200)),
      images: [...document.images].every((i) => i.src.startsWith("data:image/svg+xml") && i.naturalWidth > 0),
      code: [...document.querySelectorAll("pre")].map((p) => p.textContent),
      texte: document.getElementById("root").innerText,
      largeurs: [...document.querySelectorAll("math")].map((m) => getComputedStyle(m.closest("[dir=ltr]")).contain),
      page: document.documentElement.scrollWidth <= innerWidth,
    })`);
    verifier("rien ne s'exécute, aucun lien, aucune adresse chargée", () => {
      assert.equal(piege.pirate, null);
      assert.deepEqual(piege.interdits, []);
      assert.ok(piege.images);
      assert.deepEqual(dehors, []);
    });
    verifier("le schéma invalide montre son code, la commande refusée et la macro sans fin leur texte, sans un mot dans la console", () => {
      assert.ok(piege.code.includes("flowchart LR\n A --> --> ["));
      for (const x of ["\\def\\a{\\a\\a}\\a", HREF, "$\\includegraphics{https://piege.test/x.png} + 1$", "$\\htmlData{a=b}{x}$", "$\\url{https://piege.test}$"]) assert.ok(piege.texte.includes(x), x);
      assert.deepEqual(bruit, []);
    });
    verifier("une formule aux espaces négatifs reste dans son cadre", () => {
      assert.ok(piege.largeurs.length > 0 && piege.largeurs.every((c) => c === "paint"), piege.largeurs.join());
      assert.ok(piege.page, "la page défile en largeur");
    });
    await capturer("piege");

    /* Copier et Excel, au clic. */
    await chrome.eval(`(navigator.clipboard.writeText = async (x) => { window.__copie = x; }, URL.createObjectURL = (b) => { b.arrayBuffer().then((o) => { window.__classeur = [...new Uint8Array(o)]; }); window.__type = b.type; return "blob:essai"; }, HTMLAnchorElement.prototype.click = function () { window.__nom = this.download; }, 1)`);
    await chrome.eval(`([...document.querySelectorAll("button")].filter((b) => b.innerText.trim() === "Copier").at(-1).click(), [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Excel").click(), 1)`);
    await chrome.attendreQue("window.__classeur && window.__copie", { quoi: "le classeur" });
    const depot = await chrome.eval("({ copie: window.__copie, octets: window.__classeur, type: window.__type, nom: window.__nom })");
    verifier("« Copier » et « Excel » donnent le tableau de l'écran", () => {
      assert.match(depot.copie, /^Poste\tMontant\tPart\n'=HYPERLINK/);
      assert.equal(depot.nom, "Tableau.xlsx");
      assert.match(depot.type, /spreadsheetml/);
      assert.equal(cellulesDe(lireZip(depot.octets)["xl/worksheets/sheet1.xml"]).B2.v, "1234.5");
      if (CAPTURES) writeFileSync(join(CAPTURES, "tableau.xlsx"), Buffer.from(depot.octets));
    });

    /* Démesure : la page répond toujours, et l'ouvrier abandonné n'empêche pas le bloc suivant. */
    const enorme = [`$$\n${"{".repeat(4_900)}\n$$`, "", `$${"x^{".repeat(160)}$`, "", `$$\n${"\\frac{1}{".repeat(400)}1${"}".repeat(400)}\n$$`, "", "```mermaid", "flowchart LR", ...Array.from({ length: 480 }, (_, i) => `N${i}-->N${(i * 7) % 480}`), "```", "", "```js", `/${"(a+)+".repeat(8_000)}`, "```", "", "```markdown", "*_`[".repeat(14_000), "```", "", "```js", "x".repeat(200_000), "```", "", "```js\nconst dernier = 1;\n```"].join("\n");
    await chrome.eval(`(window.__pire = 0, window.__avant = performance.now(), (function f() { const n = performance.now(); window.__pire = Math.max(window.__pire, n - window.__avant); window.__avant = n; setTimeout(f, 10); })(), 1)`);
    const [ms] = await chrono(async () => {
      await montrer(enorme);
      await chrome.attendreQue(`[...document.querySelectorAll("pre")].at(-1).querySelector("span")`, { delai: 15_000, quoi: "les couleurs du dernier bloc" });
    });
    const pire = Math.round(await chrome.eval("window.__pire"));
    verifier(`entrées démesurées : finies en ${ms} ms, page jamais figée plus de ${pire} ms`, () => assert.ok(ms < 12_000 && pire < 1_500, `${ms} ms, ${pire} ms`));

    /* Une réponse ordinaire, claire, sombre, puis en arabe. */
    const ordinaire = (titre, phrase) => `## ${titre}\n\n${phrase} $E = mc^2$, \\(\\mathbb{R}^n\\), **$\\vec{v}$**. $5 and $10.\n\n$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}, \\quad \\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}, \\quad \\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}\n$$\n\n\`\`\`python\n# Un commentaire\nclass Client:\n    def total(self, taux=1.2):\n        return f"{self.nom} : {sum(self.montants) * taux}"\n\`\`\`\n\n\`\`\`mermaid\nflowchart LR\n  A[Demande] --> B{Validée ?}\n  B -->|oui| C[Facture]\n  B -->|non| D[Relance]\n\`\`\`\n\n| Mois | Ventes |\n|---|---:|\n| Janvier | 1 234,5 |\n| Février | 98 |`;
    const attendreOrdinaire = () => chrome.attendreQue(`document.images.length === 1 && document.images[0].naturalWidth > 0 && document.querySelectorAll("math").length === 4 && document.querySelectorAll("pre span").length > 5`, { quoi: "la réponse ordinaire" });
    await montrer(ordinaire("Une réponse", "Une phrase avec"));
    await attendreOrdinaire();
    await capturer("clair");
    const clair = await chrome.eval(`({ src: document.images[0].src, lettres: document.querySelector("math msup mi:not([mathvariant=italic])") && [...document.querySelectorAll("math")].map((m) => m.textContent).join(" "), texte: document.getElementById("root").innerText })`);
    verifier("« \\mathbb{R} » est bien ℝ, et le prix à côté reste du texte", () => {
      assert.match(clair.lettres, /ℝ/);
      assert.ok(clair.texte.includes("$5 and $10."));
    });
    await theme(true);
    await chrome.attendreQue(`document.images[0]?.src !== ${JSON.stringify(clair.src)}`, { quoi: "le schéma redessiné en sombre" });
    await attendre(300);
    await capturer("sombre");
    verifier("changer de thème redessine le schéma à ses couleurs", () => {});

    /* Contraste mesuré sur le rendu, dans les deux thèmes. */
    for (const sombre of [true, false]) {
      await theme(sombre);
      const contrastes = await chrome.eval(`(() => {
        const toile = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        const lum = (nom) => { toile.fillStyle = "hsl(" + getComputedStyle(document.documentElement).getPropertyValue(nom).trim() + ")"; toile.fillRect(0, 0, 1, 1); const [r, g, b] = [...toile.getImageData(0, 0, 1, 1).data].map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const fond = lum("--muted");
        return ["commentaire", "chaine", "motcle", "nombre", "fonction", "type", "propriete"].map((n) => { const c = lum("--code-" + n); return [n, (Math.max(c, fond) + 0.05) / (Math.min(c, fond) + 0.05)]; });
      })()`);
      verifier(`couleurs du code lisibles en ${sombre ? "sombre" : "clair"} : contraste d'au moins ${Math.min(...contrastes.map((c) => c[1])).toFixed(1)}`, () => {
        for (const [nom, c] of contrastes) assert.ok(c >= 4.5, `${nom} : ${c.toFixed(2)}`);
      });
    }

    /* En arabe : la page va de droite à gauche ; code, formules et schémas non. */
    await chrome.eval(`(document.documentElement.setAttribute("dir", "rtl"), document.documentElement.setAttribute("lang", "ar"), 1)`);
    await montrer(ordinaire("إجابة", "جملة فيها"));
    await attendreOrdinaire();
    await attendre(300);
    const rtl = await chrome.eval(`({ page: getComputedStyle(document.querySelector("#root p:nth-child(2)")).direction, dedans: [...document.querySelectorAll("#root pre, #root math"), document.images[0].parentElement].map((e) => getComputedStyle(e).direction) })`);
    verifier("en arabe : le texte de droite à gauche ; code, formules et schéma de gauche à droite", () => {
      assert.equal(rtl.page, "rtl");
      assert.ok(rtl.dedans.every((x) => x === "ltr"), rtl.dedans.join());
    });
    await capturer("arabe");
    verifier("aucune erreur dans la console de bout en bout, aucune adresse extérieure", () => assert.deepEqual([bruit, dehors], [[], []]));

    /* L'impression, quand aucune instance ne fait le PDF : même contenu, sans les boutons. En dernier, car elle cherche l'instance. */
    await chrome.eval("window.imprimer().catch((e) => { window.__refus = String(e); }).then(() => 1)");
    const papier = await chrome.eval(`(() => { const f = [...document.querySelectorAll("iframe")].at(-1)?.contentDocument; return f && { boutons: f.querySelectorAll("button").length, image: f.images[0]?.naturalWidth ?? 0, formules: f.querySelectorAll("math").length, code: f.querySelector("pre")?.textContent.includes("def total(self, taux=1.2)"), cellules: f.querySelectorAll("td").length }; })()`);
    verifier("impression du navigateur : schéma, formules, code et tableau y sont, sans les boutons", () => {
      assert.ok(papier, "pas de page à imprimer");
      assert.ok(papier.image > 0, "le schéma n'est pas chargé");
      assert.deepEqual([papier.boutons, papier.formules, papier.code, papier.cellules], [0, 4, true, 4]);
    });
  } finally {
    await chrome.fermerTout();
    serveur.closeAllConnections();
    serveur.close();
  }
}
