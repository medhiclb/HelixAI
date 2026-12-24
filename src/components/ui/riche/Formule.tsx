import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { FORMULE_MAX } from "@/lib/rendu/formules";

type Moteur = typeof import("@/lib/rendu/formulesKatex");
/** Gardé une fois lu : les formules suivantes s'affichent sans passer par leur texte. */
let moteur: Moteur | null = null;

/** React avertit d'un `useLayoutEffect` dans un rendu statique, où il ne sert à rien. */
const avantAffichage = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Une formule (24/12/2026). KaTeX remplit lui-même l'élément qui lui est
 * réservé, que React laisse vide : ni l'un ni l'autre ne touche aux nœuds de
 * l'autre. Avant (réponse en cours d'écriture, KaTeX pas encore lu) ou si la
 * formule ne se lit pas : son texte, tel que le modèle l'a écrit.
 *
 * `contain: paint` : une formule peut demander des espaces négatifs, et irait
 * sinon dessiner par-dessus le reste de la page. La marge intérieure, reprise
 * par la marge négative, garde entiers les accents qui dépassent. De gauche à droite partout,
 * comme le code.
 */
export function Formule({ tex, brut, affiche, fini }: { tex: string; brut: string; affiche: boolean; fini: boolean }) {
  const place = useRef<HTMLSpanElement>(null);
  const [pret, setPret] = useState(moteur !== null);
  const [ratee, setRatee] = useState<string | null>(null);
  const dessinee = fini && pret && ratee !== tex && tex.length <= FORMULE_MAX;

  useEffect(() => {
    if (!fini || moteur) return;
    let vivant = true;
    import("@/lib/rendu/formulesKatex").then(
      (m) => {
        moteur = m;
        if (vivant) setPret(true);
      },
      () => undefined, // Fichier absent : le texte de la formule reste affiché.
    );
    return () => {
      vivant = false;
    };
  }, [fini]);

  avantAffichage(() => {
    if (dessinee && place.current && moteur && !moteur.dessinerFormule(place.current, tex, affiche)) setRatee(tex);
  }, [dessinee, tex, affiche]);

  if (!dessinee) return <span dir="ltr" className={affiche ? "block whitespace-pre-wrap" : undefined}>{brut}</span>;
  return (
    <span
      ref={place}
      dir="ltr"
      className={cn("[contain:paint]", affiche ? "block max-h-[70vh] overflow-auto py-1.5 text-center text-[1.1em]" : "-my-[0.3em] inline-block max-w-full px-px py-[0.3em] align-baseline")}
    />
  );
}
