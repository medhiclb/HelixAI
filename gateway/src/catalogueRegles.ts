/**
 * Catalogue de compétences de la communauté : les règles pures (14/12/2026).
 *
 * Le catalogue vit dans le dépôt lui-même, `catalogue/competences/<id>/`
 * (décision de Medhi : ni nouveau dépôt, ni service). Les gens proposent une
 * compétence par pull request ; l'index `catalogue/competences/index.json`
 * porte l'empreinte SHA-256 de chaque fichier ; Helix le lit à la révision de
 * la version installée (tag `v<version>`), vérifie chaque empreinte, montre le
 * texte entier, et n'installe qu'une compétence locale ordinaire.
 *
 * Ce module ne lit ni n'écrit rien, et n'importe rien : les mêmes règles
 * servent à trois endroits, et doivent rester les mêmes :
 *  - `scripts/catalogue-index.mjs`, qui génère et vérifie l'index (et que le
 *    workflow `.github/workflows/catalogue.yml` lance sur chaque pull request) ;
 *    Node l'importe tel quel, types effacés : pas d'`enum`, rien que Node ne
 *    sache retirer ;
 *  - `gateway/src/catalogueCompetences.ts`, qui relit l'index et chaque
 *    fichier téléchargé avant de les rendre à l'écran ;
 *  - `scripts/securite.mjs` et `scripts/essai-catalogue.mjs`.
 *
 * ── Pourquoi le catalogue est plus strict qu'un import ─────────────────────
 *
 * Une compétence importée d'un fichier peut porter des scripts : ils restent
 * du texte que le modèle lit (competencesFichier.ts). Le catalogue, lui, est
 * proposé à tout le monde au nom du projet : il n'accepte **que la partie
 * texte** (SKILL.md, ses traductions, au plus trois fichiers .md ou .txt), et
 * refuse un script, un binaire, un lien vers un exécutable ou une commande
 * « télécharger puis lancer ». L'en-tête SKILL.md ne porte que `name` et
 * `description` : `allowed-tools` et les autres champs qui prétendraient
 * donner des droits sont refusés, pas seulement ignorés.
 */

/** Les bornes. Une compétence plus grande est refusée, jamais tronquée. */
export const LIMITES_CATALOGUE = {
  /** L'index entier : deux mille compétences d'environ 250 octets d'en-tête, avec de la marge. */
  index: 1024 * 1024,
  competences: 2000,
  meta: 4096,
  /** SKILL.md et ses traductions : 12 000 caractères de manière de faire, plus l'en-tête et le titre. */
  skill: 16 * 1024,
  joint: 20_000,
  joints: 3,
  /** Tout compris, pour une compétence. */
  total: 96 * 1024,
} as const;

/** Les langues de l'interface : une traduction du catalogue n'a de sens que dans l'une d'elles. */
export const LANGUES_CATALOGUE = ["fr", "en", "zh", "ja", "es", "de", "ar", "ru", "hi"] as const;
export const LICENCES_CATALOGUE = ["MIT", "Apache-2.0"] as const;

export interface FichierIndex {
  chemin: string;
  taille: number;
  sha256: string;
}

export interface EntreeIndex {
  id: string;
  nom: Record<string, string>;
  description: Record<string, string>;
  auteur: string;
  licence: string;
  langues: string[];
  version: string;
  fichiers: FichierIndex[];
}

export interface IndexCatalogue {
  format: 1;
  competences: EntreeIndex[];
}

const objet = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** L'identifiant d'une compétence : son dossier, et son `name` dans SKILL.md. */
export function identifiantValide(id: unknown): id is string {
  return typeof id === "string" && id.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
}

/** Un identifiant GitHub : lettres, chiffres, tirets isolés, 39 caractères au plus. */
export function auteurValide(auteur: unknown): auteur is string {
  return typeof auteur === "string" && /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(auteur);
}

/**
 * Ce qu'est un fichier du dossier d'une compétence, d'après son nom seul :
 * `meta.json`, `SKILL.md`, `SKILL.<langue>.md`, ou un fichier joint `.md` /
 * `.txt` au nom simple. Tout le reste (sous-dossier, script, image, binaire,
 * fichier caché) : `null`, refusé.
 */
export function genreFichier(chemin: string): "meta" | "skill" | "traduction" | "joint" | null {
  if (chemin === "meta.json") return "meta";
  if (chemin === "SKILL.md") return "skill";
  const traduction = /^SKILL\.([a-z]{2})\.md$/.exec(chemin);
  if (traduction) return (LANGUES_CATALOGUE as readonly string[]).includes(traduction[1]!) ? "traduction" : null;
  if (/^skill\./i.test(chemin)) return null;
  return /^[a-z0-9][a-z0-9_-]{0,58}\.(md|txt)$/.test(chemin) ? "joint" : null;
}

/** La borne d'un fichier selon son genre. */
export function tailleMaxFichier(chemin: string): number {
  const genre = genreFichier(chemin);
  return genre === "meta" ? LIMITES_CATALOGUE.meta : genre === "joint" ? LIMITES_CATALOGUE.joint : LIMITES_CATALOGUE.skill;
}

/** Le fichier SKILL d'une langue : la première langue déclarée est `SKILL.md`, les autres `SKILL.<langue>.md`. */
export function fichierDeLangue(langues: readonly string[], langue: string): string {
  return langue === langues[0] ? "SKILL.md" : `SKILL.${langue}.md`;
}

/*
 * Ce qu'un texte du catalogue ne contient jamais : un lien vers un exécutable
 * ou une archive à lancer, une adresse `javascript:` / `data:` / `file:`, une
 * commande qui télécharge puis exécute. Une compétence de revue de code peut
 * parler de code ; elle n'a aucune raison d'envoyer chercher un programme.
 */
const LIEN_EXECUTABLE =
  /\bhttps?:\/\/[^\s)>"'\]]+\.(?:exe|msi|msix|bat|cmd|com|scr|ps1|psm1|vbs|vbe|js|mjs|cjs|jse|wsf|hta|jar|sh|bash|zsh|command|app|dmg|pkg|deb|rpm|apk|appimage|run|bin|py|pyc|pyz|pl|rb|php|dll|so|dylib|zip|7z|rar|tar|tgz|gz|xz|bz2|iso|img|scpt|applescript|workflow|reg|lnk|crx|xpi|vsix)(?:[?#][^\s)>"'\]]*)?(?=$|[\s)>"'\].,;:!?])/i;
// `data:` seulement suivi d'un type (« data:text/html, »), `file:` suivi de « // » : « Raw data: » reste du texte.
const SCHEMA_DANGEREUX = /(?:^|[\s(<"'[])(?:(?:javascript|vbscript):|data:[a-z]+\/[a-z0-9.+-]+[;,]|file:\/\/)/i;
const TELECHARGER_PUIS_LANCER =
  /\b(?:curl|wget|fetch|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^\n]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh|python3?|node|perl|ruby|iex|invoke-expression|powershell|pwsh)\b/i;

/** Pourquoi un texte du catalogue est refusé, ou `null`. Message pour l'autrice et le journal, pas pour l'écran. */
export function problemeTexte(texte: string): string | null {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(texte)) return "caractère de contrôle (fichier binaire ?)";
  if (texte.includes("�")) return "texte qui n'est pas en UTF-8 valide";
  if (/[\u202a-\u202e\u2066-\u2069]/.test(texte)) return "caractère de réordonnancement bidirectionnel (peut cacher du texte)";
  const lien = LIEN_EXECUTABLE.exec(texte);
  if (lien) return `lien vers un exécutable ou une archive : ${lien[0].slice(0, 120)}`;
  if (SCHEMA_DANGEREUX.test(texte)) return "adresse javascript:, vbscript:, data: ou file:";
  if (TELECHARGER_PUIS_LANCER.test(texte)) return "commande qui télécharge puis exécute";
  return null;
}

/** Le texte d'un fichier téléchargé, si c'est de l'UTF-8 valide. */
export function decoderTexte(octets: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(octets);
  } catch {
    return null;
  }
}

export interface SkillLu {
  name: string;
  description: string;
  titre: string;
  corps: string;
}

/**
 * Lit un SKILL.md du catalogue : l'en-tête n'a que `name` et `description`,
 * sur une ligne chacune ; puis un titre `# …` ; puis la manière de faire.
 * Plus strict que l'import (competencesFichier.ts) : un format, pas trois.
 */
export function lireSkillCatalogue(texte: string): SkillLu | string {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(texte.replace(/\r\n/g, "\n"));
  if (!m) return "en-tête --- name / description --- manquant";
  const entete: Record<string, string> = {};
  for (const ligne of m[1]!.split("\n")) {
    if (!ligne.trim()) continue;
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(ligne);
    if (!kv) return `ligne d'en-tête non reconnue : ${ligne.slice(0, 60)}`;
    if (kv[1] !== "name" && kv[1] !== "description") return `champ d'en-tête refusé : ${kv[1]} (seuls name et description)`;
    let v = kv[2]!.trim();
    if ((v.startsWith('"') && v.endsWith('"') && v.length >= 2) || (v.startsWith("'") && v.endsWith("'") && v.length >= 2)) v = v.slice(1, -1);
    entete[kv[1]!] = v;
  }
  const reste = texte.replace(/\r\n/g, "\n").slice(m[0].length).trim();
  const titre = /^#\s+(.+)\n/.exec(reste + "\n");
  if (!titre) return "titre « # … » manquant après l'en-tête";
  const corps = reste.slice(titre[0].length).trim();
  if (!entete.name || !entete.description) return "name ou description vide";
  if (!corps) return "manière de faire vide";
  return { name: entete.name, description: entete.description, titre: titre[1]!.trim(), corps };
}

/**
 * Les champs de `meta.json`, relus. `id` : le dossier. Rend le message du
 * premier problème, ou `null`.
 */
export function problemeMeta(meta: unknown, id: string): string | null {
  if (!objet(meta)) return "meta.json n'est pas un objet";
  const connus = new Set(["nom", "description", "auteur", "licence", "langues", "version"]);
  const inconnu = Object.keys(meta).find((k) => !connus.has(k));
  if (inconnu) return `champ inconnu dans meta.json : ${inconnu}`;
  if (!auteurValide(meta.auteur)) return "auteur : un identifiant GitHub";
  if (!(LICENCES_CATALOGUE as readonly string[]).includes(meta.licence as string)) return "licence : MIT ou Apache-2.0";
  if (typeof meta.version !== "string" || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(meta.version)) return "version : trois nombres, 1.0.0";
  const langues = meta.langues;
  if (!Array.isArray(langues) || langues.length === 0 || langues.length > LANGUES_CATALOGUE.length) return "langues : une liste non vide";
  if (new Set(langues).size !== langues.length || langues.some((l) => !(LANGUES_CATALOGUE as readonly string[]).includes(l as string))) {
    return `langues : sans doublon, parmi ${LANGUES_CATALOGUE.join(", ")}`;
  }
  for (const champ of ["nom", "description"] as const) {
    const v = meta[champ];
    if (!objet(v)) return `${champ} : un objet par langue, { "fr": "…" }`;
    const max = champ === "nom" ? 80 : 300;
    if (Object.keys(v).length !== langues.length) return `${champ} : une valeur par langue déclarée, ni plus ni moins`;
    for (const l of langues as string[]) {
      const texte = v[l];
      if (typeof texte !== "string" || !texte.trim() || texte.length > max) return `${champ}.${l} : texte de 1 à ${max} caractères`;
      const p = problemeTexte(texte);
      if (p) return `${champ}.${l} : ${p}`;
    }
  }
  if (!identifiantValide(id)) return "identifiant du dossier : minuscules, chiffres et tirets, 64 caractères au plus";
  return null;
}

/**
 * L'index tel que Helix le reçoit : relu entièrement avant de montrer quoi
 * que ce soit. Un index abîmé ne donne pas une liste partielle : il est
 * refusé, et l'écran le dit.
 */
export function problemeIndex(index: unknown): string | null {
  if (!objet(index) || index.format !== 1 || !Array.isArray(index.competences)) return "index : format inconnu";
  if (index.competences.length > LIMITES_CATALOGUE.competences) return "index : trop de compétences";
  const vus = new Set<string>();
  for (const e of index.competences as unknown[]) {
    if (!objet(e)) return "index : entrée qui n'est pas un objet";
    const { fichiers, ...meta } = e;
    const id = meta.id;
    delete meta.id;
    if (!identifiantValide(id)) return "index : identifiant invalide";
    if (vus.has(id)) return `index : ${id} en double`;
    vus.add(id);
    const p = problemeMeta(meta, id);
    if (p) return `index, ${id} : ${p}`;
    if (!Array.isArray(fichiers) || fichiers.length === 0) return `index, ${id} : aucun fichier`;
    let total = 0;
    let joints = 0;
    const chemins = new Set<string>();
    for (const f of fichiers as unknown[]) {
      if (!objet(f) || typeof f.chemin !== "string" || typeof f.sha256 !== "string" || !Number.isSafeInteger(f.taille)) return `index, ${id} : fichier mal décrit`;
      const genre = genreFichier(f.chemin);
      if (!genre) return `index, ${id} : fichier refusé ${f.chemin.slice(0, 80)}`;
      if (chemins.has(f.chemin)) return `index, ${id} : ${f.chemin} en double`;
      chemins.add(f.chemin);
      if (!/^[a-f0-9]{64}$/.test(f.sha256)) return `index, ${id} : empreinte SHA-256 invalide pour ${f.chemin}`;
      const taille = f.taille as number;
      if (taille <= 0 || taille > tailleMaxFichier(f.chemin)) return `index, ${id} : ${f.chemin} trop grand ou vide`;
      if (genre === "joint") joints++;
      total += taille;
    }
    if (joints > LIMITES_CATALOGUE.joints) return `index, ${id} : ${LIMITES_CATALOGUE.joints} fichiers joints au plus`;
    if (total > LIMITES_CATALOGUE.total) return `index, ${id} : trop grand au total`;
    if (!chemins.has("meta.json") || !chemins.has("SKILL.md")) return `index, ${id} : meta.json et SKILL.md obligatoires`;
    const langues = meta.langues as string[];
    for (const l of langues.slice(1)) if (!chemins.has(`SKILL.${l}.md`)) return `index, ${id} : SKILL.${l}.md manquant`;
    for (const c of chemins) {
      if (genreFichier(c) === "traduction" && !langues.slice(1).includes(c.slice(6, 8))) return `index, ${id} : ${c} dans une langue non déclarée`;
    }
  }
  return null;
}

/**
 * Le contenu d'une compétence, fichier par fichier (texte déjà décodé), relu
 * contre son `meta.json` : chaque SKILL porte `name` = le dossier, la
 * description et le titre de sa langue ; la manière de faire tient dans les
 * bornes d'une compétence locale (12 000 caractères), un joint aussi
 * (20 000). Rend le premier problème, ou `null`.
 */
export function problemeContenu(id: string, meta: Pick<EntreeIndex, "nom" | "description" | "langues">, textes: Map<string, string>): string | null {
  for (const [chemin, texte] of textes) {
    const p = problemeTexte(texte);
    if (p) return `${chemin} : ${p}`;
  }
  for (const langue of meta.langues) {
    const chemin = fichierDeLangue(meta.langues, langue);
    const texte = textes.get(chemin);
    if (texte === undefined) return `${chemin} manquant`;
    const lu = lireSkillCatalogue(texte);
    if (typeof lu === "string") return `${chemin} : ${lu}`;
    if (lu.name !== id) return `${chemin} : name doit valoir ${id}`;
    if (lu.description !== meta.description[langue]) return `${chemin} : description différente de meta.json (description.${langue})`;
    if (lu.titre !== meta.nom[langue]) return `${chemin} : titre différent de meta.json (nom.${langue})`;
    if (lu.corps.length > 12_000) return `${chemin} : manière de faire de plus de 12 000 caractères`;
  }
  for (const [chemin, texte] of textes) {
    if (genreFichier(chemin) === "joint" && texte.length > LIMITES_CATALOGUE.joint) return `${chemin} : plus de ${LIMITES_CATALOGUE.joint} caractères`;
  }
  return null;
}
