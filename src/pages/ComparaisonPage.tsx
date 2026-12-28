import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { flushSync } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowLeftRight, ChevronDown, ChevronRight, FileDiff, FileDown, FileText, Folder, FolderOpen, Hash, Lightbulb, Loader2, Minus, MoveVertical, PenLine, Plus, Square, Upload, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { SearchInput } from "@/components/ui/SearchInput";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Select } from "@/components/ui/Select";
import { features } from "@/config/branding";
import { useModels } from "@/hooks/useModels";
import { listerBibliotheque, type Listage } from "@/lib/bibliotheque";
import { cn } from "@/lib/cn";
import {
  aExpliquer, avertissements, comparer, enMarkdown, expliquer, EXTENSIONS_COMPARABLES, lireDepuisFichiers, lireFichier, nomGenre, nomTheme, ou, TAILLE_COMPARABLE,
  type Bloc, type Comparaison, type DocumentLu, type Genre, type Remarque,
} from "@/lib/comparaison";
import { enumerer, t, taille, tf } from "@/lib/i18n";
import { exporterDocx, exporterPdf } from "@/lib/pdf";

/**
 * Comparer deux documents (28/12/2026, gateway/src/comparaison.ts). Deux cases,
 * ancienne et nouvelle version ; puis la liste des changements, dans l'ordre du
 * nouveau document. Le modèle n'est appelé que sur demande, une fois les
 * différences affichées : elles ne dépendent pas de lui.
 *
 * Lisible sans la couleur : ce qui part est barré, ce qui arrive est souligné, et
 * chaque changement porte son nom et son icône. Chaque texte prend le sens de sa
 * propre écriture (`dir="auto"`) : un contrat arabe se lit de droite à gauche dans
 * une interface française, et l'inverse.
 */

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const PAR_PAGE = 100;

type Choix = { genre: "fichier"; nom: string; fichier: File } | { genre: "fichiers"; nom: string; id: string };
interface Resultat { avant: DocumentLu; apres: DocumentLu; c: Comparaison }

export function ComparaisonPage() {
  const { state } = useLocation() as { state: { document?: { id: string; nom: string } } | null };
  const navigate = useNavigate();
  const [avant, setAvant] = useState<Choix | null>(null);
  const [apres, setApres] = useState<Choix | null>(null);
  const [etape, setEtape] = useState<"" | "lire" | "comparer">("");
  const [erreur, setErreur] = useState("");
  const [resultat, setResultat] = useState<Resultat | null>(null);

  // Le document choisi dans Fichiers est repris une fois : revenir sur la page ne le repropose pas.
  useEffect(() => {
    if (!state?.document) return;
    setAvant({ genre: "fichiers", ...state.document });
    navigate(".", { replace: true, state: null });
  }, [state, navigate]);

  const poser = (f: (c: Choix | null) => void) => (c: Choix | null) => { f(c); setResultat(null); setErreur(""); };
  const lancer = async () => {
    if (!avant || !apres) return;
    setErreur("");
    setResultat(null);
    setEtape("lire");
    try {
      const lire = (c: Choix) => (c.genre === "fichier" ? lireFichier(c.fichier) : lireDepuisFichiers(c.id)).catch((e) => { throw new Error(tf("« {0} » : {1}", c.nom, message(e))); });
      const [a, b] = [await lire(avant), await lire(apres)];
      setEtape("comparer");
      setResultat({ avant: a, apres: b, c: await comparer(a, b) });
    } catch (e) {
      setErreur(message(e));
    } finally {
      setEtape("");
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-6 p-5 pb-12 sm:p-8">
        <header className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <FileDiff size={18} aria-hidden="true" />
            <Link to="/services" className="hover:text-foreground hover:underline">{t("Services")}</Link>
            <span aria-hidden="true">/</span>
            <span>{t("Comparer deux documents")}</span>
          </div>
          <h1 className="text-3xl font-semibold leading-tight">{t("Qu'est-ce qui a changé ?")}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{t("Choisissez deux versions d'un contrat, d'un devis ou d'un règlement. Chaque différence est calculée mot à mot ; un modèle peut ensuite expliquer ce qu'elle implique.")}</p>
        </header>

        <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div className="grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <Case titre={t("Ancienne version")} choix={avant} onChange={poser(setAvant)} onErreur={setErreur} />
            <button type="button" aria-label={t("Inverser les deux documents")} title={t("Inverser les deux documents")} disabled={!avant && !apres} onClick={() => { setAvant(apres); setApres(avant); setResultat(null); }} className="self-center justify-self-center rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40">
              <ArrowLeftRight size={17} className="max-sm:rotate-90" />
            </button>
            <Case titre={t("Nouvelle version")} choix={apres} onChange={poser(setApres)} onErreur={setErreur} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{t("Les documents ne sont pas conservés : enregistrez le résultat si vous en avez besoin.")}</p>
            <Button icon={etape ? Loader2 : FileDiff} disabled={!avant || !apres || etape !== ""} onClick={() => void lancer()}>{etape === "lire" ? t("Lecture…") : etape === "comparer" ? t("Comparaison…") : t("Comparer")}</Button>
          </div>
        </section>

        <div aria-live="polite">{erreur && <InfoBox tone="warning" leading={<AlertTriangle size={16} />}>{erreur}</InfoBox>}</div>
        {resultat && <Differences key={`${resultat.avant.nom}|${resultat.apres.nom}|${resultat.c.blocs.length}`} {...resultat} />}
      </div>
    </div>
  );
}

function Case({ titre, choix, onChange, onErreur }: { titre: string; choix: Choix | null; onChange: (c: Choix | null) => void; onErreur: (m: string) => void }) {
  const champ = useRef<HTMLInputElement>(null);
  const [survol, setSurvol] = useState(false);
  const [parcourir, setParcourir] = useState(false);
  const prendre = (f: File | undefined) => {
    if (!f) return;
    if (!EXTENSIONS_COMPARABLES.test(f.name)) return onErreur(t("Choisissez un PDF, un document Word (.docx) ou un fichier texte."));
    if (f.size > TAILLE_COMPARABLE) return onErreur(tf("Ce fichier est trop volumineux ({0} au plus).", taille(TAILLE_COMPARABLE)));
    onChange({ genre: "fichier", nom: f.name, fichier: f });
  };
  return (
    <div
      className={cn("flex min-w-0 flex-col gap-2 rounded-xl border-2 border-dashed p-3", survol ? "border-ring bg-muted" : choix ? "border-transparent bg-muted/50" : "border-border")}
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); setSurvol(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSurvol(false); }}
      onDrop={(e: DragEvent) => { e.preventDefault(); setSurvol(false); prendre(e.dataTransfer.files[0]); }}
    >
      <p className="text-sm font-medium">{titre}</p>
      <input ref={champ} type="file" accept=".pdf,.docx,.txt,.md" className="hidden" aria-label={titre} onChange={(e) => { prendre(e.target.files?.[0]); e.target.value = ""; }} />
      {choix ? (
        <div className="flex items-center gap-2">
          <FileText size={17} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <span dir="auto" className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{choix.nom}</span>
          <button type="button" aria-label={t("Retirer ce document")} onClick={() => onChange(null)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><X size={15} /></button>
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{t("Déposez un PDF, un Word ou un texte ici.")}</p>
          <div className="mt-auto flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={Upload} onClick={() => champ.current?.click()}>{t("Choisir")}</Button>
            {features.bibliotheque && <Button size="sm" variant="ghost" icon={FolderOpen} onClick={() => setParcourir(true)}>{t("Depuis Fichiers")}</Button>}
          </div>
        </>
      )}
      {parcourir && <ChoixFichiers onFermer={() => setParcourir(false)} onChoix={(d) => { setParcourir(false); onChange({ genre: "fichiers", ...d }); }} />}
    </div>
  );
}

/** Un document de Fichiers : par dossier, ou par recherche. */
function ChoixFichiers({ onFermer, onChoix }: { onFermer: () => void; onChoix: (d: { id: string; nom: string }) => void }) {
  const [q, setQ] = useState("");
  const [dossier, setDossier] = useState<string | null>(null);
  const [liste, setListe] = useState<Listage | null>(null);
  const [erreur, setErreur] = useState("");
  useEffect(() => {
    let valide = true;
    const minuterie = window.setTimeout(() => {
      listerBibliotheque(q.trim() ? { q } : { dossier })
        .then((l) => { if (valide) { setListe(l); setErreur(""); } })
        .catch((e) => { if (valide) setErreur(message(e)); });
    }, q ? 250 : 0);
    return () => { valide = false; window.clearTimeout(minuterie); };
  }, [q, dossier]);
  const elements = (liste?.elements ?? []).filter((e) => e.type === "dossier" || EXTENSIONS_COMPARABLES.test(e.nom));
  const parent = liste && !q.trim() && liste.dossier ? (liste.chemin.at(-2)?.id ?? null) : undefined;
  return (
    <Modal open onClose={onFermer}>
      <h2 className="pe-8 text-lg font-semibold">{t("Choisir dans Fichiers")}</h2>
      <div className="my-3"><SearchInput autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Rechercher un document")} aria-label={t("Rechercher un document")} /></div>
      {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
      {!liste && !erreur && <Loader2 size={18} className="animate-spin text-muted-foreground" aria-label={t("Chargement…")} />}
      <ul className="max-h-80 overflow-y-auto">
        {parent !== undefined && <li><button type="button" onClick={() => setDossier(parent)} className="w-full rounded-lg px-2 py-2 text-start text-sm text-muted-foreground hover:bg-muted">{t("Dossier parent")}</button></li>}
        {elements.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => { if (e.type === "dossier") { setQ(""); setDossier(e.id); } else onChoix({ id: e.id, nom: e.nom }); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-start text-sm hover:bg-muted">
              {e.type === "dossier" ? <Folder size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" /> : <FileText size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />}
              <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">{e.nom}</span>
            </button>
          </li>
        ))}
        {liste && elements.length === 0 && <li className="px-2 py-3 text-sm text-muted-foreground">{t("Aucun PDF, document Word ou texte ici.")}</li>}
      </ul>
    </Modal>
  );
}

/* --------------------------------- le résultat --------------------------------- */

const ICONES: Record<Exclude<Genre, "egal">, LucideIcon> = { ajoute: Plus, retire: Minus, modifie: PenLine, deplace: MoveVertical };
const TONS: Record<Exclude<Genre, "egal">, string> = { ajoute: "bg-success/15", retire: "bg-destructive/15", modifie: "bg-warning/20", deplace: "bg-info/15" };

/** Les changements, avec les passages identiques qui les séparent repliés en une ligne. */
function grouper(blocs: Bloc[], filtre: string): (Bloc | Bloc[])[] {
  if (filtre !== "tous") return blocs.filter((b) => (filtre === "chiffres" ? b.chiffres : b.genre === filtre));
  const r: (Bloc | Bloc[])[] = [];
  for (const b of blocs) {
    const d = r.at(-1);
    if (b.genre !== "egal") r.push(b);
    else if (Array.isArray(d)) d.push(b);
    else r.push([b]);
  }
  return r;
}

function Differences({ avant, apres, c }: Resultat) {
  const [filtre, setFiltre] = useState("tous");
  const [montres, setMontres] = useState(PAR_PAGE);
  const [remarques, setRemarques] = useState<Remarque[]>([]);
  const [occupe, setOccupe] = useState<"" | "word" | "pdf">("");
  const [erreur, setErreur] = useState("");
  const corps = useRef<HTMLDivElement>(null);
  const changements = c.blocs.length - c.bilan.identiques;
  const groupes = useMemo(() => grouper(c.blocs, filtre), [c, filtre]);
  const parBloc = useMemo(() => {
    const m = new Map<string, Remarque[]>();
    for (const r of remarques) m.set(r.bloc, [...(m.get(r.bloc) ?? []), r]);
    return m;
  }, [remarques]);
  const avertis = avertissements(avant, apres, c);
  const chiffres = c.blocs.filter((b) => b.chiffres).length;
  const onglets = [
    { id: "tous", n: changements, label: t("Tout"), toujours: true },
    { id: "modifie", n: c.bilan.modifies, label: t("Modifiés") },
    { id: "ajoute", n: c.bilan.ajoutes, label: t("Ajoutés") },
    { id: "retire", n: c.bilan.retires, label: t("Retirés") },
    { id: "deplace", n: c.bilan.deplaces, label: t("Déplacés") },
    { id: "chiffres", n: chiffres, label: t("Avec un chiffre") },
  ].filter((o) => o.toujours || o.n > 0);

  const enregistrer = async (quoi: "word" | "pdf") => {
    setOccupe(quoi);
    setErreur("");
    try {
      const md = enMarkdown(avant.nom, apres.nom, c, remarques, avertis);
      if (quoi === "word") await exporterDocx(md);
      else {
        // Sans navigateur côté instance, c'est cette liste qui part à l'impression : entière, pas seulement le filtre et la page affichés.
        flushSync(() => { setFiltre("tous"); setMontres(Infinity); });
        await exporterPdf(md, corps.current?.innerHTML ?? "");
      }
    } catch (e) {
      setErreur(message(e));
    } finally {
      setFiltre(filtre);
      setMontres(montres);
      setOccupe("");
    }
  };
  /** Une remarque mène au passage qu'elle cite, même s'il est plus bas que ce qui est affiché. */
  const aller = (bloc: string) => {
    const i = grouper(c.blocs, "tous").findIndex((g) => !Array.isArray(g) && g.id === bloc);
    setFiltre("tous");
    setMontres((n) => Math.max(n, i + 1));
    window.setTimeout(() => {
      const e = document.getElementById(`changement-${bloc}`);
      e?.scrollIntoView({ behavior: "smooth", block: "center" });
      e?.focus({ preventScroll: true });
    }, 50);
  };

  return (
    <section className="space-y-4" aria-label={t("Différences")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold" role="status">{changements === 0 ? t("Aucune différence de texte") : tf("Changements : {0}", changements)}</h2>
        {changements > 0 && (
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" icon={occupe === "word" ? Loader2 : FileDown} disabled={occupe !== ""} onClick={() => void enregistrer("word")}>{t("Word")}</Button>
            <Button size="sm" variant="secondary" icon={occupe === "pdf" ? Loader2 : FileDown} disabled={occupe !== ""} onClick={() => void enregistrer("pdf")}>{t("PDF")}</Button>
          </div>
        )}
      </div>
      {erreur && <InfoBox tone="warning" leading={<AlertTriangle size={16} />}>{erreur}</InfoBox>}
      {avertis.map((a) => <InfoBox key={a} tone="warning" leading={<AlertTriangle size={16} />}>{a}</InfoBox>)}
      <p className="text-xs text-muted-foreground">
        {t("Seul le texte est comparé : ni les images, ni la mise en forme, ni la numérotation automatique de Word.")}
        {changements > 0 && ` ${t("Le texte retiré est barré, le texte ajouté est souligné.")}`}
      </p>
      {changements > 0 && (
        <>
          <Explications blocs={c.blocs} remarques={remarques} setRemarques={setRemarques} aller={aller} />
          {onglets.length > 2 && <SegmentedTabs size="sm" value={filtre} onChange={(f) => { setFiltre(f); setMontres(PAR_PAGE); }} options={onglets.map((o) => ({ id: o.id, label: `${o.label} (${o.n})` }))} />}
          <div ref={corps} className="space-y-3">
            {groupes.slice(0, montres).map((g) => (Array.isArray(g) ? <Identiques key={g[0]!.id} blocs={g} /> : <Changement key={g.id} b={g} remarques={parBloc.get(g.id) ?? []} />))}
          </div>
          {groupes.length > montres && <Button variant="secondary" onClick={() => setMontres((n) => n + PAR_PAGE)}>{tf("Afficher la suite ({0})", groupes.length - montres)}</Button>}
        </>
      )}
    </section>
  );
}

function Identiques({ blocs }: { blocs: Bloc[] }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className="text-sm text-muted-foreground" data-hors-export="">
      <button type="button" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)} className="flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs hover:bg-muted hover:text-foreground">
        {ouvert ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
        {tf("Passages identiques : {0}", blocs.length)}
      </button>
      {ouvert && (
        <div className="space-y-2 border-s-2 border-border py-1 ps-4">
          {blocs.slice(0, 300).map((b) => <p key={b.id} dir="auto" className="[overflow-wrap:anywhere]">{b.apres!.texte}</p>)}
          {blocs.length > 300 && <p>…</p>}
        </div>
      )}
    </div>
  );
}

/** Un lecteur d'écran ne dit pas toujours qu'un mot est barré : « 30 » puis « 60 » s'entendraient « 3060 ». */
const Dit = ({ children }: { children: string }) => <span className="sr-only" data-hors-export="">{` ${children} : `}</span>;

function Changement({ b, remarques }: { b: Bloc; remarques: Remarque[] }) {
  const genre = b.genre as Exclude<Genre, "egal">;
  const Icone = ICONES[genre];
  const texte = (b.apres ?? b.avant)!.texte;
  return (
    <article id={`changement-${b.id}`} tabIndex={-1} className="space-y-2 rounded-xl border border-border bg-card p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-foreground", TONS[genre])}><Icone size={12} aria-hidden="true" />{nomGenre(genre)}</span>
        <span className="text-muted-foreground">{ou(b)}</span>
        {b.chiffres && <span className="inline-flex items-center gap-1 font-medium"><Hash size={12} aria-hidden="true" />{b.morceaux ? t("chiffres modifiés") : t("contient un chiffre")}</span>}
      </p>
      <p dir="auto" className="text-sm leading-relaxed [overflow-wrap:anywhere]">
        {b.morceaux ? (
          b.morceaux.map((m, i) =>
            m.genre === "egal" ? <span key={i}>{m.texte}</span>
              : m.genre === "retire" ? <del key={i} className="rounded bg-destructive/15 px-0.5 decoration-2"><Dit>{nomGenre("retire")}</Dit>{m.texte}</del>
                : <ins key={i} className="rounded bg-success/15 px-0.5 font-medium decoration-2 underline-offset-2"><Dit>{nomGenre("ajoute")}</Dit>{m.texte}</ins>)
        ) : genre === "retire" ? <del className="decoration-1">{texte}</del> : genre === "ajoute" ? <ins className="decoration-1 underline-offset-2">{texte}</ins> : texte}
      </p>
      {remarques.map((r, i) => (
        <div key={i} className="flex gap-2 border-t border-border pt-2 text-sm">
          <Lightbulb size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
          <div className="min-w-0 space-y-0.5">
            <p dir="auto"><strong className="me-1.5 font-medium">{nomTheme(r.theme)}</strong><bdi>{r.explication}</bdi></p>
            <p className="text-xs text-muted-foreground">{enumerer([r.cote === "avant" ? t("Ancienne version") : t("Nouvelle version"), tf("« {0} »", `\u2068${r.citation}\u2069`), r.aVerifier && t("chiffre à vérifier")])}</p>
          </div>
        </div>
      ))}
    </article>
  );
}

function Explications({ blocs, remarques, setRemarques, aller }: { blocs: Bloc[]; remarques: Remarque[]; setRemarques: (f: (r: Remarque[]) => Remarque[]) => void; aller: (bloc: string) => void }) {
  const { models } = useModels();
  const [modele, setModele] = useState("");
  const [avance, setAvance] = useState<{ fait: number; total: number } | null>(null);
  const [erreur, setErreur] = useState("");
  const [bilan, setBilan] = useState<{ modele: string; local: boolean; laisses: number; ecartees: number; complet: boolean } | null>(null);
  const arret = useRef<AbortController | null>(null);
  useEffect(() => () => arret.current?.abort(), []);

  const lancer = async () => {
    const { lots, laisses } = aExpliquer(blocs);
    const controle = new AbortController();
    arret.current = controle;
    setErreur("");
    setBilan(null);
    setRemarques(() => []);
    let ecartees = 0;
    let servi: { modele: string; local: boolean } | null = null;
    let fait = 0;
    try {
      for (const lot of lots) {
        setAvance({ fait, total: lots.length });
        const r = await expliquer(lot, modele, controle.signal);
        ecartees += r.ecartees;
        servi = { modele: r.modele, local: r.local };
        setRemarques((x) => [...x, ...r.remarques]);
        fait++;
      }
    } catch (e) {
      if (!controle.signal.aborted) setErreur(message(e));
    } finally {
      setAvance(null);
      if (servi || lots.length === 0) setBilan({ modele: servi?.modele ?? "", local: servi?.local ?? true, laisses, ecartees, complet: fait === lots.length });
    }
  };
  const importantes = remarques.filter((r) => r.importante);
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <p className="flex items-center gap-2 font-medium"><Lightbulb size={16} aria-hidden="true" />{t("Ce que cela implique")}</p>
          <p className="text-xs text-muted-foreground">{t("Montants, délais, responsabilité, résiliation : un modèle commente les changements, en citant le passage.")}</p>
        </div>
        {avance ? (
          <Button size="sm" variant="secondary" icon={Square} onClick={() => arret.current?.abort()}>{t("Arrêter")}</Button>
        ) : (
          <>
            <div className="w-56 max-w-full">
              <Select value={modele} onChange={setModele} options={[{ value: "", label: t("Cette machine (conseillé)") }, ...models.map((m) => ({ value: m.uid, label: m.id, detail: m.origine === "local" || !m.origine ? t("sur cette machine") : t("hors de cette machine") }))]} />
            </div>
            <Button size="sm" icon={Lightbulb} onClick={() => void lancer()}>{t("Expliquer")}</Button>
          </>
        )}
      </div>
      {avance && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={14} className="animate-spin" aria-hidden="true" />{tf("Lecture des changements : partie {0} sur {1}", avance.fait + 1, avance.total)}</p>}
      {erreur && <InfoBox tone="warning" leading={<AlertTriangle size={16} />}>{erreur} {t("Les différences ci-dessous restent complètes.")}</InfoBox>}
      {(importantes.length > 0 ? importantes : remarques).length > 0 && (
        <ul className="space-y-1.5">
          {(importantes.length > 0 ? importantes : remarques).slice(0, 12).map((r, i) => (
            <li key={i}>
              <button type="button" onClick={() => aller(r.bloc)} className="w-full rounded-lg px-2 py-1.5 text-start text-sm hover:bg-muted">
                <span dir="auto" className="block"><strong className="me-1.5 font-medium">{nomTheme(r.theme)}</strong><bdi>{r.explication}</bdi></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {bilan && !avance && (
        <p className="text-xs text-muted-foreground">
          {[
            remarques.length === 0 && bilan.complet && t("Le modèle n'a rien relevé d'important. Relisez quand même les changements."),
            bilan.modele && tf("Rédigé par {0}.", bilan.modele),
            bilan.modele && !bilan.local && t("Le texte des changements a été envoyé hors de cette machine."),
            !bilan.complet && t("Tous les changements n'ont pas été commentés."),
            bilan.laisses > 0 && tf("Les plus importants d'abord : {0} changement(s) n'ont pas été commentés.", bilan.laisses),
            bilan.ecartees > 0 && tf("{0} remarque(s) écartée(s) : leur citation n'est pas dans le document.", bilan.ecartees),
            remarques.length > 0 && t("Un modèle peut se tromper ou en oublier : relisez les passages cités, et demandez conseil avant de signer."),
          ].filter(Boolean).join(" ")}
        </p>
      )}
    </div>
  );
}

export default ComparaisonPage;
