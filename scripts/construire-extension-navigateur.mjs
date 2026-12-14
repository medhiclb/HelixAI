/*
 * Construit les paquets de l'extension de navigateur (14/12/2026).
 *
 *   node scripts/construire-extension-navigateur.mjs
 *
 * Produit, dans `dist-extension/` (ignoré par git) :
 *  - helix-navigateur-chrome-<version>.zip : Chrome, Edge, Brave (Manifest V3,
 *    panneau latéral) ;
 *  - helix-navigateur-firefox-<version>.zip : Firefox (même code, barre
 *    latérale à la place du panneau, service de fond en script).
 *
 * Sans dépendance : le zip est écrit ici (zlib de Node pour la compression,
 * CRC-32 calculé à la main, Node 22.0 et 22.1 n'ayant pas `zlib.crc32`).
 * Les dates des entrées sont fixes : deux constructions du même code donnent
 * le même fichier, octet pour octet.
 *
 * Rien n'est publié : ni sur le Chrome Web Store, ni sur addons.mozilla.org.
 * Avant d'écrire, le script vérifie que chaque fichier nommé par le manifeste
 * existe et que les neuf catalogues de langue ont toutes les clés du
 * français : un paquet incomplet ne sort pas.
 */
import { deflateRawSync } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SOURCE = join(RACINE, "extensions", "navigateur");
export const LANGUES = ["fr", "en", "zh", "ja", "es", "de", "ar", "ru", "hi"];

/* ------------------------------------------------------------------ */
/* Zip                                                                  */
/* ------------------------------------------------------------------ */

const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(octets) {
  let c = 0xffffffff;
  for (let i = 0; i < octets.length; i++) c = TABLE_CRC[(c ^ octets[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * @param {{ nom: string, octets: Buffer }[]} entrees
 * @returns {Buffer}
 */
export function zipper(entrees) {
  const locaux = [];
  const central = [];
  let decalage = 0;
  // 1er janvier 1980, 00:00 : la plus petite date du format, la même à chaque construction.
  const HEURE = 0;
  const DATE = (0 << 9) | (1 << 5) | 1;
  for (const { nom, octets } of entrees) {
    const n = Buffer.from(nom, "utf8");
    const comprime = deflateRawSync(octets, { level: 9 });
    const comprimee = comprime.length < octets.length;
    const donnees = comprimee ? comprime : octets;
    const crc = crc32(octets);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // noms en UTF-8
    local.writeUInt16LE(comprimee ? 8 : 0, 8);
    local.writeUInt16LE(HEURE, 10);
    local.writeUInt16LE(DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(donnees.length, 18);
    local.writeUInt32LE(octets.length, 22);
    local.writeUInt16LE(n.length, 26);
    local.writeUInt16LE(0, 28);
    locaux.push(local, n, donnees);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(comprimee ? 8 : 0, 10);
    c.writeUInt16LE(HEURE, 12);
    c.writeUInt16LE(DATE, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(donnees.length, 20);
    c.writeUInt32LE(octets.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(decalage, 42);
    central.push(c, n);
    decalage += local.length + n.length + donnees.length;
  }
  const tailleCentral = central.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entrees.length, 8);
  fin.writeUInt16LE(entrees.length, 10);
  fin.writeUInt32LE(tailleCentral, 12);
  fin.writeUInt32LE(decalage, 16);
  return Buffer.concat([...locaux, ...central, fin]);
}

/* ------------------------------------------------------------------ */
/* Manifestes                                                           */
/* ------------------------------------------------------------------ */

export function lireManifeste() {
  return JSON.parse(readFileSync(join(SOURCE, "manifest.json"), "utf8"));
}

/**
 * Le manifeste de Firefox, tiré de celui de Chrome. Firefox n'a pas de
 * panneau latéral (`side_panel`, permission `sidePanel`) mais une barre
 * latérale (`sidebar_action`), et lance le service de fond comme un script
 * (`background.scripts`). Le reste (permissions, hôtes, politique de
 * contenu) est le même, et fond.js choisit l'API qui existe.
 * @param {ReturnType<typeof lireManifeste>} chrome
 */
export function manifesteFirefox(chrome) {
  const m = structuredClone(chrome);
  delete m.side_panel;
  delete m.minimum_chrome_version;
  m.permissions = m.permissions.filter((p) => p !== "sidePanel");
  m.background = { scripts: [chrome.background.service_worker] };
  m.sidebar_action = { default_panel: chrome.side_panel.default_path, default_title: chrome.action.default_title, default_icon: chrome.action.default_icon, open_at_install: false };
  // `optional_host_permissions` et `storage.session` : Firefox 128 au moins.
  m.browser_specific_settings = { gecko: { id: "helix-navigateur@helix-agence.fr", strict_min_version: "128.0" } };
  return m;
}

/* ------------------------------------------------------------------ */
/* Vérifications avant d'écrire                                         */
/* ------------------------------------------------------------------ */

function fichiersDe(dossier) {
  const sortie = [];
  for (const nom of readdirSync(dossier).sort()) {
    if (nom.startsWith(".")) continue;
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) sortie.push(...fichiersDe(chemin));
    else sortie.push(chemin);
  }
  return sortie;
}

/** Les problèmes qui empêchent de livrer, vides si tout va bien. */
export function verifierSource() {
  const problemes = [];
  const m = lireManifeste();
  const nommes = [
    m.background?.service_worker,
    m.side_panel?.default_path,
    ...Object.values(m.icons ?? {}),
    ...Object.values(m.action?.default_icon ?? {}),
  ];
  for (const f of nommes) if (!f || !existsSync(join(SOURCE, f))) problemes.push(`fichier absent : ${f}`);
  const reference = JSON.parse(readFileSync(join(SOURCE, "_locales", "fr", "messages.json"), "utf8"));
  const cles = Object.keys(reference);
  for (const l of LANGUES) {
    const f = join(SOURCE, "_locales", l, "messages.json");
    if (!existsSync(f)) {
      problemes.push(`catalogue absent : ${l}`);
      continue;
    }
    const cat = JSON.parse(readFileSync(f, "utf8"));
    for (const k of cles) if (typeof cat[k]?.message !== "string" || !cat[k].message.trim()) problemes.push(`${l} : clé manquante ou vide « ${k} »`);
    for (const k of Object.keys(cat)) if (!(k in reference)) problemes.push(`${l} : clé inconnue du français « ${k} »`);
  }
  return problemes;
}

/* ------------------------------------------------------------------ */
/* Construction                                                         */
/* ------------------------------------------------------------------ */

/**
 * @param {{ sortie?: string }} [o]
 * @returns {{ chrome: string, firefox: string, version: string, fichiers: string[] }}
 */
export function construire(o = {}) {
  const problemes = verifierSource();
  if (problemes.length) throw new Error(`Extension de navigateur incomplète :\n- ${problemes.join("\n- ")}`);
  const sortie = o.sortie ?? join(RACINE, "dist-extension");
  mkdirSync(sortie, { recursive: true });
  const manifeste = lireManifeste();
  const fichiers = fichiersDe(SOURCE)
    .map((f) => relative(SOURCE, f).split(sep).join("/"))
    .filter((f) => f !== "manifest.json");
  const entrees = (m) => [
    { nom: "manifest.json", octets: Buffer.from(JSON.stringify(m, null, 2) + "\n") },
    ...fichiers.map((nom) => ({ nom, octets: readFileSync(join(SOURCE, nom)) })),
  ];
  const chrome = join(sortie, `helix-navigateur-chrome-${manifeste.version}.zip`);
  const firefox = join(sortie, `helix-navigateur-firefox-${manifeste.version}.zip`);
  writeFileSync(chrome, zipper(entrees(manifeste)));
  writeFileSync(firefox, zipper(entrees(manifesteFirefox(manifeste))));
  return { chrome, firefox, version: manifeste.version, fichiers: ["manifest.json", ...fichiers] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const r = construire();
    console.log(`Extension de navigateur ${r.version} : ${r.fichiers.length} fichiers.`);
    console.log(`  ${relative(RACINE, r.chrome)}  (Chrome, Edge, Brave)`);
    console.log(`  ${relative(RACINE, r.firefox)}  (Firefox)`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
