import { useState } from "react";
import { Check, Telescope, X } from "lucide-react";
import { Popover } from "@/components/ui/Popover";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import type { EtatRechercheWeb } from "@/lib/rechercheWeb";
import { t, tf } from "@/lib/i18n";

/**
 * « Recherche approfondie » (10/12/2026, gateway/src/rechercheApprofondie.ts) :
 * l'entrée du menu « + » et la puce qui reste dans la zone de saisie tant
 * qu'elle est active, sur le modèle de la recherche sur le web
 * (RechercheWebChip.tsx). Les deux ne se cumulent pas, ni avec la création
 * d'une image : c'est l'écran du Chat (HomePage.tsx) qui le tient.
 *
 * Même autorisation que la recherche sur le web (`etat`, lu une fois par
 * l'écran) : un profil de déploiement qui interdit l'une interdit l'autre, et
 * l'entrée reste visible, grisée, avec la raison sous son nom.
 */
export function RechercheApprofondieChip({ moteur, onFermer }: { moteur: string; onFermer: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="inline-flex min-w-0 max-w-full items-center rounded-full bg-primary/10 text-sm text-primary">
      <Popover
        open={open}
        onOpenChange={setOpen}
        align="start"
        width={320}
        trigger={(p) => (
          <button
            type="button"
            onClick={p.onClick}
            aria-expanded={p["aria-expanded"]}
            className="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-full ps-3 pe-1.5 font-medium hover:bg-primary/10"
            title={tf("Recherche approfondie active : vos questions partent à {0}.", moteur)}
          >
            <Telescope size={15} strokeWidth={1.75} className="shrink-0" />
            <span className="truncate">
              {t("Approfondie")}
              <span className="font-normal opacity-80"> · {moteur}</span>
            </span>
          </button>
        )}
      >
        <div className="space-y-2 px-2.5 py-2 text-xs text-muted-foreground">
          <p className="text-sm font-medium text-foreground">{t("Recherche approfondie active")}</p>
          <p>
            {tf(
              "Pour chaque question, le modèle prépare un plan de quelques sous-questions. Votre instance cherche chacune sur {0}, lit les meilleures pages, puis le modèle écrit un rapport qui cite ses sources.",
              moteur,
            )}
          </p>
          <p>{t("Comptez quelques minutes : cinq minutes de recherche au plus, puis la rédaction. Le bouton Arrêter l'interrompt à tout moment.")}</p>
          <p>{t("Retirez cette puce : plus rien ne part vers le web.")}</p>
          <Button
            size="sm"
            variant="secondary"
            block
            onClick={() => {
              setOpen(false);
              onFermer();
            }}
          >
            {t("Arrêter la recherche approfondie")}
          </Button>
        </div>
      </Popover>
      <button
        type="button"
        onClick={onFermer}
        aria-label={t("Arrêter la recherche approfondie")}
        title={t("Arrêter la recherche approfondie")}
        className="me-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-primary/15"
      >
        <X size={13} strokeWidth={2} />
      </button>
    </div>
  );
}

/** L'entrée du menu « + » : une bascule, cochée quand elle est active, grisée avec sa raison quand l'instance l'interdit. */
export function EntreeRechercheApprofondie({
  actif,
  onChange,
  etat,
  fermer,
}: {
  actif: boolean;
  onChange: (actif: boolean) => void;
  etat: EtatRechercheWeb | null | undefined;
  fermer: () => void;
}) {
  const possible = Boolean(etat?.autorisee);
  const raison =
    etat === undefined
      ? t("Lecture...")
      : etat === null
        ? t("Indisponible : l'instance ne répond pas.")
        : !etat.autorisee
          ? (etat.raison ?? t("Désactivée sur cette instance."))
          : null;
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={actif}
      disabled={!possible}
      onClick={() => {
        fermer();
        onChange(!actif);
      }}
      className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-start hover:bg-muted disabled:cursor-not-allowed disabled:hover:bg-transparent"
    >
      <Telescope size={16} strokeWidth={1.75} className={cn("shrink-0", possible ? "text-foreground" : "text-muted-foreground")} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <span className={cn("shrink-0 whitespace-nowrap text-sm", possible ? "text-foreground" : "text-muted-foreground")}>
            {t("Recherche approfondie")}
          </span>
          {possible && <span className="text-xs text-muted-foreground">{t("Un rapport sourcé, en quelques minutes")}</span>}
        </span>
        {raison && <span className="mt-0.5 block text-xs text-muted-foreground">{raison}</span>}
      </span>
      {actif && possible && <Check size={15} strokeWidth={2} className="shrink-0 text-foreground" />}
    </button>
  );
}

export default RechercheApprofondieChip;
