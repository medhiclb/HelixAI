import portrait from "../../../electron/assistant/gaspard.png?url";
import { cn } from "@/lib/cn";

/**
 * Le portrait de l'assistant de bureau : le même fichier que la pastille
 * (electron/assistant/gaspard.png). Un portrait 3D généré pour Helix le
 * 15/12/2026 sur le poste de Medhi (FLUX.2 klein 4B, Apache 2.0, révision
 * épinglée 794cd15 de mflux-community/flux2-klein-4b-mflux-q4), choisi par
 * Medhi parmi huit ; il remplace le dessin SVG du même jour. Servi comme
 * fichier de l'interface ('self', admis par la politique des images).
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
