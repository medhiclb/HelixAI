/**
 * Correctifs de l'interface et du processus principal du 08/12/2026, sans
 * application ni modèle.
 *  - Bot de réunion : le script injecté dans la page Meet garde ses `\s`
 *    (le gabarit de texte les réduisait à `s`).
 *  - Grand stockage des Chats : les écritures demandées pendant qu'une autre
 *    se fait se regroupent en une seule, avec la dernière valeur, et celle
 *    restée en file part à la fermeture de la page.
 *  - Texte mis en forme : une liste numérotée coupée reprend à son numéro.
 */
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const d = mkdtempSync(join(tmpdir(), "helix-interface-1208-"));
try {
  /* ---- Bot de réunion : le gabarit du script de la page ---------------- */
  const bot = readFileSync(resolve("electron/botReunion.cjs"), "utf8");
  const source = /function scriptPassage\(nom\) \{[\s\S]*?\n\}\n/.exec(bot)?.[0];
  assert.ok(source, "scriptPassage introuvable");
  const scriptPassage = new Function(`${source}; return scriptPassage;`)();
  const script = scriptPassage("Helix");
  // Le défaut d'origine : `/s+/g` dans la page retirait les « s » des libellés.
  assert.doesNotMatch(script, /\/s\+\/g/);
  assert.match(script, /\/\\s\+\/g/);
  // Le script reste du JavaScript valable une fois injecté.
  new Function(script);
  // Et « ask to join » se reconnaît : on rejoue la normalisation du libellé telle que la page la reçoit.
  const normaliser = new Function("x", `return x${/\.replace\(\/\\s\+\/g, " "\)/.exec(script)[0]}.trim();`);
  assert.equal(normaliser("Ask  to\njoin"), "Ask to join");

  /* ---- Grand stockage : écritures regroupées ----------------------------- */
  const poses = [];
  let liberer;
  const ecouteurs = {};
  globalThis.window = {
    addEventListener: (nom, f) => (ecouteurs[nom] = f),
    dispatchEvent: () => true,
    helix: {
      grand: {
        disponible: true,
        cles: ["sessions"],
        valeurs: {},
        poser: (cle, valeur) => {
          poses.push(valeur);
          // La première écriture reste en cours tant que l'essai ne la libère pas.
          if (poses.length === 1) return new Promise((r) => (liberer = () => r(true)));
          return Promise.resolve(true);
        },
      },
    },
  };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  await build({ entryPoints: [resolve("src/lib/store/grandStockage.ts")], outfile: join(d, "grand.mjs"), bundle: true, platform: "neutral", format: "esm", logLevel: "error" });
  const g = await import(join(d, "grand.mjs"));
  g.ecrireGrand("sessions", "[1]");
  g.ecrireGrand("sessions", "[1,2]");
  g.ecrireGrand("sessions", "[1,2,3]");
  assert.deepEqual(poses, ["[1]"], "une seule écriture à la fois");
  assert.equal(g.lireGrand("sessions"), "[1,2,3]", "la lecture rend la dernière valeur tout de suite");
  liberer();
  assert.equal(await g.issueDerniereEcriture("sessions"), "fichier");
  assert.deepEqual(poses, ["[1]", "[1,2,3]"], "les écritures en file partent en une, avec la dernière valeur");

  // Fermeture de la page avec une écriture en file : elle part sans attendre.
  poses.length = 0;
  g.ecrireGrand("sessions", "[4]");
  g.ecrireGrand("sessions", "[4,5]");
  assert.deepEqual(poses, ["[4]"]);
  ecouteurs.pagehide();
  assert.deepEqual(poses, ["[4]", "[4,5]"]);
  liberer?.();

  /* ---- Texte mis en forme : liste numérotée reprise ---------------------- */
  await build({
    stdin: {
      contents: `import { renderToStaticMarkup } from "react-dom/server";
        import { createElement } from "react";
        import { TexteRiche } from "@/components/ui/TexteRiche";
        export const rendu = (texte) => renderToStaticMarkup(createElement(TexteRiche, { texte }));`,
      resolveDir: resolve("."),
      loader: "tsx",
    },
    // CommonJS : le rendu côté serveur de React fait des `require` de modules de Node.
    outfile: join(d, "texte.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    logLevel: "error",
  });
  const { rendu } = createRequire(import.meta.url)(join(d, "texte.cjs"));
  const html = rendu("1. Un\n2. Deux\n\nExplication.\n\n3. Trois\n4. Quatre");
  assert.match(html, /<ol[^>]*>.*Un.*Deux.*<\/ol>/);
  assert.match(html, /<ol[^>]* start="3"[^>]*>.*Trois/);
  assert.doesNotMatch(html, /start="1"/);

  /* ---- Tableaux, séparations et blocs de code (23/12/2026) -------------- */
  const cellules = (h, balise) => [...h.matchAll(new RegExp(`<${balise} class="([^"]*)">(.*?)</${balise}>`, "g"))].map((m) => [m[2], /text-(start|center|end)/.exec(m[1])?.[1]]);
  const tableau = rendu("Voici :\n| Mois | Ventes | Avis |\n|:---|---:|:-:|\n| Janvier | 120 | **bon** |\n| Février |\nEnsuite.");
  assert.deepEqual(cellules(tableau, "th"), [["Mois", "start"], ["Ventes", "end"], ["Avis", "center"]]);
  assert.deepEqual(cellules(tableau, "td").map((c) => c[0].replace(/<[^>]+>/g, "")), ["Janvier", "120", "bon", "Février", "", ""], "une ligne trop courte ne décale rien");
  assert.match(tableau, /<p[^>]*>Voici :<\/p>.*<table.*<\/table>.*<p[^>]*>Ensuite\.<\/p>/s);
  assert.deepEqual(cellules(rendu("| a | b |\n|---|---|\n| `x|y` | 1 \\| 2 |"), "td").map((c) => c[0].replace(/<[^>]+>/g, "")), ["x|y", "1 | 2"], "une barre protégée reste dans sa cellule");
  assert.deepEqual(cellules(rendu("| a | b | c |\n|---|---|---|\n| 1 || 3 |"), "td").map((c) => c[0]), ["1", "", "3"], "une cellule vide garde sa place");
  assert.deepEqual(cellules(rendu("a | b\n--- | ---\n1 | 2"), "td").map((c) => c[0]), ["1", "2"], "sans barres au bord");
  for (const texte of ["vrai | faux, au choix", "| a | b |", "| a | b |\n|---|"]) assert.doesNotMatch(rendu(texte), /<table/, `pas un tableau : ${texte}`);
  assert.doesNotMatch(rendu("| <img src=x onerror=alert(1)> | b |\n|---|---|\n| <script>1</script> | 2 |"), /<img|<script/, "rien du modèle n'est interprété");
  assert.match(rendu("Avant\n\n---\n\nAprès"), /Avant.*<hr[^>]*>.*Après/s);
  const code = rendu("```python\nprint(1)\n---\n| a | b |\n```");
  assert.match(code, /<span dir="ltr">python<\/span>/);
  assert.match(code, /<pre dir="ltr"[^>]*>print\(1\)\n---\n\| a \| b \|<\/pre>/, "le code reste tel quel");
  assert.match(code, /<button/);
  // Un tableau de 2 000 barres, et une ligne sans fin : le découpage reste immédiat.
  const depart = Date.now();
  rendu(`${"| a ".repeat(2000)}|\n${"|---".repeat(2000)}|\n${"- ".repeat(20000)}x\n${"-".repeat(20000)}x`);
  assert.ok(Date.now() - depart < 2000, `découpage trop lent : ${Date.now() - depart} ms`);

  console.log("Interface du 08/12/2026 : gabarit du bot, écritures des Chats regroupées, listes numérotées reprises ; tableaux et blocs de code.");
} finally {
  rmSync(d, { recursive: true, force: true });
}
