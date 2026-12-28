import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { useApparence } from "@/hooks/useApparence";
import { pontDicter, type MotifEcriture } from "@/lib/dicter";
import { DICTEE_MAX_SECONDES, Enregistreur, etat as etatDictee, messageErreurMicro, transcrire } from "@/lib/dictee";
import { isConfigured } from "@/lib/instance";
import { isSignedIn } from "@/lib/store/identity";
import { branding } from "@/config/branding";
import { langue, t, tf } from "@/lib/i18n";

/**
 * La pastille de dictée (28/12/2026, electron/dicter.cjs) : elle écoute dès
 * qu'elle s'ouvre, un second appui (ou « Terminer ») arrête, et le texte
 * s'écrit dans la fenêtre d'origine. Elle ne prend jamais le clavier : tout
 * s'y fait au raccourci ou à la souris.
 */
type Phase = { nom: "ouverture" | "ecoute" | "transcription" } | { nom: "texte"; texte: string; avis: string } | { nom: "erreur"; message: string; ouvrir: boolean };

/** Une dictée plus courte est un appui de trop : rien n'est envoyé. */
const MINIMUM_MS = 400;

function avisPour(motif: MotifEcriture | undefined): string {
  switch (motif) {
    case "accessibilite":
      return tf("Pour que le texte s'écrive tout seul, autorisez {0} dans Réglages Système, Confidentialité et sécurité, Accessibilité. En attendant, copiez-le.", branding.name);
    case "wayland":
      return t("Sur ce bureau, une application ne peut pas écrire dans une autre : copiez le texte, puis collez-le.");
    case "terminal":
      return t("Rien n'est écrit dans un terminal : une commande pourrait s'exécuter. Relisez le texte, puis copiez-le.");
    case "confidentiel":
    case "irremplacable":
      return t("Votre presse-papiers contient un élément qui serait perdu : le texte n'a pas été écrit. Copiez-le si vous voulez le remplacer.");
    case "nonRemis":
      return t("Ce que vous aviez copié avant n'a pas pu être remis dans le presse-papiers.");
    default:
      return t("La fenêtre d'origine n'a pas pu être retrouvée. Copiez le texte, puis collez-le.");
  }
}

export function AppDicter() {
  useApparence();
  const pont = pontDicter();
  const [phase, setPhase] = useState<Phase>({ nom: "ouverture" });
  const [secondes, setSecondes] = useState(0);
  const [copie, setCopie] = useState(false);
  const enregistreur = useRef<Enregistreur | null>(null);
  const debut = useRef(0);
  const barres = useRef<HTMLDivElement>(null);
  const arret = useRef<AbortController | null>(null);

  const finir = useCallback(
    (p: Phase) => {
      setPhase(p);
      pont?.fini(p.nom === "texte");
    },
    [pont],
  );

  const terminer = useCallback(async () => {
    const e = enregistreur.current;
    // Retiré d'abord : un double appui ne transcrit pas deux fois.
    enregistreur.current = null;
    if (!e) return;
    if (performance.now() - debut.current < MINIMUM_MS) {
      e.abandonner();
      pont?.fermer();
      return;
    }
    setPhase({ nom: "transcription" });
    const controle = arret.current;
    try {
      const { texte } = await transcrire(await e.arreter(), langue(), controle?.signal);
      if (controle?.signal.aborted) return;
      if (!texte.trim()) return finir({ nom: "erreur", message: t("Aucune parole entendue."), ouvrir: false });
      const r = await pont?.ecrire(texte);
      if (controle?.signal.aborted || (r?.ok && !r.motif)) return;
      finir({ nom: "texte", texte, avis: avisPour(r?.motif) });
    } catch (err) {
      if (!controle?.signal.aborted) finir({ nom: "erreur", message: err instanceof Error ? err.message : String(err), ouvrir: false });
    }
  }, [finir, pont]);

  useEffect(() => {
    document.title = branding.name;
    const controle = new AbortController();
    arret.current = controle;
    if (!isConfigured() || !isSignedIn()) {
      finir({ nom: "erreur", message: tf("Connectez-vous dans la fenêtre principale de {0}, puis retapez le raccourci.", branding.name), ouvrir: true });
      return;
    }
    const e = new Enregistreur();
    let contexte: AudioContext | null = null;
    let image = 0;
    const observer = (flux: MediaStream) => {
      contexte = new AudioContext();
      const analyse = contexte.createAnalyser();
      analyse.fftSize = 512;
      contexte.createMediaStreamSource(flux).connect(analyse);
      const bloc = new Uint8Array(analyse.fftSize);
      // Hors de React : le niveau change soixante fois par seconde.
      const dessiner = () => {
        analyse.getByteTimeDomainData(bloc);
        const niveau = Math.min(1, bloc.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0) / 64);
        barres.current?.style.setProperty("--niveau", niveau.toFixed(2));
        image = requestAnimationFrame(dessiner);
      };
      dessiner();
    };
    void e.demarrer(observer).then(
      () => {
        if (controle.signal.aborted) return;
        enregistreur.current = e;
        debut.current = performance.now();
        setPhase({ nom: "ecoute" });
      },
      (err) => {
        if (!controle.signal.aborted) finir({ nom: "erreur", message: messageErreurMicro(err), ouvrir: false });
      },
    );
    // Vérifié pendant que le micro s'ouvre : mieux vaut le dire avant cinq minutes de parole.
    void etatDictee().then((d) => {
      if (controle.signal.aborted || !d || d.installee) return;
      e.abandonner();
      enregistreur.current = null;
      controle.abort();
      finir({ nom: "erreur", message: t("La dictée n'est pas encore installée. Installez-la depuis le bouton micro du Chat."), ouvrir: true });
    });
    return () => {
      controle.abort();
      cancelAnimationFrame(image);
      e.abandonner();
      enregistreur.current = null;
      void contexte?.close().catch(() => undefined);
    };
  }, [finir]);

  useEffect(() => pont?.surAppui(() => void terminer()), [pont, terminer]);

  const enEcoute = phase.nom === "ecoute";
  useEffect(() => {
    if (!enEcoute) return;
    const horloge = setInterval(() => {
      const s = Math.floor((performance.now() - debut.current) / 1000);
      setSecondes(s);
      if (s >= DICTEE_MAX_SECONDES) void terminer();
    }, 250);
    return () => clearInterval(horloge);
  }, [enEcoute, terminer]);

  const annuler = <IconButton icon={X} label={phase.nom === "texte" || phase.nom === "erreur" ? t("Fermer") : t("Annuler")} size={32} iconSize={16} onClick={() => pont?.fermer()} />;

  if (phase.nom === "texte" || phase.nom === "erreur") {
    return (
      <div className="flex h-screen flex-col gap-3 border border-border bg-background p-4">
        <div className="flex items-start gap-3">
          <p role="alert" className="min-w-0 flex-1 text-sm text-muted-foreground">{phase.nom === "texte" ? phase.avis : phase.message}</p>
          {annuler}
        </div>
        {phase.nom === "texte" && (
          <p dir="auto" className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap text-sm text-foreground">{phase.texte}</p>
        )}
        {phase.nom === "texte" && (
          <Button size="sm" className="self-start" onClick={() => void pont?.copier(phase.texte).then((r) => setCopie(r.ok), () => undefined)}>
            {copie ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            {copie ? t("Copié") : t("Copier")}
          </Button>
        )}
        {phase.nom === "erreur" && phase.ouvrir && (
          <Button size="sm" className="self-start" onClick={() => pont?.ouvrirApplication()}>{tf("Ouvrir {0}", branding.name)}</Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-screen items-center gap-3 border border-border bg-background px-4">
      {phase.nom === "transcription" ? (
        <Loader2 size={18} className="shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
      ) : (
        <div ref={barres} className="dicter-niveau" aria-hidden="true"><i /><i /><i /><i /></div>
      )}
      <p role="status" className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
        {phase.nom === "ouverture" ? t("Ouverture du micro...") : phase.nom === "transcription" ? t("Transcription...") : t("Je vous écoute")}
      </p>
      {enEcoute && (
        <span dir="ltr" className="text-sm tabular-nums text-muted-foreground">{`${Math.floor(secondes / 60)}:${String(secondes % 60).padStart(2, "0")}`}</span>
      )}
      {enEcoute && <Button size="sm" onClick={() => void terminer()}>{t("Terminer")}</Button>}
      {annuler}
    </div>
  );
}
