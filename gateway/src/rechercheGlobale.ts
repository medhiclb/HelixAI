import * as bibliotheque from "./bibliotheque.ts";
import * as factures from "./factures.ts";
import * as reunions from "./reunions.ts";
import { t } from "./langue.ts";

/**
 * Recherche unique (28/12/2026), pour ce que seul l'instance peut lire : le
 * texte des fichiers et des réunions, les devis et factures. Les Chats, projets et tâches se
 * cherchent sur le poste, qui les a déjà (src/lib/rechercheGlobale.ts).
 *
 *  - Chacun ne trouve que ce qu'il voit déjà : `documentsVisibles` et `lister`
 *    appliquent les droits, rien n'est relu ici autrement.
 *  - Les noms d'abord, sans rien lire ; puis les textes, déchiffrés un à un
 *    dans un temps borné. Au-delà, on rend ce qui est trouvé et on le dit.
 *  - Aucun index n'est gardé : un index en clair sur le disque trahirait des
 *    contenus chiffrés.
 */

const TERME_MAX = 200;
const PAR_GENRE = 6;
const DUREE_MAX = 2_500;

export interface Trouve {
  id: string;
  titre: string;
  /** Dossier d'un fichier. */
  ou?: string;
  date?: string;
  extrait?: string;
}
export interface ResultatRecherche {
  fichiers: Trouve[];
  reunions: Trouve[];
  factures: Trouve[];
  /** Le temps imparti n'a pas suffi à tout lire. */
  partiel: boolean;
}

/** Minuscules et sans accents, à longueur égale : la position trouvée est celle du texte d'origine (comme src/lib/rechercheChats.ts). */
export function plier(texte: string): string {
  const bas = texte.toLowerCase();
  return (bas.length === texte.length ? bas : texte).replace(/[\u00c0-\u024f]/g, (c) => c.normalize("NFD")[0]!);
}

export function extraitDe(texte: string, terme: string): string | null {
  const i = plier(texte).indexOf(terme);
  if (i < 0) return null;
  const debut = Math.max(0, i - 40);
  const fin = Math.min(texte.length, i + terme.length + 80);
  return `${debut > 0 ? "…" : ""}${texte.slice(debut, fin).replace(/\s+/g, " ").trim()}${fin < texte.length ? "…" : ""}`;
}

export async function rechercher(brut: unknown, qui: { userId: string; groupes: string[] }, signal?: AbortSignal, dureeMax = DUREE_MAX): Promise<ResultatRecherche> {
  const terme = typeof brut === "string" ? plier(brut.replace(/\s+/g, " ").trim()).slice(0, TERME_MAX) : "";
  const r: ResultatRecherche = { fichiers: [], reunions: [], factures: [], partiel: false };
  if (terme.length < 2) return r;
  // Une collection abîmée ne prive pas la personne du reste : sa page à elle dira ce qui ne va pas.
  const [documents, liste, siennes] = await Promise.all([bibliotheque.documentsVisibles(qui), reunions.lister(qui), factures.lister(qui).then((f) => f.documents, () => [])]);
  documents.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  // Les deux genres partagent le temps : beaucoup de fichiers ne doivent pas cacher les réunions.
  const depart = Date.now();
  const chercherDans = async <T>(elements: T[], fin: number, vers: Trouve[], titre: (x: T) => string, lire: (x: T) => Promise<string>, rendre: (x: T, extrait?: string) => Promise<Trouve>) => {
    const reste: T[] = [];
    for (const x of elements) {
      if (plier(titre(x)).includes(terme)) {
        if (vers.length < PAR_GENRE) vers.push(await rendre(x));
      } else reste.push(x);
    }
    for (const x of reste) {
      if (vers.length >= PAR_GENRE || signal?.aborted) return;
      if (Date.now() - depart > fin) {
        r.partiel = true;
        return;
      }
      const extrait = extraitDe(await lire(x), terme);
      if (extrait) vers.push(await rendre(x, extrait));
      // Les autres requêtes passent entre deux lectures.
      await new Promise((suite) => setImmediate(suite));
    }
  };
  await chercherDans(
    siennes,
    dureeMax / 4,
    r.factures,
    (x) => `${x.numero ?? t("Brouillon")}, ${x.client || t("sans client")}`,
    async (x) => [x.contenu.objet, x.contenu.bonCommande, ...x.contenu.lignes.map((l) => l.designation), x.contenu.notes].filter(Boolean).join("\n"),
    async (x, extrait) => ({ id: x.id, titre: `${x.numero ?? t("Brouillon")}, ${x.client || t("sans client")}`, date: x.updatedAt, ...(extrait || x.contenu.objet ? { extrait: extrait ?? x.contenu.objet } : {}) }),
  );
  await chercherDans(liste, dureeMax / 2, r.reunions, (x) => x.titre, async (x) => reunions.texteDe(x), async (x, extrait) => ({ id: x.id, titre: x.titre, date: x.createdAt, ...(extrait ? { extrait } : {}) }));
  await chercherDans(documents, dureeMax, r.fichiers, (x) => x.nom, (x) => (x.aTexte ? bibliotheque.lireTexteBrutSansBloquer(x.id) : Promise.resolve("")), async (x, extrait) => {
    const ou = await bibliotheque.cheminDe(x.id, qui);
    return { id: x.id, titre: x.nom, date: x.updatedAt, ...(ou ? { ou } : {}), ...(extrait ? { extrait } : {}) };
  });
  return r;
}
