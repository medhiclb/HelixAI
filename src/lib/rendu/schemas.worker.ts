import { createMermaid } from "@mermaid-js/mermaid-base";
import type { Dessin, DemandeSchema } from "./schemas";

/**
 * Un schéma Mermaid dessiné hors de la page (24/12/2026).
 *
 * Mermaid 13 n'a plus besoin de page pour dessiner : il écrit le SVG en texte.
 * Il tourne donc dans un ouvrier, et un schéma piégé ne voit ni la page ni la
 * séance. Le SVG rendu n'est jamais posé dans la page non plus : `Schema.tsx`
 * l'affiche comme une image, où ni script, ni lien, ni adresse extérieure ne
 * s'active.
 *
 * Types laissés de côté : sankey, treemap et venn recopient du code sous
 * BSD ou ISC (d3, fmin), que les règles du projet n'admettent pas ; les plus
 * rares pèseraient pour rien. Leur code s'affiche tel quel.
 */
const mermaid = createMermaid();
const pret = mermaid.registerPlugins([
  { id: "flowchart", loader: () => import("@mermaid-js/diagram-flowchart") },
  { id: "sequence", loader: () => import("@mermaid-js/diagram-sequence") },
  { id: "class", loader: () => import("@mermaid-js/diagram-class") },
  { id: "state", loader: () => import("@mermaid-js/diagram-state") },
  { id: "er", loader: () => import("@mermaid-js/diagram-er") },
  { id: "gantt", loader: () => import("@mermaid-js/diagram-gantt") },
  { id: "pie", loader: () => import("@mermaid-js/diagram-pie") },
  { id: "mindmap", loader: () => import("@mermaid-js/diagram-mindmap") },
  { id: "timeline", loader: () => import("@mermaid-js/diagram-timeline") },
  { id: "gitGraph", loader: () => import("@mermaid-js/diagram-gitgraph") },
  { id: "xychart", loader: () => import("@mermaid-js/diagram-xychart") },
  { id: "quadrantChart", loader: () => import("@mermaid-js/diagram-quadrant") },
  { id: "journey", loader: () => import("@mermaid-js/diagram-journey") },
  { id: "requirement", loader: () => import("@mermaid-js/diagram-requirement") },
  { id: "kanban", loader: () => import("@mermaid-js/diagram-kanban") },
]);

async function dessiner({ texte, sombre, couleurs: c }: DemandeSchema): Promise<Dessin> {
  await pret;
  const { svg, width, height } = await mermaid.render("schema", texte, {
    config: {
      /*
       * Réglages que le texte du schéma ne peut pas changer. Les libellés sont
       * toujours du texte SVG : le HTML dans un libellé demande, en version 13,
       * une extension que Helix n'embarque pas.
       */
      securityLevel: "strict",
      linkSchemes: [],
      limits: { maxSourceLength: 20_000, maxEdges: 500, maxNodes: 500, maxOutputLength: 1_500_000 },
      theme: "base",
      fontFamily: "Arial, sans-serif",
      deterministic: true,
      output: { cssVariables: false },
      themeVariables: {
        darkMode: sombre,
        background: c.fond,
        primaryColor: c.boite,
        primaryTextColor: c.texte,
        primaryBorderColor: c.trait,
        lineColor: c.trait,
        textColor: c.texte,
        titleColor: c.texte,
      },
    },
  });
  const l = Math.ceil(width);
  const h = Math.ceil(height);
  if (!(l > 0 && h > 0)) throw new Error("schéma vide");
  return {
    largeur: l,
    hauteur: h,
    svg: svg
      // Une image extérieure ne se chargerait pas dans un <img> : autant ne pas laisser son adresse.
      .replace(/<image\b[^>]*>/g, "")
      // Affiché comme image, le SVG doit porter sa taille ; et son fond, pour rester lisible une fois imprimé.
      .replace(/^<svg\b([^>]*?) width="100%"([^>]*?) style="/, `<svg$1 width="${l}" height="${h}"$2 style="background:${c.fond};`),
  };
}

const poste = globalThis as unknown as { onmessage: (e: MessageEvent<DemandeSchema>) => void; postMessage: (r: Dessin | null) => void };
poste.onmessage = (e) => {
  // Un schéma mal écrit n'est pas une erreur de Helix : son code reste affiché, sans rien dans la console.
  dessiner(e.data).then(
    (r) => poste.postMessage(r),
    () => poste.postMessage(null),
  );
};
