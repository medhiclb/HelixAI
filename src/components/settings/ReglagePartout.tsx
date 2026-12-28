import { useEffect, useState } from "react";
import { Card } from "@/components/settings/SettingsShell";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Switch } from "@/components/ui/Switch";
import { pontPartoutReglage, raccourciLisible, raccourciTape, type EtatPartout } from "@/lib/partout";
import { plateformePoste } from "@/lib/plateforme";
import { branding } from "@/config/branding";
import { t, tf } from "@/lib/i18n";

function refusLisible(refus: NonNullable<EtatPartout["refus"]>): string {
  switch (refus) {
    case "pris":
      return t("Ce raccourci est déjà pris par une autre application. Choisissez-en un autre.");
    case "reserve":
      return t("Ce raccourci appartient au système. Choisissez-en un autre.");
    case "altgr":
      return t("Ctrl+Alt sert à écrire des caractères sur ce clavier. Essayez avec Ctrl+Maj.");
    case "faible":
      return t("Ajoutez une touche : ce raccourci gênerait la frappe dans les autres applications.");
    case "format":
      return t("Utilisez une lettre, un chiffre, Espace ou une touche de fonction, avec Ctrl, Alt ou Commande.");
    case "disque":
      return t("Le réglage n'a pas pu être enregistré : il ne vaut que jusqu'à la fermeture de l'application.");
  }
}

/**
 * Le raccourci global « Helix partout » (28/12/2026, electron/partout.cjs),
 * dans Préférences. Réglage de cet ordinateur, éteint par défaut ; absent dans
 * un navigateur, qui ne peut pas écouter le clavier hors de sa page.
 */
export function ReglagePartout() {
  const poste = plateformePoste() ?? "linux";
  const pont = pontPartoutReglage();
  const [etat, setEtat] = useState<EtatPartout | null>(null);
  const [ecoute, setEcoute] = useState(false);

  useEffect(() => {
    if (!pont) return;
    const relire = () =>
      void pont.etat().then(
        (e) => setEtat((avant) => ({ ...e, ...(avant?.refus ? { refus: avant.refus } : {}) })),
        () => undefined,
      );
    relire();
    // L'autorisation se donne dans les réglages du système : relue au retour dans la fenêtre.
    window.addEventListener("focus", relire);
    return () => window.removeEventListener("focus", relire);
  }, [pont]);

  useEffect(() => {
    if (!ecoute || !pont) return;
    const touche = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setEcoute(false);
        return;
      }
      const raccourci = raccourciTape(e, poste);
      if (!raccourci) return;
      setEcoute(false);
      void pont.regler({ raccourci }).then(setEtat, () => undefined);
    };
    const fin = () => setEcoute(false);
    window.addEventListener("keydown", touche, true);
    window.addEventListener("blur", fin);
    return () => {
      window.removeEventListener("keydown", touche, true);
      window.removeEventListener("blur", fin);
    };
  }, [ecoute, pont, poste]);

  if (!pont || !etat) return null;
  const refus = etat.refus ?? (etat.pris ? "pris" : undefined);

  return (
    <Card className="mt-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-foreground">{tf("{0} dans toutes vos applications", branding.name)}</h3>
          <p className="text-sm text-muted-foreground">
            {t("Sélectionnez du texte n'importe où, tapez le raccourci : une petite fenêtre le corrige, le traduit, le résume ou y répond.")}
          </p>
        </div>
        <Switch
          checked={etat.actif}
          label={tf("{0} dans toutes vos applications", branding.name)}
          onChange={(actif) => void pont.regler({ actif }).then(setEtat, () => undefined)}
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-foreground">{t("Raccourci")}</span>
        <kbd dir="ltr" className="rounded-md border border-border bg-muted px-2 py-1 text-sm text-foreground">
          {ecoute ? t("Tapez le nouveau raccourci...") : raccourciLisible(etat.raccourci, poste)}
        </kbd>
        <Button size="sm" variant="secondary" onClick={() => setEcoute((e) => !e)}>
          {ecoute ? t("Annuler") : t("Modifier")}
        </Button>
      </div>
      {refus && (
        <InfoBox tone="warning" className="mt-3">
          {refusLisible(refus)}
        </InfoBox>
      )}
      {etat.actif && !etat.accessibilite && (
        <InfoBox tone="muted" className="mt-3">
          <p>{t("Pour lire la sélection et la remplacer, macOS demande l'autorisation Accessibilité. Sans elle, copiez le texte avant de taper le raccourci.")}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => void pont.autoriser().then(setEtat, () => undefined)}>
            {t("Autoriser")}
          </Button>
        </InfoBox>
      )}
      {etat.actif && etat.wayland && (
        <InfoBox tone="muted" className="mt-3">
          {t("Sur ce bureau (Wayland), copiez le texte avant de taper le raccourci. Le système peut vous demander d'accepter le raccourci.")}
        </InfoBox>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        {t("Réglage de cet ordinateur. Le presse-papiers n'est lu qu'à l'appui sur le raccourci, et le texte sélectionné n'est pas gardé.")}
      </p>
    </Card>
  );
}
