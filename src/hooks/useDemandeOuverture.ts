import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/**
 * La recherche unique (RechercheGlobale.tsx, 28/12/2026) mène à un élément
 * d'une page : son identifiant voyage dans l'état de la navigation, pas dans
 * l'adresse. Joué à chaque arrivée, même si la page est déjà ouverte.
 */
export function useDemandeOuverture(cle: string, ouvrir: (valeur: string) => void): void {
  const { key, state } = useLocation();
  const f = useRef(ouvrir);
  f.current = ouvrir;
  const valeur = (state as Record<string, unknown> | null)?.[cle];
  useEffect(() => {
    if (typeof valeur === "string") f.current(valeur);
  }, [key, valeur]);
}
