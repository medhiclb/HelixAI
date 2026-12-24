import { creerOuvrier } from "./ouvrier";

/** Les schémas Mermaid (24/12/2026) : la bibliothèque (MIT) se lit au premier schéma, dans un ouvrier (schemas.worker.ts). */
export interface DemandeSchema {
  texte: string;
  sombre: boolean;
  couleurs: { fond: string; boite: string; texte: string; trait: string };
}
export interface Dessin {
  svg: string;
  largeur: number;
  hauteur: number;
}

const ouvrier = creerOuvrier<DemandeSchema, Dessin>(() => new Worker(new URL("./schemas.worker.ts", import.meta.url), { type: "module" }), 6_000);

/** Le schéma aux couleurs du thème courant, ou `null` s'il ne se dessine pas. */
export function dessinerSchema(texte: string): Promise<Dessin | null> {
  const style = getComputedStyle(document.documentElement);
  const couleur = (nom: string) => `hsl(${style.getPropertyValue(nom).trim()})`;
  return ouvrier.demander({
    texte,
    sombre: document.documentElement.dataset.theme === "sombre",
    couleurs: { fond: couleur("--muted"), boite: couleur("--card"), texte: couleur("--foreground"), trait: couleur("--muted-foreground") },
  });
}

/** Un SVG en adresse d'image. `data:` plutôt que `blob:` : elle suit le contenu copié vers l'impression, et rien n'est à libérer. */
export const adresseImage = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
