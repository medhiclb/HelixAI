/**
 * Pose le moteur de lecture des scans à côté de la passerelle construite
 * (24/12/2026, gateway/src/ocr.ts) : un seul fichier, WebAssembly compris, pris
 * dans le paquet npm épinglé par package-lock.json. L'image Docker et
 * l'application reçoivent `dist-gateway` en entier : rien d'autre à déclarer.
 */
import { copyFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const racine = resolve(import.meta.dirname, "..");
mkdirSync(join(racine, "dist-gateway"), { recursive: true });
copyFileSync(join(racine, "node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js"), join(racine, "dist-gateway/moteur-ocr.cjs"));
copyFileSync(join(racine, "node_modules/tesseract.js-core/LICENSE"), join(racine, "dist-gateway/moteur-ocr.LICENSE.txt"));
