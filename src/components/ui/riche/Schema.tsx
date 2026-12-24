import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Code, Workflow } from "lucide-react";
import { t } from "@/lib/i18n";
import { adresseImage, dessinerSchema, type Dessin } from "@/lib/rendu/schemas";
import { BoutonBarre } from "./BoutonBarre";

/** Dit au Chat qu'un schéma vient de prendre sa place : sa hauteur n'est pas celle du code (MessageList.tsx). */
export const BLOC_DESSINE = "helix:bloc-dessine";

/** Le thème affiché : un schéma porte ses couleurs en lui, il se redessine quand on en change. */
function suivreTheme(prevenir: () => void): () => void {
  const o = new MutationObserver(prevenir);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
}
const themeCourant = () => document.documentElement.dataset.theme ?? "";

/**
 * Un bloc ```mermaid en schéma, une fois la réponse finie (24/12/2026).
 *
 * Le SVG est affiché comme une image, jamais posé dans la page : le navigateur
 * n'y exécute aucun script, n'y suit aucun lien et n'y charge aucune adresse.
 * Un schéma qui ne se dessine pas laisse son code, sans message : c'est le
 * modèle qui s'est trompé, la personne n'a rien à y faire.
 *
 * `code` : le même bloc en code, avec de quoi revenir au schéma.
 */
export function Schema({ texte, fini, code }: { texte: string; fini: boolean; code: (action?: ReactNode) => ReactNode }) {
  const theme = useSyncExternalStore(suivreTheme, themeCourant, () => "");
  const [dessin, setDessin] = useState<{ de: string; image: Dessin } | null>(null);
  const cadre = useRef<HTMLDivElement>(null);
  const [voirCode, setVoirCode] = useState(false);

  useEffect(() => {
    if (!fini) return;
    let vivant = true;
    void dessinerSchema(texte).then((image) => {
      if (vivant) setDessin(image && { de: texte, image });
    });
    return () => {
      vivant = false;
    };
  }, [texte, fini, theme]);

  const dessine = dessin?.de === texte;
  useEffect(() => {
    if (dessine) cadre.current?.dispatchEvent(new CustomEvent(BLOC_DESSINE, { bubbles: true }));
  }, [dessine]);

  if (!dessin || dessin.de !== texte) return code();
  if (voirCode) return code(<BoutonBarre icone={Workflow} onClick={() => setVoirCode(false)}>{t("Voir le schéma")}</BoutonBarre>);
  const { svg, largeur, hauteur } = dessin.image;
  return (
    <div ref={cadre} className="overflow-hidden rounded-lg bg-muted">
      <div data-hors-export className="flex select-none items-center justify-end px-1.5 pt-1 text-xs text-muted-foreground">
        <BoutonBarre icone={Code} onClick={() => setVoirCode(true)}>{t("Voir le code")}</BoutonBarre>
      </div>
      {/* Réduit pour tenir dans le Chat, mais pas au point d'être illisible : au-delà, il défile dans son cadre. */}
      <div dir="ltr" className="max-h-[70vh] overflow-auto px-3 pb-3 pt-1">
        <img src={adresseImage(svg)} alt={t("Schéma")} width={largeur} height={hauteur} draggable={false} className="mx-auto block h-auto" style={{ width: largeur, maxWidth: "100%", minWidth: Math.min(largeur, Math.round(largeur * 0.55)) }} />
      </div>
    </div>
  );
}
