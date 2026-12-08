/**
 * Mode voix du Chat (08/12/2026) : texte d'une réponse préparé pour la voix,
 * sans micro, sans voix et sans réseau.
 *  - Markdown nettoyé : ni `**`, ni `#`, ni adresse ; blocs de code et
 *    tableaux remplacés par une courte mention ; liens par leur texte.
 *  - Découpage en phrases (français, anglais, chinois, japonais, arabe), et
 *    phrases stables pendant que la réponse s'écrit.
 *  - Reprise de parole : un bruit bref ne coupe pas la lecture.
 */
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { transform } from "esbuild";

const code = (await transform(readFileSync("src/lib/texteParle.ts", "utf8"), { loader: "ts", format: "cjs" })).code;
const m = { exports: {} };
vm.runInNewContext(code, { module: m, exports: m.exports });
// Les tableaux rendus viennent d'un autre contexte : on les recopie pour les comparer strictement.
const ici = (f) => (...a) => JSON.parse(JSON.stringify(f(...a)));
const { texteAPrononcer, RepriseParole } = m.exports;
const decouperPhrases = ici(m.exports.decouperPhrases);
const regrouperPhrases = ici(m.exports.regrouperPhrases);

const mentions = { code: "[code]", tableau: "[tableau]", lien: "[lien]", image: "[image]" };
const parle = (md, enCours = false) => texteAPrononcer(md, mentions, enCours);
let n = 0;
const ok = (nom, f) => {
  f();
  n++;
  console.log("ok  " + nom);
};

ok("titres, gras, italique, barré, code en ligne", () => {
  assert.equal(parle("## Résumé\n\nC'est **important** et *utile*, pas ~~faux~~. Lancez `npm test`."), "Résumé\n\nC'est important et utile, pas faux. Lancez npm test.");
  assert.equal(parle("# Titre ###"), "Titre");
  assert.equal(parle("__souligné__ et _penché_"), "souligné et penché");
});

ok("snake_case et multiplication restent", () => {
  assert.equal(parle("La variable nom_de_fichier vaut 2 * 3."), "La variable nom_de_fichier vaut 2 * 3.");
});

ok("listes, citations, séparateurs, cases à cocher", () => {
  assert.equal(parle("- un\n* deux\n+ trois\n1. quatre\n2) cinq\n> cité\n---\n- [x] fait"), "un\ndeux\ntrois\nquatre\ncinq\ncité\n\nfait");
});

ok("blocs de code remplacés par une mention", () => {
  assert.equal(parle("Voici :\n```js\nconst a = 1;\nconsole.log(a);\n```\nFin."), "Voici :\n\n[code]\n\nFin.");
  assert.equal(parle("~~~\nx\n~~~"), "[code]");
  // Réponse en cours : le bloc ouvert n'est pas lu ligne à ligne, et sa mention attend la fermeture.
  assert.equal(parle("Voici :\n```python\nprint(1)", true), "Voici :");
  assert.equal(parle("Voici :\n```python\nprint(1)", false), "Voici :\n\n[code]");
});

ok("tableaux remplacés par une mention", () => {
  assert.equal(parle("Avant.\n| a | b |\n|---|---|\n| 1 | 2 |\nAprès."), "Avant.\n[tableau]\nAprès.");
});

ok("liens par leur texte, adresses et images", () => {
  assert.equal(parle("Voir [la doc](https://exemple.fr/doc) et https://exemple.fr/page."), "Voir la doc et [lien].");
  assert.equal(parle("<https://exemple.fr>"), "[lien]");
  assert.equal(parle("![Un chat](chat.png) ![](x.png)"), "Un chat [image]");
  assert.equal(parle("[réf][1]\n\n[1]: https://exemple.fr"), "réf");
});

ok("raisonnement et balises HTML jamais lus", () => {
  assert.equal(parle("<think>je réfléchis</think>Bonjour.<br>Suite."), "Bonjour.\nSuite.");
  assert.equal(parle("Début.<think>pas fini", true), "Début.");
});

ok("emphase pas encore fermée (réponse en cours)", () => {
  assert.equal(parle("C'est **impor", true), "C'est impor");
});

ok("phrases en français, abréviations et nombres", () => {
  assert.deepEqual(decouperPhrases("Bonjour M. Dupont. Le prix est 3.14 euros ! Vraiment ? Oui… « Très bien. » Fin"), [
    "Bonjour M. Dupont.",
    "Le prix est 3.14 euros !",
    "Vraiment ?",
    "Oui…",
    "« Très bien. »",
    "Fin",
  ]);
  assert.deepEqual(decouperPhrases("Voir helix.fr, p. ex. la page 3. Puis J. Martin arrive."), ["Voir helix.fr, p. ex. la page 3.", "Puis J. Martin arrive."]);
});

ok("phrases en anglais", () => {
  assert.deepEqual(decouperPhrases('He said "stop." Then e.g. Dr. Smith left. Done!'), ['He said "stop."', "Then e.g. Dr. Smith left.", "Done!"]);
});

ok("phrases en chinois et en japonais (sans espace)", () => {
  assert.deepEqual(decouperPhrases("你好。今天天气很好！你呢？"), ["你好。", "今天天气很好！", "你呢？"]);
  assert.deepEqual(decouperPhrases("こんにちは。「元気です。」ありがとう！"), ["こんにちは。", "「元気です。」", "ありがとう！"]);
});

ok("phrases en arabe", () => {
  assert.deepEqual(decouperPhrases("مرحبا. كيف حالك؟ أنا بخير!"), ["مرحبا.", "كيف حالك؟", "أنا بخير!"]);
});

ok("une fin de ligne finit une phrase ; le vide et la ponctuation seule ne se disent pas", () => {
  assert.deepEqual(decouperPhrases("Titre\n\n- \n...\nTexte sans point"), ["Titre", "Texte sans point"]);
});

ok("réponse en cours : la dernière phrase attend, les autres ne changent plus", () => {
  const complet = "Première phrase. Deuxième phrase ! Troisième en cours";
  assert.deepEqual(decouperPhrases(complet, false), ["Première phrase.", "Deuxième phrase !"]);
  assert.deepEqual(decouperPhrases("Première phrase. Deuxième phrase !", false), ["Première phrase."]);
  assert.deepEqual(decouperPhrases("Un titre\n", false), ["Un titre"]);
  // Chaque préfixe rend un début de la liste finale : compter les phrases lues suffit.
  const md = "## Plan\n\nD'abord **ceci**. Ensuite [cela](https://x.fr) !\n\n```sh\nls\n```\n\n- un point\n- 你好。再见。\n- مرحبا. شكرا؟\nFin.";
  const final = decouperPhrases(parle(md), true);
  for (let i = 1; i <= md.length; i++) {
    const partiel = decouperPhrases(parle(md.slice(0, i), true), false);
    assert.deepEqual(partiel, final.slice(0, partiel.length), `préfixe de ${i} caractères : ${JSON.stringify(partiel)}`);
  }
  assert.deepEqual(final, ["Plan", "D'abord ceci.", "Ensuite cela !", "[code]", "un point", "你好。", "再见。", "مرحبا.", "شكرا؟", "Fin."]);
});

ok("regroupement en passages pour la voix neuronale", () => {
  assert.deepEqual(regrouperPhrases(["Un.", "Deux.", "Trois."], 10), ["Un. Deux.", "Trois."]);
  assert.deepEqual(regrouperPhrases(["你好。", "再见。"], 10), ["你好。再见。"]);
  const long = "mot ".repeat(100).trim();
  const p = regrouperPhrases([long], 50);
  assert.ok(p.every((x) => x.length <= 50), "aucun passage au-delà du maximum");
  assert.equal(p.join(" "), long, "rien de perdu");
  const han = "字".repeat(25);
  assert.deepEqual(regrouperPhrases([han], 10), ["字".repeat(10), "字".repeat(10), "字".repeat(5)]);
});

ok("reprise de parole : un bruit bref ne coupe pas, une voix tenue oui", () => {
  let r = new RepriseParole();
  assert.equal(r.observer(0.2, 0), false);
  assert.equal(r.observer(0.2, 100), false);
  assert.equal(r.observer(0, 300), false);
  assert.equal(r.observer(0.2, 600), false, "le compte repart après un trou");
  assert.equal(r.observer(0.2, 900), false);
  r = new RepriseParole();
  for (const ms of [0, 50, 100, 150, 200, 250, 300, 350]) assert.equal(r.observer(0.1, ms), false);
  assert.equal(r.observer(0.1, 400), true);
  r = new RepriseParole();
  for (const ms of [0, 100, 200, 300, 400, 500]) assert.equal(r.observer(0.03, ms), false, "l'écho faible ne coupe pas");
});

console.log(`\n${n} essais du mode voix réussis.`);
