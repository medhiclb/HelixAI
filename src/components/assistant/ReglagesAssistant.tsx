import { useEffect, useState } from "react";
import { Card } from "@/components/settings/SettingsShell";
import { Field, Input } from "@/components/ui/Field";
import { Switch } from "@/components/ui/Switch";
import { Button } from "@/components/ui/Button";
import { PortraitAssistant } from "./PortraitAssistant";
import { useProfile } from "@/hooks/useProfile";
import { useNomAssistant } from "@/hooks/useNomAssistant";
import { NOM_ASSISTANT_DEFAUT, NOM_ASSISTANT_MAX } from "@/lib/appelVocal";
import { ouvrirAssistant, pontAssistant, type EtatAssistant } from "@/lib/assistantBureau";
import { t, tf } from "@/lib/i18n";

/**
 * Réglages de l'assistant de bureau (15/12/2026), dans Préférences : son nom
 * (propre à chaque personne, dans son profil), et, dans l'application de
 * bureau, la pastille (réglage de cet ordinateur, electron/assistant.cjs).
 */
export function ReglagesAssistant() {
  const { profile, update } = useProfile();
  const nom = useNomAssistant();
  const pont = pontAssistant();
  const [etat, setEtat] = useState<EtatAssistant | null>(null);
  useEffect(() => {
    void pont?.etat().then(setEtat).catch(() => setEtat(null));
  }, [pont]);
  const regler = (r: { pastilleAuLancement?: boolean; pastilleVisible?: boolean }) =>
    void pont?.regler(r).then(setEtat).catch(() => undefined);

  return (
    <Card className="mt-7">
      <div className="flex items-start gap-3">
        <PortraitAssistant nom={nom} size={44} />
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-foreground">{t("Assistant de bureau")}</h3>
          <p className="text-sm text-muted-foreground">
            {pont
              ? t("Un Chat compact, toujours à portée de main : une pastille ronde flotte au-dessus des autres fenêtres, un clic l'ouvre, un second le réduit.")
              : t("Un Chat compact, à garder dans un onglet à côté de votre travail.")}
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-4">
        <Field
          label={t("Nom de l'assistant")}
          hint={tf("Propre à votre compte. Vide : {0}. La pastille, la fenêtre et le réveil vocal reprennent ce nom.", NOM_ASSISTANT_DEFAUT)}
        >
          <Input
            value={profile.nomAssistant ?? ""}
            maxLength={NOM_ASSISTANT_MAX}
            placeholder={NOM_ASSISTANT_DEFAUT}
            dir="auto"
            onChange={(e) => update({ nomAssistant: e.target.value.slice(0, NOM_ASSISTANT_MAX) })}
            onBlur={(e) => update({ nomAssistant: e.target.value.trim() })}
          />
        </Field>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-foreground">{t("Se souvenir de mes Chats passés")}</p>
            <p className="text-xs text-muted-foreground">
              {t("Il retrouve ce qui a été dit dans vos Chats des trois derniers mois quand votre question s'y rapporte. Avec un modèle de la machine seulement : pour un modèle en ligne, le réglage est dans Personnalisation de l'IA.")}
            </p>
          </div>
          <Switch checked={profile.assistantMemoire !== false} label={t("Se souvenir de mes Chats passés")} onChange={(v) => update({ assistantMemoire: v })} />
        </div>
        {pont && etat && (
          <>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-foreground">{t("Afficher la pastille au lancement")}</p>
                <p className="text-xs text-muted-foreground">{t("Réglage de cet ordinateur. La pastille se déplace par sa poignée et reste où vous l'avez posée.")}</p>
              </div>
              <Switch checked={etat.pastilleAuLancement} label={t("Afficher la pastille au lancement")} onChange={(v) => regler({ pastilleAuLancement: v })} />
            </div>
            <div className="flex items-start justify-between gap-4">
              <p className="text-sm font-medium text-foreground">{t("Afficher la pastille maintenant")}</p>
              <Switch checked={etat.pastilleVisible} label={t("Afficher la pastille maintenant")} onChange={(v) => regler({ pastilleVisible: v })} />
            </div>
          </>
        )}
        <Button variant="secondary" onClick={ouvrirAssistant}>
          {pont ? tf("Ouvrir {0}", nom) : tf("Ouvrir {0} dans un onglet", nom)}
        </Button>
      </div>
    </Card>
  );
}
