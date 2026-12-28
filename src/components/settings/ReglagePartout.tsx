import { useEffect, useState, type ReactNode } from "react";
import { Card } from "@/components/settings/SettingsShell";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Switch } from "@/components/ui/Switch";
import { pontDicterReglage, type PontReglageRaccourci } from "@/lib/dicter";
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
 * Une carte pour un raccourci global : interrupteur, raccourci à changer, et
 * ce que le système refuse. Réglage de cet ordinateur, éteint par défaut ;
 * absent dans un navigateur, qui ne peut pas écouter le clavier hors de sa page.
 */
function CarteRaccourci({ pont, titre, resume, note, children }: { pont: PontReglageRaccourci; titre: string; resume: string; note: string; children?: (etat: EtatPartout) => ReactNode }) {
  const poste = plateformePoste() ?? "linux";
  const [etat, setEtat] = useState<EtatPartout | null>(null);
  const [ecoute, setEcoute] = useState(false);

  useEffect(() => {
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
    if (!ecoute) return;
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

  if (!etat) return null;
  const refus = etat.refus ?? (etat.pris ? "pris" : undefined);

  return (
    <Card className="mt-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-foreground">{titre}</h3>
          <p className="text-sm text-muted-foreground">{resume}</p>
        </div>
        <Switch checked={etat.actif} label={titre} onChange={(actif) => void pont.regler({ actif }).then(setEtat, () => undefined)} />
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
      {etat.actif && children?.(etat)}
      <p className="mt-3 text-xs text-muted-foreground">{note}</p>
    </Card>
  );
}

/** Les deux raccourcis globaux (28/12/2026), dans Préférences : « Helix partout » (electron/partout.cjs) et la dictée (electron/dicter.cjs). */
export function ReglagePartout() {
  const pont = pontPartoutReglage();
  const dicter = pontDicterReglage();
  const autoriser = (texte: string) => (
    <InfoBox tone="muted" className="mt-3">
      <p>{texte}</p>
      {/* L'état se relit au retour dans la fenêtre. */}
      <Button size="sm" variant="secondary" className="mt-2" onClick={() => void pont?.autoriser().catch(() => undefined)}>
        {t("Autoriser")}
      </Button>
    </InfoBox>
  );
  return (
    <>
      {pont && (
        <CarteRaccourci
          pont={pont}
          titre={tf("{0} dans toutes vos applications", branding.name)}
          resume={t("Sélectionnez du texte n'importe où, tapez le raccourci : une petite fenêtre le corrige, le traduit, le résume ou y répond.")}
          note={t("Réglage de cet ordinateur. Le presse-papiers n'est lu qu'à l'appui sur le raccourci, et le texte sélectionné n'est pas gardé.")}
        >
          {(etat) => (
            <>
              {!etat.accessibilite && autoriser(t("Pour lire la sélection et la remplacer, macOS demande l'autorisation Accessibilité. Sans elle, copiez le texte avant de taper le raccourci."))}
              {etat.wayland && (
                <InfoBox tone="muted" className="mt-3">
                  {t("Sur ce bureau (Wayland), copiez le texte avant de taper le raccourci. Le système peut vous demander d'accepter le raccourci.")}
                </InfoBox>
              )}
            </>
          )}
        </CarteRaccourci>
      )}
      {dicter && (
        <CarteRaccourci
          pont={dicter}
          titre={t("Dicter dans toutes vos applications")}
          resume={t("Tapez le raccourci, parlez, tapez-le encore : le texte s'écrit là où se trouve votre curseur.")}
          note={t("Réglage de cet ordinateur. Le micro n'est ouvert que pendant la dictée. Le son est transcrit par votre instance, puis effacé.")}
        >
          {(etat) => (
            <>
              {!etat.accessibilite && autoriser(t("Pour écrire à votre place, macOS demande l'autorisation Accessibilité. Sans elle, le texte s'affiche et vous le copiez."))}
              {etat.wayland && (
                <InfoBox tone="muted" className="mt-3">
                  {t("Sur ce bureau (Wayland), le texte dicté s'affiche et vous le copiez. Le système peut vous demander d'accepter le raccourci.")}
                </InfoBox>
              )}
            </>
          )}
        </CarteRaccourci>
      )}
    </>
  );
}
