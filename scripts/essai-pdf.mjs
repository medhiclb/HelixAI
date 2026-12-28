/**
 * PDF écrits par l'IA (08/12/2026), sans Electron ni modèle :
 * `node scripts/essai-pdf.mjs`.
 *
 *  - le Markdown du modèle devient du HTML sûr : aucune balise ni aucun lien
 *    `javascript:` n'en sort (gateway/src/pdf.ts) ;
 *  - le document est demandé au navigateur de l'application par `POST /pdf`,
 *    avec la clé (un faux service le vérifie ici) ;
 *  - sans atelier, l'outil `bureau__creer_pdf` n'est offert que si
 *    l'application prête son navigateur (avec Word et PowerPoint depuis le
 *    08/12/2026, voir essai-ooxml.mjs) ;
 *  - la route `POST /helix/pdf` exige une séance, et la fenêtre qui imprime
 *    n'exécute rien et ne charge rien (electron/rendu.cjs).
 *
 * Essayé à la main le 08/12/2026 dans le vrai Electron : un document avec
 * tableau, japonais, chinois et arabe sort en PDF A4, l'arabe de droite à
 * gauche, les balises injectées écrites en texte.
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const pdf = await import(pathToFileURL(resolve("gateway/src/pdf.ts")).href);

// 1. Le Markdown d'un modèle ne fait sortir aucun HTML.
const piege = [
  "# Titre <b>gras</b>",
  "Texte <script>alert(1)</script> et <img src=x onerror=alert(2)>.",
  "[mal](javascript:alert(3)) [bien](https://helix-agence.fr) [données](data:text/html,x)",
  "| a | b |",
  "|---|---|",
  "| <iframe src=x> | **ok** |",
  "```",
  "</code></pre><script>alert(4)</script>",
  "```",
].join("\n");
const html = pdf.markdownVersHtml(piege);
assert.doesNotMatch(html, /<(script|img|iframe|b)\b/i, "aucune balise du modèle");
assert.doesNotMatch(html, /href="(javascript|data):/i, "aucun lien actif dangereux");
assert.match(html, /<a href="https:\/\/helix-agence\.fr">bien<\/a>/);
assert.match(html, /<table>.*<strong>ok<\/strong>/s);
assert.match(html, /&lt;\/code&gt;&lt;\/pre&gt;&lt;script&gt;/);
assert.match(html, /<h1 dir="auto">Titre &lt;b&gt;gras&lt;\/b&gt;<\/h1>/);

// Listes, citation, séparateur, tâches.
const listes = pdf.markdownVersHtml("- un\n- deux\n  suite\n\n1. a\n2. b\n\n> cité\n\n---\n\n- [x] fait\n- [ ] à faire");
assert.match(listes, /<ul><li dir="auto">un<\/li><li dir="auto">deux suite<\/li><\/ul>/);
assert.match(listes, /<ol>.*<\/ol>/s);
assert.match(listes, /<blockquote><p dir="auto">cité<\/p><\/blockquote>/);
assert.match(listes, /<hr>/);
assert.match(listes, /☑ fait.*☐ à faire/s);

// Le document : une politique qui interdit tout chargement, et le titre non répété.
const doc = pdf.documentHtml("Rapport", "# Rapport\n\nCorps", "ja");
assert.match(doc, /Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"/);
assert.match(doc, /<html lang="ja">/);
assert.equal((doc.match(/<h1/g) ?? []).length, 1);
assert.doesNotMatch(pdf.documentHtml('"><script>', "x", '"><x'), /<script>|lang=""><x/);

// 2. Sans application : rien.
delete process.env.HELIX_RENDU_URL;
delete process.env.HELIX_RENDU_CLE;
assert.equal(pdf.pdfDisponible(), false);
assert.equal(await pdf.produirePdf("t", "x"), null);

// 3. Avec un faux navigateur d'application : la clé est envoyée, le PDF rendu, une réponse qui n'en est pas un refusée.
const CLE = "cle-de-l-essai";
let recu = null;
let reponse = Buffer.from("%PDF-1.4\n%essai\n");
const faux = createServer((req, res) => {
  let corps = "";
  req.on("data", (c) => (corps += c));
  req.on("end", () => {
    recu = { url: req.url, cle: req.headers["x-helix-cle"], type: req.headers["content-type"], corps };
    res.writeHead(200, { "Content-Type": "application/pdf" });
    res.end(reponse);
  });
});
await new Promise((r) => faux.listen(0, "127.0.0.1", r));
process.env.HELIX_RENDU_URL = `http://127.0.0.1:${faux.address().port}`;
process.env.HELIX_RENDU_CLE = CLE;
try {
  assert.equal(pdf.pdfDisponible(), true);
  const sortie = await pdf.produirePdf("Note", "Bonjour **toi** <script>x</script>");
  assert.ok(sortie && sortie.subarray(0, 5).toString("latin1") === "%PDF-");
  assert.equal(recu.url, "/pdf");
  assert.equal(recu.cle, CLE);
  assert.match(recu.type, /text\/html/);
  assert.match(recu.corps, /<strong>toi<\/strong> &lt;script&gt;/);
  reponse = Buffer.from("<html>pas un pdf</html>");
  assert.equal(await pdf.produirePdf("Note", "x"), null, "une réponse qui n'est pas un PDF est refusée");
  assert.equal(await pdf.produirePdf("Note", "x".repeat(pdf.TEXTE_PDF_MAX + 1)), null, "texte trop long refusé");
} finally {
  faux.close();
}

// 4. Le câblage : l'outil sans atelier, la route sous séance, la fenêtre fermée.
const bureau = readFileSync("gateway/src/bureau.ts", "utf8");
// Depuis le 08/12/2026, Word et PowerPoint l'accompagnent sans atelier (ooxml.ts, essai-ooxml.mjs).
assert.match(bureau, /if \(!atelierPret\(\)\) return \[outilDocx\(\), outilPptx\(\), \.\.\.\(pdfDisponible\(\) \? \[outilPdf\(\)\] : \[\]\)\];/);
assert.match(bureau, /if \(nom === "creer_pdf" && pdfDisponible\(\)\) return creerPdfParLeNavigateur\(args\);/);
assert.match(bureau, /const verdict = await cheminSur\(args\.chemin, "\.pdf"\);/, "le PDF reste dans le dossier de travail");
const index = readFileSync("gateway/src/index.ts", "utf8");
assert.match(index, /\{ methode: "POST", chemin: "\/helix\/pdf" \}/);
assert.match(index, /path === "\/helix\/pdf"\) return avecSeance\(/);
const rendu = readFileSync("electron/rendu.cjs", "utf8");
assert.match(rendu, /javascript: false/);
// Depuis le 28/12/2026, la page vient de la mémoire (une note de frais dépasse ce qu'une adresse `data:` peut porter) : elle seule, et `data:`, passent.
assert.match(rendu, /const adresse = "helix-pdf:\/\/document\/";/);
assert.match(rendu, /callback\(\{ cancel: d\.url !== adresse && !d\.url\.startsWith\("data:"\) \}\)/);
assert.match(rendu, /ses\.protocol\.handle\("helix-pdf", \(r\) => \(r\.url === adresse \?/, "une adresse, un document, dans la session de cette page seulement");
assert.match(rendu, /timingSafeEqual/);
const profil = readFileSync("src/lib/store/profile.ts", "utf8");
assert.match(profil, /Ne dis jamais que tu ne peux pas produire de PDF/);

console.log("PDF : Markdown du modèle échappé, document demandé à l'application avec sa clé, outil offert sans atelier, route sous séance.");
