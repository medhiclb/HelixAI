/**
 * Pose le moteur de lecture des scans à côté de la passerelle construite
 * (24/12/2026, gateway/src/ocr.ts) : un seul fichier, WebAssembly compris, pris
 * dans le paquet npm épinglé par package-lock.json. L'image Docker et
 * l'application reçoivent `dist-gateway` en entier : rien d'autre à déclarer.
 */
import { copyFileSync, cpSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const racine = resolve(import.meta.dirname, "..");
mkdirSync(join(racine, "dist-gateway"), { recursive: true });
copyFileSync(join(racine, "node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js"), join(racine, "dist-gateway/moteur-ocr.cjs"));
copyFileSync(join(racine, "node_modules/tesseract.js-core/LICENSE"), join(racine, "dist-gateway/moteur-ocr.LICENSE.txt"));

// pdf.js, pour les pièces jointes que l'instance lit sans fenêtre ouverte (gateway/src/texteFichier.ts) : la version de l'interface, avec ses tables de caractères.
mkdirSync(join(racine, "dist-gateway/pdf"), { recursive: true });
for (const f of ["legacy/build/pdf.min.mjs", "legacy/build/pdf.worker.min.mjs", "LICENSE"]) copyFileSync(join(racine, "node_modules/pdfjs-dist", f), join(racine, "dist-gateway/pdf", f.split("/").pop()));
cpSync(join(racine, "node_modules/pdfjs-dist/cmaps"), join(racine, "dist-gateway/pdf/cmaps"), { recursive: true });
