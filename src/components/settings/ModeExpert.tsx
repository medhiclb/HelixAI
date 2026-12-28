import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Switch } from "@/components/ui/Switch";
import { Card, SettingsRow } from "@/components/settings/SettingsShell";
import { lireEtat } from "@/lib/deuxFacteurs";
import { t } from "@/lib/i18n";
import { eteindreModeExpert, lireModeExpert, reglerModeExpert, type Creativite, type EtatExpert } from "@/lib/modeExpert";

/**
 * Mode expert (28/12/2026) : l'administrateur l'allume avec son mot de passe,
 * et l'éteint d'un clic. Les autres ne voient cette carte que s'il vaut pour eux.
 */
export function ModeExpert() {
  const [etat, setEtat] = useState<EtatExpert | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const [pourTous, setPourTous] = useState(false);
  const [consigne, setConsigne] = useState("");
  const [creativite, setCreativite] = useState<Creativite>("modele");
  const [motDePasse, setMotDePasse] = useState("");
  const [code, setCode] = useState("");
  const [deuxFacteurs, setDeuxFacteurs] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const recevoir = (e: EtatExpert) => {
    setEtat(e);
    if (!e.reglage) return;
    setPourTous(e.reglage.pourTous);
    setConsigne(e.reglage.consigne);
    setCreativite(e.reglage.creativite);
  };
  useEffect(() => {
    lireModeExpert().then(recevoir).catch(() => setEtat(null));
  }, []);
  useEffect(() => {
    if (ouvert) void lireEtat().then((e) => setDeuxFacteurs(e.active)).catch(() => setDeuxFacteurs(false));
  }, [ouvert]);

  const faire = async (action: () => Promise<EtatExpert>) => {
    setOccupe(true);
    setErreur(null);
    try {
      recevoir(await action());
      setOuvert(false);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setMotDePasse("");
      setCode("");
      setOccupe(false);
    }
  };

  const reglage = etat?.reglage;
  if (!etat || (!reglage && !etat.pourMoi)) return null;
  const titre = t("Mode expert");
  const desc = t("Des réponses franches et détaillées, sans morale ni mises en garde répétées.");
  if (!reglage) {
    return (
      <SettingsRow title={titre} desc={desc}>
        <Card><p className="text-sm text-muted-foreground">{t("Allumé pour vous par l'administrateur de l'instance.")}</p></Card>
      </SettingsRow>
    );
  }
  return (
    <SettingsRow title={titre} desc={desc}>
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="font-medium text-foreground">{reglage.actif ? t("Activé") : t("Désactivé")}</p>
            <p className="text-sm text-muted-foreground">
              {!reglage.actif ? t("L'activer demande votre mot de passe.") : reglage.pourTous ? t("Pour tous les comptes de l'instance.") : t("Pour les administrateurs seulement.")}
            </p>
          </div>
          <Switch checked={reglage.actif} disabled={occupe} label={titre} onChange={(v) => (v ? setOuvert(true) : void faire(eteindreModeExpert))} />
        </div>
        {reglage.actif && !ouvert && <Button variant="secondary" onClick={() => setOuvert(true)}>{t("Modifier")}</Button>}
        {ouvert && (
          <form
            className="space-y-4 border-t border-border pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void faire(() => reglerModeExpert({ pourTous, consigne, creativite, motDePasse, code: code.trim() }));
            }}
          >
            <Field label={t("Vos consignes")} hint={t("Facultatif. Ajoutées à chaque demande du Chat et de Cowork, pour les comptes concernés.")}>
              <Textarea rows={4} maxLength={etat.consigneMax} value={consigne} onChange={(e) => setConsigne(e.target.value)} />
            </Field>
            <Field label={t("Créativité")} hint={t("Pour les modèles de votre machine.")}>
              <select className="w-full rounded-lg border border-border bg-background p-3 text-foreground" value={creativite} onChange={(e) => setCreativite(e.target.value as Creativite)}>
                <option value="modele">{t("Celle du modèle")}</option>
                <option value="precise">{t("Précise")}</option>
                <option value="creative">{t("Créative")}</option>
              </select>
            </Field>
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-foreground">{t("Pour tous les comptes de l'instance")}</span>
              <Switch checked={pourTous} label={t("Pour tous les comptes de l'instance")} onChange={setPourTous} />
            </div>
            <p className="text-sm text-muted-foreground">{t("Chaque modèle garde ses propres limites. Les demandes d'accord, les droits et la protection des données ne changent pas.")}</p>
            <Field label={t("Votre mot de passe")}>
              <Input type="password" value={motDePasse} autoComplete="current-password" onChange={(e) => setMotDePasse(e.target.value)} />
            </Field>
            {deuxFacteurs && (
              <Field label={t("Code de vérification")} hint={t("Celui de l'application, ou un code de secours.")}>
                <Input value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={32} onChange={(e) => setCode(e.target.value)} />
              </Field>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={occupe || !motDePasse || (deuxFacteurs && !code.trim())}>{reglage.actif ? t("Enregistrer") : t("Activer")}</Button>
              <Button type="button" variant="ghost" disabled={occupe} onClick={() => setOuvert(false)}>{t("Annuler")}</Button>
            </div>
          </form>
        )}
        {erreur && <p role="alert" className="text-sm text-destructive">{erreur}</p>}
      </Card>
    </SettingsRow>
  );
}
