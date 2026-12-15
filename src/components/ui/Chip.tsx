import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Icone/visuel de tete (composant Lucide deja rendu, ou emoji). */
  leading?: ReactNode;
  /** Affiche un chevron de fin. */
  chevron?: boolean;
  active?: boolean;
  /**
   * Sur un écran étroit (moins de 640 px), l'icône seule : le libellé reste lu
   * par les lecteurs d'écran et s'affiche au survol, et la puce ne rétrécit plus.
   * Pour une puce dont l'icône suffit à se reconnaître, qui laisse ainsi sa place
   * aux libellés qui changent (tournée finale du 28/09/2026 : à 375 px, l'écran
   * Code avait trois puces, dossier, moteur et RTK, et le nom du dossier se
   * réduisait à « … »).
   */
  compacte?: boolean;
  /**
   * Faux : sous 640 px, ni chevron ni grande marge, pour une puce compacte qui
   * partage sa ligne avec un libellé plus utile qu'elle (le niveau de
   * raisonnement à côté du nom du modèle, tournée à l'écran du 28/09/2026).
   */
  chevronEtroit?: boolean;
  /**
   * L'icône seule, à toutes les largeurs : le libellé reste lu par les
   * lecteurs d'écran et s'affiche au survol. Pour les réglages secondaires
   * d'une barre chargée (écran Code, 15/12/2026 : Medhi y voyait « OpenC… »,
   * « R… », « Sous-age… » coupés à côté de « Local ou VPS » sur deux lignes).
   */
  iconeSeule?: boolean;
}

/** Petit selecteur pilule (barre de contexte, ligne d'outils du composer). */
export const Chip = forwardRef<HTMLButtonElement, ChipProps>(function Chip(
  { leading, chevron = true, active, compacte = false, chevronEtroit = true, iconeSeule = false, className, children, ...props },
  ref,
) {
  const libelle = typeof children === "string" ? children : undefined;
  return (
    <button
      ref={ref}
      type="button"
      title={compacte || iconeSeule ? libelle : undefined}
      className={cn(
        // `min-w-0` et le libellé tronqué : dans une barre trop étroite, la puce raccourcit au lieu de passer à la ligne.
        "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-medium transition-colors",
        "text-muted-foreground hover:bg-muted hover:text-foreground",
        // Une puce desactivee doit cesser d'inviter au clic : sans cela elle
        // s'allume au survol et laisse croire qu'elle ouvre quelque chose.
        "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent",
        active && "bg-muted text-foreground",
        compacte && "max-sm:shrink-0",
        iconeSeule && "shrink-0 px-2",
        !chevronEtroit && "max-sm:px-1.5",
        className,
      )}
      {...props}
    >
      {leading && <span className="inline-flex shrink-0">{leading}</span>}
      {children && (
        <span className={cn("min-w-0 truncate whitespace-nowrap", compacte && "max-sm:sr-only", iconeSeule && "sr-only")} title={libelle}>
          {children}
        </span>
      )}
      {chevron && !iconeSeule && (
        <ChevronDown
          size={14}
          strokeWidth={2}
          className={cn("shrink-0 text-muted-foreground", !chevronEtroit && "max-sm:hidden")}
        />
      )}
    </button>
  );
});

export default Chip;
