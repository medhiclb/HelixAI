/*
 * Catalogue de compétences de la communauté : génère ou vérifie l'index
 * (14/12/2026). Sans dépendance : Node 24 et ce dépôt.
 *
 *   node scripts/catalogue-index.mjs              relit chaque compétence et réécrit
 *                                                 catalogue/competences/index.json
 *   node scripts/catalogue-index.mjs --verifier   relit tout, et échoue si une
 *                                                 compétence est refusée ou si l'index
 *                                                 n'est pas exactement celui qu'on
 *                                                 générerait (rien n'est écrit)
 *   --racine <dossier>                            un autre dépôt que celui du script
 *                                                 (le workflow catalogue.yml lit la
 *                                                 pull request avec le script de la
 *                                                 branche de base)
 *
 * Les règles sont celles que Helix applique en téléchargeant
 * (gateway/src/catalogueRegles.ts, importé tel quel) : une seule définition de
 * ce qui est accepté, pour la pull request et pour l'installation.
 */
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  LIMITES_CATALOGUE,
  decoderTexte,
  genreFichier,
  identifiantValide,
  problemeContenu,
  problemeIndex,
  problemeMeta,
  tailleMaxFichier,
} from "../gateway/src/catalogueRegles.ts";

const args = process.argv.slice(2);
const VERIFIER = args.includes("--verifier");
const iRacine = args.indexOf("--racine");
const RACINE = iRacine >= 0 && args[iRacine + 1] ? resolve(args[iRacine + 1]) : join(dirname(fileURLToPath(import.meta.url)), "..");
const DOSSIER = join(RACINE, "catalogue", "competences");
const INDEX = join(DOSSIER, "index.json");

const problemes = [];
const refuser = (ou, quoi) => problemes.push(`${ou} : ${quoi}`);

/** Relit une compétence ; rend son entrée d'index, ou null (le problème est noté). */
function lireCompetence(id) {
  const dossier = join(DOSSIER, id);
  if (!identifiantValide(id)) return refuser(id, "nom de dossier : minuscules, chiffres et tirets, 64 caractères au plus"), null;
  const fichiers = [];
  const textes = new Map();
  let meta = null;
  let total = 0;
  let joints = 0;
  for (const nom of readdirSync(dossier).sort()) {
    const chemin = join(dossier, nom);
    const etat = lstatSync(chemin);
    // Ni lien symbolique, ni sous-dossier : un fichier ordinaire, ou rien.
    if (!etat.isFile()) return refuser(`${id}/${nom}`, "seuls des fichiers ordinaires (ni dossier ni lien)"), null;
    const genre = genreFichier(nom);
    if (!genre) return refuser(`${id}/${nom}`, "fichier refusé : meta.json, SKILL.md, SKILL.<langue>.md, et au plus trois fichiers .md ou .txt ; aucun script, binaire ni image"), null;
    if (etat.size === 0 || etat.size > tailleMaxFichier(nom)) return refuser(`${id}/${nom}`, `vide ou plus de ${tailleMaxFichier(nom)} octets`), null;
    const octets = readFileSync(chemin);
    const texte = decoderTexte(octets);
    if (texte === null) return refuser(`${id}/${nom}`, "ce n'est pas du texte UTF-8"), null;
    if (genre === "meta") {
      try {
        meta = JSON.parse(texte);
      } catch {
        return refuser(`${id}/meta.json`, "JSON illisible"), null;
      }
    }
    if (genre === "joint") joints++;
    total += octets.length;
    textes.set(nom, texte);
    fichiers.push({ chemin: nom, taille: octets.length, sha256: createHash("sha256").update(octets).digest("hex") });
  }
  if (!meta) return refuser(id, "meta.json manquant"), null;
  const pm = problemeMeta(meta, id);
  if (pm) return refuser(`${id}/meta.json`, pm), null;
  if (joints > LIMITES_CATALOGUE.joints) return refuser(id, `${LIMITES_CATALOGUE.joints} fichiers joints au plus`), null;
  if (total > LIMITES_CATALOGUE.total) return refuser(id, `plus de ${LIMITES_CATALOGUE.total} octets au total`), null;
  const pc = problemeContenu(id, meta, textes);
  if (pc) return refuser(id, pc), null;
  // L'ordre des clés est fixé ici : l'index généré est le même partout, octet pour octet.
  return {
    id,
    nom: meta.nom,
    description: meta.description,
    auteur: meta.auteur,
    licence: meta.licence,
    langues: meta.langues,
    version: meta.version,
    fichiers,
  };
}

if (!existsSync(DOSSIER)) {
  console.error(`Dossier introuvable : ${DOSSIER}`);
  process.exit(1);
}
const competences = [];
for (const nom of readdirSync(DOSSIER).sort()) {
  if (nom === "index.json") continue;
  const etat = lstatSync(join(DOSSIER, nom));
  if (!etat.isDirectory()) {
    refuser(nom, "seuls des dossiers de compétence et index.json dans catalogue/competences");
    continue;
  }
  const entree = lireCompetence(nom);
  if (entree) competences.push(entree);
}
const index = { format: 1, competences };
const pi = problemeIndex(JSON.parse(JSON.stringify(index)));
if (pi) refuser("index.json", pi);
const attendu = JSON.stringify(index, null, 2) + "\n";
if (Buffer.byteLength(attendu) > LIMITES_CATALOGUE.index) refuser("index.json", "trop grand");

if (VERIFIER) {
  const present = existsSync(INDEX) ? readFileSync(INDEX, "utf8") : null;
  if (present !== attendu) refuser("index.json", "pas à jour : lancez node scripts/catalogue-index.mjs et ajoutez index.json à la pull request");
}
if (problemes.length) {
  console.error(`Catalogue refusé (${problemes.length} problème(s)) :`);
  for (const p of problemes) console.error(`  - ${p}`);
  process.exit(1);
}
if (!VERIFIER) writeFileSync(INDEX, attendu);
console.log(`Catalogue ${VERIFIER ? "vérifié" : "écrit"} : ${competences.length} compétence(s), ${competences.reduce((n, c) => n + c.fichiers.length, 0)} fichier(s) avec leur empreinte SHA-256.`);
