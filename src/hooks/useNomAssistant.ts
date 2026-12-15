import { useEffect } from "react";
import { useProfile } from "@/hooks/useProfile";
import { nomAssistant } from "@/lib/appelVocal";
import { pontAssistant } from "@/lib/assistantBureau";

/**
 * Le nom de l'assistant de bureau de la personne connectée (profil, vide :
 * « Gaspard »), donné au processus principal pour la pastille et les menus
 * (15/12/2026). Il le borne de son côté (electron/assistant/placement.cjs).
 */
export function useNomAssistant(): string {
  const { profile } = useProfile();
  const nom = nomAssistant(profile.nomAssistant);
  useEffect(() => {
    // Pendant la saisie du nom, une seule fois qu'elle s'arrête (le processus principal l'écrit sur le disque).
    const minuterie = window.setTimeout(() => pontAssistant()?.nom(nom), 400);
    return () => window.clearTimeout(minuterie);
  }, [nom]);
  return nom;
}
