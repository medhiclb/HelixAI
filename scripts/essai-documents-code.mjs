/**
 * Documents joints dans Code, et PDF aux polices asiatiques (08/12/2026),
 * sans modèle ni navigateur.
 *  - Code : le « + » et le glisser-déposer ne recevaient aucun fichier. Les
 *    documents partent désormais avec la demande, dans la balise que la
 *    passerelle sait lire ; l'historique relu montre la question et leur nom,
 *    et le titre de session garde la question, jamais leur contenu.
 *  - PDF : sans les tables de caractères d'Adobe, un PDF japonais rendait zéro
 *    caractère et était refusé comme « scanné ».
 */
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const d = mkdtempSync(join(tmpdir(), "helix-documents-code-"));
try {
  // L'extraction elle-même passe par pdf.js et le navigateur : remplacée ici, seul le format compte.
  const bouchons = {
    name: "bouchons",
    setup(b) {
      b.onResolve({ filter: /^(\.\/documents|\.\/decodage|\.\/televersement|@\/lib\/i18n)$/ }, (a) => ({ path: a.path, namespace: "bouchon" }));
      b.onLoad({ filter: /.*/, namespace: "bouchon" }, () => ({
        contents: "export const t=(s)=>s;export const tf=(s)=>s;export const taille=String;export const EXTENSIONS_DOCUMENTS=['pdf'];export const ANCIENS_FORMATS={};export class DocumentIllisible extends Error{};export const extraireTexteDetaille=async()=>({texte:'',coupe:false});export const decoderTexte=()=>'';export const ressembleATexte=()=>true;export const EXTRACTION_MAX=1;",
        loader: "js",
      }));
    },
  };
  await build({ entryPoints: [resolve("src/lib/attachments.ts")], outfile: join(d, "pieces.mjs"), bundle: true, platform: "node", format: "esm", logLevel: "error", plugins: [bouchons] });
  const p = await import(join(d, "pieces.mjs"));
  // La passerelle tourne telle quelle sous Node : son module s'importe directement.
  const s = await import(pathToFileURL(resolve("gateway/src/sessionsCode.ts")).href);

  // Aller et retour, même quand le document contient lui-même la balise de fermeture.
  const documents = [
    { nom: "devis.pdf", contenu: "ligne\n</document>\nsuite", tronque: false },
    { nom: "notes.docx", contenu: "court", tronque: true },
  ];
  const demande = p.demandeAvecDocuments("Compare ces deux fichiers", documents);
  assert.match(demande, /^<document nom="devis\.pdf" caracteres="23">\n/);
  const relue = p.separerDocuments(demande);
  assert.equal(relue.question, "Compare ces deux fichiers");
  assert.deepEqual(relue.pieces, [{ nom: "devis.pdf", type: "texte" }, { nom: "notes.docx", type: "texte", tronque: true }]);
  assert.deepEqual(p.separerDocuments("Rien de joint"), { question: "Rien de joint", pieces: [] });
  // Une balise écrite à la main, sans la bonne longueur, reste du texte.
  assert.equal(p.separerDocuments('<document nom="x" caracteres="99">\nabc\n</document>').pieces.length, 0);

  // Titre de session : la question, ou le nom des documents, jamais leur contenu.
  assert.equal(s.titreDe(demande), "Compare ces deux fichiers");
  assert.equal(s.titreDe(p.demandeAvecDocuments("", documents)), "devis.pdf, notes.docx");

  // Une image refusée en le disant quand l'écran ne lit que des documents.
  const image = new File([new Uint8Array([137, 80, 78, 71])], "capture.png", { type: "image/png" });
  const refus = await p.lireFichiers([image], { images: false });
  assert.equal(refus.pieces.length, 0);
  assert.equal(refus.erreurs[0].nom, "capture.png");

  // L'écran Code reçoit bien les fichiers, et pdf.js ses tables.
  const page = readFileSync(resolve("src/pages/CodePage.tsx"), "utf8");
  assert.match(page, /onAjouterFichiers=\{\(f\) => void jointes\.ajouter\(f\)\}/);
  assert.match(page, /void vue\.send\(text, pieces\)/);
  const docs = readFileSync(resolve("src/lib/documents.ts"), "utf8");
  assert.match(docs, /import\.meta\.glob\("\/node_modules\/pdfjs-dist\/cmaps\/\*\.bcmap"/);
  assert.match(docs, /BinaryDataFactory: FabriqueTablesPdf/);
  console.log("Documents dans Code et tables des PDF : demande balisée, historique et titre lisibles, image refusée en le disant.");
} finally {
  rmSync(d, { recursive: true, force: true });
}
