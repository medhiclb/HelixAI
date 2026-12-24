import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2, Download, FileText, FolderInput, Languages, Loader2, RotateCcw, Square, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Textarea } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { Select } from "@/components/ui/Select";
import { features } from "@/config/branding";
import { useModels } from "@/hooks/useModels";
import { importerDocument } from "@/lib/bibliotheque";
import { cn } from "@/lib/cn";
import { formaterDate } from "@/lib/formats";
import { langue as langueEcran, t, taille, tf } from "@/lib/i18n";
import { telecharger } from "@/lib/pdf";
import {
  agirSurTraduction, documentTraduit, EXTENSIONS_TRADUCTIBLES, listerTraductions, nomDeLangue, traduireDepuisFichiers, traduireFichier,
  type ListeTraductions, type Traduction,
} from "@/lib/traductions";

/**
 * Traduire un document (24/12/2026, gateway/src/traductions.ts) : déposer un
 * Word ou un PowerPoint, choisir la langue, récupérer le même document traduit.
 * On y vient aussi depuis Fichiers, le document déjà choisi. Ce qui n'a pas pu
 * être traduit est dit sous le document, avec son nombre.
 */

type Choix = { genre: "fichier"; fichier: File } | { genre: "fichiers"; id: string; nom: string };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const MEMOIRE = "helix:traduction:langue";

function langueParDefaut(): string {
  try {
    const gardee = localStorage.getItem(MEMOIRE);
    if (gardee) return gardee;
  } catch {
    /* stockage indisponible : le défaut suffit */
  }
  return langueEcran() === "fr" ? "en" : langueEcran();
}

export function TraductionPage() {
  const { state } = useLocation() as { state: { document?: { id: string; nom: string } } | null };
  const navigate = useNavigate();
  const [choix, setChoix] = useState<Choix | null>(null);
  const [liste, setListe] = useState<ListeTraductions | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  // Le document choisi dans Fichiers est repris une fois : revenir sur la page ne le repropose pas.
  useEffect(() => {
    if (!state?.document) return;
    setChoix({ genre: "fichiers", ...state.document });
    navigate(".", { replace: true, state: null });
  }, [state, navigate]);

  const charger = useCallback(async () => {
    try {
      setListe(await listerTraductions());
      setErreur(null);
    } catch (err) {
      // La liste d'avant reste : on n'affiche pas « rien » à la place de ce qu'on n'a pas pu lire.
      setErreur(message(err));
    }
  }, []);
  useEffect(() => void charger(), [charger]);
  const enCours = liste?.traductions.some((x) => x.statut === "encours") === true;
  useEffect(() => {
    if (!enCours) return;
    const minuterie = setInterval(() => void charger(), 2000);
    return () => clearInterval(minuterie);
  }, [enCours, charger]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-8 p-5 pb-12 sm:p-8 lg:p-10">
        <header className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Languages size={18} aria-hidden="true" />
            <Link to="/services" className="hover:text-foreground hover:underline">{t("Services")}</Link>
            <span aria-hidden="true">/</span>
            <span>{t("Traduire un document")}</span>
          </div>
          <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">{t("Le même document, dans une autre langue.")}</h1>
          <p className="text-muted-foreground">{t("Styles, images, tableaux, notes et liens restent en place. Seul le texte change.")}</p>
        </header>

        <Demande choix={choix} setChoix={setChoix} liste={liste} surLancement={charger} />

        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        {liste && liste.traductions.length > 0 && (
          <section className="space-y-3" aria-labelledby="traductions-liste">
            <h2 id="traductions-liste" className="text-xl font-semibold">{t("Vos traductions")}</h2>
            <ul className="space-y-3">
              {liste.traductions.map((x) => <Ligne key={x.id} x={x} surChangement={charger} />)}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function Demande({ choix, setChoix, liste, surLancement }: { choix: Choix | null; setChoix: (c: Choix | null) => void; liste: ListeTraductions | null; surLancement: () => Promise<void> }) {
  const { models } = useModels();
  const [langue, setLangue] = useState(langueParDefaut);
  const [modele, setModele] = useState("");
  const [glossaire, setGlossaire] = useState("");
  const [survol, setSurvol] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);

  const prendre = (f: File | undefined) => {
    if (!f) return;
    if (!EXTENSIONS_TRADUCTIBLES.test(f.name)) return setErreur(t("Choisissez un document Word (.docx) ou une présentation PowerPoint (.pptx)."));
    if (liste && f.size > liste.bornes.octets) return setErreur(tf("Ce fichier est trop volumineux ({0} au plus).", taille(liste.bornes.octets)));
    setErreur(null);
    setChoix({ genre: "fichier", fichier: f });
  };
  const deposer = (e: DragEvent) => {
    e.preventDefault();
    setSurvol(false);
    prendre(e.dataTransfer.files[0]);
  };
  const lancer = async () => {
    if (!choix) return;
    setOccupe(true);
    setErreur(null);
    try {
      const options = { langue, glossaire, ...(modele ? { modele } : {}) };
      if (choix.genre === "fichier") await traduireFichier(choix.fichier, options);
      else await traduireDepuisFichiers(choix.id, options);
      try {
        localStorage.setItem(MEMOIRE, langue);
      } catch {
        /* rien à retenir */
      }
      setChoix(null);
      await surLancement();
    } catch (err) {
      setErreur(message(err));
    } finally {
      setOccupe(false);
    }
  };

  const nom = choix?.genre === "fichier" ? choix.fichier.name : choix?.nom;
  return (
    <section
      className={cn("space-y-5 rounded-2xl border bg-card p-5", survol ? "border-ring" : "border-border")}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setSurvol(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSurvol(false);
      }}
      onDrop={deposer}
    >
      <input
        ref={champ}
        type="file"
        accept=".docx,.pptx"
        className="hidden"
        aria-label={t("Document à traduire")}
        onChange={(e) => {
          prendre(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {nom ? (
        <div className="flex items-center gap-3 rounded-xl border border-border px-4 py-3">
          <FileText size={20} strokeWidth={1.75} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-sm font-medium [overflow-wrap:anywhere]">{nom}</span>
          <button type="button" aria-label={t("Retirer ce document")} onClick={() => setChoix(null)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => champ.current?.click()}
          className={cn("flex w-full flex-col items-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-9 text-center transition-colors", survol ? "border-ring bg-muted" : "border-border hover:bg-muted/60")}
        >
          <Upload size={22} strokeWidth={1.75} className="text-muted-foreground" aria-hidden="true" />
          <span className="text-sm font-medium text-foreground">{t("Déposez un document, ou cliquez pour le choisir")}</span>
          <span className="text-xs text-muted-foreground">{t("Word (.docx) ou PowerPoint (.pptx)")}</span>
        </button>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Traduire en")}>
          <Select
            value={langue}
            onChange={setLangue}
            options={(liste?.langues ?? [langue]).map((l) => ({ value: l, label: nomDeLangue(l) })).sort((a, b) => a.label.localeCompare(b.label))}
          />
        </Field>
        <Field label={t("Modèle")} hint={modele ? t("Le texte du document est envoyé au modèle choisi.") : t("Le document reste sur cette instance.")}>
          <Select
            value={modele}
            onChange={setModele}
            options={[
              { value: "", label: t("Un modèle de cette machine (conseillé)") },
              ...models.map((m) => ({ value: m.uid, label: m.id, detail: m.origine === "local" || !m.origine ? t("sur cette machine") : t("hors de cette machine") })),
            ]}
          />
        </Field>
      </div>

      <details className="group">
        <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">{t("Glossaire (facultatif)")}</summary>
        <div className="mt-3">
          <Field label={t("Un terme par ligne")} hint={t("Seul, le terme n'est pas traduit. Avec un signe égal, il est toujours traduit ainsi.")}>
            <Textarea rows={4} value={glossaire} maxLength={20_000} onChange={(e) => setGlossaire(e.target.value)} placeholder={t("Projet Alpha\ndevis = quote")} />
          </Field>
        </div>
      </details>

      {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
      <div className="flex justify-end">
        <Button icon={Languages} disabled={!choix || occupe} onClick={() => void lancer()}>{occupe ? t("Un instant…") : t("Traduire")}</Button>
      </div>
    </section>
  );
}

/** Ce qui mérite d'être relu, en clair ; rien si tout est passé. */
function remarques(x: Traduction): string[] {
  const b = x.bilan;
  if (!b) return [];
  return [
    b.nonTraduits > 0 && tf("{0} paragraphe(s) sur {1} n'ont pas pu être traduits : ils sont restés dans la langue d'origine.", b.nonTraduits, x.paragraphes),
    b.simplifies > 0 && tf("{0} paragraphe(s) traduits ont perdu une mise en forme au milieu d'une phrase (gras, italique ou lien).", b.simplifies),
    b.inchanges > 0 && tf("{0} paragraphe(s) laissés tels quels par le modèle : déjà dans cette langue, ou des noms propres.", b.inchanges),
    b.glossaire > 0 && tf("Le glossaire n'a pas été suivi mot pour mot dans {0} paragraphe(s).", b.glossaire),
    b.table && t("La table des matières se met à jour dans Word : clic droit dessus, puis « Mettre à jour les champs »."),
  ].filter((r): r is string => Boolean(r));
}

function Ligne({ x, surChangement }: { x: Traduction; surChangement: () => Promise<void> }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [rangee, setRangee] = useState(false);
  const faire = async (travail: () => Promise<unknown>) => {
    setOccupe(true);
    setErreur(null);
    try {
      await travail();
    } catch (err) {
      setErreur(message(err));
    } finally {
      setOccupe(false);
    }
  };
  const agir = (action: "arreter" | "reprendre" | "supprimer") => faire(async () => {
    await agirSurTraduction(x.id, action);
    await surChangement();
  });
  const notes = remarques(x);
  const part = x.part ?? 0;
  return (
    <li className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        {x.statut === "terminee" ? (
          <CheckCircle2 size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
        ) : x.statut === "encours" ? (
          <Loader2 size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : (
          <FileText size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold [overflow-wrap:anywhere]">{x.nom}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {nomDeLangue(x.langue)}
            {x.modele ? ` · ${x.modele}` : ""}
            {x.local === false ? ` · ${t("hors de cette machine")}` : ""}
          </p>
        </div>
      </div>

      {x.statut === "encours" && (
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={part} aria-label={tf("Traduction de {0}", x.nom)}>
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${part}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">{tf("{0} %. Vous pouvez quitter cette page, la traduction continue.", part)}</p>
        </div>
      )}
      {x.statut === "arretee" && <p className="mt-3 text-sm text-muted-foreground">{t("Arrêtée. Ce qui est déjà traduit est gardé.")}</p>}
      {x.message && <InfoBox tone="warning" className="mt-3">{x.message}</InfoBox>}
      {notes.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 ps-5 text-sm text-muted-foreground">
          {notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
      {erreur && <InfoBox tone="warning" className="mt-3">{erreur}</InfoBox>}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {x.expireLe && <span className="me-auto text-xs text-muted-foreground">{tf("Gardée jusqu'au {0}", formaterDate(x.expireLe))}</span>}
        {x.statut === "encours" ? (
          <Button variant="secondary" size="sm" icon={Square} disabled={occupe} onClick={() => void agir("arreter")}>{t("Arrêter")}</Button>
        ) : (
          <Button variant="ghost" size="sm" icon={Trash2} disabled={occupe} onClick={() => void agir("supprimer")}>{t("Supprimer")}</Button>
        )}
        {(x.statut === "arretee" || x.statut === "echec" || x.statut === "interrompue") && (
          <Button size="sm" icon={RotateCcw} disabled={occupe} onClick={() => void agir("reprendre")}>{t("Reprendre")}</Button>
        )}
        {x.statut === "terminee" && (
          <>
            {features.bibliotheque && (
              <Button
                variant="secondary"
                size="sm"
                icon={FolderInput}
                disabled={occupe || rangee}
                onClick={() => void faire(async () => {
                  await importerDocument(await documentTraduit(x), { parentId: null, visibilite: "prive", groupes: [] });
                  setRangee(true);
                })}
              >
                {rangee ? t("Rangé dans Fichiers") : t("Ranger dans Fichiers")}
              </Button>
            )}
            <Button size="sm" icon={Download} disabled={occupe} onClick={() => void faire(async () => { const f = await documentTraduit(x); telecharger(f, f.name); })}>{t("Télécharger")}</Button>
          </>
        )}
      </div>
    </li>
  );
}

export default TraductionPage;
