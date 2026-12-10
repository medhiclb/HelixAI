/**
 * Dossiers glissés depuis le Finder ou l'Explorateur (10/12/2026, Medhi :
 * « je peux glisser un dossier […] ça écrit dossier illisible »). Le navigateur
 * ne donne d'un dossier lâché qu'un faux fichier vide, illisible. On parcourt
 * donc le dossier, sous-dossiers compris, et on joint chacun de ses fichiers,
 * nommé par son chemin (« Contrats/2026/bail.pdf ») pour que le modèle voie
 * l'organisation. Les fichiers cachés et ceux du système (.DS_Store…) sont
 * laissés de côté.
 */

/** Au-delà, le reste du dossier n'est pas joint (un dossier de 10 000 fichiers figerait la fenêtre). */
export const FICHIERS_MAX_PAR_DEPOT = 200;

const SYSTEME = new Set([".ds_store", "thumbs.db", "desktop.ini", "icon\r"]);

/** Ce que le système range dans un dossier sans que la personne l'ait voulu. */
export function fichierIgnore(nom: string): boolean {
  const n = nom.toLowerCase();
  return n.startsWith(".") || n.startsWith("~$") || SYSTEME.has(n);
}

export interface DepotLu {
  fichiers: File[];
  /** Nombre de fichiers laissés de côté parce que le dépôt en comptait trop. */
  laisses: number;
}

type Entree = FileSystemEntry;

function lireFichier(entree: FileSystemFileEntry): Promise<File | null> {
  return new Promise((ok) => entree.file(ok, () => ok(null)));
}

/** `readEntries` rend les entrées par paquets (100 dans Chromium) : on lit jusqu'au paquet vide. */
function lireDossier(dossier: FileSystemDirectoryEntry): Promise<Entree[]> {
  const lecteur = dossier.createReader();
  const toutes: Entree[] = [];
  return new Promise((ok) => {
    const suite = () =>
      lecteur.readEntries(
        (paquet) => {
          if (paquet.length === 0) return ok(toutes);
          toutes.push(...paquet);
          suite();
        },
        () => ok(toutes),
      );
    suite();
  });
}

/** Le fichier, renommé par son chemin dans le dossier lâché (sans la barre de tête). */
function avecChemin(fichier: File, chemin: string): File {
  const nom = chemin.replace(/^\/+/, "");
  if (!nom || nom === fichier.name) return fichier;
  return new File([fichier], nom, { type: fichier.type, lastModified: fichier.lastModified });
}

/**
 * Les entrées DOIVENT être prises pendant l'événement `drop` (après, la liste
 * du navigateur est vidée) : `entreesDuDepot` les prend tout de suite,
 * `fichiersDesEntrees` les parcourt ensuite.
 */
export function entreesDuDepot(donnees: DataTransfer | null): { entrees: Entree[]; fichiers: File[] } {
  const entrees: Entree[] = [];
  const fichiers: File[] = [];
  if (!donnees) return { entrees, fichiers };
  const items = Array.from(donnees.items ?? []);
  const parEntree = items.length > 0 && typeof items[0]?.webkitGetAsEntry === "function";
  if (parEntree) {
    for (const item of items) {
      if (item.kind !== "file") continue;
      const entree = item.webkitGetAsEntry();
      if (entree) entrees.push(entree);
      else {
        const f = item.getAsFile();
        if (f) fichiers.push(f);
      }
    }
  } else {
    fichiers.push(...Array.from(donnees.files ?? []));
  }
  return { entrees, fichiers };
}

export async function fichiersDesEntrees(entrees: Entree[], dejaLa: File[] = [], max = FICHIERS_MAX_PAR_DEPOT): Promise<DepotLu> {
  const fichiers: File[] = [...dejaLa];
  let laisses = 0;
  const pile = [...entrees];
  while (pile.length > 0) {
    const entree = pile.shift()!;
    if (fichierIgnore(entree.name)) continue;
    if (entree.isDirectory) {
      const enfants = await lireDossier(entree as FileSystemDirectoryEntry);
      enfants.sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true }));
      pile.unshift(...enfants);
      continue;
    }
    if (fichiers.length >= max) {
      laisses += 1;
      continue;
    }
    const f = await lireFichier(entree as FileSystemFileEntry);
    if (f) fichiers.push(entree.fullPath.includes("/", 1) ? avecChemin(f, entree.fullPath) : f);
  }
  return { fichiers, laisses };
}
