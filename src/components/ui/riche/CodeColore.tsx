import { useEffect, useState } from "react";
import { colorer, type Morceau, type Teinte } from "@/lib/rendu/couleurs";

/** Les couleurs sont des tokens (tokens.css), dans les deux thèmes. */
const TEINTE: Record<Teinte, string> = {
  commentaire: "text-code-commentaire",
  chaine: "text-code-chaine",
  motcle: "text-code-motcle",
  nombre: "text-code-nombre",
  fonction: "text-code-fonction",
  type: "text-code-type",
  propriete: "text-code-propriete",
};

/**
 * Le texte d'un bloc de code, en couleurs une fois le bloc fini (24/12/2026).
 * Tant qu'il s'écrit, ou si l'analyse ne donne rien, le texte tel quel : mêmes
 * caractères, même place, rien ne bouge quand les couleurs arrivent.
 */
export function CodeColore({ texte, langage, fini }: { texte: string; langage?: string; fini: boolean }) {
  const [rendu, setRendu] = useState<{ de: string; morceaux: Morceau[] } | null>(null);
  useEffect(() => {
    if (!fini) return;
    let vivant = true;
    void colorer(texte, langage).then((morceaux) => {
      if (vivant && morceaux) setRendu({ de: texte, morceaux });
    });
    return () => {
      vivant = false;
    };
  }, [texte, langage, fini]);
  // Jamais les couleurs d'un texte sur un autre.
  if (!rendu || rendu.de !== texte) return texte;
  return rendu.morceaux.map(([t, teinte], i) => (teinte ? <span key={i} className={TEINTE[teinte]}>{t}</span> : t));
}
