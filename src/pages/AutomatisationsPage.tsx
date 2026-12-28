import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Check, CircleSlash, FileSpreadsheet, FlaskConical, FolderInput, FolderSearch, HelpCircle, Loader2, Mail, Plus, Settings2, Table2, Trash2, Undo2, Workflow, X, Zap, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { InfoBox } from "@/components/ui/InfoBox";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import {
  activerAutomatisation,
  annulerRangement,
  chargerAutomatisations,
  corrigerLigne,
  enPhrase,
  enregistrerAutomatisation,
  essayerAutomatisation,
  supprimerAutomatisation,
  type Automatisation,
  type Essai,
  type EtatAutomatisations,
  type Reglage,
} from "@/lib/automatisations";
import { reglerBoite } from "@/lib/boiteReception";
import { nomDeFichier, telecharger } from "@/lib/fichierLocal";
import { selecteurDossier } from "@/lib/emplacementModeles";
import { formaterMomentCourt, useFormats } from "@/lib/formats";
import { enumerer, t, tf } from "@/lib/i18n";

/**
 * Services → Automatisations (24/12/2026) : quand il arrive ceci, si c'est cela,
 * faire ceci. Trois blocs reliés, qui se lisent de haut en bas ; puis, une fois
 * en marche, le tableau rempli et ce qui s'est passé à chaque fois.
 */

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Quelques départs : on choisit le plus proche, on ajuste. Personne ne part d'une page blanche. `poste` : un dossier de l'ordinateur peut être surveillé. */
const departs = (poste: boolean): { titre: string; detail: string; icone: LucideIcon; reglage: Reglage }[] => [
  ...(poste
    ? [
        {
          titre: t("Dossier surveillé sur cet ordinateur"),
          detail: t("Le dossier de votre scanner, par exemple : chaque nouveau document est lu, renommé et rangé."),
          icone: FolderSearch,
          reglage: {
            nom: t("Documents scannés"), active: true, quand: { type: "dossier" as const, chemin: "", dejaLa: false }, si: "",
            champs: [t("Type de document"), t("Date"), t("Émetteur")], ranger: null, classer: { sous: t("Rangés"), nom: `{${t("Date")}} {${t("Émetteur")}} {${t("Type de document")}}` }, tableau: true, prevenir: false,
          },
        },
      ]
    : []),
  {
    titre: t("Factures reçues par e-mail"),
    detail: t("Chaque facture est rangée et inscrite dans un tableau : fournisseur, numéro, date, montant."),
    icone: Mail,
    reglage: {
      nom: t("Factures reçues"), active: true, quand: { type: "mail", de: "", objet: "", piece: true }, si: t("une facture d'un fournisseur"),
      champs: [t("Fournisseur"), t("Numéro"), t("Date"), t("Montant TTC")], ranger: { dossier: null, nom: `{${t("Date")}} {${t("Fournisseur")}} {${t("Numéro")}}` }, tableau: true, prevenir: true,
    },
  },
  {
    titre: t("Candidatures reçues par e-mail"),
    detail: t("Les CV sont rangés, avec le nom, le poste visé et le téléphone de chaque personne."),
    icone: Mail,
    reglage: {
      nom: t("Candidatures"), active: true, quand: { type: "mail", de: "", objet: "", piece: true }, si: t("un CV ou une lettre de motivation"),
      champs: [t("Nom"), t("Poste visé"), t("Téléphone")], ranger: { dossier: null, nom: `CV {${t("Nom")}}` }, tableau: true, prevenir: true,
    },
  },
  {
    titre: t("Documents déposés dans un dossier"),
    detail: t("Un document arrive dans Fichiers : il est lu, renommé et rangé au bon endroit."),
    icone: FolderInput,
    reglage: {
      nom: t("Documents à ranger"), active: true, quand: { type: "fichier", dossier: null }, si: "",
      champs: [t("Type de document"), t("Date"), t("Émetteur")], ranger: null, tableau: true, prevenir: false,
    },
  },
];

export function AutomatisationsPage() {
  useFormats();
  const [params, setParams] = useSearchParams();
  const [etat, setEtat] = useState<EtatAutomatisations | null>(null);
  const [erreur, setErreur] = useState("");
  const [creation, setCreation] = useState<Reglage | null>(null);
  const ouverte = etat?.automatisations.find((a) => a.id === params.get("a")) ?? null;

  const charger = useCallback(async () => {
    try {
      setEtat(await chargerAutomatisations());
      setErreur("");
    } catch (e) {
      setErreur(message(e));
    }
  }, []);
  // Les passages se font tout seuls, dans l'instance : l'écran ouvert les montre sans qu'on recharge.
  useEffect(() => {
    void charger();
    const minuterie = window.setInterval(() => document.visibilityState === "visible" && void charger(), 10_000);
    return () => window.clearInterval(minuterie);
  }, [charger]);
  const ouvrir = (id: string | null) => setParams(id ? { a: id } : {});

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-6 p-5 pb-12 sm:p-8">
        <header className="space-y-3">
          {creation || ouverte ? (
            <button type="button" onClick={() => { setCreation(null); ouvrir(null); }} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
              {t("Automatisations")}
            </button>
          ) : (
            <Link to="/services" className="text-sm text-muted-foreground hover:text-foreground">{t("Services")}</Link>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="flex min-w-0 items-center gap-3 text-2xl font-semibold sm:text-3xl">
              <Workflow size={28} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
              <span className="min-w-0 break-words">{creation ? t("Nouvelle automatisation") : (ouverte?.nom ?? t("Automatisations"))}</span>
            </h1>
          </div>
          {!creation && !ouverte && (
            <p className="max-w-2xl text-sm text-muted-foreground">
              {t("Quand un e-mail ou un document arrive, il est lu par un modèle de cette instance, puis rangé et inscrit dans un tableau. Rien n'est envoyé ni supprimé.")}
            </p>
          )}
        </header>

        {erreur && <InfoBox tone="warning" leading={<AlertTriangle size={16} />}>{erreur}</InfoBox>}
        {!etat ? (
          !erreur && <Loader2 size={18} className="animate-spin text-muted-foreground" aria-label={t("Chargement…")} />
        ) : creation ? (
          <Editeur etat={etat} depart={creation} onFait={async (a) => { await charger(); setCreation(null); ouvrir(a.id); }} onChange={charger} />
        ) : ouverte ? (
          <Detail key={ouverte.id} a={ouverte} etat={etat} onChange={charger} onSupprimee={async () => { ouvrir(null); await charger(); }} />
        ) : (
          <>
            {etat.automatisations.length > 0 && (
              <ul className="space-y-3">
                {etat.automatisations.map((a) => <Carte key={a.id} a={a} etat={etat} onOuvrir={() => ouvrir(a.id)} onChange={charger} onErreur={setErreur} />)}
              </ul>
            )}
            <section className="space-y-3">
              <h2 className="text-sm font-medium text-muted-foreground">{etat.automatisations.length ? t("En créer une autre") : t("Par quoi commencer ?")}</h2>
              <div className={etat.poste ? "grid gap-3 sm:grid-cols-2" : "grid gap-3 sm:grid-cols-3"}>
                {departs(etat.poste === true).map((d) => (
                  <button key={d.titre} type="button" onClick={() => setCreation(d.reglage)} className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 text-start transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <d.icone size={20} strokeWidth={1.6} aria-hidden="true" className="text-accent" />
                    <span className="font-medium">{d.titre}</span>
                    <span className="text-xs leading-relaxed text-muted-foreground">{d.detail}</span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function Carte({ a, etat, onOuvrir, onChange, onErreur }: { a: Automatisation; etat: EtatAutomatisations; onOuvrir: () => void; onChange: () => Promise<void>; onErreur: (m: string) => void }) {
  const dernier = a.passages[0];
  const aVerifier = a.lignes.filter((l) => l.aVerifier.length > 0).length;
  return (
    <li className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
      <button type="button" onClick={onOuvrir} className="min-w-0 flex-1 space-y-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="block font-medium">{a.nom}</span>
        <span className="block text-sm text-muted-foreground">{enPhrase(a, etat.dossiers)}</span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
          {a.enAttente > 0 && <span className="inline-flex items-center gap-1 text-foreground"><Loader2 size={12} className="animate-spin" aria-hidden="true" />{tf("{0} en cours ou en attente", a.enAttente)}</span>}
          {a.tableau && <span>{tf("Lignes : {0}", a.lignes.length)}</span>}
          {aVerifier > 0 && <span className="text-foreground">{tf("{0} à vérifier", aVerifier)}</span>}
          {dernier ? <span>{tf("Dernier passage : {0}", formaterMomentCourt(dernier.quand))}</span> : <span>{t("Rien n'est encore arrivé")}</span>}
          {a.active && a.pause && <span className="inline-flex items-center gap-1 text-foreground"><AlertTriangle size={12} aria-hidden="true" />{t("En pause")}</span>}
          {dernier?.etat === "echec" && <span className="text-destructive">{t("en échec")}</span>}
        </span>
      </button>
      <Switch checked={a.active} label={tf("Activer {0}", a.nom)} onChange={(v) => void activerAutomatisation(a.id, v).then(onChange).catch((e) => onErreur(message(e)))} />
    </li>
  );
}

function Detail({ a, etat, onChange, onSupprimee }: { a: Automatisation; etat: EtatAutomatisations; onChange: () => Promise<void>; onSupprimee: () => Promise<void> }) {
  const [onglet, setOnglet] = useState(a.tableau ? "tableau" : "passages");
  const [erreur, setErreur] = useState("");
  const [confirmer, setConfirmer] = useState(false);
  const agir = (f: () => Promise<unknown>) => {
    setErreur("");
    void f().then(onChange).catch((e) => setErreur(message(e)));
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedTabs
          value={onglet}
          onChange={setOnglet}
          options={[
            ...(a.tableau ? [{ id: "tableau", label: t("Tableau"), icon: Table2 }] : []),
            { id: "passages", label: t("Ce qui s'est passé"), icon: Zap },
            { id: "reglages", label: t("Réglages"), icon: Settings2 },
          ]}
        />
        <label className="ms-auto flex items-center gap-2 text-sm">
          {a.active ? t("En marche") : t("Arrêtée")}
          <Switch checked={a.active} label={tf("Activer {0}", a.nom)} onChange={(v) => agir(() => activerAutomatisation(a.id, v))} />
        </label>
      </div>
      {erreur && <InfoBox tone="warning" leading={<AlertTriangle size={16} />}>{erreur}</InfoBox>}
      {a.active && <ReleveManquante r={a} etat={etat} onChange={onChange} />}
      {a.active && a.pause && <InfoBox tone="warning" leading={<AlertTriangle size={16} />}>{tf("En pause ({0}).", formaterMomentCourt(a.pause.depuis))} {a.pause.message} {t("La surveillance reprendra seule, sans rien oublier.")}</InfoBox>}
      {onglet === "tableau" && <Tableau a={a} agir={agir} />}
      {onglet === "passages" && <Passages a={a} agir={agir} annulable={etat.poste === true} />}
      {onglet === "reglages" && (
        <>
          <Editeur etat={etat} depart={a} id={a.id} onFait={onChange} onChange={onChange} />
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            {confirmer ? (
              <>
                <span className="text-sm">{t("Supprimer cette automatisation et son tableau ? Les fichiers rangés restent.")}</span>
                <Button size="sm" variant="destructive" onClick={() => void supprimerAutomatisation(a.id).then(onSupprimee).catch((e) => setErreur(message(e)))}>{t("Supprimer")}</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmer(false)}>{t("Annuler")}</Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setConfirmer(true)}>{t("Supprimer")}</Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Tableau({ a, agir }: { a: Automatisation; agir: (f: () => Promise<unknown>) => void }) {
  // Une colonne retirée des réglages garde ses valeurs déjà relevées à l'écran.
  const colonnes = [...new Set([...a.champs, ...a.lignes.flatMap((l) => Object.keys(l.valeurs))])];
  const lignes = [...a.lignes].reverse();
  const [edition, setEdition] = useState<{ ligne: string; champ: string; valeur: string } | null>(null);
  const exporter = async () => {
    const { classeurXlsx } = await import("@/lib/rendu/classeur");
    const tableau = { entete: [...colonnes, t("Document"), t("Reçu le"), t("À vérifier")], rangees: a.lignes.map((l) => [...colonnes.map((c) => l.valeurs[c] ?? ""), l.source, formaterMomentCourt(l.quand), l.aVerifier.join(", ")]) };
    telecharger(new Blob([classeurXlsx(tableau, t("Tableau")) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), nomDeFichier(a.nom, ".xlsx"));
  };
  const valider = () => {
    const e = edition;
    setEdition(null);
    if (e) agir(() => corrigerLigne(a.id, e.ligne, e.champ, e.valeur));
  };
  if (lignes.length === 0) {
    return <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t("Le tableau se remplira tout seul, une ligne par document reconnu.")}</p>;
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{t("Cliquez sur une valeur pour la corriger. Celles marquées d'un point d'interrogation ne se retrouvent pas telles quelles dans le document : vérifiez-les.")}</p>
        <Button size="sm" variant="secondary" icon={FileSpreadsheet} onClick={() => agir(exporter)}>{t("Excel")}</Button>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-start text-xs text-muted-foreground">
              {colonnes.map((c) => <th key={c} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-medium">{c}</th>)}
              <th scope="col" className="px-3 py-2 text-start font-medium">{t("Document")}</th>
              <th scope="col" className="px-3 py-2 text-start font-medium">{t("Reçu le")}</th>
              <th scope="col"><span className="sr-only">{t("Retirer la ligne")}</span></th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.id} className="border-b border-border/60 last:border-0">
                {colonnes.map((c) => {
                  const enEdition = edition?.ligne === l.id && edition.champ === c;
                  const douteux = l.aVerifier.includes(c);
                  return (
                    <td key={c} className="px-1.5 py-1 align-top">
                      {enEdition ? (
                        <Input autoFocus aria-label={c} className="min-w-32 px-1.5 py-1" value={edition.valeur} maxLength={200} onChange={(e) => setEdition({ ...edition, valeur: e.target.value })} onBlur={valider} onKeyDown={(e) => { if (e.key === "Enter") valider(); if (e.key === "Escape") setEdition(null); }} />
                      ) : (
                        <button type="button" title={douteux ? t("À vérifier : cette valeur ne se retrouve pas dans le document.") : t("Corriger")} onClick={() => setEdition({ ligne: l.id, champ: c, valeur: l.valeurs[c] ?? "" })} className={`flex min-h-7 w-full items-start gap-1 rounded-md px-1.5 py-1 text-start hover:bg-muted ${douteux ? "bg-warning/15" : ""}`}>
                          <span className="min-w-0 break-words">{l.valeurs[c] || <span className="text-muted-foreground">{t("absent")}</span>}</span>
                          {douteux && <HelpCircle size={13} className="mt-0.5 shrink-0" aria-label={t("À vérifier")} />}
                        </button>
                      )}
                    </td>
                  );
                })}
                <td className="max-w-48 truncate px-3 py-2 text-muted-foreground" title={l.source}>{l.source}</td>
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{formaterMomentCourt(l.quand)}</td>
                <td className="px-1 py-1"><IconButton icon={X} size={28} iconSize={14} label={t("Retirer la ligne")} onClick={() => agir(() => corrigerLigne(a.id, l.id))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const ETATS = { fait: Check, ecarte: CircleSlash, echec: AlertTriangle } as const;

function Passages({ a, agir, annulable }: { a: Automatisation; agir: (f: () => Promise<unknown>) => void; annulable: boolean }) {
  if (a.passages.length === 0) return <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t("Rien n'est encore arrivé depuis que cette automatisation est en marche.")}</p>;
  return (
    <ul className="space-y-2">
      {a.passages.map((p) => {
        const Icone = ETATS[p.etat];
        return (
          <li key={p.id} className="flex gap-3 rounded-xl border border-border bg-card p-3 text-sm">
            <Icone size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${p.etat === "echec" ? "text-destructive" : p.etat === "fait" ? "text-success" : "text-muted-foreground"}`} />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="flex flex-wrap justify-between gap-x-3"><span className="min-w-0 break-words font-medium">{p.source}</span><span className="text-xs text-muted-foreground">{formaterMomentCourt(p.quand)}</span></p>
              {p.etat === "ecarte" && <p className="text-muted-foreground">{t("Laissé de côté : ce n'est pas ce que vous attendez.")}</p>}
              {p.etapes.map((e, i) => <p key={i} className={e.ok ? "text-muted-foreground" : "text-foreground"}>{e.ok ? "" : `${t("Attention")} : `}{e.texte}</p>)}
              {annulable && p.deplacement?.etat === "fait" && (
                <Button size="sm" variant="ghost" icon={Undo2} aria-label={tf("Annuler le rangement de {0}", p.source)} title={t("Remettre le fichier à sa place, sous son nom d'origine")} onClick={() => agir(() => annulerRangement(a.id, p.id))}>{t("Annuler le rangement")}</Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Sans boîte branchée, ou relevée à la main seulement, rien n'arrive : c'est dit, avec le bouton qui le règle. */
function ReleveManquante({ r, etat, onChange }: { r: Reglage; etat: EtatAutomatisations; onChange: () => Promise<void> }) {
  const [erreur, setErreur] = useState("");
  if (r.quand.type !== "mail" || (etat.boite.branchee && etat.boite.releveMinutes > 0)) return null;
  return (
    <InfoBox tone="warning" leading={<Mail size={16} />}>
      {!etat.boite.branchee ? (
        <>{t("Aucune boîte e-mail n'est branchée : sans elle, rien ne peut arriver.")} <Link className="font-medium underline" to="/services/boite-reception">{t("Brancher ma boîte")}</Link></>
      ) : (
        <span className="flex flex-wrap items-center gap-2">
          {t("Votre boîte n'est relevée que lorsque vous le demandez.")}
          <Button size="sm" variant="secondary" onClick={() => void reglerBoite({ releveMinutes: 15 }).then(onChange).catch((e) => setErreur(message(e)))}>{t("La relever toutes les 15 minutes")}</Button>
        </span>
      )}
      {erreur && <span className="mt-1 block">{erreur}</span>}
    </InfoBox>
  );
}

/** Un bloc de la suite, relié au suivant par un trait. */
function Bloc({ titre, icone: Icone, dernier, children }: { titre: string; icone: LucideIcon; dernier?: boolean; children: ReactNode }) {
  return (
    <section className="flex gap-3 sm:gap-4">
      <div className="flex flex-col items-center">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent"><Icone size={17} aria-hidden="true" /></span>
        {!dernier && <span className="w-px flex-1 bg-border" aria-hidden="true" />}
      </div>
      <div className={`min-w-0 flex-1 space-y-4 rounded-2xl border border-border bg-card p-4 ${dernier ? "" : "mb-4"}`}>
        <h2 className="font-medium">{titre}</h2>
        {children}
      </div>
    </section>
  );
}

function Option({ titre, detail, active, onChange, children }: { titre: string; detail: string; active: boolean; onChange: (v: boolean) => void; children?: ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1"><p className="text-sm font-medium">{titre}</p><p className="text-xs text-muted-foreground">{detail}</p></div>
        <Switch checked={active} label={titre} onChange={onChange} />
      </div>
      {active && children}
    </div>
  );
}

/** Le dossier de l'ordinateur : par la fenêtre du système dans l'application, écrit à la main dans un navigateur. */
function DossierSurveille({ chemin, onChange }: { chemin: string; onChange: (c: string) => void }) {
  const choisir = selecteurDossier();
  return (
    <Field label={t("Dossier de cet ordinateur")} hint={t("Seuls les documents posés directement dans ce dossier sont lus, pas ceux de ses sous-dossiers.")}>
      <div className="flex gap-2">
        <Input dir="ltr" value={chemin} maxLength={1000} aria-label={t("Dossier de cet ordinateur")} placeholder={choisir ? t("Aucun dossier choisi") : t("Chemin complet du dossier")} onChange={(e) => onChange(e.target.value)} />
        {choisir && (
          <Button variant="secondary" icon={FolderSearch} className="shrink-0" onClick={() => void choisir({ titre: t("Dossier à surveiller"), message: t("Choisissez le dossier où arrivent vos documents."), bouton: t("Surveiller ce dossier") }).then((d) => d && onChange(d))}>{t("Choisir")}</Button>
        )}
      </div>
    </Field>
  );
}

function Editeur({ etat, depart, id = null, onFait, onChange }: { etat: EtatAutomatisations; depart: Reglage; id?: string | null; onFait: (a: Automatisation) => Promise<void> | void; onChange: () => Promise<void> }) {
  const [r, setR] = useState<Reglage>(() => ({ nom: depart.nom, active: depart.active, quand: depart.quand, si: depart.si, champs: depart.champs, ranger: depart.ranger, classer: depart.classer ?? null, tableau: depart.tableau, prevenir: depart.prevenir }));
  const [champ, setChamp] = useState("");
  const [occupe, setOccupe] = useState<"" | "essai" | "enregistrer">("");
  const [erreur, setErreur] = useState("");
  const [essai, setEssai] = useState<Essai | null>(null);
  const [enregistree, setEnregistree] = useState(false);
  const changer = (x: Partial<Reglage>) => { setR((v) => ({ ...v, ...x })); setEssai(null); setEnregistree(false); };
  const dossiers = [{ value: "", label: t("Fichiers (à la racine)") }, ...etat.dossiers.map((d) => ({ value: d.id, label: d.nom }))];
  const ajouter = () => {
    const c = champ.trim().replace(/[{}]/g, "").slice(0, 40);
    if (c && !r.champs.includes(c) && r.champs.length < etat.bornes.champs) changer({ champs: [...r.champs, c] });
    setChamp("");
  };
  const lancer = async (quoi: "essai" | "enregistrer") => {
    setOccupe(quoi);
    setErreur("");
    try {
      if (quoi === "essai") setEssai(await essayerAutomatisation(r));
      else {
        await onFait(await enregistrerAutomatisation(id, r));
        setEnregistree(true);
      }
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe("");
    }
  };
  const quand = r.quand;
  return (
    <div className="space-y-5">
      <Field label={t("Nom")}><Input value={r.nom} maxLength={80} onChange={(e) => changer({ nom: e.target.value })} /></Field>
      <div>
        <Bloc titre={t("Quand")} icone={Zap}>
          <Select
            value={quand.type}
            onChange={(v) => changer(v === "mail" ? { quand: { type: "mail", de: "", objet: "", piece: true }, classer: null } : v === "dossier" ? { quand: { type: "dossier", chemin: "", dejaLa: false }, ranger: null } : { quand: { type: "fichier", dossier: null }, classer: null })}
            options={[
              { value: "mail", label: t("Un e-mail arrive dans ma boîte") },
              { value: "fichier", label: t("Un document arrive dans un dossier de Fichiers") },
              ...(etat.poste || quand.type === "dossier" ? [{ value: "dossier", label: t("Un document arrive dans un dossier de cet ordinateur") }] : []),
            ]}
          />
          {quand.type === "mail" ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("Expéditeur contient")} hint={t("Vide : tout le monde.")}><Input value={quand.de} maxLength={120} placeholder="@fournisseur.fr" onChange={(e) => changer({ quand: { ...quand, de: e.target.value } })} /></Field>
                <Field label={t("Objet contient")} hint={t("Vide : tous les objets.")}><Input value={quand.objet} maxLength={120} onChange={(e) => changer({ quand: { ...quand, objet: e.target.value } })} /></Field>
              </div>
              <Option titre={t("Seulement avec une pièce jointe")} detail={t("PDF, Word, Excel, PowerPoint, texte ou photo, scans compris.")} active={quand.piece} onChange={(piece) => changer({ quand: { ...quand, piece } })} />
              <ReleveManquante r={r} etat={etat} onChange={onChange} />
            </>
          ) : quand.type === "dossier" ? (
            <>
              <DossierSurveille chemin={quand.chemin} onChange={(chemin) => changer({ quand: { ...quand, chemin } })} />
              <Option titre={t("Traiter aussi les documents déjà présents")} detail={t("Sinon, seuls ceux qui arrivent ensuite sont lus.")} active={quand.dejaLa} onChange={(dejaLa) => changer({ quand: { ...quand, dejaLa } })} />
            </>
          ) : (
            <Field label={t("Dossier")}><Select value={quand.dossier ?? ""} onChange={(v) => changer({ quand: { type: "fichier", dossier: v || null } })} options={dossiers} /></Field>
          )}
        </Bloc>
        <Bloc titre={t("Si c'est bien")} icone={HelpCircle}>
          <Field label={t("Décrivez ce que vous attendez")} hint={t("Le modèle lit le document et laisse de côté ce qui n'y ressemble pas. Vide : tout est gardé.")}>
            <Input value={r.si} maxLength={300} placeholder={t("une facture d'un fournisseur")} onChange={(e) => changer({ si: e.target.value })} />
          </Field>
          <Field label={t("Informations à relever")} hint={tf("{0} au plus. Chacune devient une colonne du tableau.", etat.bornes.champs)}>
            <div className="flex flex-wrap items-center gap-2">
              {r.champs.map((c) => (
                <span key={c} className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pe-1 ps-3 text-sm">
                  {c}
                  <button type="button" aria-label={tf("Retirer {0}", c)} className="rounded-full p-1 hover:bg-card" onClick={() => changer({ champs: r.champs.filter((x) => x !== c) })}><X size={12} /></button>
                </span>
              ))}
              {r.champs.length < etat.bornes.champs && (
                <span className="inline-flex items-center gap-1">
                  <Input className="w-44 py-1.5" value={champ} maxLength={40} aria-label={t("Information à ajouter")} placeholder={t("Ajouter…")} onChange={(e) => setChamp(e.target.value)} onBlur={ajouter} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouter(); } }} />
                  <IconButton icon={Plus} size={32} iconSize={15} label={t("Ajouter")} onClick={ajouter} />
                </span>
              )}
            </div>
          </Field>
        </Bloc>
        <Bloc titre={t("Faire")} icone={Check} dernier>
          {quand.type === "dossier" ? (
            <Option titre={t("Renommer et ranger le fichier")} detail={t("Dans un sous-dossier, sur cet ordinateur. Rien n'est effacé ni remplacé, et chaque rangement s'annule.")} active={Boolean(r.classer)} onChange={(v) => changer({ classer: v ? { sous: t("Rangés"), nom: "" } : null })}>
              {r.classer && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t("Sous-dossier")} hint={t("Créé s'il n'existe pas.")}><Input value={r.classer.sous} maxLength={80} aria-label={t("Sous-dossier")} onChange={(e) => changer({ classer: { nom: r.classer?.nom ?? "", sous: e.target.value } })} /></Field>
                  <Field label={t("Nom du fichier")} hint={r.champs.length ? tf("Vide : son nom d'origine. À insérer : {0}", enumerer(r.champs.map((c) => `{${c}}`))) : t("Vide : son nom d'origine.")}>
                    <Input value={r.classer.nom} maxLength={120} aria-label={t("Nom du fichier")} onChange={(e) => changer({ classer: { sous: r.classer?.sous ?? "", nom: e.target.value } })} />
                  </Field>
                </div>
              )}
            </Option>
          ) : <Option titre={t("Ranger le document")} detail={t("Dans un dossier de Fichiers, visible de vous seul sauf si vous le partagez.")} active={r.ranger !== null} onChange={(v) => changer({ ranger: v ? { dossier: null, nom: "" } : null })}>
            {r.ranger && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("Dossier")}><Select value={r.ranger.dossier ?? ""} onChange={(v) => changer({ ranger: { nom: r.ranger?.nom ?? "", dossier: v || null } })} options={dossiers} /></Field>
                <Field label={t("Nom du fichier")} hint={r.champs.length ? tf("Vide : son nom d'origine. À insérer : {0}", enumerer(r.champs.map((c) => `{${c}}`))) : t("Vide : son nom d'origine.")}>
                  <Input value={r.ranger.nom} maxLength={120} onChange={(e) => changer({ ranger: { dossier: r.ranger?.dossier ?? null, nom: e.target.value } })} />
                </Field>
              </div>
            )}
          </Option>}
          <Option titre={t("Remplir un tableau")} detail={t("Une ligne par document, à corriger d'un clic et à enregistrer en Excel.")} active={r.tableau} onChange={(tableau) => changer({ tableau })} />
          <Option titre={t("Me prévenir")} detail={t("Une notification dans l'application. Un échec est toujours signalé.")} active={r.prevenir} onChange={(prevenir) => changer({ prevenir })} />
        </Bloc>
      </div>
      {erreur && <InfoBox tone="warning" leading={<AlertTriangle size={16} />}>{erreur}</InfoBox>}
      {essai && (
        <InfoBox tone="muted" leading={<FlaskConical size={16} />}>
          <p className="font-medium text-foreground">{essai.correspond ? tf("« {0} » : reconnu. Voici ce qui serait fait, rien n'a été touché.", essai.source) : tf("« {0} » : laissé de côté, ce n'est pas ce que vous attendez.", essai.source)}</p>
          {essai.correspond && (
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {Object.entries(essai.valeurs).map(([c, v]) => [<dt key={c}>{c}</dt>, <dd key={`${c}-v`} className="text-foreground">{v || t("absent")}{essai.aVerifier.includes(c) && ` (${t("à vérifier")})`}</dd>])}
              {essai.nom && [<dt key="nom">{t("Nom du fichier")}</dt>, <dd key="nom-v" className="break-all text-foreground">{essai.nom}</dd>]}
            </dl>
          )}
          {essai.notes.map((n, i) => <p key={i} className="mt-1">{n}</p>)}
        </InfoBox>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button icon={occupe === "enregistrer" ? Loader2 : enregistree ? Check : undefined} disabled={occupe !== ""} onClick={() => void lancer("enregistrer")}>{id ? (enregistree ? t("Enregistré") : t("Enregistrer")) : t("Mettre en marche")}</Button>
        <Button variant="secondary" icon={occupe === "essai" ? Loader2 : FlaskConical} disabled={occupe !== ""} onClick={() => void lancer("essai")}>
          {occupe === "essai" ? t("Lecture en cours…") : quand.type === "mail" ? t("Essayer sur le dernier e-mail") : t("Essayer sur le dernier document")}
        </Button>
      </div>
    </div>
  );
}
