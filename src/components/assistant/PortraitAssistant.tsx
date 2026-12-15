import portrait from "../../../electron/assistant/gaspard.svg?url";
import { cn } from "@/lib/cn";

/**
 * Le portrait de l'assistant de bureau (15/12/2026) : le même fichier que la
 * pastille (electron/assistant/gaspard.svg), dessiné pour Helix. Intégré à la
 * construction (moins de 4 Ko : une adresse data:, que la politique de
 * l'interface admet pour les images).
 */
export function PortraitAssistant({ nom, size = 32, className }: { nom: string; size?: number; className?: string }) {
  return (
    <img
      src={portrait}
      alt={nom}
      draggable={false}
      className={cn("shrink-0 select-none rounded-full", className)}
      style={{ width: size, height: size }}
    />
  );
}
