import { useNomAssistant } from "@/hooks/useNomAssistant";
import { ouvrirAssistant } from "@/lib/assistantBureau";
import { PortraitAssistant } from "./PortraitAssistant";
import { tf } from "@/lib/i18n";

/**
 * « Ouvrir Gaspard », au pied de la barre latérale (15/12/2026) : la fenêtre
 * compacte dans l'application de bureau, un onglet sur la vue compacte dans
 * un navigateur (version web, où il n'y a pas de pastille).
 */
export function BoutonAssistant({ size = 34 }: { size?: number }) {
  const nom = useNomAssistant();
  const libelle = tf("Ouvrir {0}", nom);
  return (
    <button
      type="button"
      aria-label={libelle}
      title={libelle}
      onClick={ouvrirAssistant}
      className="inline-flex shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-muted"
      style={{ width: size, height: size }}
    >
      <PortraitAssistant nom="" size={Math.round(size * 0.74)} />
    </button>
  );
}
