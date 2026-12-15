import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Check, ChevronDown, ChevronUp, Copy, FilePen, Inbox, Loader2, RefreshCw, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { langue, t, tf } from "@/lib/i18n";
import { copierTexte } from "@/lib/pressePapiers";
import {
  brancherBoite,
  chargerBoite,
  deposerBrouillon,
  nomCategorie,
  reglerBoite,
  releverBoite,
  retirerBoite,
  type Categorie,
  type CompteImap,
  type EtatBoite,
  type MessageBoite,
} from "@/lib/boiteReception";

/**
 * Boîte de réception intelligente (15/12/2026, gateway/src/boiteReception.ts).
 * Les derniers messages d'une boîte, triés et résumés par un modèle de la
 * machine, avec un brouillon de réponse que la personne relit, corrige, puis
 * dépose dans sa messagerie ou copie. Aucun bouton n'envoie, ne supprime ni
 * n'archive : il n'en existe pas.
 */

const date = (iso: string | undefined): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(langue(), { dateStyle: "medium", timeStyle: "short" });
};

const TEINTE: Record<Categorie, string> = {
  urgent: "border-destructive/40 bg-destructive/10 text-destructive",
  "a-repondre": "border-accent/40 bg-accent/10 text-accent",
  "pour-info": "border-border bg-muted text-muted-foreground",
  publicite: "border-border bg-muted/50 text-muted-foreground",
};

export function BoiteReceptionPage() {
  const [etat, setEtat] = useState<EtatBoite | null>(null);
  const [erreur, setErreur] = useState("");
  const [note, setNote] = useState("");
  const [releve, setReleve] = useState(false);
  const [filtre, setFiltre] = useState<string>("tous");
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [reglages, setReglages] = useState(false);

  const charger = useCallback(async () => {
    try {
      setEtat(await chargerBoite());
      setErreur("");
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void charger();
  }, [charger]);

  const relever = async () => {
    setReleve(true);
    setErreur("");
    setNote("");
    try {
      const r = await releverBoite();
      setEtat(r.etat);
      setNote(
        r.erreurs
          ? tf("{0} nouveau(x) message(s), {1} trié(s), {2} non trié(s) : voir sous chaque message.", r.nouveaux, r.tries, r.erreurs)
          : tf("{0} nouveau(x) message(s), {1} trié(s).", r.nouveaux, r.tries),
      );
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
      void charger();
    } finally {
      setReleve(false);
    }
  };

  const messages = useMemo(() => (etat?.messages ?? []).filter((m) => filtre === "tous" || m.categorie === filtre), [etat, filtre]);
  const compte = (c: Categorie) => (etat?.messages ?? []).filter((m) => m.categorie === c).length;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-6 p-5 pb-12 sm:p-8">
        <header className="space-y-3">
          <Link to="/services" className="text-sm text-muted-foreground hover:text-foreground">
            {t("Services")}
          </Link>
          <h1 className="flex items-center gap-3 text-2xl font-semibold sm:text-3xl">
            <Inbox size={28} strokeWidth={1.5} aria-hidden="true" />
            {t("Boîte de réception")}
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("Vos derniers messages triés et résumés par un modèle, avec un brouillon de réponse à relire. Rien n'est envoyé, supprimé ni archivé à votre place.")}
          </p>
        </header>

        {erreur && (
          <InfoBox tone="warning" leading={<AlertTriangle size={16} />}>
            {erreur}
          </InfoBox>
        )}
        {!etat ? (
          !erreur && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 size={16} className="animate-spin" />
              {t("Chargement…")}
            </p>
          )
        ) : !etat.branchee ? (
          <Brancher etat={etat} onFait={setEtat} />
        ) : (
          <>
            <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{etat.adresse ?? t("Boîte commune")}</p>
                <p className="text-xs text-muted-foreground">
                  {etat.source === "commune" ? t("Boîte commune de l'instance") : t("Votre boîte")}
                  {" · "}
                  {etat.derniereReleve ? tf("Relevée le {0}", date(etat.derniereReleve)) : t("Jamais relevée")}
                  {" · "}
                  {etat.releveMinutes ? tf("Relève toutes les {0} minutes", etat.releveMinutes) : t("Relève à la demande")}
                </p>
              </div>
              <Button icon={releve || etat.enCours ? Loader2 : RefreshCw} disabled={releve || etat.enCours} onClick={() => void relever()}>
                {releve || etat.enCours ? t("Relève en cours…") : t("Relever maintenant")}
              </Button>
              <Button variant="secondary" icon={Settings2} aria-expanded={reglages} onClick={() => setReglages((v) => !v)}>
                {t("Réglages")}
              </Button>
            </section>
            {etat.derniereErreur && <InfoBox tone="warning">{tf("Dernière relève : {0}", etat.derniereErreur)}</InfoBox>}
            {etat.illisible && <InfoBox tone="warning">{t("Les messages gardés sont illisibles sur cette machine. Retirez la boîte puis rebranchez-la pour repartir de zéro.")}</InfoBox>}
            {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
            {reglages && <Reglages etat={etat} onFait={setEtat} />}

            <SegmentedTabs
              value={filtre}
              onChange={setFiltre}
              options={[
                { id: "tous", label: tf("Tous ({0})", etat.messages.length) },
                ...(["urgent", "a-repondre", "pour-info", "publicite"] as Categorie[]).map((c) => ({ id: c, label: `${nomCategorie(c)} (${compte(c)})` })),
              ]}
            />
            {messages.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                {etat.messages.length === 0 ? t("Aucun message relevé pour l'instant. Cliquez sur « Relever maintenant ».") : t("Aucun message dans cette catégorie.")}
              </p>
            ) : (
              <ul className="space-y-3">
                {messages.map((m) => (
                  <Message key={m.id} m={m} ouvert={ouvert === m.id} basculer={() => setOuvert((o) => (o === m.id ? null : m.id))} onDepose={charger} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Message({ m, ouvert, basculer, onDepose }: { m: MessageBoite; ouvert: boolean; basculer: () => void; onDepose: () => Promise<void> }) {
  const [brouillon, setBrouillon] = useState(m.brouillon);
  const [etatBrouillon, setEtatBrouillon] = useState<"" | "depot" | "copie">("");
  const [message, setMessage] = useState("");
  useEffect(() => setBrouillon(m.brouillon), [m.brouillon]);

  const deposer = async () => {
    setEtatBrouillon("depot");
    setMessage("");
    try {
      const r = await deposerBrouillon(m.id, brouillon);
      setMessage(tf("Brouillon déposé dans « {0} » : relisez-le et envoyez-le depuis votre messagerie.", r.dossier));
      await onDepose();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setEtatBrouillon("");
    }
  };
  const copier = async () => {
    setMessage((await copierTexte(brouillon)) ? t("Brouillon copié.") : t("La copie a échoué : sélectionnez le texte à la main."));
  };

  return (
    <li className="rounded-2xl border border-border bg-card">
      <button type="button" onClick={basculer} aria-expanded={ouvert} className="flex w-full items-start gap-3 p-4 text-start">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {m.categorie ? (
              <span className={`rounded-full border px-2 py-0.5 font-medium ${TEINTE[m.categorie]}`}>{nomCategorie(m.categorie)}</span>
            ) : (
              <span className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">{t("Non trié")}</span>
            )}
            {m.metier && <span className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">{m.metier}</span>}
            {m.brouillonDepose && (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Check size={13} aria-hidden="true" />
                {t("Brouillon déposé")}
              </span>
            )}
            <span className="ms-auto text-muted-foreground">{date(m.date)}</span>
          </div>
          <p className="truncate font-medium">{m.objet}</p>
          <p className="truncate text-sm text-muted-foreground">{m.expediteur}</p>
          {m.resume && <p className="text-sm">{m.resume}</p>}
        </div>
        {ouvert ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>
      {ouvert && (
        <div className="space-y-4 border-t border-border p-4">
          {m.alerte && (
            <InfoBox tone="warning" leading={<AlertTriangle size={16} />}>
              {t("Ce message contient des consignes adressées à un assistant. Il a été traité comme un simple texte : rien n'a été fait de ce qu'il demande.")}
            </InfoBox>
          )}
          {m.erreurTri && <InfoBox tone="warning">{tf("Tri impossible : {0}", m.erreurTri)}</InfoBox>}
          <div className="whitespace-pre-wrap break-words rounded-xl bg-muted/50 p-3 text-sm">{m.apercu || t("(aucun texte lisible dans ce message)")}</div>
          {m.remarques.length > 0 && <p className="text-xs text-muted-foreground">{m.remarques.join(" ")}</p>}
          <Field
            label={t("Réponse à relire")}
            hint={
              m.modele
                ? tf("Proposée par {0}{1}. Relisez-la : un modèle peut se tromper.", m.modele, m.origine === "local" ? t(", sur cette machine") : "")
                : t("Écrivez votre réponse ici.")
            }
          >
            <Textarea rows={8} value={brouillon} onChange={(e) => setBrouillon(e.target.value)} aria-label={t("Réponse à relire")} />
          </Field>
          <p className="text-xs text-muted-foreground">{tf("Destinataire : {0}", m.repondreA || t("inconnu"))}</p>
          <div className="flex flex-wrap gap-2">
            <Button icon={etatBrouillon === "depot" ? Loader2 : FilePen} disabled={!brouillon.trim() || etatBrouillon !== "" || !m.repondreA} onClick={() => void deposer()}>
              {t("Déposer dans mes brouillons")}
            </Button>
            <Button variant="secondary" icon={Copy} disabled={!brouillon.trim()} onClick={() => void copier()}>
              {t("Copier")}
            </Button>
          </div>
          {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
        </div>
      )}
    </li>
  );
}

function Brancher({ etat, onFait }: { etat: EtatBoite; onFait: (e: EtatBoite) => void }) {
  const [compte, setCompte] = useState<CompteImap>({ adresse: "", serveur: "", port: 993, chiffrement: "tls", identifiant: "", motDePasse: "" });
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const champ = (k: keyof CompteImap) => (e: { target: { value: string } }) => setCompte((c) => ({ ...c, [k]: k === "port" ? Number(e.target.value) || 0 : e.target.value }));

  const envoyer = async (corps: CompteImap | { source: "commune" }) => {
    setOccupe(true);
    setErreur("");
    try {
      onFait(await brancherBoite(corps));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <section className="space-y-5 rounded-2xl border border-border bg-card p-5">
      {!etat.chiffrementDonnees && <InfoBox tone="warning">{t("Le chiffrement des données n'est pas actif sur cette machine : la boîte de réception n'est pas gardée en clair.")}</InfoBox>}
      {etat.communeDisponible && (
        <div className="space-y-2">
          <h2 className="font-semibold">{t("Boîte commune de l'instance")}</h2>
          <p className="text-sm text-muted-foreground">{tf("Celle des agents : {0}. Réservée aux administrateurs.", etat.adresseCommune ?? "")}</p>
          <Button variant="secondary" disabled={occupe} onClick={() => void envoyer({ source: "commune" })}>
            {t("Utiliser la boîte commune")}
          </Button>
        </div>
      )}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void envoyer(compte);
        }}
      >
        <h2 className="font-semibold">{t("Votre boîte (IMAP)")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("Lecture seule : les messages ne sont ni marqués comme lus, ni déplacés. Avec Gmail, Outlook ou la validation en deux étapes, créez un mot de passe d'application chez votre fournisseur.")}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Adresse")}>
            <Input type="email" autoComplete="off" value={compte.adresse} onChange={champ("adresse")} placeholder={t("vous@entreprise.fr")} required />
          </Field>
          <Field label={t("Serveur IMAP")}>
            <Input autoComplete="off" value={compte.serveur} onChange={champ("serveur")} placeholder={t("imap.exemple.fr")} required />
          </Field>
          <Field label={t("Port")}>
            <Input type="number" min={1} max={65535} value={compte.port} onChange={champ("port")} />
          </Field>
          <Field label={t("Chiffrement")}>
            <Select
              value={compte.chiffrement}
              onChange={(v) => setCompte((c) => ({ ...c, chiffrement: v === "starttls" ? "starttls" : "tls" }))}
              options={[
                { value: "tls", label: t("TLS (port 993)") },
                { value: "starttls", label: t("STARTTLS (port 143)") },
              ]}
            />
          </Field>
          <Field label={t("Identifiant")} hint={t("Souvent l'adresse elle-même. Laissez vide pour reprendre l'adresse.")}>
            <Input autoComplete="off" value={compte.identifiant} onChange={champ("identifiant")} />
          </Field>
          <Field label={t("Mot de passe d'application")} hint={t("Gardé chiffré sur l'instance, jamais réaffiché.")}>
            <Input type="password" autoComplete="new-password" value={compte.motDePasse} onChange={champ("motDePasse")} required />
          </Field>
        </div>
        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        <Button type="submit" icon={occupe ? Loader2 : Inbox} disabled={occupe}>
          {occupe ? t("Connexion…") : t("Brancher ma boîte")}
        </Button>
      </form>
    </section>
  );
}

const FREQUENCES = [0, 15, 30, 60, 240];

function Reglages({ etat, onFait }: { etat: EtatBoite; onFait: (e: EtatBoite) => void }) {
  const [frequence, setFrequence] = useState(String(etat.releveMinutes));
  const [modele, setModele] = useState(etat.modele ?? "");
  const [accepte, setAccepte] = useState(etat.distantAccepte);
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [retrait, setRetrait] = useState(false);
  const choisi = etat.modeles.find((m) => m.id === modele);

  const enregistrer = async () => {
    setOccupe(true);
    setErreur("");
    try {
      onFait(await reglerBoite({ releveMinutes: Number(frequence), modele: modele || null, distantAccepte: Boolean(choisi?.distant && accepte) }));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  };
  const retirer = async () => {
    setOccupe(true);
    try {
      onFait(await retirerBoite());
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
      setOccupe(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
      <Field label={t("Relève automatique")} hint={t("Désactivée par défaut. Chaque relève fait travailler le modèle sur les nouveaux messages.")}>
        <Select
          value={frequence}
          onChange={setFrequence}
          options={[...new Set([...FREQUENCES, etat.releveMinutes])].map((n) => ({ value: String(n), label: n === 0 ? t("Désactivée") : tf("Toutes les {0} minutes", n) }))}
        />
      </Field>
      <Field label={t("Modèle qui trie")}>
        <Select
          value={modele}
          onChange={(v) => {
            setModele(v);
            setAccepte(false);
          }}
          options={[
            { value: "", label: t("Un modèle de cette machine (recommandé)") },
            ...etat.modeles.map((m) => ({ value: m.id, label: m.id, detail: m.distant ? tf("Hors de cette machine : {0}", m.fournisseur) : t("Sur cette machine") })),
          ]}
        />
      </Field>
      {choisi?.distant && (
        <InfoBox tone="warning" leading={<AlertTriangle size={16} />}>
          <p>
            {tf("Avec ce modèle, l'expéditeur, l'objet et le texte de chaque message partent chez {0} pour être triés.", choisi.fournisseur)}{" "}
            {etat.masquage ? t("Les noms, adresses et numéros sont masqués avant l'envoi.") : t("Ils partent tels quels, sans masquage.")}
          </p>
          <label className="mt-2 flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} />
            <span>{t("J'ai compris, et j'accepte que le contenu de mes messages sorte de cette machine.")}</span>
          </label>
        </InfoBox>
      )}
      {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={occupe || Boolean(choisi?.distant && !accepte)} onClick={() => void enregistrer()}>
          {t("Enregistrer")}
        </Button>
        {retrait ? (
          <>
            <Button variant="destructive" icon={Trash2} disabled={occupe} onClick={() => void retirer()}>
              {t("Retirer et effacer les messages gardés")}
            </Button>
            <Button variant="ghost" onClick={() => setRetrait(false)}>
              {t("Annuler")}
            </Button>
          </>
        ) : (
          <Button variant="ghost" icon={Trash2} onClick={() => setRetrait(true)}>
            {t("Retirer la boîte")}
          </Button>
        )}
      </div>
    </section>
  );
}

export default BoiteReceptionPage;
