import { useEffect, useState } from "react";
import { EyeOff, Info } from "lucide-react";
import { Card } from "@/components/settings/SettingsShell";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Switch } from "@/components/ui/Switch";
import { Field, Textarea } from "@/components/ui/Field";
import { useProfile } from "@/hooks/useProfile";
import { enregistrerNomsMasques, etatMasquage, reglerMasquageInstance, type EtatMasquage } from "@/lib/anonymisation";
import { t, tf } from "@/lib/i18n";

/**
 * Réglages, Confidentialité, « Masquage avant l'envoi » (15/12/2026,
 * gateway/src/anonymisation.ts). Trois choses :
 *  - la valeur par défaut de l'interrupteur du Chat (profil de la personne) ;
 *  - sa liste « toujours masquer » (des noms de clients, de patients…),
 *    gardée par l'instance, à elle seule ;
 *  - pour l'administrateur : imposer le masquage à toute l'instance, et
 *    relever aussi les noms avec un modèle de l'instance déjà en mémoire.
 */
export function MasquageReglages() {
  const { profile, update } = useProfile();
  const [etat, setEtat] = useState<EtatMasquage | null | undefined>(undefined);
  const [texte, setTexte] = useState("");
  const [message, setMessage] = useState<{ ton: "ok" | "erreur"; texte: string } | null>(null);
  const [travail, setTravail] = useState(false);

  useEffect(() => {
    etatMasquage().then(
      (e) => {
        setEtat(e);
        setTexte(e.noms.join("\n"));
      },
      () => setEtat(null),
    );
  }, []);

  const enregistrer = async () => {
    setTravail(true);
    setMessage(null);
    try {
      const noms = await enregistrerNomsMasques(texte.split("\n").map((l) => l.trim()).filter(Boolean));
      setTexte(noms.join("\n"));
      setEtat((e) => (e ? { ...e, noms } : e));
      setMessage({ ton: "ok", texte: noms.length === 1 ? t("1 nom enregistré.") : tf("{0} noms enregistrés.", noms.length) });
    } catch (err) {
      setMessage({ ton: "erreur", texte: err instanceof Error ? err.message : String(err) });
    } finally {
      setTravail(false);
    }
  };

  const regler = async (r: { impose?: boolean; detectionLocale?: boolean }) => {
    try {
      const apres = await reglerMasquageInstance(r);
      setEtat((e) => (e ? { ...e, ...apres } : e));
    } catch (err) {
      setMessage({ ton: "erreur", texte: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <Card>
      <p className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <EyeOff size={18} strokeWidth={1.75} />{" "}{t("Masquer les noms et coordonnées avant l'envoi")}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("Avec un modèle en ligne, votre instance remplace noms, adresses, e-mails, téléphones, IBAN, numéros de sécurité sociale, SIRET, dates de naissance et numéros de dossier par des marqueurs avant l'envoi, puis remet les vraies valeurs dans la réponse. Le tableau de correspondance reste dans votre instance. Les modèles de l'instance ne sont pas concernés : le texte ne sort pas.")}
      </p>
      <InfoBox tone="muted" className="mt-3" leading={<Info size={15} strokeWidth={1.75} />}>
        {t("La détection automatique peut manquer des éléments : relisez avant d'envoyer un texte très sensible. Les images jointes partent telles quelles.")}
      </InfoBox>

      <div className="mt-4 flex items-center gap-3 rounded-xl border border-border p-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">{t("Activé par défaut dans mes Chats")}</p>
          <p className="text-xs text-muted-foreground">{t("L'interrupteur « Masquer » de chaque Chat part de cette valeur.")}</p>
        </div>
        <Switch
          checked={profile.masquerAvantEnvoi === true || etat?.impose === true}
          disabled={etat?.impose === true}
          onChange={(actif) => update({ masquerAvantEnvoi: actif })}
          label={t("Activé par défaut dans mes Chats")}
        />
      </div>

      {etat === undefined && <p className="mt-4 text-sm text-muted-foreground">{t("Lecture...")}</p>}
      {etat === null && <p className="mt-4 text-sm text-muted-foreground">{t("L'instance n'a pas répondu.")}</p>}
      {etat && (
        <>
          <Field
            className="mt-4"
            label={t("Noms à toujours masquer")}
            hint={tf("Un nom par ligne (clients, patients, partenaires) : {0} au plus. Les noms des comptes de l'instance sont déjà masqués.", etat.bornes.noms)}
          >
            <Textarea rows={5} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder={t("Claire Martin")} />
          </Field>
          <div className="mt-3 flex items-center gap-3">
            <Button size="sm" disabled={travail} onClick={() => void enregistrer()}>
              {t("Enregistrer")}
            </Button>
            {message && (
              <p className={message.ton === "ok" ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>{message.texte}</p>
            )}
          </div>

          {etat.impose && !etat.admin && (
            <InfoBox className="mt-4" leading={<Info size={15} strokeWidth={1.75} />}>
              {t("L'administrateur a imposé le masquage pour tous les modèles en ligne de l'instance.")}
            </InfoBox>
          )}

          {etat.admin && (
            <div className="mt-5 space-y-2">
              <p className="text-sm font-semibold text-foreground">{t("Pour toute l'instance")}</p>
              <div className="flex items-center gap-3 rounded-xl border border-border p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">{t("Imposer le masquage")}</p>
                  <p className="text-xs text-muted-foreground">{t("Chaque conversation envoyée à un modèle en ligne est masquée, pour tout le monde, interrupteur ou non.")}</p>
                </div>
                <Switch checked={etat.impose} onChange={(actif) => void regler({ impose: actif })} label={t("Imposer le masquage")} />
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-border p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">{t("Relever aussi les noms avec un modèle de l'instance")}</p>
                  <p className="text-xs text-muted-foreground">{t("Avant l'envoi, un modèle de cette instance déjà en mémoire cherche les noms que les règles ne voient pas. Aucun modèle n'est chargé pour cela ; sans modèle disponible, les règles seules s'appliquent. Quelques secondes de plus par question.")}</p>
                </div>
                <Switch checked={etat.detectionLocale} onChange={(actif) => void regler({ detectionLocale: actif })} label={t("Relever aussi les noms avec un modèle de l'instance")} />
              </div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

export default MasquageReglages;
