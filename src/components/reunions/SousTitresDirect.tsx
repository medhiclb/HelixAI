import { useEffect, useRef, useState } from "react";
import { Captions, Check, Copy, Download, Maximize2, Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { InfoBox } from "@/components/ui/InfoBox";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Select } from "@/components/ui/Select";
import { enregistrerFichier } from "@/lib/banc";
import { captureDisponible, messageErreurMicro } from "@/lib/dictee";
import { langue, t, tf } from "@/lib/i18n";
import { copierTexte } from "@/lib/pressePapiers";
import { LANGUES, nomLangue } from "@/lib/reunions";
import { enTexte, SousTitres, type Ligne } from "@/lib/sousTitres";
import { choixSonOrdinateur, retenirSonOrdinateur, useSonOrdinateur } from "@/lib/sonOrdinateur";
import { CaseSonOrdinateur, OrdinateurMuet } from "@/components/reunions/CaseSonOrdinateur";
import { cn } from "@/lib/cn";

/**
 * Sous-titres en direct (28/12/2026, src/lib/sousTitres.ts) : ce que le micro
 * entend, écrit en grand, et traduit si on le demande. Pour suivre une réunion
 * dans une autre langue, ou pour qui entend mal.
 */
type Taille = "normal" | "grand" | "geant";
const TAILLES: Record<Taille, string> = { normal: "text-xl", grand: "text-3xl", geant: "text-5xl" };
/** Au-delà, l'écran ralentit ; le texte entier reste dans la copie et le fichier. */
const MONTREES = 60;

export function SousTitresDirect({ installee }: { installee: boolean }) {
  const [parlee, setParlee] = useState<string>("auto");
  const [vers, setVers] = useState("");
  const [taille, setTaille] = useState<Taille>("grand");
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [etat, setEtat] = useState<"arret" | "ouverture" | "ecoute">("arret");
  const [retard, setRetard] = useState(0);
  const [erreur, setErreur] = useState<string | null>(null);
  const [copie, setCopie] = useState(false);
  const ordinateurPossible = useSonOrdinateur();
  const [ordinateur, setOrdinateur] = useState(choixSonOrdinateur);
  const [muet, setMuet] = useState(false);
  const moteur = useRef<SousTitres | null>(null);
  const cadre = useRef<HTMLDivElement>(null);
  const bas = useRef<HTMLDivElement>(null);
  // Lus à chaque phrase : changer de langue n'oblige pas à recommencer.
  const reglages = useRef({ parlee, vers });
  reglages.current = { parlee, vers };

  useEffect(() => () => moteur.current?.arreter(), []);
  useEffect(() => {
    bas.current?.scrollIntoView({ block: "end" });
  }, [lignes, taille]);
  // L'écran ne se met pas en veille pendant qu'on lit.
  useEffect(() => {
    if (etat !== "ecoute" || !("wakeLock" in navigator)) return;
    let verrou: WakeLockSentinel | null = null;
    let fini = false;
    void navigator.wakeLock.request("screen").then((v) => (fini ? void v.release() : (verrou = v))).catch(() => undefined);
    return () => {
      fini = true;
      void verrou?.release().catch(() => undefined);
    };
  }, [etat]);

  // Dix secondes sans rien de l'ordinateur : on le dit, macOS ne signale pas un refus.
  useEffect(() => {
    if (etat !== "ecoute") return setMuet(false);
    const debut = Date.now();
    const minuterie = setInterval(() => setMuet(Boolean(moteur.current?.muet) && Date.now() - debut > 10_000), 1000);
    return () => clearInterval(minuterie);
  }, [etat]);

  const arreter = () => {
    moteur.current?.arreter();
    moteur.current = null;
    setEtat("arret");
    setRetard(0);
  };
  const demarrer = async () => {
    setErreur(null);
    setLignes([]);
    setEtat("ouverture");
    const s = new SousTitres({
      ordinateur: ordinateurPossible && ordinateur,
      langue: () => (reglages.current.parlee === "auto" ? "" : reglages.current.parlee),
      vers: () => reglages.current.vers,
      ligne: (l) => setLignes((avant) => (avant.some((x) => x.id === l.id) ? avant.map((x) => (x.id === l.id ? l : x)) : [...avant, l])),
      retard: setRetard,
      erreur: setErreur,
    });
    moteur.current = s;
    try {
      await s.demarrer();
      if (moteur.current === s) setEtat("ecoute");
    } catch (err) {
      s.arreter();
      if (moteur.current !== s) return;
      moteur.current = null;
      setErreur(messageErreurMicro(err));
      setEtat("arret");
    }
  };

  const langues = LANGUES.filter((l) => l !== "auto").map((l) => ({ value: l, label: nomLangue(l) }));
  const actif = etat !== "arret";
  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-52 text-sm text-foreground">
          <span className="mb-1 block text-xs text-muted-foreground">{t("Langue parlée")}</span>
          <Select value={parlee} onChange={setParlee} options={[{ value: "auto", label: nomLangue("auto") }, ...langues]} />
        </label>
        <label className="w-52 text-sm text-foreground">
          <span className="mb-1 block text-xs text-muted-foreground">{t("Traduire en")}</span>
          <Select value={vers} onChange={setVers} options={[{ value: "", label: t("Pas de traduction") }, ...langues]} />
        </label>
        {actif ? (
          <Button icon={Square} variant="secondary" onClick={arreter}>{t("Arrêter")}</Button>
        ) : (
          <Button icon={Mic} disabled={!installee || !captureDisponible()} onClick={() => void demarrer()}>{t("Commencer")}</Button>
        )}
      </div>
      {ordinateurPossible && (
        <div className="mt-3">
          <CaseSonOrdinateur
            actif={ordinateur}
            disabled={actif}
            onChange={(v) => {
              setOrdinateur(v);
              retenirSonOrdinateur(v);
            }}
          />
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {ordinateurPossible
          ? t("Le micro de ce poste écoute. Le son n'est pas gardé, et le texte disparaît quand vous quittez cette page.")
          : t("Le micro de ce poste écoute. Pour une réunion en ligne, laissez le son sortir des haut-parleurs. Le son n'est pas gardé, et le texte disparaît quand vous quittez cette page.")}
      </p>
      {muet && <OrdinateurMuet />}
      {!installee && <InfoBox tone="muted" className="mt-3">{t("Installez d'abord la transcription : cliquez sur le micro dans le Chat.")}</InfoBox>}
      {erreur && <InfoBox tone="warning" className="mt-3">{erreur}</InfoBox>}

      <div ref={cadre} className="mt-4 flex h-[55vh] min-h-64 flex-col rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
          <span className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted-foreground" role="status">
            <Captions size={15} strokeWidth={1.75} className={cn("shrink-0", etat === "ecoute" && "text-success")} />
            {etat === "arret" ? t("Arrêté") : etat === "ouverture" ? t("Ouverture du micro...") : retard > 3 ? tf("À l'écoute, {0} s de retard", retard) : t("À l'écoute")}
          </span>
          <SegmentedTabs size="sm" value={taille} onChange={(v) => setTaille(v as Taille)} options={[{ id: "normal", label: t("Normal") }, { id: "grand", label: t("Grand") }, { id: "geant", label: t("Très grand") }]} />
          <IconButton icon={copie ? Check : Copy} label={t("Copier")} disabled={lignes.length === 0} onClick={() => void copierTexte(enTexte(lignes)).then(() => { setCopie(true); setTimeout(() => setCopie(false), 1500); })} />
          <IconButton icon={Download} label={t("Enregistrer le texte")} disabled={lignes.length === 0} onClick={() => enregistrerFichier(`sous-titres-${new Date().toISOString().slice(0, 10)}.txt`, enTexte(lignes), "text/plain")} />
          <IconButton icon={Maximize2} label={t("Plein écran")} onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : cadre.current?.requestFullscreen())} />
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5" lang={vers || langue()}>
          {lignes.length === 0 && <p className="text-sm text-muted-foreground">{actif ? t("Parlez : chaque phrase s'écrit ici après une courte pause.") : t("Les phrases s'écriront ici.")}</p>}
          {lignes.slice(-MONTREES).map((l) => (
            <div key={l.id}>
              <p dir="auto" className={cn("leading-snug [overflow-wrap:anywhere]", vers && !l.sansTraduction ? "text-base text-muted-foreground" : cn(TAILLES[taille], "text-foreground"))}>{l.texte}</p>
              {l.traduction && <p dir="auto" className={cn("mt-1 leading-snug text-foreground [overflow-wrap:anywhere]", TAILLES[taille])}>{l.traduction}</p>}
            </div>
          ))}
          <div ref={bas} />
        </div>
      </div>
    </div>
  );
}
