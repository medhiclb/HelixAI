import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Loader2, Wrench } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { Card } from "@/components/settings/SettingsShell";
import { features } from "@/config/branding";
import { cn } from "@/lib/cn";
import { locale, t, tf } from "@/lib/i18n";
import {
  lireDiagnosticCode,
  lireJournal,
  verifierMoteurCode,
  type DiagnosticCode,
  type LigneJournal,
  type NiveauJournal,
} from "@/lib/journaux";
import { copierTexte } from "@/lib/pressePapiers";

/**
 * Réglages, Journaux (23/12/2026).
 *
 * Des messages d'erreur renvoyaient ici alors que l'écran n'existait pas : une
 * personne dont le moteur de Code s'arrêtait au démarrage n'avait aucun moyen
 * de savoir pourquoi, ni de le réparer sans terminal.
 */
export function JournauxReglages() {
  return (
    <div className="space-y-5">
      {features.code && <MoteurDeCode />}
      <JournalInstance />
    </div>
  );
}

/* ------------------------------ Moteur de Code ------------------------------ */

function MoteurDeCode() {
  const [etat, setEtat] = useState<DiagnosticCode | null>(null);
  const [refus, setRefus] = useState<string | null>(null);

  const relire = useCallback(async () => {
    try {
      setEtat(await lireDiagnosticCode());
      setRefus(null);
    } catch (err) {
      setRefus(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => void relire(), [relire]);

  const enCours = etat?.verification.enCours === true;
  useEffect(() => {
    if (!enCours) return;
    const minuterie = setInterval(() => void relire(), 2000);
    return () => clearInterval(minuterie);
  }, [enCours, relire]);

  const verifier = async () => {
    try {
      await verifierMoteurCode();
      await relire();
    } catch (err) {
      setRefus(err instanceof Error ? err.message : String(err));
    }
  };

  // Un membre lit la raison une seule fois, sous le journal.
  if (!etat) return null;

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{t("Moteur de l'écran Code")}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{resumeMoteur(etat)}</p>
          {etat.chemin && <p dir="ltr" className="mt-1 break-all font-mono text-xs text-muted-foreground">{etat.chemin}</p>}
        </div>
        <Button variant="secondary" size="sm" icon={enCours ? undefined : Wrench} disabled={enCours} onClick={() => void verifier()}>
          {enCours && <Loader2 size={14} className="me-1.5 animate-spin" />}
          {enCours ? t("Vérification en cours") : t("Vérifier et réparer")}
        </Button>
      </div>
      {enCours && etat.installation.enCours && (
        <p className="text-xs text-muted-foreground">{tf("Réinstallation du moteur : {0} %", etat.installation.pourcent ?? 0)}</p>
      )}
      {!enCours && etat.verification.resultat === "demarre" && <InfoBox>{t("Le moteur démarre normalement.")}</InfoBox>}
      {!enCours && etat.verification.resultat === "reinstalle" && <InfoBox>{t("Le moteur a été réinstallé, et il démarre.")}</InfoBox>}
      {!enCours && etat.erreur && <InfoBox tone="warning">{etat.erreur}</InfoBox>}
      {etat.donneesSeparees && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t("Les données d'OpenCode déjà présentes sur cette machine l'empêchaient de démarrer. Il utilise donc un dossier à part ; les anciennes données n'ont pas été modifiées, mais les sessions de Code d'avant ne se rouvrent plus.")}
        </p>
      )}
      {refus && <InfoBox tone="warning">{refus}</InfoBox>}
    </Card>
  );
}

function resumeMoteur(etat: DiagnosticCode): string {
  if (!etat.chemin) return t("OpenCode n'est pas installé sur cette machine.");
  const version = etat.version ?? "?";
  const origine =
    etat.origine === "helix"
      ? tf("OpenCode {0}, installé par l'application", version)
      : etat.origine === "profil"
        ? tf("OpenCode {0}, choisi par le profil de déploiement", version)
        : tf("OpenCode {0}, déjà présent sur la machine", version);
  return `${origine} · ${etat.enMarche ? t("en marche") : t("à l'arrêt")}`;
}

/* ------------------------------ Journal ------------------------------ */

const NIVEAUX: { id: NiveauJournal | "tout"; nom: string }[] = [
  { id: "tout", nom: t("Tout") },
  { id: "avertissement", nom: t("Avertissements et erreurs") },
  { id: "erreur", nom: t("Erreurs") },
];

const RANG: Record<NiveauJournal, number> = { info: 0, avertissement: 1, erreur: 2 };
/** Autant que l'instance en garde : l'écran laissé ouvert ne grossit pas sans fin. */
const LIGNES_AFFICHEES = 2000;

function JournalInstance() {
  const [lignes, setLignes] = useState<LigneJournal[]>([]);
  const [refus, setRefus] = useState<string | null>(null);
  const [niveau, setNiveau] = useState<NiveauJournal | "tout">("tout");
  const [recherche, setRecherche] = useState("");
  const [copie, setCopie] = useState<"" | "fait" | "refus">("");
  const cadre = useRef<HTMLDivElement>(null);
  // On suit la fin du journal, sauf si la personne est remontée lire plus haut.
  const enBas = useRef(true);

  useEffect(() => {
    let vivant = true;
    let dernier = 0;
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    const suivre = async () => {
      try {
        let nouvelles = await lireJournal(dernier);
        // Aucune suite après un numéro connu : l'instance a peut-être redémarré, et recompté depuis 1.
        if (nouvelles.length === 0 && dernier > 0) {
          const toutes = await lireJournal(0);
          if ((toutes.at(-1)?.n ?? 0) < dernier) {
            if (vivant) setLignes([]);
            nouvelles = toutes;
          }
        }
        if (!vivant) return;
        if (nouvelles.length > 0) {
          dernier = nouvelles.at(-1)!.n;
          setLignes((l) => [...l, ...nouvelles].slice(-LIGNES_AFFICHEES));
        }
        setRefus(null);
      } catch (err) {
        if (vivant) setRefus(err instanceof Error ? err.message : String(err));
      }
      if (vivant) minuterie = setTimeout(() => void suivre(), 5000);
    };
    void suivre();
    return () => {
      vivant = false;
      clearTimeout(minuterie);
    };
  }, []);

  const visibles = useMemo(() => {
    const terme = recherche.trim().toLowerCase();
    const minimum = niveau === "tout" ? 0 : RANG[niveau];
    return lignes.filter((l) => RANG[l.niveau] >= minimum && (!terme || l.texte.toLowerCase().includes(terme)));
  }, [lignes, niveau, recherche]);

  useEffect(() => {
    if (enBas.current && cadre.current) cadre.current.scrollTop = cadre.current.scrollHeight;
  }, [visibles]);

  const copier = async () => {
    const texte = visibles.map((l) => `${l.quand} ${l.niveau.toUpperCase()} ${l.texte}`).join("\n");
    setCopie((await copierTexte(texte)) ? "fait" : "refus");
    setTimeout(() => setCopie(""), 2500);
  };

  if (refus && lignes.length === 0) return <InfoBox tone="muted">{refus}</InfoBox>;

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("Niveau")} className="flex flex-wrap gap-1">
          {NIVEAUX.map((n) => (
            <button
              key={n.id}
              type="button"
              aria-pressed={niveau === n.id}
              onClick={() => setNiveau(n.id)}
              className={cn(
                "rounded-lg px-2.5 py-1.5 text-xs transition-colors",
                niveau === n.id ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60",
              )}
            >
              {n.nom}
            </button>
          ))}
        </div>
        <Input
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder={t("Filtrer les lignes")}
          aria-label={t("Filtrer les lignes")}
          className="min-w-[160px] flex-1"
        />
        <Button variant="secondary" size="sm" icon={Copy} disabled={visibles.length === 0} onClick={() => void copier()}>
          {copie === "fait" ? t("Copié") : t("Copier")}
        </Button>
      </div>
      {copie === "refus" && <p role="status" className="text-xs text-muted-foreground">{t("Sélectionnez les lignes pour les copier manuellement.")}</p>}
      <div
        ref={cadre}
        dir="ltr"
        tabIndex={0}
        role="log"
        aria-live="off"
        aria-label={t("Journaux")}
        onScroll={(e) => {
          const c = e.currentTarget;
          enBas.current = c.scrollHeight - c.scrollTop - c.clientHeight < 24;
        }}
        className="h-[420px] overflow-auto rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed"
      >
        {visibles.length === 0 && <p className="text-muted-foreground">{t("Aucune ligne à afficher.")}</p>}
        {visibles.map((l) => (
          <p
            key={l.n}
            className={cn(
              "whitespace-pre-wrap break-words",
              l.niveau === "erreur" ? "text-destructive" : l.niveau === "avertissement" ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <span className="select-none opacity-70">{new Date(l.quand).toLocaleTimeString(locale())} </span>
            {l.texte}
          </p>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {t("Les clés, les jetons, les adresses mail et votre nom de compte sont masqués. Relisez tout de même avant de publier : des noms de fichiers ou de projets peuvent rester. Ces lignes sont oubliées quand l'instance redémarre.")}
      </p>
    </Card>
  );
}
