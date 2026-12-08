import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Largeur max du panneau. */
  size?: "sm" | "md" | "lg" | "xl";
  /** Masque le bouton de fermeture par defaut. */
  hideClose?: boolean;
  className?: string;
}

const sizeClass = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-3xl",
};

/** Modales ouvertes, de la plus ancienne à celle du dessus. */
const pileModales: symbol[] = [];

/** Fenetre modale centree, fermeture au clic sur le fond, Echap et bouton X. */
export function Modal({
  open,
  onClose,
  children,
  size = "md",
  hideClose,
  className,
}: ModalProps) {
  const fermerRef = useRef(onClose);
  fermerRef.current = onClose;
  /*
   * Échap ne ferme que la modale du dessus (08/12/2026). Chacune écoutait le
   * clavier pour elle-même : dans une base de connaissances, Échap sur
   * « Ajouter des documents » fermait aussi la base. La pile ne dépend que
   * de `open` : une fonction `onClose` recréée à chaque rendu ne fait pas
   * remonter une modale du dessous.
   */
  useEffect(() => {
    if (!open) return;
    const moi = Symbol("modale");
    pileModales.push(moi);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && pileModales[pileModales.length - 1] === moi) fermerRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const i = pileModales.indexOf(moi);
      if (i >= 0) pileModales.splice(i, 1);
    };
  }, [open]);

  if (!open) return null;

  /*
   * Le voile passe par le token `overlay` et non par un neutre : l'echelle de
   * neutres se retourne en theme sombre, le fond de modale y serait devenu un
   * voile clair — l'inverse de ce qu'un voile doit faire.
   */
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay/50 p-4 animate-[popover-center_120ms_ease-out]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        // Plus haute que la fenêtre, elle défile : sinon ses boutons du bas deviennent inaccessibles.
        className={cn(
          "relative max-h-[calc(100vh-2rem)] w-full overflow-y-auto rounded-2xl border border-border bg-popover p-6 text-popover-foreground shadow-pop",
          sizeClass[size],
          className,
        )}
      >
        {!hideClose && (
          <button
            type="button"
            aria-label={t("Fermer")}
            onClick={onClose}
            className="absolute end-4 top-4 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

export default Modal;
