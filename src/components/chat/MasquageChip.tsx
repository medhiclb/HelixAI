import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { EyeOff, Loader2 } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { Popover } from "@/components/ui/Popover";
import { Switch } from "@/components/ui/Switch";
import { apercuMasquage, libelleCategorie, type ElementApercu } from "@/lib/anonymisation";
import { t, tf } from "@/lib/i18n";

/**
 * Puce « Masquer » de la zone de saisie (15/12/2026,
 * gateway/src/anonymisation.ts) : montrée quand le modèle choisi est en ligne
 * (branché par une clé, ou fourni par le prestataire). Allumée, l'instance
 * remplace noms et coordonnées par des marqueurs avant l'envoi, et remet les
 * vraies valeurs dans la réponse affichée.
 *
 * Son panneau dit ce qu'elle fait en une phrase, la limite en une autre, et
 * montre ce qui serait masqué dans le texte en cours d'écriture (l'aperçu de
 * l'instance, par ses règles et les listes ; le modèle local, s'il est
 * activé, peut en trouver d'autres à l'envoi). Imposée par l'administrateur,
 * elle reste allumée et le dit.
 */
export function MasquageChip({
  actif,
  onChange,
  impose,
  brouillon,
}: {
  actif: boolean;
  onChange: (actif: boolean) => void;
  impose: boolean;
  /** Le texte en cours d'écriture, pour l'aperçu. */
  brouillon: string;
}) {
  const [open, setOpen] = useState(false);
  const [elements, setElements] = useState<ElementApercu[] | null | undefined>(undefined);
  const naviguer = useNavigate();
  const allume = actif || impose;

  // L'aperçu n'est demandé que panneau ouvert : rien ne part à chaque touche.
  useEffect(() => {
    if (!open || !allume) return;
    if (!brouillon.trim()) {
      setElements([]);
      return;
    }
    const arret = new AbortController();
    setElements(undefined);
    const minuterie = window.setTimeout(() => {
      apercuMasquage(brouillon, arret.signal).then(setElements, () => {
        if (!arret.signal.aborted) setElements(null);
      });
    }, 250);
    return () => {
      window.clearTimeout(minuterie);
      arret.abort();
    };
  }, [open, allume, brouillon]);

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="start"
      width={330}
      trigger={(p) => (
        <Chip
          leading={<EyeOff size={15} strokeWidth={1.75} />}
          onClick={p.onClick}
          active={allume}
          aria-expanded={p["aria-expanded"]}
          compacte
          title={allume ? t("Noms et coordonnées masqués avant l'envoi au modèle en ligne") : t("Masquer les noms et coordonnées avant l'envoi")}
        >
          {t("Masquer")}
        </Chip>
      )}
    >
      <div className="flex items-center gap-3 rounded-lg px-2.5 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">{t("Masquer les noms et coordonnées avant l'envoi")}</p>
          <p className="text-xs text-muted-foreground">
            {impose
              ? t("Imposé par l'administrateur pour tous les modèles en ligne.")
              : t("Pour ce Chat. Le réglage par défaut est dans Confidentialité.")}
          </p>
        </div>
        <Switch checked={allume} onChange={onChange} disabled={impose} label={t("Masquer les noms et coordonnées avant l'envoi")} />
      </div>
      <div className="space-y-2 px-2.5 pb-2 text-xs text-muted-foreground">
        <p>
          {t("Noms, adresses, e-mails, téléphones, IBAN, numéros de sécurité sociale, SIRET, dates de naissance et numéros de dossier sont remplacés par des marqueurs avant de partir ; la réponse affichée retrouve les vraies valeurs.")}
        </p>
        <p>{t("La détection automatique peut manquer des éléments : relisez avant d'envoyer un texte très sensible.")}</p>
      </div>
      {allume && (
        <>
          <div className="my-1 border-t border-border" />
          <p className="px-2.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t("Dans votre message")}</p>
          <div className="max-h-48 overflow-y-auto px-2.5 pb-2 text-xs">
            {elements === undefined && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 size={13} className="animate-spin" />{" "}{t("Lecture...")}
              </p>
            )}
            {elements === null && <p className="text-muted-foreground">{t("L'instance n'a pas répondu.")}</p>}
            {elements && elements.length === 0 && (
              <p className="text-muted-foreground">{brouillon.trim() ? t("Rien à masquer trouvé dans ce message.") : t("Écrivez votre message : ce qui sera masqué s'affiche ici.")}</p>
            )}
            {elements && elements.length > 0 && (
              <ul className="space-y-1">
                {elements.map((e) => (
                  <li key={e.marqueur} className="flex items-baseline gap-2">
                    <span className="shrink-0 text-muted-foreground">{libelleCategorie(e.categorie)}</span>
                    <span className="min-w-0 truncate font-medium text-foreground" title={e.valeur}>{e.valeur}</span>
                    <span className="ms-auto shrink-0 font-mono text-[11px] text-muted-foreground">{e.marqueur}</span>
                  </li>
                ))}
              </ul>
            )}
            {elements && elements.length > 0 && (
              <p className="mt-2 text-muted-foreground">{tf("{0} élément(s) à masquer dans ce message.", elements.length)}</p>
            )}
          </div>
        </>
      )}
      <div className="my-1 border-t border-border" />
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          naviguer("/parametres/confidentialite");
        }}
        className="w-full rounded-lg px-2.5 py-2 text-start text-sm text-foreground hover:bg-muted"
      >
        {t("Noms à toujours masquer")}
      </button>
    </Popover>
  );
}

export default MasquageChip;
