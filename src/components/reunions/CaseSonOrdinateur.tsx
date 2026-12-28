import { Switch } from "@/components/ui/Switch";
import { InfoBox } from "@/components/ui/InfoBox";
import { t } from "@/lib/i18n";
import { aideSonOrdinateur } from "@/lib/sonOrdinateur";

/** « Aussi le son de l'ordinateur » : le même réglage pour enregistrer et pour les sous-titres (28/12/2026). */
export function CaseSonOrdinateur({ actif, onChange, disabled }: { actif: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-start gap-3">
      <Switch checked={actif} onChange={onChange} disabled={disabled} label={t("Aussi le son de l'ordinateur")} />
      <div className="text-sm text-foreground">
        {t("Aussi le son de l'ordinateur")}
        <p className="text-xs text-muted-foreground">
          {t("Pour une réunion en ligne, même avec un casque. Tout ce que joue l'ordinateur est entendu. Prévenez les participants.")}
        </p>
      </div>
    </div>
  );
}

/** Rien n'est encore venu de l'ordinateur : un simple silence, ou un refus que le système ne dit pas. */
export function OrdinateurMuet() {
  return (
    <InfoBox tone="muted" className="mt-3">
      {t("Aucun son ne vient encore de l'ordinateur. Si quelqu'un parle déjà :")} {aideSonOrdinateur()}
    </InfoBox>
  );
}
