import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Plus,
  Play,
  Trash2,
  RotateCcw,
  Download,
  Volume2,
  Square,
  Upload,
  CheckCircle2,
  MessageCircle,
  Loader2
} from "lucide-react";
import { ConversationOrale } from "@/components/coaching/ConversationOrale";
import { AvatarCoach } from "@/components/coaching/AvatarCoach";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Composer } from "@/components/chat/Composer";
import { lireFichiers } from "@/lib/attachments";
import {
  listerEntretiens,
  actionEntretien,
  lireQuestion,
  voixLocale,
  type Entretien,
  type ProfilProf
} from "@/lib/entretiens";
import { telechargerBlob } from "@/lib/studioVideo";
import { currentUser } from "@/lib/store/identity";
import { t, tf, LANGUES, langue as langueInterface } from "@/lib/i18n";

/** Entretiens d'embauche et cours, à l'écrit ou à l'oral (gateway/src/entretiens.ts). Une page, deux modes. */
export function EntretiensPage({ mode = "entretien" }: { mode?: "entretien" | "cours"; }) {
  const cours = mode === 'cours';
  const naviguer = useNavigate();
  const [oral, setOral] = useState(mode === 'entretien');
  const [profil, setProfil] = useState<ProfilProf>({
    style: 'patient',
    niveau: '',
    objectif: '',
    preferences: '',
    difficultes: ''
  });
  const [parent, setParent] = useState<string | undefined>();
  const champProfil = (cle: keyof ProfilProf, valeur: string) => setProfil(p => ({ ...p, [cle]: valeur }));
  const [liste, setListe] = useState<Entretien[]>([]);
  const [selection, setSelection] = useState<string | null>(null);
  const [nouveau, setNouveau] = useState(false);
  const [corbeille, setCorbeille] = useState(false);
  const [nom, setNom] = useState('');
  const [poste, setPoste] = useState('');
  const [cv, setCv] = useState('');
  const [langue, setLangue] = useState<string>(langueInterface());
  const [difficulte, setDifficulte] = useState('realiste');
  const [nombre, setNombre] = useState(5);
  const [reponse, setReponse] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  const [info, setInfo] = useState('');
  const [, setVoix] = useState(0);
  const contenu = useRef<HTMLElement>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const fin = useRef<HTMLDivElement>(null);
  const auteur = useRef(currentUser().id);
  const revision = useRef(0);
  const p = liste.find(x => x.id === selection && !x.supprimeLe);
  const tour = p?.tours.at(-1);
  useEffect(() => { setReponse(''); }, [tour?.id]);
  useEffect(() => {
    contenu.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [nouveau, selection, corbeille]);
  const actif = () => auteur.current === currentUser().id;
  const charger = async () => {
    const demande = ++revision.current;
    const valeurs = await listerEntretiens();
    if (actif() && demande === revision.current) setListe(valeurs.filter(x => (x.mode ?? 'entretien') === mode));
  };
  useEffect(() => {
    void charger().catch(e => setErreur(String(e)));
    const voix = () => setVoix(v => v + 1);
    window.speechSynthesis?.addEventListener('voiceschanged', voix);
    return () => {
      window.speechSynthesis?.removeEventListener('voiceschanged', voix);
      window.speechSynthesis?.cancel();
    };
  }, []);
  useEffect(() => {
    if (!oral) fin.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [p?.tours.length, p?.bilan, oral]);
  useEffect(() => {
    if (!liste.some(p => p.enCours)) return;
    const timer = setInterval(() => void charger().catch(() => { }), 4000);
    return () => clearInterval(timer);
  }, [liste.some(p => p.enCours)]);
  const garder = (valeur: Entretien | null) => {
    if (valeur && actif()) {
      revision.current++;
      setListe(l => [valeur, ...l.filter(x => x.id !== valeur.id)]);
    }
  };
  const agir = async (fn: () => Promise<void>) => {
    setOccupe(true);
    setErreur('');
    try {
      await fn();
    } catch (e) {
      if (actif()) {
        setErreur(e instanceof Error ? e.message : String(e));
        try {
          await charger();
        } catch {
          // La première erreur est déjà affichée : celle de la relecture n'apprendrait rien de plus.
        }
      }
    } finally {
      if (actif()) setOccupe(false);
    }
  };
  const creer = () => void agir(async () => {
    const n = await actionEntretien({
      action: 'creer',
      mode,
      profil: cours ? profil : undefined,
      parent: cours ? parent : undefined,
      nom,
      poste,
      cv,
      langue,
      difficulte,
      nombre
    });
    if (!n) return;
    garder(n);
    setSelection(n.id);
    setNouveau(false);
    setReponse('');
    garder(await actionEntretien({ action: 'question', id: n.id }));
  });
  const suite = () => void agir(async () => {
    if (!p) return;
    garder(await actionEntretien({ action: p.tours.length >= p.nombre ? 'bilan' : 'question', id: p.id }));
  });
  const envoyer = (texteOral?: string) => agir(async () => {
    const texte = texteOral ?? reponse;
    if (!actif() || !p || !tour || !texte.trim()) return;
    const n = await actionEntretien({ action: 'repondre', id: p.id, tour: tour.id, reponse: texte });
    garder(n);
    setReponse('');
    if (n) garder(await actionEntretien({
      action: n.tours.length >= n.nombre ? 'bilan' : 'question',
      id: p.id
    }));
  });
  const statut = (session: Entretien, action: 'corbeille' | 'restaurer' | 'supprimer') => void agir(async () => {
    if (action === 'supprimer'
      && !window.confirm(t("Supprimer définitivement cet entraînement et son bilan ?"))) return;
    await actionEntretien({ action, id: session.id });
    await charger();
    if (selection === session.id) setSelection(null);
  });
  const importer = async (f: File | null) => {
    if (!f) return;
    await agir(async () => {
      const r = await lireFichiers([f]);
      const textes = r.pieces.filter(x => x.type === 'texte').map(x => x.type === 'texte' ? x.contenu : '').join('\n');
      if (!textes) throw Error(r.erreurs[0]?.raison ?? t("Le document ne contient pas de texte lisible."));
      setCv(textes.slice(0, cours ? 100000 : 12000));
      setInfo(cours
        ? tf("Cours importé : {0} caractères. Relisez le texte avant de démarrer.", Math.min(textes.length, 100000))
        : tf("CV importé : {0} caractères. Relisez le texte avant de démarrer.", Math.min(textes.length, 12000)));
    });
    if (fichier.current) fichier.current.value = '';
  };
  const exporter = () => {
    if (!p) return;
    const rapport = [
      p.nom,
      p.poste,
      ...p.tours.flatMap((x, i) => [
        tf("Question {0}", i + 1),
        x.correction ?? '',
        x.explication ?? '',
        x.question,
        x.reponse ?? ''
      ]),
      ...(
        p.bilan
          ? [
            t("Bilan"),
            `${(cours ? t("Compréhension") : t("Clarté"))}: ${p.bilan.clarte}/5`,
            `${(cours ? t("Mise en pratique") : t("Exemples concrets"))}: ${p.bilan.exemples}/5`,
            `${(cours ? t("Démarche") : t("Lien avec le poste"))}: ${p.bilan.pertinence}/5`,
            ...p.bilan.forces,
            ...p.bilan.progres,
            p.bilan.exercice
          ]
          : []
      )
    ].join('\n\n');
    telechargerBlob(new Blob([rapport], { type: 'text/plain;charset=utf-8' }), `${p.nom}.txt`);
  };
  const styleActif = cours ? (p?.profil?.style ?? profil.style) : 'entretien';
  const styles = [
    { id: 'patient', nom: t("Patient : pas à pas"), detail: t("On prend le temps de comprendre.") },
    {
      id: 'socratique',
      nom: t("Socratique : apprendre par les questions"),
      detail: t("Des questions pour trouver votre chemin.")
    },
    { id: 'pratique', nom: t("Pratique : exemples et applications"), detail: t("On apprend en faisant.") },
    {
      id: 'personnalise',
      nom: t("Personnalisé : selon mes préférences"),
      detail: t("Votre objectif, votre façon d'apprendre.")
    }
  ];
  const nomCoach = cours
    ? (styles.find(x => x.id === styleActif)?.nom ?? t("Prof particulier"))
    : t("Votre coach d'entretien");
  const terminees = liste.filter(x => !x.supprimeLe && x.bilan).length;
  const reponses = p?.tours.filter(x => x.reponse).length ?? 0;
  const voixDisponible = p && voixLocale(p.langue);
  return <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
    <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-5 py-4">
      <Button
        variant="ghost"
        icon={ArrowLeft}
        aria-label={t("Retour")}
        disabled={occupe}
        onClick={() => {
          window.speechSynthesis?.cancel();
          if (selection || nouveau || corbeille) {
            setSelection(null);
            setNouveau(false);
            setCorbeille(false);
          } else naviguer('/services');
        }} />
      <div className="me-auto">
        <Link to="/services" className="text-xs text-muted-foreground hover:underline">
          {t("Services")}
        </Link>
        <h1 className="text-lg font-semibold">
          {p?.nom ?? (
            cours ? t("Prof particulier") : t("Simulations d'entretien")
          )}
        </h1>
      </div>
      {p
        && <Button variant="secondary" onClick={() => setOral(v => !v)}>
          {oral ? t("Mode écrit") : t("Mode oral")}
        </Button>}
      {p
        && <Button variant="secondary" icon={Download} onClick={exporter}>
          {t("Télécharger")}
        </Button>}
      <Button
        icon={Plus}
        disabled={occupe}
        onClick={() => {
          setSelection(null);
          setNouveau(true);
          setParent(undefined);
          setCorbeille(false);
          setErreur('');
        }}>
        {(
          cours ? t("Nouvelle séance") : t("Nouvel entraînement")
        )}
      </Button>
    </header>
    {erreur
      && <p role="alert" className="border-b border-destructive bg-card px-5 py-3 text-sm text-destructive">
        {erreur}
      </p>}
    <main ref={contenu} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto max-w-5xl space-y-6 p-5 pb-10 sm:p-8">
        {nouveau
          ? <form
            className="mx-auto max-w-3xl space-y-5 rounded-3xl border border-border bg-card p-5 sm:p-8"
            onSubmit={e => {
              e.preventDefault();
              creer();
            }}>
            <div className="flex items-center gap-4">
              <AvatarCoach style={styleActif} className="h-24 w-20 text-accent" />
              <div>
                <p className="text-xs font-medium text-accent">
                  {nomCoach}
                </p>
                <h2 className="mt-1 text-2xl font-semibold">
                  {(
                    cours ? t("Apprenez à votre rythme.") : t("Préparez votre prochain entretien.")
                  )}
                </h2>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              {(
                cours
                  ? t("Importez votre cours et choisissez votre prof. Explications, exercices et corrections suivent vos objectifs.")
                  : t("Le coach adapte ses questions au poste et à votre parcours. Parlez au micro ou utilisez le clavier.")
              )}
            </p>
            <Field label={(
              cours ? t("Nom du cours") : t("Nom de l'entraînement")
            )}>
              <Input
                aria-label={(
                  cours ? t("Nom du cours") : t("Nom de l'entraînement")
                )}
                value={nom}
                maxLength={120}
                onChange={e => setNom(e.target.value)} />
            </Field>
            <Field label={(
              cours ? t("Matière et sujet à travailler") : t("Poste visé ou offre d'emploi")
            )}>
              <Textarea
                aria-label={(
                  cours ? t("Matière et sujet à travailler") : t("Poste visé ou offre d'emploi")
                )}
                required
                rows={5}
                value={poste}
                maxLength={8000}
                onChange={e => setPoste(e.target.value)} />
            </Field>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="cv-entretien" className="text-sm font-medium">
                {(
                  cours ? t("Votre cours ou vos notes") : t("Votre CV ou votre parcours")
                )}
              </label>
              <Button variant="secondary" icon={Upload} disabled={occupe} onClick={() => fichier.current?.click()}>
                {(
                  cours ? t("Importer un cours") : t("Importer un CV")
                )}
              </Button>
              <input
                ref={fichier}
                type="file"
                accept=".pdf,.docx,.txt,.md,.odt"
                className="hidden"
                onChange={e => void importer(e.target.files?.[0] ?? null)} />
            </div>
            <Textarea
              id="cv-entretien"
              rows={6}
              value={cv}
              maxLength={cours ? 100000 : 12000}
              onChange={e => setCv(e.target.value)} />
            {info && <p role="status" className="text-xs text-muted-foreground">
              {info}
            </p>}
            {cours
              && <fieldset className="space-y-4 rounded-2xl border border-border bg-card p-5">
                <legend className="px-2 font-semibold">
                  {t("Votre façon d'apprendre")}
                </legend>
                <p className="text-sm text-muted-foreground">
                  {t("Quelques réponses pour adapter les séances. Vous pourrez les modifier au prochain cours.")}
                </p>
                <div role="group" aria-label={t("Style de prof")} className="grid gap-3 sm:grid-cols-2">
                  {styles.map(x => <button
                    key={x.id}
                    type="button"
                    aria-pressed={profil.style === x.id}
                    onClick={() => champProfil('style', x.id)}
                    className={`flex items-center gap-3 rounded-2xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${profil.style === x.id
                      ? 'border-accent bg-accent/10'
                      : 'border-border bg-background hover:border-accent/50'}`}>
                    <AvatarCoach style={x.id} className="h-20 w-16 text-accent" />
                    <span>
                      <span className="block text-sm font-semibold">
                        {x.nom}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {x.detail}
                      </span>
                    </span>
                    {profil.style === x.id
                      && <CheckCircle2 size={18} className="ms-auto shrink-0 text-accent" />}
                  </button>)}
                </div>
                <Field label={t("Quel est votre niveau actuel ?")}>
                  <Input
                    aria-label={t("Quel est votre niveau actuel ?")}
                    value={profil.niveau}
                    maxLength={500}
                    onChange={e => champProfil('niveau', e.target.value)} />
                </Field>
                <Field label={t("Que voulez-vous savoir faire à la fin ?")}>
                  <Textarea
                    rows={2}
                    aria-label={t("Que voulez-vous savoir faire à la fin ?")}
                    value={profil.objectif}
                    maxLength={1000}
                    onChange={e => champProfil('objectif', e.target.value)} />
                </Field>
                <Field label={t("Qu'est-ce qui vous bloque ou reste difficile ?")}>
                  <Textarea
                    rows={2}
                    aria-label={t("Qu'est-ce qui vous bloque ou reste difficile ?")}
                    value={profil.difficultes}
                    maxLength={1000}
                    onChange={e => champProfil('difficultes', e.target.value)} />
                </Field>
                <Field label={t("Comment préférez-vous apprendre ?")}>
                  <Textarea
                    rows={2}
                    placeholder={t("Exemples, schémas décrits, petits défis, explications détaillées...")}
                    aria-label={t("Comment préférez-vous apprendre ?")}
                    value={profil.preferences}
                    maxLength={1000}
                    onChange={e => champProfil('preferences', e.target.value)} />
                </Field>
              </fieldset>}
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="text-sm">
                {t("Langue")}
                <select
                  className="mt-2 w-full rounded-xl border border-border bg-card p-3"
                  value={langue}
                  onChange={e => setLangue(e.target.value)}>
                  {LANGUES.map(l => <option key={l.code} value={l.code}>
                    {l.natif}
                  </option>)}
                </select>
              </label>
              <label className="text-sm">
                {t("Difficulté")}
                <select
                  className="mt-2 w-full rounded-xl border border-border bg-card p-3"
                  value={difficulte}
                  onChange={e => setDifficulte(e.target.value)}>
                  <option value="bienveillant">
                    {t("Bienveillant")}
                  </option>
                  <option value="realiste">
                    {t("Réaliste")}
                  </option>
                  <option value="exigeant">
                    {t("Exigeant")}
                  </option>
                </select>
              </label>
              <label className="text-sm">
                {t("Questions")}
                <select
                  className="mt-2 w-full rounded-xl border border-border bg-card p-3"
                  value={nombre}
                  onChange={e => setNombre(Number(e.target.value))}>
                  {[3, 5, 8].map(n => <option key={n} value={n}>
                    {n}
                  </option>)}
                </select>
              </label>
            </div>
            <Button type="submit" icon={occupe ? Loader2 : Play} disabled={occupe || !poste.trim()}>
              {(
                cours ? t("Commencer la séance") : t("Commencer la simulation")
              )}
            </Button>
          </form>
          : p ? <>
            {!oral
              && <section className="rounded-3xl border border-accent/20 bg-gradient-to-br from-accent/10 to-card p-5">
                <div className="flex flex-wrap items-center gap-4">
                  <AvatarCoach style={styleActif} className="h-24 w-20 text-accent" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-accent">
                      {cours ? t("Votre prof virtuel") : t("Votre coach d'entretien")}
                    </p>
                    <h2 className="mt-1 font-semibold">
                      {nomCoach}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {reponses === 1
                        ? tf("{0} réponse sur {1} questions", reponses, p.nombre)
                        : tf("{0} réponses sur {1} questions", reponses, p.nombre)}
                    </p>
                  </div>
                  {!p.bilan && p.tours.some(x => x.reponse)
                    && <Button
                      variant="secondary"
                      disabled={occupe}
                      onClick={() => void agir(async () => garder(await actionEntretien({ action: 'bilan', id: p.id })))}>
                      {t("Terminer et recevoir le bilan")}
                    </Button>}
                </div>
                <div
                  role="progressbar"
                  aria-label={t("Progression de la séance")}
                  aria-valuemin={0}
                  aria-valuemax={p.nombre}
                  aria-valuenow={reponses}
                  className="mt-4 h-2 overflow-hidden rounded-full bg-accent/10">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-300 motion-reduce:transition-none"
                    style={{ width: `${reponses / p.nombre * 100}%` }} />
                </div>
                {p.modele && <p className="mt-3 text-xs text-muted-foreground">
                  {p.modele}
                </p>}
              </section>}
            {oral
              && <ConversationOrale
                key={p.id}
                session={p}
                occupe={occupe}
                onReponse={envoyer}
                onBilan={() => agir(async () => garder(await actionEntretien({ action: 'bilan', id: p.id })))} />}
            <details open={!oral} className="space-y-4">
              <summary className="cursor-pointer text-sm font-medium">
                {t("Transcription des échanges")}
              </summary>
              <ol className="space-y-5">
                {p.tours.map((x, i) => <li key={x.id} className="space-y-3">
                  <section className="rounded-3xl border border-border bg-card p-5 sm:p-6">
                    <div className="mb-4 flex items-center gap-3">
                      <AvatarCoach style={styleActif} className="h-12 w-10 text-accent" />
                      <span className="text-sm font-semibold">
                        {nomCoach}
                      </span>
                    </div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        {tf("Question {0}", i + 1)}
                      </span>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          icon={Volume2}
                          aria-label={t("Lire la question")}
                          title={voixDisponible
                            ? t("Lire la question")
                            : t("Aucune voix locale disponible pour cette langue.")}
                          disabled={!voixDisponible || oral}
                          onClick={() => {
                            try {
                              lireQuestion([x.correction, x.explication, x.question].filter(Boolean).join('\n'), p.langue);
                            } catch (e) {
                              setErreur(String(e));
                            }
                          }} />
                        <Button
                          variant="ghost"
                          icon={Square}
                          aria-label={t("Arrêter la lecture")}
                          disabled={oral}
                          onClick={() => window.speechSynthesis?.cancel()} />
                      </div>
                    </div>
                    {x.correction
                      && <div className="mb-4 rounded-xl bg-accent/10 p-4">
                        <h3 className="mb-2 text-sm font-semibold">
                          {t("Correction de votre réponse")}
                        </h3>
                        <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed">
                          {x.correction}
                        </p>
                      </div>}
                    {x.explication
                      && <p dir="auto" className="mb-5 whitespace-pre-wrap text-base leading-relaxed">
                        {x.explication}
                      </p>}
                    <p
                      dir="auto"
                      className="rounded-2xl bg-accent/10 p-4 text-lg font-medium leading-relaxed whitespace-pre-wrap">
                      {x.question}
                    </p>
                  </section>
                  {x.reponse
                    && <section className="ms-5 rounded-3xl border border-info/15 bg-info/5 p-5 sm:ms-14">
                      <p className="mb-2 text-xs text-muted-foreground">
                        {t("Votre réponse")}
                      </p>
                      <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed">
                        {x.reponse}
                      </p>
                    </section>}
                </li>)}
              </ol>
            </details>
            {(occupe || p.enCours)
              && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 size={18} className="animate-spin motion-reduce:animate-none" />
                {t("Le coach prépare la suite...")}
              </p>}
            {p.bilan
              ? <section className="space-y-5 rounded-3xl border border-border bg-card p-6">
                <h2 className="flex items-center gap-2 text-2xl font-semibold">
                  <CheckCircle2 className="text-accent" />
                  {t("Votre bilan d'entraînement")}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t("Le coach évalue le contenu de vos réponses pour vous aider à progresser.")}
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { nom: (cours ? t("Compréhension") : t("Clarté")), note: p.bilan.clarte },
                    { nom: (cours ? t("Mise en pratique") : t("Exemples concrets")), note: p.bilan.exemples },
                    { nom: (cours ? t("Démarche") : t("Lien avec le poste")), note: p.bilan.pertinence }
                  ].map(n => <div key={n.nom} className="rounded-2xl bg-muted p-4">
                    <p className="text-xs text-muted-foreground">
                      {n.nom}
                    </p>
                    <p className="mt-1 text-3xl font-semibold">
                      {n.note}
                      <span className="ms-1 text-sm text-muted-foreground">/5</span>
                    </p>
                  </div>)}
                </div>
                {[
                  { titre: t("Vos points forts"), lignes: p.bilan.forces },
                  { titre: t("À travailler"), lignes: p.bilan.progres }
                ].map(g => <div key={g.titre}>
                  <h3 className="font-semibold">
                    {g.titre}
                  </h3>
                  <ul className="mt-2 list-disc space-y-2 ps-5 text-sm leading-relaxed">
                    {g.lignes.map((l, i) => <li key={i}>
                      {l}
                    </li>)}
                  </ul>
                </div>)}
                <div className="rounded-2xl bg-accent/10 p-5">
                  <h3 className="font-semibold">
                    {t("Votre prochain exercice")}
                  </h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">
                    {p.bilan.exercice}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  icon={Plus}
                  onClick={() => {
                    setParent(cours ? p.id : undefined);
                    if (p.profil) setProfil(p.profil);
                    setNom(p.nom);
                    setPoste(p.poste);
                    setCv(p.cv);
                    setLangue(p.langue);
                    setDifficulte(p.difficulte);
                    setNombre(p.nombre);
                    setSelection(null);
                    setNouveau(true);
                  }}>
                  {(
                    cours ? t("Poursuivre ce cours") : t("Recommencer avec ce poste")
                  )}
                </Button>
              </section>
              : !occupe && !p.enCours && (!tour || tour.reponse)
                ? <Button icon={Play} onClick={suite}>
                  {p.tours.length >= p.nombre
                    ? t("Recevoir mon bilan")
                    : (cours ? t("Continuer le cours") : t("Continuer l'entretien"))}
                </Button>
                : null}
            <div ref={fin} />
          </> : <>
            <section className="relative overflow-hidden rounded-[2rem] border border-border bg-card">
              <div className="absolute inset-0 bg-gradient-to-br from-accent/15 via-transparent to-info/10" />
              <div className="relative grid items-center gap-6 p-6 sm:p-9 md:grid-cols-[1fr_15rem]">
                <div>
                  <span
                    className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-background/80 px-3 py-1.5 text-xs font-medium">
                    <span className="h-2 w-2 rounded-full bg-accent" />
                    {cours
                      ? t("Votre espace pour apprendre")
                      : t("Votre prochaine étape professionnelle")}
                  </span>
                  <h2 className="mt-5 max-w-xl text-3xl font-semibold leading-tight sm:text-4xl">
                    {cours
                      ? t("Un prof qui avance avec vous.")
                      : t("Prenez confiance avant le vrai entretien.")}
                  </h2>
                  <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground">
                    {cours
                      ? t("Retrouvez vos cours, posez vos questions et progressez avec des exercices adaptés à vos réponses.")
                      : t("Un poste, votre parcours et un coach local : entraînez vos réponses, puis repartez avec des pistes concrètes.")}
                  </p>
                  <Button className="mt-6" icon={Play} onClick={() => setNouveau(true)}>
                    {cours ? t("Préparer un cours") : t("Préparer un entretien")}
                  </Button>
                </div>
                <div className="relative mx-auto flex w-48 flex-col items-center">
                  <AvatarCoach style={cours ? 'patient' : 'entretien'} className="w-44 text-accent" />
                  <div className="-mt-1 w-full rounded-2xl border border-border bg-background p-3 text-center shadow-sm">
                    <p className="text-sm font-semibold">
                      {cours ? t("Votre prof virtuel") : t("Votre coach d'entretien")}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {cours
                        ? t("Un concept. Un exemple. À vous de jouer.")
                        : t("Une question à la fois, sans pression.")}
                    </p>
                  </div>
                </div>
              </div>
            </section>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  n: '01',
                  titre: cours ? t("Apportez votre cours") : t("Choisissez votre poste"),
                  texte: cours
                    ? t("Un document ou simplement un sujet.")
                    : t("Votre offre et votre parcours comme point de départ.")
                },
                {
                  n: '02',
                  titre: cours ? t("Apprenez en échangeant") : t("Entraînez vos réponses"),
                  texte: cours
                    ? t("Des explications et des exercices à votre rythme.")
                    : t("À l'oral ou au clavier, avec une voix locale.")
                },
                {
                  n: '03',
                  titre: t("Voyez où progresser"),
                  texte: t("Un bilan concret et votre prochain exercice.")
                }
              ].map(e => <div key={e.n} className="flex gap-3 rounded-2xl border border-border bg-card p-4">
                <span className="text-lg font-semibold text-accent">
                  {e.n}
                </span>
                <div>
                  <h3 className="text-sm font-semibold">
                    {e.titre}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {e.texte}
                  </p>
                </div>
              </div>)}
            </div>
            {cours
              && <section className="space-y-4">
                <h2 className="text-xl font-semibold">
                  {t("À chacun son prof.")}
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {styles.map(x => <button
                    key={x.id}
                    type="button"
                    onClick={() => {
                      champProfil('style', x.id);
                      setNouveau(true);
                    }}
                    className="group rounded-2xl border border-border bg-card p-4 text-start transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <AvatarCoach
                      style={x.id}
                      className={`mx-auto mb-3 h-28 ${x.id === 'socratique'
                        ? 'text-info'
                        : x.id === 'pratique' ? 'text-warning' : 'text-accent'}`} />
                    <h3 className="text-sm font-semibold">
                      {x.nom}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      {x.detail}
                    </p>
                  </button>)}
                </div>
              </section>}
            <p className="text-xs text-muted-foreground">{tf("{0} séances terminées", terminees)}</p>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">
                {corbeille ? t("Corbeille") : (
                  cours ? t("Mes séances") : t("Mes entraînements")
                )}
              </h2>
              <Button variant="ghost" icon={corbeille ? MessageCircle : Trash2} onClick={() => setCorbeille(v => !v)}>
                {corbeille ? (
                  cours ? t("Mes séances") : t("Mes entraînements")
                ) : t("Corbeille")}
              </Button>
            </div>
            {!liste.some(x => Boolean(x.supprimeLe) === corbeille)
              && <div className="rounded-3xl border border-dashed border-border bg-card p-8 text-center">
                <AvatarCoach style={styleActif} className="mx-auto mb-3 h-24 w-20 text-accent" />
                <p className="font-medium">
                  {corbeille
                    ? t("La corbeille est vide.")
                    : t("Votre première séance commence ici.")}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {t("Vos séances enregistrées apparaîtront dans cet espace.")}
                </p>
              </div>}
            <div className="grid gap-4 sm:grid-cols-2">
              {liste.filter(x => Boolean(x.supprimeLe) === corbeille).map(x => <article key={x.id} className="space-y-3 rounded-2xl border border-border bg-card p-5">
                <AvatarCoach style={cours ? (x.profil?.style ?? 'patient') : 'entretien'} className="h-16 w-14 text-accent" />
                <h3 className="font-medium">
                  {x.nom}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {tf("{0} réponses sur {1} questions", x.tours.filter(y => y.reponse).length, x.nombre)}
                  {x.bilan ? ' · ' + t("Bilan disponible") : ''}
                </p>
                <div className="flex flex-wrap gap-2">
                  {corbeille
                    ? <>
                      <Button variant="secondary" icon={RotateCcw} disabled={occupe} onClick={() => statut(x, 'restaurer')}>
                        {t("Restaurer")}
                      </Button>
                      <Button variant="ghost" icon={Trash2} disabled={occupe} onClick={() => statut(x, 'supprimer')}>
                        {t("Supprimer définitivement")}
                      </Button>
                    </>
                    : <>
                      <Button variant="secondary" disabled={occupe} onClick={() => {
                        setSelection(x.id);
                        setReponse('');
                      }}>
                        {x.bilan ? t("Voir le bilan") : t("Reprendre")}
                      </Button>
                      <Button
                        variant="ghost"
                        icon={Trash2}
                        aria-label={t("Mettre à la corbeille")}
                        disabled={occupe}
                        onClick={() => statut(x, 'corbeille')} />
                    </>}
                </div>
              </article>)}
            </div>
          </>}
      </div>
    </main>
    {!oral && p && !p.bilan && !occupe && !p.enCours && tour && !tour.reponse
      && <footer className="shrink-0 border-t border-border p-4">
        <div className="mx-auto max-w-4xl">
          <Composer
            commandesCompetences={false}
            consignes={false}
            placeholder={t("Répondez à la question, au clavier ou au micro...")}
            value={reponse}
            onChange={v => setReponse(v.slice(0, 6000))}
            onSubmit={() => void envoyer()}
            sansModele
            sansPiecesJointes />
        </div>
      </footer>}
  </div>;
}
