import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, Gauge, Image as ImageIcone, Loader2, Play, Plus, RotateCcw, Square, Trash2, Upload, X } from "lucide-react";
import { Card, SettingsPage } from "@/components/settings/SettingsShell";
import { ImageBanc } from "@/components/settings/ImageBanc";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { useModels } from "@/hooks/useModels";
import {
  agirBanc,
  ajouterQuestion,
  classer,
  cleQualite,
  enCsv,
  enregistrerFichier,
  fourchette,
  importerQuestions,
  lancerBanc,
  lireBancs,
  lireDetailBanc,
  nomGroupe,
  supprimerQuestion,
  taux,
  type Banc,
  type DetailBanc,
  type EtatBanc,
  type LigneClassement,
  type ModeQuestion,
  type Note,
  type OptionsBanc,
} from "@/lib/banc";
import { lignesImage } from "@/lib/imageBanc";
import { formaterDateHeure } from "@/lib/formats";
import { langue, locale, t, tf } from "@/lib/i18n";
import { cn } from "@/lib/cn";

/**
 * Réglages, « Banc d'essai » (25/12/2026) : lancer les mêmes épreuves sur
 * plusieurs modèles, suivre, comparer, et relire chaque réponse. L'instance
 * mesure et note (gateway/src/banc.ts) ; l'écran peut se fermer entre-temps.
 */

const pourcent = (x: number) => x.toLocaleString(locale(), { style: "percent", maximumFractionDigits: 0 });
const nombre = (x: number, decimales = 0) => x.toLocaleString(locale(), { maximumFractionDigits: decimales });
const secondes = (ms: number) => tf("{0} s", nombre(ms / 1000, ms < 10_000 ? 1 : 0));
const duree = (ms: number) => (ms < 90_000 ? secondes(ms) : tf("{0} min", nombre(ms / 60_000)));
const enMarche = (b: Banc) => b.statut === "encours" || b.statut === "attente";
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function nomStatut(s: Banc["statut"]): string {
  switch (s) {
    case "attente": return t("En attente");
    case "encours": return t("En cours");
    case "terminee": return t("Terminé");
    case "arretee": return t("Arrêté");
    case "interrompue": return t("Interrompu");
  }
}
function nomMode(m: ModeQuestion): string {
  switch (m) {
    case "contient": return t("La réponse contient");
    case "exact": return t("La réponse est exactement");
    case "nombre": return t("Le résultat est le nombre");
    case "juge": return t("Un modèle compare à");
  }
}
function nomRaison(r: string): string {
  if (r === "delai") return t("Trop lent : le délai est passé.");
  if (r === "refus") return t("Le moteur a refusé cette question.");
  if (r === "coupee") return t("Réponse trop longue : coupée avant la fin.");
  return r;
}
/** Ce qui distingue un réglage d'un autre, en clair. */
function nomReglage(b: Banc): string {
  const quoi = b.options.helix === "complet" ? t("Questions intégrées, complet") : b.options.helix === "rapide" ? t("Questions intégrées, rapide") : t("Sans les questions intégrées");
  return [quoi, b.options.helix ? (b.options.langue === "fr" ? "Français" : "English") : "", b.options.reflexion ? t("avec réflexion") : ""].filter(Boolean).join(", ");
}

export function BancEssaiSettings() {
  const [etat, setEtat] = useState<EtatBanc | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouvert, setOuvert] = useState<string | null>(null);

  const relire = useCallback(async () => {
    try {
      setEtat(await lireBancs());
      setErreur(null);
    } catch (e) {
      // Lecture ratée : on le dit, et ce qui était affiché reste.
      setErreur(message(e));
    }
  }, []);
  const vif = Boolean(etat?.ailleurs || etat?.bancs.some(enMarche));
  useEffect(() => {
    void relire();
    const minuterie = window.setInterval(() => { if (!document.hidden) void relire(); }, vif ? 2000 : 30_000);
    return () => clearInterval(minuterie);
  }, [relire, vif]);

  const agir = async (f: () => Promise<unknown>) => {
    try {
      await f();
      await relire();
    } catch (e) {
      setErreur(message(e));
    }
  };

  const actif = etat?.bancs.find(enMarche);
  return (
    <SettingsPage
      title={t("Banc d'essai")}
      subtitle={t("Les mêmes épreuves pour chaque modèle, mesurées sur cette machine : sa vitesse, et ce qu'il sait faire.")}
    >
      <div className="space-y-6">
        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        {!etat && !erreur && <p className="text-sm text-muted-foreground">{t("Chargement...")}</p>}
        {etat && (
          <>
            {etat.ailleurs && (
              <InfoBox tone="info">
                <span className="flex flex-wrap items-center gap-3">
                  {tf("Le banc d'essai d'une autre personne est en cours ({0} sur {1}). Le vôtre attendra son tour.", etat.ailleurs.fait, etat.ailleurs.total)}
                  {etat.ailleurs.id && (
                    <Button size="sm" variant="secondary" icon={Square} onClick={() => void agir(() => agirBanc(etat.ailleurs!.id!, "arreter"))}>
                      {t("Arrêter")}
                    </Button>
                  )}
                </span>
              </InfoBox>
            )}
            {actif ? <Avancement banc={actif} onArreter={() => agir(() => agirBanc(actif.id, "arreter"))} /> : <Lancement etat={etat} onLance={relire} />}
            <Classement etat={etat} />
            <Historique bancs={etat.bancs} onOuvrir={setOuvert} onAgir={agir} />
            <MesQuestions etat={etat} onChange={relire} />
            <p className="text-xs text-muted-foreground">
              {t("Une note se lit avec sa fourchette : sur peu de questions, un petit écart ne départage pas deux modèles. Les jeux publics GSM8K et MMLU sont connus de tous : un modèle a pu les voir à l'entraînement, et un tirage de quelques dizaines de questions ne se compare pas exactement aux chiffres publiés.")}
            </p>
          </>
        )}
      </div>
      {ouvert && <Detail id={ouvert} onFermer={() => setOuvert(null)} />}
    </SettingsPage>
  );
}

/* ------------------------------------ lancer ------------------------------------- */

function Lancement({ etat, onLance }: { etat: EtatBanc; onLance: () => Promise<void> }) {
  const { models, loading } = useModels();
  const [choisis, setChoisis] = useState<string[]>([]);
  const [vitesse, setVitesse] = useState(true);
  const [helix, setHelix] = useState<"non" | "rapide" | "complet">("rapide");
  const [langueBanc, setLangueBanc] = useState<"fr" | "en">(langue() === "fr" ? "fr" : "en");
  const [gsm8k, setGsm8k] = useState(0);
  const [mmlu, setMmlu] = useState(0);
  const [miennes, setMiennes] = useState(false);
  const [reflexion, setReflexion] = useState(false);
  const [juge, setJuge] = useState("");
  const [travail, setTravail] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const presents = choisis.filter((uid) => models.some((m) => m.uid === uid));
  const avecMiennes = miennes && etat.questions.length > 0;
  const jugeRequis = avecMiennes && etat.questions.some((q) => q.mode === "juge");
  const questions = (helix === "non" ? 0 : etat.domaines.length * etat.parDomaine[helix]) + gsm8k + mmlu + (avecMiennes ? etat.questions.length : 0);
  const distants = models.filter((m) => (presents.includes(m.uid) || (jugeRequis && juge === m.uid)) && (m.origine === "agence" || m.origine === "cle"));
  const pret = presents.length > 0 && (questions > 0 || vitesse) && (!jugeRequis || Boolean(juge)) && !travail;
  const basculer = (uid: string) => setChoisis((c) => (c.includes(uid) ? c.filter((x) => x !== uid) : [...c, uid]));

  const lancer = async () => {
    setTravail(true);
    setErreur(null);
    const options: OptionsBanc = { modeles: presents, vitesse, helix: helix === "non" ? null : helix, gsm8k, mmlu, miennes: avecMiennes, reflexion, langue: langueBanc, ...(jugeRequis ? { juge } : {}) };
    try {
      await lancerBanc(options);
      await onLance();
    } catch (e) {
      setErreur(message(e));
    } finally {
      setTravail(false);
    }
  };
  const tailles = [{ value: "0", label: t("Non") }, ...etat.taillesJeu.map((n) => ({ value: String(n), label: tf("{0} questions", n) }))];

  return (
    <Card>
      <h3 className="text-base font-semibold text-foreground">{t("Nouveau banc d'essai")}</h3>
      <div className="mt-4 grid gap-6 cq-lg:grid-cols-2">
        <div className="min-w-0">
          <p className="mb-2 text-sm font-medium text-foreground">{t("Modèles")}</p>
          {loading && <p className="text-sm text-muted-foreground">{t("Chargement...")}</p>}
          {!loading && models.length === 0 && <p className="text-sm text-muted-foreground">{t("Aucun modèle disponible.")}</p>}
          <ul className="max-h-72 space-y-0.5 overflow-y-auto">
            {models.map((m) => (
              <li key={m.uid}>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-muted">
                  <input
                    type="checkbox"
                    className="accent-primary"
                    checked={choisis.includes(m.uid)}
                    disabled={!choisis.includes(m.uid) && presents.length >= etat.bornes.modeles}
                    onChange={() => basculer(m.uid)}
                  />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere] text-foreground">{m.id}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {m.origine === "agence" || m.origine === "cle" ? (m.fournisseur ?? t("Cloud")) : m.sizeBytes ? tf("{0} Go", nombre(m.sizeBytes / 1e9, 1)) : t("Local")}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 space-y-4">
          <Ligne titre={t("Vitesse")} detail={t("Chargement, premier mot, débit d'écriture et de lecture.")}>
            <Switch checked={vitesse} onChange={setVitesse} label={t("Vitesse")} />
          </Ligne>
          <Ligne titre={t("Questions intégrées")} detail={tf("Huit domaines, du raisonnement au code exécuté. Rapide : {0} questions ; complet : {1}.", etat.domaines.length * etat.parDomaine.rapide, etat.domaines.length * etat.parDomaine.complet)}>
            <Select className="w-32" value={helix} onChange={(v) => setHelix(v as typeof helix)} options={[{ value: "non", label: t("Non") }, { value: "rapide", label: t("Rapide") }, { value: "complet", label: t("Complet") }]} />
          </Ligne>
          {helix !== "non" && (
            <Ligne titre={t("Langue des questions")}>
              <Select className="w-32" value={langueBanc} onChange={(v) => setLangueBanc(v as "fr" | "en")} options={[{ value: "fr", label: "Français" }, { value: "en", label: "English" }]} />
            </Ligne>
          )}
          <Ligne titre="GSM8K" detail={t("Problèmes de calcul, jeu public en anglais.")}>
            <Select className="w-40" value={String(gsm8k)} onChange={(v) => setGsm8k(Number(v))} options={tailles} />
          </Ligne>
          <Ligne titre="MMLU" detail={tf("Culture générale et métiers, à choix multiple, jeu public. Langue : {0}.", new Intl.DisplayNames([locale()], { type: "language" }).of(etat.mmluLangue) ?? etat.mmluLangue)}>
            <Select className="w-40" value={String(mmlu)} onChange={(v) => setMmlu(Number(v))} options={tailles} />
          </Ligne>
          <Ligne titre={t("Vos questions")} detail={etat.questions.length > 0 ? tf("{0} question(s), écrites plus bas.", etat.questions.length) : t("Ajoutez-en plus bas pour tester vos propres cas.")}>
            <Switch checked={avecMiennes} onChange={setMiennes} label={t("Vos questions")} disabled={etat.questions.length === 0} />
          </Ligne>
          {jugeRequis && (
            <Ligne titre={t("Modèle qui note")} detail={t("Il compare les réponses à celle que vous attendez, une fois tous les modèles passés.")}>
              <Select className="w-52" value={juge} onChange={setJuge} placeholder={t("Choisir")} options={models.map((m) => ({ value: m.uid, label: m.id }))} />
            </Ligne>
          )}
          <Ligne titre={t("Laisser réfléchir")} detail={t("Les modèles qui savent réfléchir le font avant de répondre : plus juste, nettement plus long.")}>
            <Switch checked={reflexion} onChange={setReflexion} label={t("Laisser réfléchir")} />
          </Ligne>
        </div>
      </div>
      {distants.length > 0 && (
        <InfoBox tone="warning" className="mt-4">
          {tf("Les questions partiront chez le fournisseur de {0}, qui peut les facturer.", distants.map((m) => m.id).join(", "))}
        </InfoBox>
      )}
      {(gsm8k > 0 || mmlu > 0) && <p className="mt-3 text-xs text-muted-foreground">{t("Le jeu public est téléchargé une fois (moins de 20 Mo), puis gardé sur la machine.")}</p>}
      {erreur && <InfoBox tone="warning" className="mt-4">{erreur}</InfoBox>}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button icon={travail ? Loader2 : Play} disabled={!pret} onClick={() => void lancer()}>
          {t("Lancer")}
        </Button>
        <span className="text-xs text-muted-foreground">
          {presents.length === 0
            ? t("Choisissez au moins un modèle.")
            : tf("{0} modèle(s), {1} question(s) chacun. Vous pouvez fermer cette page : le banc d'essai continue.", presents.length, questions)}
        </span>
      </div>
    </Card>
  );
}

function Ligne({ titre, detail, children }: { titre: string; detail?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{titre}</p>
        {detail && <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/* ------------------------------------ suivre -------------------------------------- */

function Avancement({ banc, onArreter }: { banc: Banc; onArreter: () => Promise<void> }) {
  const [arret, setArret] = useState(false);
  const part = banc.total > 0 ? banc.fait / banc.total : 0;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Loader2 size={16} className="animate-spin text-muted-foreground" />
          {banc.statut === "attente" ? t("Banc d'essai en attente de son tour") : t("Banc d'essai en cours")}
        </h3>
        <Button size="sm" variant="secondary" icon={Square} disabled={arret} onClick={() => { setArret(true); void onArreter().finally(() => setArret(false)); }}>
          {t("Arrêter")}
        </Button>
      </div>
      <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)} aria-label={t("Avancement")} className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${part * 100}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
        {tf("{0} sur {1}", banc.fait, banc.total)}
        {banc.etape && ` · ${banc.etape.modele} · ${nomGroupe(banc.etape.groupe)}`}
      </p>
      <ul className="mt-4 space-y-1.5 text-sm">
        {banc.modeles.map((m) => (
          <li key={m.uid} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="min-w-0 [overflow-wrap:anywhere] text-foreground">{m.nom}</span>
            <span className="text-xs text-muted-foreground">
              {m.statut === "echec" ? m.message : m.statut === "termine" ? tf("terminé en {0}", duree(m.dureeMs)) : m.statut === "encours" ? t("en cours") : t("en attente")}
              {m.vitesse && ` · ${tf("{0} jetons/s", nombre(m.vitesse.debit, 1))}`}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted-foreground">{t("Pour une mesure juste, évitez de vous servir d'un modèle de cette machine pendant ce temps.")}</p>
    </Card>
  );
}

/* ------------------------------------ comparer ------------------------------------- */

type Vue = "ensemble" | "domaines" | "vitesse";

function Classement({ etat }: { etat: EtatBanc }) {
  const [vue, setVue] = useState<Vue>("ensemble");
  const [choix, setChoix] = useState<string | null>(null);
  const reglages = useMemo(() => {
    const vus = new Map<string, string>();
    for (const b of etat.bancs) if (b.modeles.some((m) => m.statut === "termine") && !vus.has(cleQualite(b))) vus.set(cleQualite(b), nomReglage(b));
    return [...vus].map(([value, label]) => ({ value, label }));
  }, [etat.bancs]);
  if (reglages.length === 0) return null;
  const cle = reglages.some((r) => r.value === choix) ? choix! : reglages[0]!.value;
  const lignes = classer(etat.bancs, cle, etat.domaines, etat.parDomaine);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Gauge size={16} strokeWidth={1.75} className="text-muted-foreground" />
          {t("Classement")}
        </h3>
        <SegmentedTabs
          size="sm"
          value={vue}
          onChange={(v) => setVue(v as Vue)}
          options={[{ id: "ensemble", label: t("Vue d'ensemble") }, { id: "domaines", label: t("Par domaine") }, { id: "vitesse", label: t("Vitesse") }]}
        />
      </div>
      {reglages.length > 1 && <Select className="mt-3 max-w-sm" value={cle} onChange={setChoix} options={reglages} />}
      <div className="mt-4 overflow-x-auto">
        {vue === "ensemble" && <Ensemble lignes={lignes} />}
        {vue === "domaines" && <ParDomaine lignes={lignes} domaines={etat.domaines} />}
        {vue === "vitesse" && <Vitesses lignes={lignes} />}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{t("Le dernier résultat de chaque modèle, à réglage égal.")}</p>
    </Card>
  );
}

const entete = "py-1.5 pe-4 text-end text-xs font-medium text-muted-foreground";
const enteteDebut = "py-1.5 pe-4 text-start text-xs font-medium text-muted-foreground";
const case_ = "py-2 pe-4 text-end tabular-nums text-foreground";
const rien = <span className="text-muted-foreground">·</span>;
const Nom = ({ l }: { l: LigneClassement }) => <td className="min-w-40 py-2 pe-4 text-foreground [overflow-wrap:anywhere]">{l.nom}</td>;
const casse = (n?: Note) => {
  const v = taux(n);
  return v === null ? rien : <span title={tf("{0} sur {1}", n![0], n![1])}>{pourcent(v)}</span>;
};

function Ensemble({ lignes }: { lignes: LigneClassement[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr>
          <th className={enteteDebut}>{t("Modèle")}</th>
          <th className={enteteDebut}>{t("Questions intégrées")}</th>
          <th className={entete}>GSM8K</th>
          <th className={entete}>MMLU</th>
          <th className={entete}>{t("Vos questions")}</th>
          <th className={entete}>{t("Jetons/s")}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {lignes.map((l) => {
          const [bas, haut] = fourchette(...l.compte);
          return (
            <tr key={l.uid}>
              <Nom l={l} />
              <td className="py-2 pe-4">
                {l.global === null ? rien : (
                  <div className="flex items-center gap-2.5">
                    <div className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${l.global * 100}%` }} />
                    </div>
                    <span className="tabular-nums font-medium text-foreground">{pourcent(l.global)}</span>
                    <span className="whitespace-nowrap text-xs text-muted-foreground">{tf("{0} à {1}", pourcent(bas), pourcent(haut))}</span>
                  </div>
                )}
              </td>
              <td className={case_}>{casse(l.notes.gsm8k)}</td>
              <td className={case_}>{casse(l.notes.mmlu)}</td>
              <td className={case_}>{casse(l.notes.miennes)}</td>
              <td className={case_}>{l.vitesse ? nombre(l.vitesse.debit, 1) : rien}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Un modèle par colonne : les domaines se lisent en ligne, sans défiler sur un petit écran pour deux modèles. */
function ParDomaine({ lignes, domaines }: { lignes: LigneClassement[]; domaines: string[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr>
          <th className={enteteDebut}>{t("Domaine")}</th>
          {lignes.map((l) => <th key={l.uid} className={cn(entete, "max-w-40 [overflow-wrap:anywhere]")}>{l.nom}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {domaines.map((d) => {
          const meilleur = Math.max(...lignes.map((l) => taux(l.notes[d]) ?? -1));
          return (
            <tr key={d}>
              <td className="py-2 pe-4 text-foreground">{nomGroupe(d)}</td>
              {lignes.map((l) => (
                <td key={l.uid} className={cn(case_, lignes.length > 1 && taux(l.notes[d]) === meilleur && "font-semibold")}>{casse(l.notes[d])}</td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Vitesses({ lignes }: { lignes: LigneClassement[] }) {
  const mesures = lignes.filter((l) => l.vitesse).sort((a, b) => b.vitesse!.debit - a.vitesse!.debit);
  if (mesures.length === 0) return <p className="text-sm text-muted-foreground">{t("Aucune vitesse mesurée.")}</p>;
  const max = mesures[0]!.vitesse!.debit;
  return (
    <>
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className={enteteDebut}>{t("Modèle")}</th>
            <th className={enteteDebut}>{t("Écriture (jetons/s)")}</th>
            <th className={entete}>{t("Premier mot")}</th>
            <th className={entete}>{t("Premier mot, long texte")}</th>
            <th className={entete}>{t("Lecture (jetons/s)")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {mesures.map((l) => (
            <tr key={l.uid}>
              <Nom l={l} />
              <td className="py-2 pe-4">
                <div className="flex items-center gap-2.5">
                  <div className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(l.vitesse!.debit / max) * 100}%` }} />
                  </div>
                  <span className="tabular-nums font-medium text-foreground">{l.vitesse!.exacte ? "" : "≈ "}{nombre(l.vitesse!.debit, 1)}</span>
                </div>
              </td>
              <td className={case_}>{secondes(l.vitesse!.premierMotMs)}</td>
              <td className={case_}>{l.vitesse!.longPremierMotMs === undefined ? rien : secondes(l.vitesse!.longPremierMotMs)}</td>
              <td className={case_}>{l.vitesse!.lecture === undefined ? rien : nombre(l.vitesse!.lecture)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">{t("Un jeton vaut environ trois quarts de mot. Au-delà de 10 jetons par seconde, la réponse s'écrit plus vite qu'on ne la lit.")}</p>
    </>
  );
}

/* ------------------------------------ historique ------------------------------------ */

function Historique({ bancs, onOuvrir, onAgir }: { bancs: Banc[]; onOuvrir: (id: string) => void; onAgir: (f: () => Promise<unknown>) => Promise<void> }) {
  const [confirmer, setConfirmer] = useState<string | null>(null);
  const [image, setImage] = useState<Banc | null>(null);
  const passes = bancs.filter((b) => !enMarche(b));
  if (passes.length === 0) return null;
  return (
    <Card>
      <h3 className="text-base font-semibold text-foreground">{t("Vos bancs d'essai")}</h3>
      <ul className="mt-3 divide-y divide-border">
        {passes.map((b) => {
          const epreuves = [
            b.options.vitesse && t("Vitesse"),
            b.options.helix && nomReglage(b),
            b.options.gsm8k > 0 && `GSM8K ${b.options.gsm8k}`,
            b.options.mmlu > 0 && `MMLU ${b.options.mmlu}`,
            b.options.miennes && t("Vos questions"),
          ].filter(Boolean).join(" · ");
          const couts = b.modeles.filter((m) => m.cout);
          return (
            <li key={b.id} className="py-3">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-foreground [overflow-wrap:anywhere]">{b.modeles.map((m) => m.nom).join(", ")}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formaterDateHeure(b.createdAt)} · {nomStatut(b.statut)} · {epreuves}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {[b.machine.processeur, tf("{0} Go", nombre(b.machine.memoireGo)), b.machine.carte && [b.machine.carte, b.machine.carteGo && tf("{0} Go", nombre(b.machine.carteGo))].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}
                    {couts.map((m) => ` · ${tf("{0} : environ {1}", m.nom, m.cout!.montant.toLocaleString(locale(), { style: "currency", currency: m.cout!.devise, maximumFractionDigits: 4 }))}`)}
                  </p>
                  {b.message && <p className="mt-1 text-xs text-foreground">{b.message}</p>}
                  {b.modeles.filter((m) => m.statut === "echec").map((m) => (
                    <p key={m.uid} className="mt-1 text-xs text-destructive [overflow-wrap:anywhere]">{tf("{0} : {1}", m.nom, m.message ?? "")}</p>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(b.statut !== "terminee" || b.modeles.some((m) => m.statut === "echec")) && (
                    <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void onAgir(() => agirBanc(b.id, "reprendre"))}>{t("Reprendre")}</Button>
                  )}
                  {lignesImage(b.modeles).length > 0 && (
                    <Button size="sm" variant="secondary" icon={ImageIcone} onClick={() => setImage(b)}>{t("Partager")}</Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => onOuvrir(b.id)}>{t("Voir les réponses")}</Button>
                  {confirmer === b.id ? (
                    <>
                      <Button size="sm" variant="destructive" onClick={() => { setConfirmer(null); void onAgir(() => agirBanc(b.id, "supprimer")); }}>{t("Supprimer")}</Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmer(null)}>{t("Annuler")}</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" icon={Trash2} aria-label={t("Supprimer ce banc d'essai")} title={t("Supprimer ce banc d'essai")} onClick={() => setConfirmer(b.id)} />
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {image && <ImageBanc banc={image} onFermer={() => setImage(null)} />}
    </Card>
  );
}

function Detail({ id, onFermer }: { id: string; onFermer: () => void }) {
  const [d, setD] = useState<DetailBanc | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [modele, setModele] = useState("");
  const [filtre, setFiltre] = useState("ratees");
  useEffect(() => {
    lireDetailBanc(id)
      .then((x) => {
        setD(x);
        setModele(x.banc.modeles[0]?.uid ?? "");
      })
      .catch((e: unknown) => setErreur(message(e)));
  }, [id]);
  const vues = (d?.questions ?? []).filter((q) => q.reponses[modele] && (filtre === "toutes" || q.reponses[modele].juste !== true));
  const nomFichier = `banc-${d?.banc.createdAt.slice(0, 10) ?? ""}`;
  return (
    <Modal open onClose={onFermer} size="xl">
      <h3 className="pe-10 text-lg font-semibold text-foreground">{t("Réponses du banc d'essai")}</h3>
      {erreur && <InfoBox tone="warning" className="mt-4">{erreur}</InfoBox>}
      {!d && !erreur && <p className="mt-4 text-sm text-muted-foreground">{t("Chargement...")}</p>}
      {d && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Select className="w-64" value={modele} onChange={setModele} options={d.banc.modeles.map((m) => ({ value: m.uid, label: m.nom }))} />
            <SegmentedTabs size="sm" value={filtre} onChange={setFiltre} options={[{ id: "ratees", label: t("Ratées") }, { id: "toutes", label: t("Toutes") }]} />
            <span className="flex-1" />
            <Button size="sm" variant="secondary" icon={Download} onClick={() => enregistrerFichier(`${nomFichier}.csv`, enCsv(d), "text/csv;charset=utf-8")}>CSV</Button>
            <Button size="sm" variant="secondary" icon={Download} onClick={() => enregistrerFichier(`${nomFichier}.json`, JSON.stringify(d, null, 2), "application/json")}>JSON</Button>
          </div>
          <div className="mt-4 max-h-[60vh] overflow-y-auto">
            {vues.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {d.questions.some((q) => q.reponses[modele]) ? t("Aucune réponse ratée.") : t("Aucune réponse gardée pour ce modèle.")}
              </p>
            )}
            <ul className="divide-y divide-border">
              {vues.map((q) => {
                const r = q.reponses[modele]!;
                return (
                  <li key={q.id} className="py-3 text-sm">
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      {r.juste === true ? <Check size={14} className="text-success" aria-label={t("Juste")} /> : r.juste === false ? <X size={14} className="text-destructive" aria-label={t("Faux")} /> : null}
                      {nomGroupe(q.groupe)} · {secondes(r.ms)}
                      {q.noteeParModele && ` · ${r.juste === null ? t("pas notée") : t("notée par un modèle")}`}
                    </p>
                    <Texte titre={t("Question")} texte={q.question} />
                    <Texte titre={t("Attendu")} texte={q.attendu} />
                    <Texte titre={t("Réponse du modèle")} texte={r.texte || t("(vide)")} />
                    {r.raison && <p className="mt-1.5 text-xs text-destructive [overflow-wrap:anywhere]">{nomRaison(r.raison)}</p>}
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </Modal>
  );
}
/** Du texte brut : une réponse de modèle n'est jamais rendue comme une page ici. */
function Texte({ titre, texte }: { titre: string; texte: string }) {
  return (
    <div className="mt-1.5">
      <p className="text-xs font-medium text-muted-foreground">{titre}</p>
      <pre dir="auto" className="mt-0.5 max-h-40 overflow-y-auto whitespace-pre-wrap font-sans text-sm text-foreground [overflow-wrap:anywhere]">{texte}</pre>
    </div>
  );
}

/* ---------------------------------- ses questions ------------------------------------ */

function MesQuestions({ etat, onChange }: { etat: EtatBanc; onChange: () => Promise<void> }) {
  const [question, setQuestion] = useState("");
  const [attendu, setAttendu] = useState("");
  const [mode, setMode] = useState<ModeQuestion>("contient");
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const essayer = async (f: () => Promise<string | null>) => {
    setErreur(null);
    setInfo(null);
    try {
      setInfo(await f());
      await onChange();
    } catch (e) {
      setErreur(message(e));
    }
  };
  const ajouter = () =>
    essayer(async () => {
      await ajouterQuestion({ question, attendu, mode });
      setQuestion("");
      setAttendu("");
      return null;
    });
  const importer = (f: File) => essayer(async () => tf("{0} question(s) importée(s).", (await importerQuestions(await f.text())).questions.length));
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-foreground">{t("Vos questions")}</h3>
        <Button size="sm" variant="secondary" icon={Upload} onClick={() => fichier.current?.click()}>{t("Importer un CSV")}</Button>
        <input
          ref={fichier}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importer(f);
          }}
        />
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t("Vos vrais cas valent mieux qu'un classement général. Dans un CSV : la question, la réponse attendue, puis « contient », « exact », « nombre » ou « juge ».")}</p>
      {etat.questions.length > 0 && (
        <ul className="mt-4 max-h-72 divide-y divide-border overflow-y-auto">
          {etat.questions.map((q) => (
            <li key={q.id} className="flex items-start gap-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-foreground [overflow-wrap:anywhere]">{q.question}</p>
                <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{nomMode(q.mode)} : {q.attendu}</p>
              </div>
              <Button size="sm" variant="ghost" icon={Trash2} aria-label={t("Supprimer cette question")} title={t("Supprimer cette question")} onClick={() => void essayer(async () => { await supprimerQuestion(q.id); return null; })} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 space-y-3">
        <Field label={t("Question")}>
          <Textarea rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} />
        </Field>
        <div className="grid gap-3 cq-md:grid-cols-2">
          <Field label={t("Correction")}>
            <Select value={mode} onChange={(v) => setMode(v as ModeQuestion)} options={(["contient", "exact", "nombre", "juge"] as const).map((m) => ({ value: m, label: nomMode(m) }))} />
          </Field>
          <Field label={t("Réponse attendue")} hint={mode === "contient" ? t("Plusieurs réponses admises : séparez-les par « | ».") : undefined}>
            <Input value={attendu} onChange={(e) => setAttendu(e.target.value)} />
          </Field>
        </div>
        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        {info && <InfoBox tone="info">{info}</InfoBox>}
        <Button size="sm" icon={Plus} disabled={!question.trim() || !attendu.trim()} onClick={() => void ajouter()}>{t("Ajouter")}</Button>
      </div>
    </Card>
  );
}
