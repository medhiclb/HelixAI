import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarClock,
  CalendarPlus,
  Check,
  ClipboardList,
  Copy,
  FileText,
  Link2,
  ListChecks,
  Loader2,
  Mail,
  Mic,
  Plus,
  Send,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/cn";
import { formaterDateHeure } from "@/lib/formats";
import { createTask } from "@/lib/store/tasks";
import { useUtilisateurCourant } from "@/lib/store/identity";
import { copierTexte } from "@/lib/pressePapiers";
import { nomDuPays } from "@/lib/fournisseurs";
import { GABARITS, nomGabarit, titreRubrique, type Gabarit } from "@/lib/reunions";
import {
  agendaAVenir,
  chargerRendezVous,
  creerRendezVous,
  envoyerCourrielSuite,
  lireRendezVous,
  modifierRendezVous,
  modifierReglagesRendezVous,
  nomTypeLien,
  noterTachesCreees,
  preparerFiche,
  redigerSuite,
  sourcesPossibles,
  supprimerRendezVous,
  type EvenementAgenda,
  type ReglagesRendezVous,
  type RendezVous,
  type SourcesPossibles,
  type TypeLien,
} from "@/lib/rendezVous";
import { t, tf } from "@/lib/i18n";

/**
 * Rendez-vous métier (15/12/2026, gateway/src/rendezVous.ts) : la vue
 * « Rendez-vous » de la page Réunions, avec Avant, Pendant et Après.
 *
 * Placée dans Réunions plutôt qu'ailleurs : c'est là que le rendez-vous
 * s'enregistre et que son compte rendu se rédige (mêmes gabarits), et
 * l'agenda de l'instance n'a pas d'écran à lui. Tout ce qu'un modèle rédige
 * ici porte « à relire » ; les tâches ne naissent qu'au clic, le courriel ne
 * part qu'au second clic, après avoir montré ce qui partira.
 */

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const ADRESSE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** Une date ISO pour un champ « datetime-local » (heure du poste), et l'inverse. */
const versChamp = (iso: string) => {
  const d = new Date(iso);
  const deux = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}T${deux(d.getHours())}:${deux(d.getMinutes())}`;
};
const depuisChamp = (v: string) => (v && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : "");

function Redacteur({ modele, origine, pays, quand }: { modele: string; origine: "local" | "agence"; pays?: string; quand: string }) {
  return (
    <p className="text-xs text-muted-foreground">
      {origine === "local"
        ? tf("Rédigé par {0}, sur la machine, le {1}.", modele, formaterDateHeure(quand))
        : tf("Rédigé par {0} ({1}), le {2}.", modele, pays ? nomDuPays(pays) : t("fourni par le prestataire"), formaterDateHeure(quand))}
    </p>
  );
}

function ARelire({ children }: { children: string }) {
  return (
    <InfoBox tone="warning" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
      <strong>{t("À relire.")}</strong> {children}
    </InfoBox>
  );
}

function Liste({ titre, elements, vide }: { titre: string; elements: string[]; vide: string }) {
  return (
    <section>
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{titre}</h3>
      {elements.length === 0 ? (
        <p className="mt-1.5 text-sm text-muted-foreground">{vide}</p>
      ) : (
        <ul className="mt-1.5 list-disc space-y-1 ps-5 text-sm text-foreground">
          {elements.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */

export function RendezVousVue({ onEnregistrer }: { onEnregistrer: () => void }) {
  const [liste, setListe] = useState<RendezVous[] | null>(null);
  const [reglages, setReglages] = useState<ReglagesRendezVous | null>(null);
  const [agendaBranche, setAgendaBranche] = useState(false);
  const [evenements, setEvenements] = useState<EvenementAgenda[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [nouveau, setNouveau] = useState<Partial<EvenementAgenda> | null>(null);

  const charger = useCallback(async () => {
    try {
      const e = await chargerRendezVous();
      setListe(e.rendezVous);
      setReglages(e.reglages);
      setAgendaBranche(e.agenda);
      if (e.agenda) setEvenements(await agendaAVenir().catch(() => []));
      setErreur(null);
    } catch (err) {
      setErreur(message(err));
    }
  }, []);
  useEffect(() => {
    void charger();
  }, [charger]);

  if (ouvert) return <DetailRendezVous id={ouvert} onRetour={() => { setOuvert(null); void charger(); }} onEnregistrer={onEnregistrer} />;

  const deja = new Set((liste ?? []).map((r) => r.evenement).filter(Boolean));
  const maintenant = Date.now();
  const aVenir = (liste ?? []).filter((r) => Date.parse(r.debut) >= maintenant - 3 * 3_600_000);
  const passes = (liste ?? []).filter((r) => Date.parse(r.debut) < maintenant - 3 * 3_600_000).reverse();

  return (
    <div className="mt-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          {t("Avant un rendez-vous, reliez-y le dossier, les documents, les Chats ou les comptes rendus précédents : une fiche de préparation en est tirée, à partir de ces éléments seulement. Après, le compte rendu, les tâches et le courriel de suite sont proposés, à relire.")}
        </p>
        <Button icon={Plus} onClick={() => setNouveau({})}>
          {t("Nouveau rendez-vous")}
        </Button>
      </div>

      {erreur && (
        <InfoBox tone="warning" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
          {erreur}
        </InfoBox>
      )}

      {reglages && (
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-foreground">{t("Préparer la veille les rendez-vous du lendemain")}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {tf("À partir de {0} h, les rendez-vous du lendemain auxquels vous avez relié des éléments sont préparés par le modèle de la machine, et par lui seul : sans modèle local, la fiche attend.", reglages.heureVeille)}
              </p>
            </div>
            <Switch
              checked={reglages.preparationVeille}
              label={t("Préparer la veille les rendez-vous du lendemain")}
              onChange={(v) => void modifierReglagesRendezVous({ preparationVeille: v }).then(setReglages).catch((err) => setErreur(message(err)))}
            />
          </div>
        </div>
      )}

      {agendaBranche && evenements.filter((e) => !deja.has(e.evenement)).length > 0 && (
        <section>
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            <CalendarClock size={15} strokeWidth={1.75} /> {t("Dans l'agenda")}
          </h2>
          <ul className="mt-2 divide-y divide-border rounded-2xl border border-border bg-card">
            {evenements
              .filter((e) => !deja.has(e.evenement))
              .slice(0, 12)
              .map((e) => (
                <li key={e.evenement} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{e.titre || t("Sans titre")}</p>
                    <p className="text-xs text-muted-foreground">{formaterDateHeure(e.debut)}{e.lieu ? ` · ${e.lieu}` : ""}</p>
                  </div>
                  <Button size="sm" variant="secondary" icon={CalendarPlus} onClick={() => setNouveau(e)}>
                    {t("Préparer")}
                  </Button>
                </li>
              ))}
          </ul>
        </section>
      )}

      {!liste && !erreur ? (
        <div className="flex justify-center py-10 text-muted-foreground">
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : (liste ?? []).length === 0 ? (
        <p className="rounded-2xl bg-muted/40 px-6 py-10 text-center text-sm text-muted-foreground">
          {t("Aucun rendez-vous préparé pour l'instant.")}
        </p>
      ) : (
        <>
          {[
            { titre: t("À venir"), elements: aVenir },
            { titre: t("Passés"), elements: passes },
          ]
            .filter((g) => g.elements.length > 0)
            .map((g) => (
              <section key={g.titre}>
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{g.titre}</h2>
                <ul className="mt-2 divide-y divide-border rounded-2xl border border-border bg-card">
                  {g.elements.map((r) => (
                    <li key={r.id}>
                      <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-muted/50" onClick={() => setOuvert(r.id)}>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-foreground">{r.titre}</span>
                          <span className="block text-xs text-muted-foreground">
                            {formaterDateHeure(r.debut)} · {nomGabarit(r.gabarit)}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-wrap gap-1.5 text-xs">
                          {r.fiche && <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">{t("Fiche prête")}</span>}
                          {r.compteRendu && <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">{t("Compte rendu")}</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </>
      )}

      {nouveau && (
        <ModalNouveau
          depart={nouveau}
          onFermer={() => setNouveau(null)}
          onCree={(r) => {
            setNouveau(null);
            setOuvert(r.id);
          }}
        />
      )}
    </div>
  );
}

function ModalNouveau({ depart, onFermer, onCree }: { depart: Partial<EvenementAgenda>; onFermer: () => void; onCree: (r: RendezVous) => void }) {
  const [titre, setTitre] = useState(depart.titre ?? "");
  const [debut, setDebut] = useState(depart.debut ? versChamp(depart.debut) : "");
  const [gabarit, setGabarit] = useState<Gabarit>("client");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const creer = async () => {
    setEnvoi(true);
    try {
      onCree(
        await creerRendezVous({
          titre: titre.trim(),
          debut: depuisChamp(debut),
          gabarit,
          ...(depart.fin ? { fin: depart.fin } : {}),
          ...(depart.lieu ? { lieu: depart.lieu } : {}),
          ...(depart.participants ? { participants: depart.participants } : {}),
          ...(depart.evenement ? { evenement: depart.evenement } : {}),
        }),
      );
    } catch (err) {
      setErreur(message(err));
      setEnvoi(false);
    }
  };
  return (
    <Modal open onClose={onFermer} size="md">
      <h2 className="text-lg font-semibold text-foreground">{t("Nouveau rendez-vous")}</h2>
      <div className="mt-4 space-y-4">
        <Field label={t("Titre")}>
          <Input value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={120} placeholder={t("Rendez-vous avec…")} />
        </Field>
        <Field label={t("Date et heure")}>
          <Input type="datetime-local" value={debut} onChange={(e) => setDebut(e.target.value)} />
        </Field>
        <Field label={t("Compte rendu")}>
          <Select value={gabarit} onChange={(v) => setGabarit(v as Gabarit)} options={GABARITS.map((g) => ({ value: g, label: nomGabarit(g) }))} />
        </Field>
        {erreur && <p className="text-sm text-destructive">{erreur}</p>}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onFermer}>
          {t("Annuler")}
        </Button>
        <Button onClick={() => void creer()} disabled={!depuisChamp(debut) || envoi}>
          {t("Créer")}
        </Button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */

function DetailRendezVous({ id, onRetour, onEnregistrer }: { id: string; onRetour: () => void; onEnregistrer: () => void }) {
  const [r, setR] = useState<RendezVous | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [onglet, setOnglet] = useState<"avant" | "pendant" | "apres">("avant");
  const [sources, setSources] = useState<SourcesPossibles | null>(null);

  const charger = useCallback(async () => {
    try {
      setR(await lireRendezVous(id));
      setErreur(null);
    } catch (err) {
      setErreur(message(err));
    }
  }, [id]);
  useEffect(() => {
    void charger();
    void sourcesPossibles().then(setSources).catch(() => undefined);
  }, [charger]);
  useEffect(() => {
    if (r) setOnglet(Date.parse(r.debut) < Date.now() ? "apres" : "avant");
    // Le premier chargement choisit l'onglet ; la suite le laisse à la personne.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r?.id]);
  const enCours = r?.etatFiche === "preparation" || r?.etatApres === "redaction";
  useEffect(() => {
    if (!enCours) return;
    const m = setInterval(() => void charger(), 3000);
    return () => clearInterval(m);
  }, [enCours, charger]);

  const agir = async (p: Promise<RendezVous>): Promise<boolean> => {
    try {
      setR(await p);
      setErreur(null);
      return true;
    } catch (err) {
      setErreur(message(err));
      return false;
    }
  };

  if (!r) {
    return (
      <div className="mt-5">
        <Button variant="ghost" icon={ArrowLeft} onClick={onRetour}>
          {t("Retour")}
        </Button>
        {erreur ? <p className="mt-4 text-sm text-destructive">{erreur}</p> : <Loader2 size={20} className="mt-6 animate-spin text-muted-foreground" />}
      </div>
    );
  }

  return (
    <div className="mt-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" icon={ArrowLeft} onClick={onRetour}>
          {t("Rendez-vous")}
        </Button>
        <IconButton
          icon={Trash2}
          label={t("Supprimer ce rendez-vous")}
          onClick={() => {
            if (window.confirm(t("Supprimer ce rendez-vous, sa fiche et son compte rendu ? Les éléments reliés ne sont pas touchés."))) {
              void supprimerRendezVous(r.id).then(onRetour).catch((err) => setErreur(message(err)));
            }
          }}
        />
      </div>
      <h2 className="mt-3 text-xl font-semibold text-foreground">{r.titre}</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">
        {formaterDateHeure(r.debut)}
        {r.lieu ? ` · ${r.lieu}` : ""}
      </p>
      {r.participants.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{r.participants.join(", ")}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">{t("Compte rendu")}</span>
        <Select
          className="w-72"
          value={r.gabarit}
          onChange={(v) => void agir(modifierRendezVous(r.id, { gabarit: v }))}
          options={GABARITS.map((g) => ({ value: g, label: nomGabarit(g) }))}
        />
      </div>

      {erreur && (
        <InfoBox tone="warning" className="mt-4" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
          {erreur}
        </InfoBox>
      )}

      <SegmentedTabs
        className="mt-5"
        options={[
          // « Avant » et « Après » seuls ont déjà un sens ailleurs (entraînement, comparaison) : leurs traductions ne vont pas ici.
          { id: "avant", label: t("Avant le rendez-vous") },
          { id: "pendant", label: t("Pendant le rendez-vous") },
          { id: "apres", label: t("Après le rendez-vous") },
        ]}
        value={onglet}
        onChange={(v) => setOnglet(v as typeof onglet)}
      />
      {onglet === "avant" && <Avant r={r} sources={sources} agir={agir} />}
      {onglet === "pendant" && <Pendant r={r} sources={sources} agir={agir} onEnregistrer={onEnregistrer} />}
      {onglet === "apres" && <Apres r={r} sources={sources} agir={agir} />}
    </div>
  );
}

type Agir = (p: Promise<RendezVous>) => Promise<boolean>;

/** Notes gardées à la sortie du champ : rien ne part tant qu'on tape. */
function Notes({ valeur, onGarder, placeholder }: { valeur: string; onGarder: (v: string) => void; placeholder: string }) {
  const [v, setV] = useState(valeur);
  useEffect(() => setV(valeur), [valeur]);
  return <Textarea rows={6} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => v !== valeur && onGarder(v)} />;
}

function Avant({ r, sources, agir }: { r: RendezVous; sources: SourcesPossibles | null; agir: Agir }) {
  const [relier, setRelier] = useState(false);
  const f = r.fiche;
  return (
    <div className="mt-5 space-y-6">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t("Éléments reliés")}</h3>
          <Button size="sm" variant="secondary" icon={Link2} onClick={() => setRelier(true)} disabled={!sources}>
            {t("Relier des éléments")}
          </Button>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{t("La fiche est tirée de ces éléments et de vos notes, rien d'autre : aucun document, Chat ou courriel n'est cherché ailleurs.")}</p>
        {r.liens.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t("Aucun élément relié.")}</p>
        ) : (
          <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
            {r.liens.map((l) => (
              <li key={`${l.type}:${l.id}`} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 truncate">
                  <span className="text-muted-foreground">{nomTypeLien(l.type)} · </span>
                  {l.accessible ? l.nom : <em className="text-muted-foreground">{t("Plus accessible : il ne sera pas lu.")}</em>}
                </span>
                <IconButton
                  icon={X}
                  label={t("Retirer")}
                  onClick={() => void agir(modifierRendezVous(r.id, { liens: r.liens.filter((x) => !(x.type === l.type && x.id === l.id)).map(({ type, id }) => ({ type, id })) }))}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <Field label={t("Vos notes avant le rendez-vous")}>
        <Notes valeur={r.notesAvant} placeholder={t("Ce que vous savez déjà, ce que vous voulez aborder…")} onGarder={(v) => void agir(modifierRendezVous(r.id, { notesAvant: v }))} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button icon={r.etatFiche === "preparation" ? undefined : Sparkles} disabled={r.etatFiche === "preparation"} onClick={() => void agir(preparerFiche(r.id))}>
          {r.etatFiche === "preparation" ? (
            <>
              <Loader2 size={15} className="animate-spin" /> {t("Préparation de la fiche…")}
            </>
          ) : f ? (
            t("Préparer de nouveau")
          ) : (
            t("Préparer la fiche")
          )}
        </Button>
        {r.etatFiche === "erreur" && r.messageFiche && <p className="text-sm text-destructive">{r.messageFiche}</p>}
      </div>
      {f && (
        <div className="space-y-5 rounded-2xl border border-border bg-card p-5">
          <ARelire>{t("Fiche de préparation rédigée par un modèle à partir des éléments reliés : vérifiez-la avant de vous en servir.")}</ARelire>
          {f.automatique && <p className="text-xs text-muted-foreground">{t("Préparée seule la veille, par le modèle de la machine.")}</p>}
          <section>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t("Historique")}</h3>
            <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{f.historique || t("Rien de relevé.")}</p>
          </section>
          <Liste titre={t("Points à aborder")} elements={f.points} vide={t("Rien de relevé.")} />
          <Liste titre={t("Pièces manquantes ou à demander")} elements={f.pieces} vide={t("Rien de relevé.")} />
          <Liste titre={t("Questions ouvertes")} elements={f.questions} vide={t("Rien de relevé.")} />
          <div className="space-y-1 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">
              {tf("Lu : {0}.", f.sources.map((s) => (s.type === "notes" ? nomTypeLien("notes") : `${nomTypeLien(s.type)} « ${s.nom} »`)).join(", "))}
            </p>
            {f.ecartes > 0 && <p className="text-xs text-muted-foreground">{tf("{0} élément(s) écarté(s) : ils ne vous sont plus accessibles.", f.ecartes)}</p>}
            <Redacteur modele={f.modele} origine={f.origine} pays={f.pays} quand={f.redigeLe} />
          </div>
        </div>
      )}
      {relier && sources && (
        <ModalRelier
          sources={sources}
          rendezVousId={r.id}
          deja={r.liens.map(({ type, id }) => ({ type, id }))}
          onFermer={() => setRelier(false)}
          onRelier={(liens) => {
            setRelier(false);
            void agir(modifierRendezVous(r.id, { liens }));
          }}
        />
      )}
    </div>
  );
}

function ModalRelier({
  sources,
  rendezVousId,
  deja,
  onFermer,
  onRelier,
}: {
  sources: SourcesPossibles;
  rendezVousId: string;
  deja: { type: TypeLien; id: string }[];
  onFermer: () => void;
  onRelier: (liens: { type: TypeLien; id: string }[]) => void;
}) {
  const [type, setType] = useState<TypeLien>("document");
  const [q, setQ] = useState("");
  const [choisis, setChoisis] = useState(new Set(deja.map((l) => `${l.type}:${l.id}`)));
  const elements = useMemo(() => {
    const parType: Record<TypeLien, { id: string; nom: string }[]> = {
      document: sources.documents,
      chat: sources.chats,
      reunion: sources.reunions,
      projet: sources.projets,
      rendezVous: sources.rendezVous.filter((x) => x.id !== rendezVousId).map((x) => ({ id: x.id, nom: `${x.nom} (${formaterDateHeure(x.debut)})` })),
    };
    const cherche = q.trim().toLowerCase();
    return parType[type].filter((e) => !cherche || e.nom.toLowerCase().includes(cherche)).slice(0, 100);
  }, [sources, type, q, rendezVousId]);
  const basculer = (cle: string) => {
    const n = new Set(choisis);
    if (n.has(cle)) n.delete(cle);
    else n.add(cle);
    setChoisis(n);
  };
  return (
    <Modal open onClose={onFermer} size="lg">
      <h2 className="text-lg font-semibold text-foreground">{t("Relier des éléments au rendez-vous")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("Seuls les éléments que vous voyez sont proposés. Ce que vous reliez sera lu par le modèle pour préparer la fiche.")}</p>
      <SegmentedTabs
        className="mt-4"
        size="sm"
        options={(["document", "chat", "reunion", "projet", "rendezVous"] as TypeLien[]).map((x) => ({ id: x, label: nomTypeLien(x) }))}
        value={type}
        onChange={(v) => setType(v as TypeLien)}
      />
      <SearchInput containerClassName="mt-3" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Chercher")} />
      <ul className="mt-3 max-h-80 divide-y divide-border overflow-y-auto rounded-xl border border-border">
        {elements.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">{t("Rien à relier ici.")}</li>}
        {elements.map((e) => {
          const cle = `${type}:${e.id}`;
          return (
            <li key={cle}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50">
                <input type="checkbox" checked={choisis.has(cle)} onChange={() => basculer(cle)} />
                <span className="min-w-0 truncate">{e.nom || t("Sans titre")}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onFermer}>
          {t("Annuler")}
        </Button>
        <Button
          icon={Check}
          disabled={choisis.size > 20}
          onClick={() =>
            onRelier(
              [...choisis].map((c) => {
                const i = c.indexOf(":");
                return { type: c.slice(0, i) as TypeLien, id: c.slice(i + 1) };
              }),
            )
          }
        >
          {choisis.size > 20 ? t("Vingt éléments au plus") : t("Relier")}
        </Button>
      </div>
    </Modal>
  );
}

function ChoixEnregistrement({ r, sources, agir }: { r: RendezVous; sources: SourcesPossibles | null; agir: Agir }) {
  return (
    <Field label={t("Enregistrement du rendez-vous (Réunions)")}>
      <Select
        value={r.reunionId ?? ""}
        onChange={(v) => void agir(modifierRendezVous(r.id, { reunionId: v || null }))}
        options={[{ value: "", label: t("Aucun") }, ...(sources?.reunions ?? []).map((x) => ({ value: x.id, label: x.nom }))]}
      />
    </Field>
  );
}

function Pendant({ r, sources, agir, onEnregistrer }: { r: RendezVous; sources: SourcesPossibles | null; agir: Agir; onEnregistrer: () => void }) {
  return (
    <div className="mt-5 space-y-5">
      {r.fiche && r.fiche.points.length > 0 && <Liste titre={t("Points à aborder")} elements={r.fiche.points} vide="" />}
      <div className="rounded-2xl border border-border bg-card p-4">
        <p className="text-sm text-foreground">{t("Enregistrez le rendez-vous dans Réunions (au micro ou par un fichier), puis reliez l'enregistrement ici. Ou tapez simplement vos notes.")}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t("Avant d'enregistrer, informez les personnes présentes que la conversation est enregistrée et transcrite.")}</p>
        <Button className="mt-3" size="sm" variant="secondary" icon={Mic} onClick={onEnregistrer}>
          {t("Aller aux enregistrements")}
        </Button>
      </div>
      <ChoixEnregistrement r={r} sources={sources} agir={agir} />
      <Field label={t("Notes du rendez-vous")}>
        <Notes valeur={r.notesApres} placeholder={t("Ce qui a été dit, convenu, demandé…")} onGarder={(v) => void agir(modifierRendezVous(r.id, { notesApres: v }))} />
      </Field>
    </div>
  );
}

function Apres({ r, sources, agir }: { r: RendezVous; sources: SourcesPossibles | null; agir: Agir }) {
  const moi = useUtilisateurCourant();
  const [cochees, setCochees] = useState<Set<number>>(new Set());
  const [a, setA] = useState(() => r.participants.flatMap((p) => p.match(ADRESSE) ?? []).join(", "));
  const [objet, setObjet] = useState(r.suivi?.courriel?.objet ?? "");
  const [corps, setCorps] = useState(r.suivi?.courriel?.corps ?? "");
  const [copie, setCopie] = useState<"pret" | "copie" | "refuse">("pret");
  const [confirmer, setConfirmer] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  useEffect(() => {
    setObjet(r.suivi?.courriel?.objet ?? "");
    setCorps(r.suivi?.courriel?.corps ?? "");
  }, [r.suivi?.redigeLe, r.suivi?.courriel?.objet, r.suivi?.courriel?.corps]);
  const cr = r.compteRendu;
  const restantes = (r.suivi?.taches ?? []).map((x, i) => ({ x, i })).filter(({ x }) => !x.creee);

  const creerTaches = async () => {
    const creees = [...cochees]
      .filter((i) => r.suivi?.taches[i] && !r.suivi.taches[i]!.creee)
      .map((i) => {
        const p = r.suivi!.taches[i]!;
        const tache = createTask(moi, {
          title: p.tache,
          description: [tf("Suite du rendez-vous « {0} ».", r.titre), p.qui ? tf("Personne citée : {0}.", p.qui) : "", p.echeance ? tf("Échéance citée : {0}.", p.echeance) : ""].filter(Boolean).join(" "),
        });
        return { indice: i, id: tache.id };
      });
    if (creees.length === 0) return;
    await agir(noterTachesCreees(r.id, creees));
    setCochees(new Set());
    setInfo(creees.length > 1 ? tf("{0} tâches ajoutées à Tâches.", creees.length) : t("Tâche ajoutée à Tâches."));
  };

  return (
    <div className="mt-5 space-y-6">
      <ChoixEnregistrement r={r} sources={sources} agir={agir} />
      {r.reunion && !r.reunion.aCompteRendu && <p className="-mt-3 text-xs text-muted-foreground">{t("Cet enregistrement n'a pas encore de compte rendu : sa transcription sera lue, si elle est prête.")}</p>}
      <Field label={t("Notes du rendez-vous")}>
        <Notes valeur={r.notesApres} placeholder={t("Ce qui a été dit, convenu, demandé…")} onGarder={(v) => void agir(modifierRendezVous(r.id, { notesApres: v }))} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button icon={r.etatApres === "redaction" ? undefined : ClipboardList} disabled={r.etatApres === "redaction"} onClick={() => void agir(redigerSuite(r.id))}>
          {r.etatApres === "redaction" ? (
            <>
              <Loader2 size={15} className="animate-spin" /> {t("Rédaction du compte rendu et du suivi…")}
            </>
          ) : cr ? (
            t("Rédiger de nouveau")
          ) : (
            t("Rédiger le compte rendu et le suivi")
          )}
        </Button>
        {r.etatApres === "erreur" && r.messageApres && <p className="text-sm text-destructive">{r.messageApres}</p>}
      </div>
      {info && (
        <InfoBox tone="muted" leading={<Check size={15} strokeWidth={1.75} />}>
          {info}
        </InfoBox>
      )}

      {cr && (
        <div className="space-y-5 rounded-2xl border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <FileText size={16} strokeWidth={1.75} /> {t("Compte rendu")}
          </h3>
          <ARelire>{cr.repris ? t("Compte rendu repris de l'enregistrement relié : vérifiez-le avant de vous en servir.") : t("Brouillon rédigé par un modèle : vérifiez-le avant de vous en servir.")}</ARelire>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{cr.resume}</p>
          {(cr.rubriques ?? []).map((x) => (
            <Liste key={x.cle} titre={titreRubrique(x.cle)} elements={x.elements} vide={t("Rien de relevé.")} />
          ))}
          {cr.points.length > 0 && <Liste titre={t("Points clés")} elements={cr.points} vide="" />}
          {cr.decisions.length > 0 && <Liste titre={t("Décisions")} elements={cr.decisions} vide="" />}
          <Redacteur modele={cr.modele} origine={cr.origine} pays={cr.pays} quand={cr.redigeLe} />
        </div>
      )}

      {r.suivi && (
        <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <ListChecks size={16} strokeWidth={1.75} /> {t("Tâches de suivi proposées")}
          </h3>
          <ARelire>{t("Rien n'est créé tant que vous ne cochez pas et ne validez pas.")}</ARelire>
          {r.suivi.taches.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("Aucune tâche proposée.")}</p>
          ) : (
            <ul className="space-y-1.5">
              {r.suivi.taches.map((p, i) => (
                <li key={i} className="flex items-start gap-3 text-sm">
                  {p.creee ? (
                    <Check size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={cochees.has(i)}
                      onChange={() => {
                        const n = new Set(cochees);
                        if (n.has(i)) n.delete(i);
                        else n.add(i);
                        setCochees(n);
                      }}
                    />
                  )}
                  <span className={cn("text-foreground", p.creee && "text-muted-foreground")}>
                    {p.tache}
                    {p.qui ? ` · ${p.qui}` : ""}
                    {p.echeance ? ` · ${p.echeance}` : ""}
                    {p.creee ? ` (${t("ajoutée à Tâches")})` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {restantes.length > 0 && (
            <Button size="sm" icon={Check} disabled={cochees.size === 0} onClick={() => void creerTaches()}>
              {t("Créer les tâches cochées")}
            </Button>
          )}
        </div>
      )}

      {r.suivi?.courriel && (
        <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Mail size={16} strokeWidth={1.75} /> {t("Brouillon du courriel de suite")}
          </h3>
          <ARelire>{t("Brouillon rédigé par un modèle. Il n'est jamais envoyé seul : copiez-le dans votre messagerie, ou envoyez-le par la boîte de l'instance après l'avoir relu.")}</ARelire>
          {r.suivi.envoyeLe && <p className="text-sm text-muted-foreground">{tf("Envoyé le {0}.", formaterDateHeure(r.suivi.envoyeLe))}</p>}
          <Field label={t("Destinataires")}>
            <Input value={a} onChange={(e) => setA(e.target.value)} placeholder="nom@exemple.fr" />
          </Field>
          <Field label={t("Objet")}>
            <Input value={objet} onChange={(e) => setObjet(e.target.value)} maxLength={250} />
          </Field>
          <Field label={t("Texte")}>
            <Textarea rows={10} value={corps} onChange={(e) => setCorps(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={Copy}
              onClick={() => void copierTexte(`${objet}\n\n${corps}`).then((ok) => setCopie(ok ? "copie" : "refuse"))}
            >
              {copie === "copie" ? t("Copié") : copie === "refuse" ? t("Copie refusée") : t("Copier le brouillon")}
            </Button>
            {r.envoiPossible && (
              <Button size="sm" icon={Send} disabled={!a.trim() || !corps.trim()} onClick={() => setConfirmer(true)}>
                {t("Envoyer par la boîte de l'instance…")}
              </Button>
            )}
          </div>
        </div>
      )}

      {confirmer && (
        <Modal open onClose={() => setConfirmer(false)} size="lg">
          <h2 className="text-lg font-semibold text-foreground">{t("Envoyer ce courriel ?")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("Voici exactement ce qui partira, depuis la boîte de l'instance.")}</p>
          <dl className="mt-4 space-y-2 text-sm">
            <div>
              <dt className="text-muted-foreground">{t("Destinataires")}</dt>
              <dd className="text-foreground">{a}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("Objet")}</dt>
              <dd className="text-foreground">{objet}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("Texte")}</dt>
              <dd className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-foreground">{corps}</dd>
            </div>
          </dl>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmer(false)}>
              {t("Annuler")}
            </Button>
            <Button
              icon={Send}
              onClick={() => {
                setConfirmer(false);
                void agir(envoyerCourrielSuite(r.id, { a, objet, corps })).then((ok) => ok && setInfo(t("Courriel envoyé.")));
              }}
            >
              {t("Envoyer maintenant")}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default RendezVousVue;
