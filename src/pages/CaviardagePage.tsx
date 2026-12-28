import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, EyeOff, FileCheck2, FolderInput, Loader2, Plus, RotateCcw, ScanText, Sparkles, SquareDashed, Trash2, Upload, X, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { enQuad, Feuille } from "@/components/caviardage/Feuille";
import { features } from "@/config/branding";
import { libelleCategorie } from "@/lib/anonymisation";
import { importerDocument, recupererDocument } from "@/lib/bibliotheque";
import {
  BORNES, chercherPartout, lireLeScan, lirePage, nomPropose, nomsParModele, nouvelId, ouvrir, produire, reperer, verifierArret,
  type Categorie, type DocumentOuvert, type PageLue, type Zone,
} from "@/lib/caviardage/document";
import type { Quad } from "@/lib/caviardage/lecture";
import { cn } from "@/lib/cn";
import { telecharger } from "@/lib/fichierLocal";
import { t, taille, tf } from "@/lib/i18n";

/**
 * Caviarder un document (28/12/2026) : choisir un PDF, relire ce qui est
 * proposé, enregistrer un PDF neuf où ce qui est masqué n'existe plus. Tout se
 * passe sur le poste (src/lib/caviardage/document.ts) ; l'original n'est jamais
 * modifié, et rien n'est gardé si la personne n'enregistre pas.
 *
 * L'écran ne dit jamais que tout a été trouvé : il compte les pages que la
 * personne a regardées, et le rappelle avant de créer le fichier.
 */

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const arretVoulu = (err: unknown) => (err as { name?: string })?.name === "AbortError";
const libelle = (c: Categorie) => (c === "MOT" ? t("Ajouté par vous") : c === "RECTANGLE" ? t("Rectangle") : libelleCategorie(c));
const plier = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}@]/gu, "");

/** Deux zones au même endroit, à un cheveu près : un mot cherché que les règles avaient déjà proposé. */
const memePlace = (a: Zone, b: Zone) =>
  a.page === b.page && a.quads.length === b.quads.length && a.quads.every((q, i) => q.every((p, k) => Math.hypot(p[0] - b.quads[i]![k]![0], p[1] - b.quads[i]![k]![1]) < 1));

interface Travail {
  doc: DocumentOuvert;
  pages: PageLue[];
}
type Etape = { genre: "choix" } | { genre: "lecture"; texte: string } | { genre: "relecture" } | { genre: "creation"; page: number } | { genre: "fini"; pdf: Blob; masques: number };

export function CaviardagePage() {
  const { state } = useLocation() as { state: { document?: { id: string; nom: string } } | null };
  const navigate = useNavigate();
  const [etape, setEtape] = useState<Etape>({ genre: "choix" });
  const [erreur, setErreur] = useState<string | null>(null);
  const [travail, setTravail] = useState<Travail | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [vues, setVues] = useState<ReadonlySet<number>>(new Set());
  const arret = useRef<AbortController | null>(null);
  const ouvert = useRef<DocumentOuvert | null>(null);

  const fermer = useCallback(() => {
    arret.current?.abort();
    void ouvert.current?.source.fermer();
    ouvert.current = null;
  }, []);
  useEffect(() => fermer, [fermer]);

  const recommencer = () => {
    fermer();
    setTravail(null);
    setZones([]);
    setVues(new Set());
    setErreur(null);
    setEtape({ genre: "choix" });
  };

  const prendre = useCallback(async (obtenir: () => Promise<File>) => {
    fermer();
    const moi = new AbortController();
    arret.current = moi;
    setErreur(null);
    setEtape({ genre: "lecture", texte: t("Ouverture du document") });
    let doc: DocumentOuvert | null = null;
    try {
      const fichier = await obtenir();
      verifierArret(moi.signal);
      doc = await ouvrir(fichier);
      verifierArret(moi.signal);
      const pages: PageLue[] = [];
      let echecs = 0;
      for (let n = 1; n <= doc.nombre; n++) {
        setEtape({ genre: "lecture", texte: tf("Lecture de la page {0} sur {1}", n, doc.nombre) });
        let page = await lirePage(doc, n);
        // Deux scans refusés de suite : l'instance ne sait pas les lire, inutile d'attendre pour chaque page.
        if (page.scan && echecs < 2) {
          try {
            page = (await lireLeScan(doc, page, moi.signal)) ?? page;
            echecs = 0;
          } catch (err) {
            if (arretVoulu(err)) throw err;
            echecs++;
          }
        }
        verifierArret(moi.signal);
        pages.push(page);
      }
      setEtape({ genre: "lecture", texte: t("Recherche de ce qu'il faut masquer") });
      let trouvees: Zone[] = [];
      try {
        trouvees = await reperer(pages, [], moi.signal);
      } catch (err) {
        if (arretVoulu(err)) throw err;
        // Le document reste utilisable à la main, et l'écran dit que rien n'a été cherché.
        setErreur(tf("Rien n'a été proposé : la recherche a échoué. {0}", message(err)));
      }
      verifierArret(moi.signal);
      ouvert.current = doc;
      setTravail({ doc, pages });
      setZones(trouvees);
      setVues(new Set());
      setEtape({ genre: "relecture" });
    } catch (err) {
      void doc?.source.fermer();
      if (arretVoulu(err) || moi.signal.aborted) return;
      setErreur(message(err));
      setEtape({ genre: "choix" });
    }
  }, [fermer]);

  // Le document choisi dans Fichiers est repris une fois : revenir sur la page ne le repropose pas.
  useEffect(() => {
    if (!state?.document) return;
    const choisi = state.document;
    navigate(".", { replace: true, state: null });
    void prendre(() => recupererDocument(choisi));
  }, [state, navigate, prendre]);

  const creer = async () => {
    if (!travail) return;
    const moi = new AbortController();
    arret.current = moi;
    setErreur(null);
    setEtape({ genre: "creation", page: 1 });
    try {
      const actives = zones.filter((z) => z.actif);
      const caches = new Map<number, Quad[]>();
      for (const z of actives) caches.set(z.page, [...(caches.get(z.page) ?? []), ...z.quads]);
      const pdf = await produire(travail.doc, caches, (page) => setEtape({ genre: "creation", page }), moi.signal);
      setEtape({ genre: "fini", pdf, masques: actives.length });
    } catch (err) {
      if (!arretVoulu(err)) setErreur(message(err));
      setEtape({ genre: "relecture" });
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className={cn("mx-auto space-y-6 p-5 pb-12 sm:p-8", etape.genre === "relecture" ? "max-w-7xl" : "max-w-3xl lg:p-10")}>
        <header className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <EyeOff size={18} aria-hidden="true" />
            <Link to="/services" className="hover:text-foreground hover:underline">{t("Services")}</Link>
            <span aria-hidden="true">/</span>
            <span>{t("Caviarder un document")}</span>
          </div>
          {etape.genre !== "relecture" && (
            <>
              <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">{t("Masquez avant d'envoyer.")}</h1>
              <p className="text-muted-foreground">{t("Noms, coordonnées, numéros : vous choisissez ce qui disparaît, puis vous enregistrez un nouveau PDF. L'original n'est pas modifié.")}</p>
            </>
          )}
        </header>

        {erreur && <InfoBox tone="warning"><span role="alert">{erreur}</span></InfoBox>}
        {etape.genre === "choix" && <Choix onFichier={(f) => void prendre(async () => f)} onErreur={setErreur} />}
        {(etape.genre === "lecture" || etape.genre === "creation") && (
          <Attente
            texte={etape.genre === "lecture" ? etape.texte : tf("Création de la page {0} sur {1}", etape.page, travail?.doc.nombre ?? 1)}
            onArreter={() => (etape.genre === "lecture" ? recommencer() : arret.current?.abort())}
          />
        )}
        {etape.genre === "relecture" && travail && (
          <Relecture travail={travail} setTravail={setTravail} zones={zones} setZones={setZones} vues={vues} setVues={setVues} onCreer={() => void creer()} onQuitter={recommencer} />
        )}
        {etape.genre === "fini" && travail && (
          <Fini
            pdf={etape.pdf}
            masques={etape.masques}
            pages={travail.doc.nombre}
            nom={nomPropose(travail.doc.nom, zones.filter((z) => z.actif).map((z) => z.texte))}
            onRevenir={() => setEtape({ genre: "relecture" })}
            onAutre={recommencer}
          />
        )}
      </div>
    </div>
  );
}

function Attente({ texte, onArreter }: { texte: string; onArreter: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-5">
      <Loader2 size={18} strokeWidth={1.75} className="shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm" role="status" aria-live="polite">{texte}</p>
      <Button variant="secondary" size="sm" onClick={onArreter}>{t("Arrêter")}</Button>
    </div>
  );
}

function Choix({ onFichier, onErreur }: { onFichier: (f: File) => void; onErreur: (m: string | null) => void }) {
  const champ = useRef<HTMLInputElement>(null);
  const [survol, setSurvol] = useState(false);
  const prendre = (f: File | undefined) => {
    if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") return onErreur(t("Choisissez un fichier PDF."));
    onFichier(f);
  };
  return (
    <section className="space-y-4">
      <input
        ref={champ}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        aria-label={t("PDF à caviarder")}
        onChange={(e) => {
          prendre(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => champ.current?.click()}
        onDragOver={(e: DragEvent) => {
          if (![...e.dataTransfer.types].includes("Files")) return;
          e.preventDefault();
          setSurvol(true);
        }}
        onDragLeave={() => setSurvol(false)}
        onDrop={(e: DragEvent) => {
          e.preventDefault();
          setSurvol(false);
          prendre(e.dataTransfer.files[0]);
        }}
        className={cn("flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed px-4 py-12 text-center transition-colors", survol ? "border-ring bg-muted" : "border-border bg-card hover:bg-muted/60")}
      >
        <Upload size={22} strokeWidth={1.75} className="text-muted-foreground" aria-hidden="true" />
        <span className="text-sm font-medium text-foreground">{t("Déposez un PDF, ou cliquez pour le choisir")}</span>
        <span className="text-xs text-muted-foreground">{tf("{0} pages et {1} au plus", BORNES.pages, taille(BORNES.octets))}</span>
      </button>
      {features.bibliotheque && (
        <p className="text-sm text-muted-foreground">
          {t("Déjà dans Fichiers ? Ouvrez le menu du PDF, puis « Caviarder ».")} <Link to="/bibliotheque" className="font-medium text-foreground underline underline-offset-2">{t("Ouvrir Fichiers")}</Link>
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t("Rien ne part ailleurs que sur votre instance : elle lit le texte, et l'image des pages scannées, pour proposer quoi masquer, sans les garder.")}</p>
    </section>
  );
}

/* -------------------------------- la relecture -------------------------------- */

interface Groupe {
  cle: string;
  categorie: Categorie;
  texte: string;
  zones: Zone[];
}
const ORDRE: Categorie[] = ["RECTANGLE", "MOT", "PERSONNE", "ADRESSE", "EMAIL", "TEL", "DATE_NAISSANCE", "NIR", "IBAN", "CARTE", "DOSSIER", "SIRET", "SIREN"];

function grouper(zones: Zone[]): Groupe[] {
  const groupes = new Map<string, Groupe>();
  for (const z of zones) {
    const cle = z.categorie === "RECTANGLE" ? z.id : `${z.categorie}:${plier(z.texte)}`;
    const g = groupes.get(cle);
    if (g) g.zones.push(z);
    else groupes.set(cle, { cle, categorie: z.categorie, texte: z.texte, zones: [z] });
  }
  return [...groupes.values()].sort((a, b) => ORDRE.indexOf(a.categorie) - ORDRE.indexOf(b.categorie) || a.zones[0]!.page - b.zones[0]!.page);
}

function Relecture({ travail, setTravail, zones, setZones, vues, setVues, onCreer, onQuitter }: {
  travail: Travail;
  setTravail: (x: Travail) => void;
  zones: Zone[];
  setZones: (f: (z: Zone[]) => Zone[]) => void;
  vues: ReadonlySet<number>;
  setVues: (f: (v: ReadonlySet<number>) => ReadonlySet<number>) => void;
  onCreer: () => void;
  onQuitter: () => void;
}) {
  const { doc, pages } = travail;
  const [numero, setNumero] = useState(1);
  const [portee, setPortee] = useState("document");
  const [resultat, setResultat] = useState(false);
  const [agrandi, setAgrandi] = useState(1);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [mot, setMot] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [quitter, setQuitter] = useState(false);
  const arret = useRef(new AbortController());
  useEffect(() => {
    const moi = new AbortController();
    arret.current = moi;
    return () => moi.abort();
  }, []);

  const page = pages[numero - 1]!;
  const dePage = useMemo(() => zones.filter((z) => z.page === numero), [zones, numero]);
  const groupes = useMemo(() => grouper(portee === "page" ? dePage : zones), [portee, dePage, zones]);
  const actives = zones.filter((z) => z.actif).length;
  const reste = pages.filter((p) => !vues.has(p.numero)).map((p) => p.numero);

  /** Ajoute des zones ; celle qui est déjà là est seulement remise. Rend combien d'endroits sont concernés. */
  const ajouter = (neuves: Zone[]) =>
    setZones((avant) => {
      const sortie = [...avant];
      for (const z of neuves) {
        const i = sortie.findIndex((x) => memePlace(x, z));
        if (i < 0) sortie.push(z);
        else if (z.categorie === "MOT") sortie[i] = { ...sortie[i]!, actif: true };
      }
      return sortie;
    });
  const regler = (ids: ReadonlySet<string>, actif: boolean) => setZones((avant) => avant.map((z) => (ids.has(z.id) ? { ...z, actif } : z)));
  const retirer = (id: string) => setZones((avant) => avant.filter((z) => z.id !== id));

  const ajouterMot = (e: FormEvent) => {
    e.preventDefault();
    const cherche = mot.trim();
    if (!cherche) return;
    const trouvees = chercherPartout(pages, cherche);
    if (trouvees.length === 0) return setNote(tf("« {0} » ne figure pas dans le texte lu. S'il est dans une image, tracez un rectangle dessus.", cherche));
    ajouter(trouvees);
    setMot("");
    setNote(tf("« {0} » : masqué à {1} endroit(s).", cherche, trouvees.length));
  };
  const ajouterRectangle = (quad?: Quad) => {
    const [l, h] = [page.largeur, page.hauteur];
    const id = nouvelId();
    setZones((avant) => [...avant, { id, page: numero, quads: [quad ?? enQuad([l * 0.35, h * 0.45, l * 0.65, h * 0.5])], categorie: "RECTANGLE", texte: "", actif: true }]);
    if (!quad) {
      setResultat(false);
      setChoisi(id);
    }
  };
  const faire = async (texte: string, travailler: (signal: AbortSignal) => Promise<void>) => {
    setOccupe(texte);
    setNote(null);
    try {
      await travailler(arret.current.signal);
    } catch (err) {
      if (!arretVoulu(err)) setNote(message(err));
    } finally {
      setOccupe(null);
    }
  };
  const lireImages = () =>
    faire(t("Lecture de l'image"), async (signal) => {
      const lue = await lireLeScan(doc, page, signal);
      if (!lue) return setNote(t("Aucun texte de plus n'a été lu dans cette page. Tracez un rectangle sur ce qu'il faut masquer."));
      const suite = pages.map((p) => (p.numero === lue.numero ? lue : p));
      setTravail({ doc, pages: suite });
      const trouvees = (await reperer(suite, [], signal)).filter((z) => z.page === lue.numero);
      ajouter(trouvees);
      setNote(t("L'image a été lue. Relisez cette page : la lecture d'une image peut se tromper."));
    });
  const chercherNoms = () =>
    faire(t("Recherche des noms"), async (signal) => {
      const { etat, noms } = await nomsParModele(pages, (fait, total) => setOccupe(tf("Recherche des noms, partie {0} sur {1}", fait, total)), signal);
      if (etat === "absent") return setNote(t("Aucun modèle de cette machine n'est prêt. Utilisez-en un dans le Chat, puis réessayez."));
      const avant = zones.length;
      const trouvees = noms.length > 0 ? (await reperer(pages, noms, signal)).filter((z) => !zones.some((x) => memePlace(x, z))) : [];
      ajouter(trouvees);
      const bilan = trouvees.length > 0 ? tf("{0} passage(s) de plus proposés. Le modèle peut en oublier ou se tromper.", trouvees.length) : t("Le modèle n'a pas relevé d'autre nom. Il peut en oublier.");
      setNote(etat === "partiel" ? `${bilan} ${t("Une partie du document n'a pas pu être lue par le modèle.")}` : bilan);
      if (avant === 0 && trouvees.length > 0) setPortee("document");
    });
  const demander = () => (reste.length > 0 || actives === 0 ? setConfirmer(true) : onCreer());

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <IconButton icon={ArrowLeft} label={t("Choisir un autre document")} onClick={() => setQuitter(true)} />
        <h1 className="min-w-0 flex-1 text-xl font-semibold [overflow-wrap:anywhere]">{doc.nom}</h1>
        <span className="text-sm text-muted-foreground" aria-live="polite">{tf("{0} masqué(s) sur {1}", actives, zones.length)}</span>
        <Button icon={FileCheck2} onClick={demander} disabled={occupe !== null}>{t("Créer le PDF caviardé")}</Button>
      </div>
      <InfoBox>{t("Relisez chaque page : des éléments ont pu échapper à la recherche. Cliquez sur un cache pour le retirer ou le remettre, tracez un rectangle sur ce qui manque.")}</InfoBox>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="min-w-0 space-y-3" aria-label={t("Page")}>
          <div className="flex flex-wrap items-center gap-2">
            <IconButton icon={ChevronLeft} label={t("Page précédente")} disabled={numero === 1} onClick={() => setNumero(numero - 1)} />
            <span className="text-sm font-medium tabular-nums" aria-live="polite">{tf("Page {0} sur {1}", numero, doc.nombre)}</span>
            <IconButton icon={ChevronRight} label={t("Page suivante")} disabled={numero === doc.nombre} onClick={() => setNumero(numero + 1)} />
            <span className="text-xs text-muted-foreground">{reste.length === 0 ? t("Toutes les pages ont été affichées") : tf("{0} page(s) à regarder", reste.length)}</span>
            <span className="ms-auto flex items-center gap-1">
              <IconButton icon={ZoomOut} label={t("Réduire")} disabled={agrandi === 1} onClick={() => setAgrandi(agrandi - 0.5)} />
              <IconButton icon={ZoomIn} label={t("Agrandir")} disabled={agrandi === 2.5} onClick={() => setAgrandi(agrandi + 0.5)} />
              <SegmentedTabs size="sm" value={resultat ? "resultat" : "relire"} onChange={(v) => setResultat(v === "resultat")} options={[{ id: "relire", label: t("Relire") }, { id: "resultat", label: t("Résultat") }]} />
            </span>
          </div>
          {page.scan && !page.lue && <InfoBox tone="warning">{t("Cette page est une image, et son texte n'a pas pu être lu : rien n'y est proposé. Tracez vous-même les rectangles.")}</InfoBox>}
          {page.scan && page.lue && <InfoBox tone="warning">{t("Cette page est une image. Son texte a été lu automatiquement, parfois avec des erreurs : relisez-la de près.")}</InfoBox>}
          {!page.scan && page.images && !page.lue && (
            <InfoBox tone="muted">
              {t("Cette page contient une image. Ce qui y est écrit n'a pas été cherché.")}{" "}
              <button type="button" disabled={occupe !== null} onClick={() => void lireImages()} className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2 disabled:opacity-50">
                <ScanText size={14} aria-hidden="true" />
                {t("Lire l'image")}
              </button>
            </InfoBox>
          )}
          <Feuille
            doc={doc}
            page={page}
            zones={dePage}
            resultat={resultat}
            agrandi={agrandi}
            choisi={choisi}
            onVue={() => setVues((v) => (v.has(numero) ? v : new Set([...v, numero])))}
            onBasculer={(id) => setZones((avant) => avant.map((z) => (z.id === id ? { ...z, actif: !z.actif } : z)))}
            onTracer={ajouterRectangle}
            onModifier={(id, q) => setZones((avant) => avant.map((z) => (z.id === id ? { ...z, quads: [q] } : z)))}
            onRetirer={retirer}
          />
        </section>

        <aside className="space-y-4 lg:sticky lg:top-0" aria-label={t("Éléments à masquer")}>
          <form onSubmit={ajouterMot} className="flex gap-2">
            <Input value={mot} onChange={(e) => setMot(e.target.value)} maxLength={200} dir="auto" aria-label={t("Mot ou phrase à masquer partout")} placeholder={t("Mot à masquer partout")} />
            <Button type="submit" variant="secondary" className="shrink-0" icon={Plus} disabled={!mot.trim()}>{t("Masquer")}</Button>
          </form>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={SquareDashed} onClick={() => ajouterRectangle()}>{t("Ajouter un rectangle")}</Button>
            <Button variant="secondary" size="sm" icon={Sparkles} disabled={occupe !== null} onClick={() => void chercherNoms()}>{t("Chercher d'autres noms avec un modèle local")}</Button>
          </div>
          <div aria-live="polite">
            {occupe && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={15} className="animate-spin" aria-hidden="true" />{occupe}</p>}
            {!occupe && note && (
              <div className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{note}</span>
                <button type="button" aria-label={t("Fermer")} onClick={() => setNote(null)} className="rounded p-0.5 text-muted-foreground hover:text-foreground"><X size={14} /></button>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedTabs size="sm" value={portee} onChange={setPortee} options={[{ id: "document", label: t("Tout le document") }, { id: "page", label: t("Cette page") }]} />
            {groupes.length > 0 && (
              <button type="button" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => regler(new Set(groupes.flatMap((g) => g.zones.map((z) => z.id))), !groupes.every((g) => g.zones.every((z) => z.actif)))}>
                {groupes.every((g) => g.zones.every((z) => z.actif)) ? t("Tout décocher") : t("Tout cocher")}
              </button>
            )}
          </div>
          {groupes.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{t("Rien n'est proposé ici. Cela ne veut pas dire qu'il n'y a rien à masquer.")}</p>
          ) : (
            <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card">
              {groupes.map((g) => (
                <LigneGroupe key={g.cle} g={g} numero={numero} onRegler={regler} onAller={setNumero} onRetirer={retirer} />
              ))}
            </ul>
          )}
        </aside>
      </div>

      <Modal open={quitter} onClose={() => setQuitter(false)}>
        <h2 className="pe-8 text-lg font-semibold">{t("Choisir un autre document")}</h2>
        <p className="mt-3 text-sm text-muted-foreground">{t("Votre relecture n'est pas enregistrée : elle sera perdue.")}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onQuitter}>{t("Abandonner la relecture")}</Button>
          <Button onClick={() => setQuitter(false)}>{t("Continuer la relecture")}</Button>
        </div>
      </Modal>
      <Modal open={confirmer} onClose={() => setConfirmer(false)}>
        <h2 className="pe-8 text-lg font-semibold">{t("Avant de créer le PDF")}</h2>
        <div className="mt-3 space-y-2 text-sm text-muted-foreground">
          {actives === 0 && <p>{t("Aucun élément n'est masqué : le nouveau PDF montrera tout.")}</p>}
          {reste.length > 0 && <p>{tf("Vous n'avez pas encore regardé {0} page(s). Des éléments ont pu échapper à la recherche.", reste.length)}</p>}
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => { setConfirmer(false); onCreer(); }}>{t("Créer quand même")}</Button>
          <Button onClick={() => { setConfirmer(false); if (reste.length > 0) setNumero(reste[0]!); }}>{t("Continuer la relecture")}</Button>
        </div>
      </Modal>
    </>
  );
}

function LigneGroupe({ g, numero, onRegler, onAller, onRetirer }: { g: Groupe; numero: number; onRegler: (ids: ReadonlySet<string>, actif: boolean) => void; onAller: (n: number) => void; onRetirer: (id: string) => void }) {
  const actifs = g.zones.filter((z) => z.actif).length;
  const pages = [...new Set(g.zones.map((z) => z.page))].sort((a, b) => a - b);
  // La page suivante où il figure, puis on revient à la première.
  const suivante = pages.find((p) => p > numero) ?? pages[0]!;
  const nom = g.texte || libelle(g.categorie);
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="shrink-0 accent-primary"
          checked={actifs === g.zones.length}
          ref={(e) => {
            if (e) e.indeterminate = actifs > 0 && actifs < g.zones.length;
          }}
          onChange={() => onRegler(new Set(g.zones.map((z) => z.id)), actifs < g.zones.length)}
        />
        <span className="min-w-0">
          <span dir="auto" className={cn("block text-sm [overflow-wrap:anywhere]", actifs === 0 && "text-muted-foreground")}>{nom}</span>
          {(g.texte || g.zones.length > 1) && (
            <span className="block text-xs text-muted-foreground">
              {g.texte ? libelle(g.categorie) : ""}
              {g.zones.length > 1 ? ` · ${tf("{0} fois", g.zones.length)}` : ""}
            </span>
          )}
        </span>
      </label>
      <button type="button" onClick={() => onAller(suivante)} aria-label={tf("Voir la page {0}", suivante)} className="shrink-0 rounded-md px-1.5 py-1 text-xs tabular-nums text-muted-foreground hover:bg-muted hover:text-foreground">
        {tf("p. {0}", pages.length > 3 ? `${pages.slice(0, 3).join(", ")}…` : pages.join(", "))}
      </button>
      {g.categorie === "RECTANGLE" && <IconButton icon={Trash2} label={t("Retirer ce rectangle")} size={28} iconSize={15} onClick={() => onRetirer(g.zones[0]!.id)} />}
    </li>
  );
}

/* ----------------------------------- le résultat ----------------------------------- */

function Fini({ pdf, masques, pages, nom: propose, onRevenir, onAutre }: { pdf: Blob; masques: number; pages: number; nom: string; onRevenir: () => void; onAutre: () => void }) {
  const [nom, setNom] = useState(propose);
  const [occupe, setOccupe] = useState(false);
  const [range, setRange] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const nomFinal = () => `${nom.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").trim() || t("document")}.pdf`;
  const ranger = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      await importerDocument(new File([pdf], nomFinal(), { type: "application/pdf" }), { parentId: null, visibilite: "prive", groupes: [] });
      setRange(true);
    } catch (err) {
      setErreur(message(err));
    } finally {
      setOccupe(false);
    }
  };
  return (
    <section className="space-y-5 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <FileCheck2 size={22} strokeWidth={1.75} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
        <div role="status">
          <h2 className="font-semibold">{t("Le nouveau PDF est prêt")}</h2>
          <p className="text-sm text-muted-foreground">{tf("{0} page(s), {1} passage(s) masqué(s), {2}", pages, masques, taille(pdf.size))}</p>
        </div>
      </div>
      <InfoBox>{t("Il est fait d'images : son texte ne se sélectionne plus. Ce qui est masqué n'y est plus, ni les pièces jointes, les liens et les informations du fichier d'origine.")}</InfoBox>
      <Field label={t("Nom du fichier")} hint={t("Vérifiez que ce nom ne révèle rien.")}>
        <Input value={nom} maxLength={150} aria-label={t("Nom du fichier")} onChange={(e) => { setNom(e.target.value); setRange(false); }} />
      </Field>
      {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {features.bibliotheque && (
          <Button variant="secondary" size="sm" icon={occupe ? Loader2 : FolderInput} disabled={occupe || range} onClick={() => void ranger()}>{range ? t("Rangé dans Fichiers") : t("Ranger dans Fichiers")}</Button>
        )}
        <Button size="sm" icon={Download} onClick={() => telecharger(pdf, nomFinal())}>{t("Télécharger")}</Button>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onRevenir}>{t("Revenir à la relecture")}</Button>
        <Button variant="ghost" size="sm" icon={RotateCcw} onClick={onAutre}>{t("Un autre document")}</Button>
      </div>
    </section>
  );
}
