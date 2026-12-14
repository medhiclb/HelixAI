import { createHash } from "node:crypto";
import http from "node:http";
import paquet from "../../package.json" with { type: "json" };
import { lireLienPublic } from "./importCompetences.ts";
import { competenceAcceptable } from "./competencesRegles.ts";
import {
  LIMITES_CATALOGUE,
  decoderTexte,
  fichierDeLangue,
  genreFichier,
  identifiantValide,
  lireSkillCatalogue,
  problemeContenu,
  problemeIndex,
  problemeMeta,
  type EntreeIndex,
} from "./catalogueRegles.ts";
import { t } from "./langue.ts";

/**
 * Catalogue de compétences de la communauté, côté instance (14/12/2026).
 *
 * Ce que fait ce module, et rien de plus : lire l'index du catalogue et les
 * fichiers d'une compétence **dans le dépôt GitHub du projet, à la révision de
 * la version installée** (tag `v<version>`), vérifier chaque fichier contre
 * son empreinte SHA-256 et contre les règles du catalogue
 * (catalogueRegles.ts), et rendre du texte à l'écran. Il n'écrit rien : ni sur
 * le disque, ni dans la base. L'installation est faite par l'écran, après que
 * la personne a lu le texte entier, comme une compétence locale ordinaire
 * (src/lib/catalogueCompetences.ts) : personnelle, mêmes bornes, aucun droit
 * de plus. Rien ne s'exécute : ce module n'importe aucun moyen de lancer un
 * programme, et securite.mjs le vérifie.
 *
 * ── Pourquoi la révision de la version installée ───────────────────────────
 *
 * Le dépôt et la version sont ceux du package.json livré (`depotMisesAJour`,
 * le même que les mises à jour lisent, electron/miseAJour.cjs ; `version`).
 * Lire `main` montrerait une compétence fusionnée hier sans qu'aucune version
 * ne l'ait embarquée ; lire le tag de la version, c'est lire exactement le
 * catalogue relu et publié avec elle. Conséquence assumée : une compétence
 * ajoutée au dépôt n'apparaît qu'à la version suivante, et une instance d'une
 * version jamais publiée (développement) n'a pas de catalogue ; l'écran le dit.
 *
 * ── Hors ligne, index illisible ────────────────────────────────────────────
 *
 * Une erreur, un message clair, et rien d'autre : ce module ne garde rien en
 * mémoire et ne touche à aucune compétence installée (pertes du 20/09 et du
 * 24/09 : ne jamais écrire une liste vide par-dessus des données qu'on n'a
 * pas pu lire). Aucune télémétrie : seules les adresses de l'index et des
 * fichiers sont demandées, quand la personne ouvre le catalogue.
 */

/** Le dépôt des publications, s'il a la bonne forme (même règle que electron/sourceGithub.cjs, `depotValide`). */
const DEPOT: string | null =
  typeof paquet.depotMisesAJour === "string" && /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(paquet.depotMisesAJour) ? paquet.depotMisesAJour : null;
const VERSION: string | null = typeof paquet.version === "string" && /^\d+\.\d+\.\d+$/.test(paquet.version) ? paquet.version : null;

export type CodeCatalogue = "hors-ligne" | "non-publie" | "illisible" | "refusee" | "inconnue";

export class ErreurCatalogue extends Error {
  code: CodeCatalogue;
  constructor(code: CodeCatalogue) {
    super(messageCatalogue(code));
    this.code = code;
  }
}

function messageCatalogue(code: CodeCatalogue): string {
  switch (code) {
    case "non-publie":
      return t("Le catalogue de la communauté n'est pas publié pour cette version. Vos compétences installées ne changent pas.");
    case "hors-ligne":
      return t("Le catalogue de la communauté n'a pas pu être joint. Vérifiez la connexion à Internet ; vos compétences installées ne changent pas.");
    case "illisible":
      return t("Le catalogue de la communauté est illisible. Rien n'a été installé ni effacé.");
    case "refusee":
      return t("Cette compétence du catalogue est refusée : un fichier ne correspond pas à son empreinte, est trop grand ou contient autre chose que du texte. Rien n'a été installé.");
    case "inconnue":
      return t("Cette compétence n'est pas dans le catalogue de cette version.");
  }
}

/**
 * D'où lire : raw.githubusercontent.com, dépôt et tag fixés par le paquet.
 * `HELIX_ESSAI_CATALOGUE_PORT` (essai-catalogue.mjs seulement) remplace l'hôte
 * par la boucle locale, sur ce port, le chemin restant le même : comme les
 * autres `HELIX_ESSAI_*_PORT`, il ne peut viser que 127.0.0.1.
 */
export function sourceCatalogue(): { base: string; revision: string; page: string } | null {
  if (!DEPOT || !VERSION) return null;
  const revision = `v${VERSION}`;
  const chemin = `${DEPOT}/${revision}/catalogue/competences/`;
  const port = Number(process.env.HELIX_ESSAI_CATALOGUE_PORT);
  const base = Number.isInteger(port) && port > 0 && port < 65536 ? `http://127.0.0.1:${port}/${chemin}` : `https://raw.githubusercontent.com/${chemin}`;
  return { base, revision, page: `https://github.com/${DEPOT}/tree/${revision}/catalogue/competences` };
}

/** La boucle locale de l'essai : mêmes bornes, pas de redirection, comme `lireLienPublic`. */
function lireEssai(adresse: string, maximum: number, signal: AbortSignal): Promise<Buffer> {
  return new Promise((ok, non) => {
    const req = http.get(adresse, { signal }, (res) => {
      if (res.statusCode !== 200) {
        res.destroy();
        non(Object.assign(Error(`HTTP ${res.statusCode}`), { statut: res.statusCode ?? 0 }));
        return;
      }
      let taille = 0;
      const morceaux: Buffer[] = [];
      res.on("data", (b: Buffer) => {
        taille += b.length;
        if (taille > maximum) res.destroy(Object.assign(Error("trop grand"), { trop: true }));
        else morceaux.push(b);
      });
      res.on("end", () => ok(Buffer.concat(morceaux)));
      res.on("error", non);
    });
    req.on("error", non);
  });
}

/**
 * Lit une adresse du catalogue, `maximum` octets au plus. En production :
 * `lireLienPublic` (importCompetences.ts), HTTPS seul, adresse publique fixée
 * à la connexion, sans cookie ni jeton, sans redirection.
 */
async function lire(adresse: string, maximum: number, signal: AbortSignal, quoi: "index" | "fichier"): Promise<Buffer> {
  try {
    return process.env.HELIX_ESSAI_CATALOGUE_PORT && adresse.startsWith("http://127.0.0.1:") ? await lireEssai(adresse, maximum, signal) : await lireLienPublic(adresse, maximum, signal);
  } catch (e) {
    const x = e as { statut?: number; trop?: boolean };
    if (x.trop) throw new ErreurCatalogue(quoi === "index" ? "illisible" : "refusee");
    if (x.statut === 404 && quoi === "index") throw new ErreurCatalogue("non-publie");
    if (x.statut) throw new ErreurCatalogue(quoi === "index" ? "hors-ligne" : "illisible");
    throw new ErreurCatalogue("hors-ligne");
  }
}

/** L'index, relu en entier : un index abîmé est refusé, jamais montré à moitié. */
export async function lireIndexCatalogue(signal: AbortSignal = AbortSignal.timeout(30_000)): Promise<{ revision: string; page: string; competences: EntreeIndex[] }> {
  const source = sourceCatalogue();
  if (!source) throw new ErreurCatalogue("non-publie");
  const brut = await lire(`${source.base}index.json`, LIMITES_CATALOGUE.index, signal, "index");
  const texte = decoderTexte(brut);
  let index: unknown;
  try {
    index = JSON.parse(texte ?? "");
  } catch {
    console.log("[catalogue] index illisible (JSON)");
    throw new ErreurCatalogue("illisible");
  }
  const probleme = problemeIndex(index);
  if (probleme) {
    console.log(`[catalogue] index refusé : ${probleme}`);
    throw new ErreurCatalogue("illisible");
  }
  return { revision: source.revision, page: source.page, competences: (index as { competences: EntreeIndex[] }).competences };
}

/** Ce que l'écran reçoit pour la liste : sans les empreintes, qui ne servent qu'ici. */
export async function listeCatalogue() {
  const { revision, page, competences } = await lireIndexCatalogue();
  return {
    revision,
    page,
    competences: competences.map((c) => ({
      id: c.id,
      nom: c.nom,
      description: c.description,
      auteur: c.auteur,
      licence: c.licence,
      langues: c.langues,
      version: c.version,
      joints: c.fichiers.filter((f) => genreFichier(f.chemin) === "joint").length,
    })),
  };
}

export interface CompetenceCatalogue {
  id: string;
  version: string;
  auteur: string;
  licence: string;
  langues: string[];
  revision: string;
  /** La page du dossier sur GitHub, à la même révision : pour relire la source. */
  page: string;
  /** Une version par langue : nom, quand s'en servir, manière de faire. */
  variantes: Record<string, { nom: string; quand: string; instructions: string }>;
  fichiers: { nom: string; contenu: string }[];
}

const sha256 = (octets: Buffer) => createHash("sha256").update(octets).digest("hex");

/**
 * Les fichiers d'une compétence, chacun lu au plus à sa taille déclarée,
 * comparé à son empreinte, décodé en UTF-8 strict et relu par les règles du
 * catalogue **avant** d'être rendu. Un seul écart : toute la compétence est
 * refusée.
 */
export async function lireCompetenceCatalogue(id: unknown): Promise<CompetenceCatalogue> {
  if (!identifiantValide(id)) throw new ErreurCatalogue("inconnue");
  const signal = AbortSignal.timeout(45_000);
  const source = sourceCatalogue();
  const { revision, page, competences } = await lireIndexCatalogue(signal);
  const entree = competences.find((c) => c.id === id);
  if (!source || !entree) throw new ErreurCatalogue("inconnue");
  const refus = (pourquoi: string): never => {
    console.log(`[catalogue] ${id} refusée : ${pourquoi}`);
    throw new ErreurCatalogue("refusee");
  };
  const textes = new Map<string, string>();
  for (const f of entree.fichiers) {
    const octets = await lire(`${source.base}${encodeURIComponent(id)}/${encodeURIComponent(f.chemin)}`, f.taille, signal, "fichier");
    if (octets.length !== f.taille) refus(`${f.chemin} : taille ${octets.length}, ${f.taille} attendus`);
    if (sha256(octets) !== f.sha256) refus(`${f.chemin} : empreinte SHA-256 différente de l'index`);
    const texte = decoderTexte(octets);
    if (texte === null) refus(`${f.chemin} : pas du texte UTF-8`);
    textes.set(f.chemin, texte!);
  }
  let meta: Record<string, unknown> = {};
  try {
    meta = JSON.parse(textes.get("meta.json") ?? "");
  } catch {
    refus("meta.json illisible");
  }
  const pm = problemeMeta(meta, id);
  if (pm) refus(pm);
  // L'index et le meta.json disent la même chose : l'écran a montré l'un, on installe l'autre.
  for (const champ of ["nom", "description", "auteur", "licence", "langues", "version"] as const) {
    if (JSON.stringify(meta[champ]) !== JSON.stringify(entree[champ])) refus(`${champ} diffère entre l'index et meta.json`);
  }
  const pc = problemeContenu(id, entree, textes);
  if (pc) refus(pc);
  const fichiers = [...textes].filter(([chemin]) => genreFichier(chemin) === "joint").map(([nom, contenu]) => ({ nom, contenu }));
  const variantes: CompetenceCatalogue["variantes"] = {};
  for (const langue of entree.langues) {
    const lu = lireSkillCatalogue(textes.get(fichierDeLangue(entree.langues, langue))!);
    if (typeof lu === "string") return refus(lu);
    variantes[langue] = { nom: lu.titre, quand: lu.description, instructions: lu.corps };
    // Les bornes d'une compétence locale : ce qui s'installe doit pouvoir être enregistré (authz.ts).
    if (!competenceAcceptable({ id: "catalogue", ...variantes[langue], fichiers })) refus(`${langue} : hors des bornes d'une compétence`);
  }
  return { id, version: entree.version, auteur: entree.auteur, licence: entree.licence, langues: entree.langues, revision, page: `${page}/${id}`, variantes, fichiers };
}
