import { useCallback, useEffect, useRef, useState, type PointerEvent as EvenementPointeur } from "react";
import { useNomAssistant } from "@/hooks/useNomAssistant";
import { ouvrirAssistant } from "@/lib/assistantBureau";
import { PortraitAssistant } from "./PortraitAssistant";
import { sens, tf } from "@/lib/i18n";

/**
 * La tête de l'assistant, en bas à droite de la fenêtre (15/12/2026, demande
 * de Medhi, croquis à l'appui) : la même place et la même taille que Bernard
 * dans Actelyo (une petite tête ronde d'environ 46 points, mesurée sur sa
 * fenêtre ; rien de son code n'est repris). Elle remplace le bouton du pied
 * de la barre latérale.
 *
 * Un clic ouvre l'assistant ; on la tire pour la déplacer (au-delà de 4 points
 * de mouvement, ce n'est plus un clic). Sa place est gardée sur ce poste, en
 * écart depuis le coin bas droit, et toujours ramenée dans la fenêtre quand
 * celle-ci rétrécit.
 *
 * En arabe, tout est en miroir : l'écart se compte depuis le coin bas gauche
 * (23/12/2026). Elle restait à droite, sur le bouton du compte, dont elle
 * prenait les clics.
 */
const TAILLE = 46;
const MARGE = 20;
const SEUIL = 4;
const CLE = "helix.teteAssistant";

type Ecart = { droite: number; bas: number };
const PAR_DEFAUT: Ecart = { droite: MARGE, bas: MARGE };

function borner(e: Ecart): Ecart {
  const maxDroite = Math.max(0, window.innerWidth - TAILLE);
  const maxBas = Math.max(0, window.innerHeight - TAILLE);
  return {
    droite: Math.round(Math.min(Math.max(e.droite, 0), maxDroite)),
    bas: Math.round(Math.min(Math.max(e.bas, 0), maxBas)),
  };
}

function lireEcart(): Ecart {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE) ?? "null") as Partial<Ecart> | null;
    if (brut && Number.isFinite(brut.droite) && Number.isFinite(brut.bas)) return borner({ droite: Number(brut.droite), bas: Number(brut.bas) });
  } catch {
    /* illisible : la place par défaut */
  }
  return PAR_DEFAUT;
}

export function TeteAssistant() {
  const nom = useNomAssistant();
  const libelle = tf("Ouvrir {0}", nom);
  const [ecart, setEcart] = useState<Ecart>(lireEcart);
  const glisse = useRef<{ x: number; y: number; depart: Ecart; deplace: boolean } | null>(null);
  const venaitDeGlisser = useRef(false);

  useEffect(() => {
    const surTaille = () => setEcart((e) => borner(e));
    window.addEventListener("resize", surTaille);
    return () => window.removeEventListener("resize", surTaille);
  }, []);

  const appui = useCallback(
    (e: EvenementPointeur<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      glisse.current = { x: e.clientX, y: e.clientY, depart: ecart, deplace: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [ecart],
  );

  const mouvement = useCallback((e: EvenementPointeur<HTMLButtonElement>) => {
    const g = glisse.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.deplace && Math.hypot(dx, dy) < SEUIL) return;
    g.deplace = true;
    setEcart(borner({ droite: g.depart.droite - (sens() === "rtl" ? -dx : dx), bas: g.depart.bas - dy }));
  }, []);

  const relache = useCallback(() => {
    const g = glisse.current;
    glisse.current = null;
    if (!g?.deplace) return;
    venaitDeGlisser.current = true;
    setEcart((e) => {
      try {
        localStorage.setItem(CLE, JSON.stringify(e));
      } catch {
        /* stockage plein ou refusé : la place vaut pour cette séance */
      }
      return e;
    });
  }, []);

  const clic = useCallback(() => {
    // Un déplacement n'est pas un clic ; le clavier (Entrée, Espace) passe toujours.
    if (venaitDeGlisser.current) {
      venaitDeGlisser.current = false;
      return;
    }
    ouvrirAssistant();
  }, []);

  return (
    <button
      type="button"
      aria-label={libelle}
      title={libelle}
      onPointerDown={appui}
      onPointerMove={mouvement}
      onPointerUp={relache}
      onPointerCancel={relache}
      onClick={clic}
      className="fixed z-40 touch-none rounded-full border-2 border-background bg-primary shadow-lg transition-transform hover:scale-105 active:cursor-grabbing"
      style={{ width: TAILLE, height: TAILLE, insetInlineEnd: ecart.droite, bottom: ecart.bas }}
    >
      <PortraitAssistant nom="" size={TAILLE - 4} className="pointer-events-none" />
    </button>
  );
}
