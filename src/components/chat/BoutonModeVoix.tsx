import { useEffect, useState } from "react";
import { AudioLines, Loader2, Mic, Square, Volume2, TriangleAlert } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { Popover } from "@/components/ui/Popover";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { cn } from "@/lib/cn";
import * as dictee from "@/lib/dictee";
import { installerVoix } from "@/lib/voixNeurale";
import { t } from "@/lib/i18n";
import type { ModeVoix, PhaseVoix } from "@/hooks/useModeVoix";

const minutes = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function statut(phase: PhaseVoix): string {
  switch (phase) {
    case "preparation":
      return t("Ouverture du micro...");
    case "ecoute":
      return t("Je vous écoute");
    case "transcription":
      return t("Transcription...");
    case "reflexion":
      return t("Réflexion...");
    case "lecture":
      return t("Lecture de la réponse");
    default:
      return t("Mode voix");
  }
}

/**
 * Bouton « Mode voix » de la zone de saisie du Chat (08/12/2026).
 *
 * Au repos, il ouvre un panneau qui dit ce qui va se passer et ce qui manque
 * (dictée, voix), avec de quoi l'installer : jamais d'échec silencieux. Actif,
 * il devient une pastille qui dit où en est le tour (écoute, transcription,
 * réflexion, lecture), et un bouton carré l'arrête, comme Échap.
 */
export function BoutonModeVoix({
  voix,
  coupeLecture,
  onCoupeLecture,
}: {
  voix: ModeVoix;
  coupeLecture: boolean;
  onCoupeLecture: (actif: boolean) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [installation, setInstallation] = useState(false);
  const [progres, setProgres] = useState<dictee.ProgresDictee | null>(null);
  const [message, setMessage] = useState("");
  const { phase, actif, besoin, erreur } = voix;

  // Ce qui empêche de commencer s'affiche de lui-même, à l'endroit où l'on a cliqué.
  useEffect(() => {
    if (besoin || erreur) setOuvert(true);
  }, [besoin, erreur]);

  const commencer = () => {
    setMessage("");
    voix.effacerErreur();
    setOuvert(false);
    void voix.demarrer();
  };

  const installerDictee = async () => {
    setInstallation(true);
    setMessage("");
    setProgres({ phase: "verification", message: t("Démarrage de l'installation..."), percent: 1 });
    try {
      const bilan = await dictee.installer(setProgres);
      if (bilan.ok) {
        voix.oublierBesoin();
        setMessage(t("La dictée est prête. Vous pouvez commencer."));
      } else setMessage(bilan.message);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t("L'installation a échoué."));
    } finally {
      setInstallation(false);
      setProgres(null);
    }
  };

  const preparerVoix = async () => {
    setInstallation(true);
    setMessage("");
    try {
      await installerVoix();
      voix.oublierBesoin();
      setMessage(t("La voix est prête. Vous pouvez commencer."));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setInstallation(false);
    }
  };

  const declencheur = () => {
    if (!actif) {
      return (
        <IconButton
          icon={AudioLines}
          label={t("Mode voix")}
          aria-expanded={ouvert}
          onClick={() => setOuvert((o) => !o)}
        />
      );
    }
    const Icone = phase === "ecoute" ? Mic : phase === "lecture" ? Volume2 : Loader2;
    return (
      <span className="inline-flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => setOuvert((o) => !o)}
          aria-expanded={ouvert}
          title={statut(phase)}
          className={cn(
            "inline-flex h-[34px] max-w-[11rem] items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors",
            phase === "ecoute" ? "bg-destructive/10 text-destructive hover:bg-destructive/15" : "bg-muted text-foreground hover:bg-muted/80",
          )}
        >
          {phase === "ecoute" ? (
            <span aria-hidden className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-destructive motion-reduce:animate-none" />
          ) : (
            <Icone size={15} strokeWidth={1.75} className={cn("shrink-0", Icone === Loader2 && "animate-spin motion-reduce:animate-none")} />
          )}
          <span role="status" aria-live="polite" className="truncate">
            {statut(phase)}
          </span>
          {phase === "ecoute" && <span className="tabular-nums">{minutes(voix.secondes)}</span>}
        </button>
        <IconButton icon={Square} iconSize={13} label={t("Arrêter le mode voix (Échap)")} onClick={voix.arreter} />
      </span>
    );
  };

  return (
    <Popover open={ouvert} onOpenChange={setOuvert} side="top" align="end" width={340} trigger={declencheur}>
      <div className="space-y-3 p-2 text-sm">
        <div>
          <p className="font-medium text-foreground">{t("Mode voix")}</p>
          <p className="mt-1 text-muted-foreground">
            {t("Parlez : votre question est transcrite par l'instance puis envoyée, la réponse est lue à voix haute, puis le micro se rouvre. Le micro s'arrête de vous écouter après un silence. Échap ou le bouton carré arrête le mode voix.")}
          </p>
        </div>

        {actif && voix.derniereQuestion && (
          <div className="rounded-lg border border-border p-2 text-xs">
            <p className="text-muted-foreground">{t("Dernière question transcrite")}</p>
            <p className="mt-1 whitespace-pre-wrap text-foreground" dir="auto">{voix.derniereQuestion}</p>
          </div>
        )}

        {erreur && (
          <InfoBox tone="warning" leading={<TriangleAlert size={14} strokeWidth={1.75} />} className="p-2.5 text-xs">
            <span role="alert">{erreur}</span>
          </InfoBox>
        )}

        {besoin?.genre === "dictee" && (
          <div className="space-y-2">
            <p className="text-foreground">{t("Le mode voix a besoin de la dictée locale pour transcrire ce que vous dites.")}</p>
            {besoin.diag.obstacles.map((o) => (
              <p key={o} className="text-xs text-muted-foreground">{o}</p>
            ))}
            {progres ? (
              <div className="space-y-1.5" role="status">
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${Math.max(2, Math.min(100, progres.percent))}%` }} />
                </div>
                <p className="text-xs text-foreground">{progres.message}</p>
              </div>
            ) : (
              <Button size="sm" block onClick={() => void installerDictee()} disabled={!besoin.diag.installable || installation || besoin.diag.installationEnCours}>
                {t("Installer la dictée (")}{besoin.diag.telechargementMo}{" "}{t("Mo)")}
              </Button>
            )}
            <p className="text-xs text-muted-foreground">{t("Le bouton micro, à côté, montre ce qui sera téléchargé et où.")}</p>
          </div>
        )}

        {besoin?.genre === "voix" && besoin.manque.genre === "neurale" && (
          <div className="space-y-2">
            <p className="text-foreground">{t("Une voix neuronale française peut être installée sur cette instance. Prévoyez 700 Mo d'espace libre.")}</p>
            <Button size="sm" block onClick={() => void preparerVoix()} disabled={installation || besoin.manque.etat.installationEnCours}>
              {installation ? t("Préparation de la voix...") : t("Préparer la voix neuronale")}
            </Button>
            <p className="text-xs text-muted-foreground">{t("Ajoutez une voix dans les réglages de langue de votre système, puis revenez ici.")}</p>
          </div>
        )}

        {besoin?.genre === "voix" && besoin.manque.genre === "systeme" && (
          <p className="text-foreground">
            {t("Aucune voix locale disponible pour cette langue.")}{" "}
            {t("Ajoutez une voix dans les réglages de langue de votre système, puis revenez ici.")}
          </p>
        )}

        {message && <p role="status" className="text-xs text-foreground">{message}</p>}

        <label className="flex items-start gap-2 text-xs text-foreground">
          <input type="checkbox" className="mt-0.5 accent-accent" checked={coupeLecture} onChange={(e) => onCoupeLecture(e.target.checked)} />
          {t("Couper la lecture quand je reprends la parole")}
        </label>

        {!actif ? (
          <Button size="sm" block icon={Mic} onClick={commencer} disabled={installation}>
            {t("Commencer à parler")}
          </Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            {phase === "ecoute" && (
              <Button size="sm" variant="secondary" onClick={voix.finirQuestion}>
                {t("J'ai fini de parler")}
              </Button>
            )}
            {(phase === "lecture" || phase === "reflexion") && (
              <Button size="sm" variant="secondary" icon={Mic} onClick={voix.parlerMaintenant}>
                {t("Parler maintenant")}
              </Button>
            )}
            <Button size="sm" variant="ghost" icon={Square} onClick={() => { voix.arreter(); setOuvert(false); }}>
              {t("Arrêter le mode voix (Échap)")}
            </Button>
          </div>
        )}
      </div>
    </Popover>
  );
}
