import { useCallback, useEffect, useState } from "react";
import { Select } from "@/components/ui/Select";
import { useNavigate } from "react-router-dom";
import { Bot, BookMarked, CalendarClock, Check, ChevronDown, ChevronRight, CircleCheck, CircleX, FileText, Loader2, MessageSquare, Pause, Play, Plus, ShieldAlert, Trash2 } from "lucide-react";
import {
  creerTache,
  decrireRythme,
  listerAgentsPossibles,
  joursSemaine,
  lancerTache,
  listerTaches,
  modifierTache,
  nomDuFichier,
  possibilitesRapport,
  supprimerTache,
  telechargerPdf,
  type AgentPossible,
  type Execution,
  type PossibilitesRapport,
  type Rythme,
  type TacheProgrammee,
} from "@/lib/tachesProgrammees";
import { createSession, updateSession } from "@/lib/store/sessions";
import { newId } from "@/lib/store/storage";
import { currentUser } from "@/lib/store/identity";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { formaterDate } from "@/lib/formats";
import { locale, t, tf } from "@/lib/i18n";
import { branding } from "@/config/branding";

/**
 * Les tâches programmées : une consigne, un rythme, et l'instance l'exécute
 * avec les outils de la personne, fenêtre fermée ou non
 * (gateway/src/tachesProgrammees.ts). Demandé par Medhi le 26/09/2026,
 * « comme le fait Claude ». Elles se créent ici, ou depuis un Chat
 * (« tous les lundis à 8 h, résume mes mails »), après une carte d'accord.
 */

type TypeRythme = Rythme["type"];

/** Le rapport PDF, tel que le formulaire le tient (08/12/2026). */
type Rapport = { actif: boolean; dossier: string; envoyerA: string };
const sansRapport: Rapport = { actif: false, dossier: "", envoyerA: "" };

const vide = { titre: "", consigne: "", type: "jour" as TypeRythme, jourSemaine: 1, jourMois: 1, heure: "08:00", outils: true, memoire: true, agentId: "", rapport: sansRapport };

/** Ce qui part vers l'instance : `null` retire le rapport. */
const rapportEnvoye = (r: Rapport) => (r.actif ? { dossier: r.dossier.trim(), ...(r.envoyerA.trim() ? { envoyerA: r.envoyerA } : {}) } : null);

function rythmeDe(f: typeof vide): Rythme {
  if (f.type === "semaine") return { type: "semaine", jour: f.jourSemaine };
  if (f.type === "mois") return { type: "mois", jour: f.jourMois };
  return { type: f.type } as Rythme;
}

const quandLisible = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(locale(), { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
};


/** Qui fait la tâche : l'agent du Chat, ou l'un des agents de la personne. */
function ChoixAgent({ agents, valeur, onChange, disabled, compact }: { agents: AgentPossible[]; valeur: string; onChange: (id: string) => void; disabled?: boolean; compact?: boolean }) {
  // Un agent qu'on ne voit plus reste nommé tel quel : l'écran ne fait pas croire que la tâche a changé de mains.
  const inconnu = valeur && !agents.some((a) => a.id === valeur);
  return (
    <Select
      className={compact ? "w-[200px]" : "min-w-[180px]"}
      value={valeur}
      disabled={disabled}
      onChange={onChange}
      options={[
        { value: "", label: t("Agent du Chat") },
        ...agents.map((a) => ({ value: a.id, label: a.nom })),
        ...(inconnu ? [{ value: valeur, label: t("Agent introuvable") }] : []),
      ]}
    />
  );
}

/**
 * « Enregistrer le résultat en PDF » : un dossier parmi les emplacements
 * ouverts à l'agent, et des destinataires si Outlook peut envoyer. Grisé, avec
 * la raison, quand l'instance tourne sans l'application (pas de mise en page).
 */
function ChampsRapport({ valeur, onChange, possibles }: { valeur: Rapport; onChange: (r: Rapport) => void; possibles: PossibilitesRapport | null }) {
  const pdf = Boolean(possibles?.pdf);
  const mail = Boolean(possibles?.mail && possibles.administrateur);
  return (
    <div className="space-y-2">
      <label className={`flex items-start gap-2 text-sm ${pdf ? "text-foreground" : "text-muted-foreground"}`}>
        <input
          type="checkbox"
          className="mt-1"
          disabled={!pdf}
          checked={pdf && valeur.actif}
          onChange={(e) => onChange({ ...valeur, actif: e.target.checked, dossier: valeur.dossier || possibles?.principal || "" })}
        />
        <span>
          {t("Enregistrer le résultat en PDF")}{" "}
          <span className="text-muted-foreground">
            {pdf
              ? t("À chaque exécution réussie, un fichier daté (titre et date du jour), sans jamais écraser un rapport existant.")
              : t("Indisponible ici : la mise en page du PDF demande l'application ouverte sur la machine de l'instance.")}
          </span>
        </span>
      </label>
      {pdf && valeur.actif && (
        <div className="space-y-2 ps-6">
          <Field label={t("Dossier de destination")} hint={possibles?.dossiers.length ? tf("Dans l'un des emplacements ouverts à l'agent : {0}", possibles.dossiers.join(", ")) : undefined}>
            <Input value={valeur.dossier} onChange={(e) => onChange({ ...valeur, dossier: e.target.value })} placeholder={possibles?.principal ?? ""} />
          </Field>
          {mail ? (
            <Field
              label={t("Envoyer par mail à")}
              hint={t("Facultatif. Par Outlook, depuis un dossier situé dans le dossier de travail. Chaque envoi vous demande votre accord sur une carte ; sans réponse dans les deux minutes, le mail ne part pas.")}
            >
              <Input value={valeur.envoyerA} onChange={(e) => onChange({ ...valeur, envoyerA: e.target.value })} placeholder={t("adresse@exemple.fr, autre@exemple.fr")} />
            </Field>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t("L'envoi par mail du PDF passe par Outlook, branché avec le droit d'envoyer (Réglages, Connecteurs), et reste réservé à l'administrateur de l'instance.")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Le rapport d'une exécution : télécharger le PDF, ou dire pourquoi il manque, et ce qu'est devenu l'envoi. */
function RapportExecution({ tache, e, onErreur }: { tache: TacheProgrammee; e: Execution; onErreur: (m: string) => void }) {
  if (!e.pdf && !e.pdfErreur && !e.mail) return null;
  return (
    <div className="space-y-1 text-xs">
      {e.pdf && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={FileText}
            onClick={() => void telechargerPdf(tache.id, e.quand, e.pdf ?? "").then((m) => m && onErreur(m))}
          >
            {t("Télécharger le PDF")}
          </Button>
          <span className="min-w-0 truncate text-muted-foreground" title={e.pdf}>
            {tf("Enregistré sur la machine de l'instance : {0}", e.pdf)}
          </span>
        </div>
      )}
      {e.pdfErreur && <p className="text-warning">{tf("Rapport PDF non écrit : {0}", e.pdfErreur)}</p>}
      {e.mail && <p className={e.mail.ok ? "text-muted-foreground" : "text-warning"}>{e.mail.message}</p>}
    </div>
  );
}

/**
 * Le carnet d'une tâche (23/12/2026) : ce qu'elle retient d'une fois sur
 * l'autre. Les actions viennent de l'instance, pas de l'agent : la personne
 * peut comparer ce qu'il raconte à ce qui a été fait. Le compte rendu, lui,
 * est déjà affiché juste en dessous.
 */
function CarnetDeTache({ tache, occupe, onMemoire, onOublier }: { tache: TacheProgrammee; occupe: boolean; onMemoire: (v: boolean) => void; onOublier: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const faits = tache.carnet?.faits ?? [];
  const long = tache.rythme.type === "jusqu-au-bout";
  return (
    <div className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <button type="button" className="flex min-w-0 items-center gap-1.5 text-start" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
          {ouvert ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <BookMarked size={13} strokeWidth={1.75} className="shrink-0" />
          {tache.memoire ? tf("Carnet : {0} action(s) relevée(s)", faits.length) : t("Sans mémoire d'une fois sur l'autre")}
        </button>
        {!long && (
          <button type="button" className="text-foreground underline-offset-2 hover:underline disabled:opacity-50" disabled={occupe} onClick={() => onMemoire(!tache.memoire)}>
            {tache.memoire ? t("Ne plus se souvenir") : t("Se souvenir")}
          </button>
        )}
        {tache.carnet && (
          <button type="button" className="text-foreground underline-offset-2 hover:underline disabled:opacity-50" disabled={occupe} onClick={onOublier}>
            {t("Vider le carnet")}
          </button>
        )}
      </div>
      {ouvert && (
        <div className="mt-2 space-y-1">
          <p>{t("Ce que l'instance a relevé elle-même pendant les exécutions. L'agent le relit, avec son dernier compte rendu, mais ne peut pas l'écrire.")}</p>
          {faits.length === 0 && <p>{t("Aucune action relevée pour l'instant.")}</p>}
          <ul className="max-h-60 space-y-1 overflow-y-auto">
            {[...faits].reverse().map((f, i) => (
              <li key={`${f.le}-${i}`} className="flex min-w-0 items-start gap-1.5">
                {f.ok ? <CircleCheck size={13} strokeWidth={1.75} className="mt-0.5 shrink-0 text-success" /> : <CircleX size={13} strokeWidth={1.75} className="mt-0.5 shrink-0 text-warning" />}
                <span className="shrink-0">{formaterDate(new Date(f.le))}</span>
                <span className="min-w-0 break-words text-foreground" dir="auto">{f.texte}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function TachesProgrammees() {
  const navigate = useNavigate();
  const [taches, setTaches] = useState<TacheProgrammee[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [formulaire, setFormulaire] = useState<typeof vide | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState<string | null>(null);
  /** Les agents personnalisés (écran Agents) qu'on peut charger d'une tâche. */
  const [agents, setAgents] = useState<AgentPossible[]>([]);
  /** Ce que l'instance permet pour les rapports PDF ; `null` tant que ce n'est pas lu (tout reste grisé). */
  const [possibles, setPossibles] = useState<PossibilitesRapport | null>(null);
  /** La tâche dont on modifie le rapport PDF, et le brouillon de ce rapport. */
  const [rapportEdite, setRapportEdite] = useState<{ id: string; rapport: Rapport } | null>(null);

  const relire = useCallback(async () => {
    const r = await listerTaches();
    // L'erreur d'une action reste affichée : la relecture qui suit ne l'efface plus (revue du 27/09/2026).
    if (r.ok) setTaches(r.valeur.taches);
    else setErreur(r.message);
  }, []);

  useEffect(() => {
    void listerAgentsPossibles().then((r) => r.ok && setAgents(r.valeur.agents));
    void possibilitesRapport().then((r) => r.ok && setPossibles(r.valeur));
  }, []);

  useEffect(() => {
    void relire();
    const minuterie = setInterval(() => void relire(), 20_000);
    return () => clearInterval(minuterie);
  }, [relire]);

  const enregistrer = async () => {
    if (!formulaire) return;
    setErreur(null);
    setEnCours("creation");
    const rapport = rapportEnvoye(formulaire.rapport);
    const r = await creerTache({ titre: formulaire.titre, consigne: formulaire.consigne, rythme: rythmeDe(formulaire), heure: formulaire.heure, outils: formulaire.outils, memoire: formulaire.memoire, ...(formulaire.agentId ? { agentId: formulaire.agentId } : {}), ...(rapport ? { rapport } : {}) });
    setEnCours(null);
    if (!r.ok) return setErreur(r.message);
    setFormulaire(null);
    await relire();
  };

  const action = async (id: string, fn: () => Promise<{ ok: boolean; message?: string }>) => {
    setErreur(null);
    setEnCours(id);
    const r = (await fn()) as { ok: boolean; message?: string };
    setEnCours(null);
    if (!r.ok) setErreur(r.message ?? t("La demande a échoué."));
    await relire();
  };

  /** Le compte rendu dans un Chat, pour y répondre ou poursuivre. */
  const ouvrirDansUnChat = (x: TacheProgrammee) => {
    const moi = currentUser();
    const derniere = x.executions[0];
    if (!moi || !derniere) return;
    const s = createSession({ owner: moi, title: x.titre, origin: "local" });
    updateSession(s.id, {
      messages: [
        { id: newId(), role: "user", content: `${x.titre}\n\n${x.consigne}`, createdAt: derniere.quand },
        { id: newId(), role: "assistant", content: derniere.resultat, createdAt: derniere.quand },
      ],
    });
    navigate(`/?c=${s.id}`);
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="flex items-start justify-between gap-4 px-6 pb-3 pt-6">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight text-foreground">{t("Tâches programmées")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("Une consigne et un rythme : l'instance les exécute avec vos outils, même fenêtre fermée. Vous pouvez aussi les demander dans un Chat.")}
          </p>
        </div>
        {!formulaire && (
          <Button icon={Plus} className="shrink-0 whitespace-nowrap" onClick={() => setFormulaire({ ...vide })}>
            {t("Nouvelle tâche programmée")}
          </Button>
        )}
      </div>

      <div className="space-y-3 px-6 pb-8">
        {erreur && (
          <InfoBox tone="warning" leading={<ShieldAlert size={15} strokeWidth={1.75} />}>
            {erreur}
          </InfoBox>
        )}

        {formulaire && (
          <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <Field label={t("Titre")}>
              <Input value={formulaire.titre} onChange={(e) => setFormulaire({ ...formulaire, titre: e.target.value })} placeholder={t("Revue des mails du lundi")} />
            </Field>
            <Field label={t("Consigne")} hint={tf("Ce que {0} doit faire à chaque fois, aussi précisément qu'à un collègue.", branding.name)}>
              <textarea
                className="min-h-[88px] w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                value={formulaire.consigne}
                onChange={(e) => setFormulaire({ ...formulaire, consigne: e.target.value })}
                placeholder={t("Résume mes mails de la semaine en signalant ceux qui attendent une réponse, puis liste mes rendez-vous des sept prochains jours.")}
              />
            </Field>
            <div className="flex flex-wrap items-end gap-3">
              <Field label={t("Rythme")}>
                <Select
                  className="min-w-[190px]"
                  value={formulaire.type}
                  onChange={(v) => setFormulaire({ ...formulaire, type: v as TypeRythme })}
                  options={[
                    { value: "jour", label: t("Chaque jour") },
                    { value: "jours-ouvres", label: t("Du lundi au vendredi") },
                    { value: "semaine", label: t("Chaque semaine") },
                    { value: "mois", label: t("Chaque mois") },
                    { value: "jusqu-au-bout", label: t("Une fois, jusqu'au bout") },
                  ]}
                />
              </Field>
              {formulaire.type === "semaine" && (
                <Field label={t("Jour")}>
                  <Select
                    className="min-w-[140px]"
                    value={String(formulaire.jourSemaine)}
                    onChange={(v) => setFormulaire({ ...formulaire, jourSemaine: Number(v) })}
                    options={[1, 2, 3, 4, 5, 6, 0].map((j) => ({ value: String(j), label: joursSemaine()[j] ?? "" }))}
                  />
                </Field>
              )}
              {formulaire.type === "mois" && (
                <Field label={t("Jour du mois")}>
                  <Select
                    className="min-w-[150px]"
                    value={String(formulaire.jourMois)}
                    onChange={(v) => setFormulaire({ ...formulaire, jourMois: Number(v) })}
                    options={[...Array.from({ length: 31 }, (_, k) => ({ value: String(k + 1), label: tf("Le {0}", String(k + 1)) })), { value: "-1", label: t("Le dernier jour") }]}
                  />
                </Field>
              )}
              {formulaire.type !== "jusqu-au-bout" && (
                <Field label={t("Heure")}>
                  <Input type="time" value={formulaire.heure} onChange={(e) => setFormulaire({ ...formulaire, heure: e.target.value })} />
                </Field>
              )}
              <Field label={t("Fait par")}>
                <ChoixAgent agents={agents} valeur={formulaire.agentId} onChange={(agentId) => setFormulaire({ ...formulaire, agentId })} />
              </Field>
            </div>
            {formulaire.type === "jusqu-au-bout" ? (
              <p className="text-xs text-muted-foreground">
                {t("Pour un travail trop gros pour une seule réponse. Il commence tout de suite et avance par passages : la consigne est relue mot pour mot à chaque fois, l'avancement est gardé, et une réponse demandée dans un Chat passe avant lui. Il s'arrête quand c'est fini, ou quand il a besoin de vous.")}
              </p>
            ) : (
              <label className="flex items-start gap-2 text-sm text-foreground">
                <input type="checkbox" className="mt-1" checked={formulaire.memoire} onChange={(e) => setFormulaire({ ...formulaire, memoire: e.target.checked })} />
                <span>
                  {t("Se souvenir d'une fois sur l'autre.")}{" "}
                  <span className="text-muted-foreground">{t("Le dernier compte rendu et les actions faites sont relus à l'exécution suivante, pour signaler ce qui a changé.")}</span>
                </span>
              </label>
            )}
            {agents.length === 0 && (
              <p className="text-xs text-muted-foreground">{t("Pour confier la tâche à un agent qui a ses propres instructions, créez-le d'abord dans l'écran Agents.")}</p>
            )}
            <label className="flex items-start gap-2 text-sm text-foreground">
              <input type="checkbox" className="mt-1" checked={formulaire.outils} onChange={(e) => setFormulaire({ ...formulaire, outils: e.target.checked })} />
              <span>
                {t("Avec mes outils (courrier, agenda, fichiers…).")}{" "}
                <span className="text-muted-foreground">{t("Ce qui modifie quelque chose attend votre accord, sauf au niveau « Tout approuver ».")}</span>
              </span>
            </label>
            <ChampsRapport possibles={possibles} valeur={formulaire.rapport} onChange={(rapport) => setFormulaire({ ...formulaire, rapport })} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setFormulaire(null)}>
                {t("Annuler")}
              </Button>
              <Button size="sm" icon={enCours === "creation" ? Loader2 : Check} disabled={enCours === "creation" || !formulaire.titre.trim() || !formulaire.consigne.trim()} onClick={() => void enregistrer()}>
                {t("Programmer")}
              </Button>
            </div>
          </div>
        )}

        {taches === null && !erreur && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 size={15} className="animate-spin" /> {t("Lecture des tâches programmées…")}
          </p>
        )}

        {taches && taches.length === 0 && !formulaire && (
          <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            <CalendarClock size={20} strokeWidth={1.75} className="mx-auto mb-2" />
            {t("Aucune tâche programmée. Créez-en une, ou demandez-la dans un Chat : « Tous les lundis à 8 h, résume mes mails de la semaine ».")}
          </div>
        )}

        {taches?.map((x) => {
          const derniere = x.executions[0];
          const deplie = ouverte === x.id;
          return (
            <div key={x.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-info/10 text-info">
                  <CalendarClock size={17} strokeWidth={1.75} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {x.titre}
                    {!x.active && (
                      <span className={x.etat === "terminee" ? "ms-2 text-xs text-success" : x.etat === "attente" ? "ms-2 text-xs text-warning" : "ms-2 text-xs text-muted-foreground"}>
                        {x.etat === "terminee" ? t("terminé") : x.etat === "attente" ? t("vous attend") : t("en pause")}
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {decrireRythme(x.rythme, x.heure)}
                    {x.rythme.type === "jusqu-au-bout"
                      ? x.passages
                        ? ` · ${tf("{0} passage(s)", x.passages)}`
                        : ""
                      : x.active
                        ? ` · ${tf("prochaine fois : {0}", quandLisible(x.prochaine))}`
                        : ""}
                  </p>
                  {x.etat === "attente" && x.raison && <p className="mt-1 text-xs text-warning">{x.raison}</p>}
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Bot size={13} strokeWidth={1.75} className="shrink-0" />
                    <span className="shrink-0">{t("Fait par")}</span>
                    <ChoixAgent
                      compact
                      agents={agents}
                      valeur={x.agentId ?? ""}
                      disabled={Boolean(enCours) || x.enCours}
                      onChange={(agentId) => void action(x.id, () => modifierTache(x.id, { agentId: agentId || null }))}
                    />
                  </div>
                  <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <FileText size={13} strokeWidth={1.75} className="shrink-0" />
                    <span className="min-w-0 truncate" title={x.rapport?.dossier}>
                      {x.rapport
                        ? x.rapport.envoyerA?.length
                          ? tf("Rapport PDF dans {0}, envoyé à {1}", x.rapport.dossier, x.rapport.envoyerA.join(", "))
                          : tf("Rapport PDF dans {0}", x.rapport.dossier)
                        : t("Sans rapport PDF")}
                    </span>
                    {rapportEdite?.id !== x.id && (
                      <button
                        type="button"
                        className="shrink-0 text-foreground underline-offset-2 hover:underline disabled:opacity-50"
                        disabled={Boolean(enCours) || x.enCours}
                        onClick={() => setRapportEdite({ id: x.id, rapport: x.rapport ? { actif: true, dossier: x.rapport.dossier, envoyerA: x.rapport.envoyerA?.join(", ") ?? "" } : { ...sansRapport } })}
                      >
                        {t("Modifier")}
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="ghost" size="sm" icon={enCours === x.id || x.enCours ? Loader2 : Play} disabled={Boolean(enCours) || x.enCours} onClick={() => void action(x.id, () => lancerTache(x.id))}>
                    {x.enCours ? t("En cours…") : t("Lancer maintenant")}
                  </Button>
                  <Button variant="ghost" size="sm" icon={x.active ? Pause : Play} disabled={Boolean(enCours)} onClick={() => void action(x.id, () => modifierTache(x.id, { active: !x.active }))}>
                    {x.active ? t("Mettre en pause") : t("Reprendre")}
                  </Button>
                  <Button variant="ghost" size="sm" icon={Trash2} disabled={Boolean(enCours)} onClick={() => void action(x.id, () => supprimerTache(x.id))}>
                    {t("Supprimer")}
                  </Button>
                </div>
              </div>
              {rapportEdite?.id === x.id && (
                <div className="mt-3 space-y-2 border-t border-border pt-3">
                  <ChampsRapport possibles={possibles} valeur={rapportEdite.rapport} onChange={(rapport) => setRapportEdite({ id: x.id, rapport })} />
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setRapportEdite(null)}>
                      {t("Annuler")}
                    </Button>
                    <Button
                      size="sm"
                      icon={enCours === x.id ? Loader2 : Check}
                      disabled={Boolean(enCours)}
                      onClick={() =>
                        void (async () => {
                          setErreur(null);
                          setEnCours(x.id);
                          const r = await modifierTache(x.id, { rapport: rapportEnvoye(rapportEdite.rapport) });
                          setEnCours(null);
                          if (!r.ok) return setErreur(r.message);
                          setRapportEdite(null);
                          await relire();
                        })()
                      }
                    >
                      {t("Enregistrer")}
                    </Button>
                  </div>
                </div>
              )}
              <CarnetDeTache
                tache={x}
                occupe={Boolean(enCours) || Boolean(x.enCours)}
                onMemoire={(memoire) => void action(x.id, () => modifierTache(x.id, { memoire }))}
                onOublier={() => void action(x.id, () => modifierTache(x.id, { carnet: null }))}
              />
              {derniere && (
                <div className="mt-3 border-t border-border pt-3">
                  <button type="button" className="flex w-full items-center gap-1.5 text-start text-xs text-muted-foreground" onClick={() => setOuverte(deplie ? null : x.id)}>
                    {deplie ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    {derniere.ok ? tf("Dernier compte rendu, le {0}", formaterDate(new Date(derniere.quand))) : tf("Dernière exécution en échec, le {0}", formaterDate(new Date(derniere.quand)))}
                    {derniere.agent ? ` · ${derniere.agent}` : ""}
                  </button>
                  {deplie && (
                    <div className="mt-2 space-y-2">
                      <p className="whitespace-pre-wrap text-sm text-foreground">{derniere.resultat}</p>
                      <RapportExecution tache={x} e={derniere} onErreur={setErreur} />
                      <Button variant="secondary" size="sm" icon={MessageSquare} onClick={() => ouvrirDansUnChat(x)}>
                        {t("Ouvrir dans un Chat")}
                      </Button>
                      {x.executions.slice(1).some((e) => e.pdf) && (
                        <div className="space-y-1 border-t border-border pt-2">
                          <p className="text-xs font-medium text-muted-foreground">{t("Rapports PDF précédents")}</p>
                          <ul className="space-y-0.5">
                            {x.executions.slice(1).filter((e) => e.pdf).map((e) => (
                              <li key={e.quand}>
                                <button
                                  type="button"
                                  className="flex min-w-0 items-center gap-1.5 text-start text-xs text-foreground underline-offset-2 hover:underline"
                                  title={e.pdf}
                                  onClick={() => void telechargerPdf(x.id, e.quand, e.pdf ?? "").then((m) => m && setErreur(m))}
                                >
                                  <FileText size={12} strokeWidth={1.75} className="shrink-0" />
                                  <span className="truncate">{`${formaterDate(new Date(e.quand))} · ${nomDuFichier(e.pdf ?? "")}`}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
