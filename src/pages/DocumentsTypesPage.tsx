import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FileText, FilePlus2, Sparkles, Trash2, Upload, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Select } from "@/components/ui/Select";
import { useSessions } from "@/hooks/useSessions";
import { useModels } from "@/hooks/useModels";
import { documentsDisponibles, type DocumentDisponible } from "@/lib/connaissances";
import {
  deposerDocumentType,
  listerDocumentsTypes,
  nomGenreChamp,
  proposerValeurs,
  remplirDocumentType,
  supprimerDocumentType,
  texteDuChat,
  type DocumentType,
  type ListeDocumentsTypes,
} from "@/lib/documentsTypes";
import { chargerOutils, type OutilMetier } from "@/lib/outilsMetier";
import { nomDeFichier, telecharger } from "@/lib/pdf";
import { t, tf } from "@/lib/i18n";

/**
 * Documents types remplis (15/12/2026, gateway/src/documentsTypes.ts). On
 * dépose un modèle Word avec des champs, l'écran les liste ; pour remplir, les
 * valeurs viennent de la personne, ou d'un modèle d'IA qui lit un Chat, une
 * fiche collée ou un document de Fichiers. Les valeurs sont toujours montrées
 * et modifiables avant d'écrire le document. Par défaut, c'est un modèle de
 * la machine qui propose ; un autre seulement si la personne le choisit.
 */

type Source = "saisie" | "chat" | "fiche" | "document";

export function DocumentsTypesPage() {
  const [params] = useSearchParams();
  const filtreOutil = params.get("outil");
  const [liste, setListe] = useState<ListeDocumentsTypes | null>(null);
  const [outils, setOutils] = useState<OutilMetier[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouvert, setOuvert] = useState<string | null>(null);

  const recharger = useCallback(async () => {
    try {
      setListe(await listerDocumentsTypes());
      setErreur(null);
    } catch (e) {
      // La liste d'avant reste : on n'affiche pas « rien » à la place de ce qu'on n'a pas pu lire.
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void recharger();
    void chargerOutils()
      .then((l) => setOutils(l.modeles))
      .catch(() => undefined);
  }, [recharger]);

  const documents = (liste?.documents ?? []).filter((d) => !filtreOutil || d.outil === filtreOutil);
  const doc = liste?.documents.find((d) => d.id === ouvert) ?? null;
  const titreOutil = (id: string | null) => (id ? outils.find((o) => o.id === id)?.titre ?? id : null);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-8 p-5 pb-12 sm:p-8 lg:p-10">
        <header className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <FileText size={18} aria-hidden="true" />
            <Link to="/services" className="hover:text-foreground hover:underline">
              {t("Services")}
            </Link>
            <span aria-hidden="true">/</span>
            <span>{t("Documents types")}</span>
          </div>
          <h1 className="max-w-2xl text-3xl font-semibold leading-tight sm:text-4xl">{t("Vos documents types, remplis pour vous.")}</h1>
          <p className="max-w-2xl text-muted-foreground">
            {t("Déposez un modèle Word avec des champs. Les valeurs viennent de vous, d'un Chat, d'une fiche ou d'un document : vous les relisez avant que le document soit écrit, mise en forme gardée.")}
          </p>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("Écrivez chaque champ entre doubles accolades, par exemple {{nom_client}} ou {{date_signature}}. Les contrôles de contenu, les champs de fusion et les champs de formulaire déjà présents dans un modèle Word sont aussi reconnus.")}
          </p>
        </header>

        <Depot admin={liste?.admin ?? false} outils={outils} outilParDefaut={filtreOutil} onDepose={recharger} />

        <section className="space-y-3" aria-labelledby="documents-types-liste">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="documents-types-liste" className="text-xl font-semibold">
              {filtreOutil ? tf("Modèles pour « {0} »", titreOutil(filtreOutil) ?? "") : t("Vos modèles")}
            </h2>
            {filtreOutil && (
              <Link to="/services/documents-types" className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground">
                {t("Voir tous les modèles")}
              </Link>
            )}
          </div>
          {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
          {!liste && !erreur && <p className="text-sm text-muted-foreground">{t("Chargement des modèles…")}</p>}
          {liste && documents.length === 0 && <p className="text-sm text-muted-foreground">{t("Aucun modèle pour l'instant.")}</p>}
          <ul className="grid gap-4 md:grid-cols-2">
            {documents.map((d) => (
              <li key={d.id} className="flex flex-col rounded-2xl border border-border bg-card p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold [overflow-wrap:anywhere]">{d.nom}</h3>
                  {d.visibilite === "organisation" && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      <Users size={12} aria-hidden="true" />
                      {t("Partagé à l'équipe")}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {tf("{0} champ(s)", d.champs.length)}
                  {d.outil ? ` · ${titreOutil(d.outil)}` : ""}
                </p>
                <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{d.champs.map((c) => c.nom).join(", ")}</p>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  {d.supprimable && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      onClick={() => {
                        if (!window.confirm(tf("Supprimer le modèle « {0} » ?", d.nom))) return;
                        void supprimerDocumentType(d.id).then(recharger, (e: unknown) => setErreur(e instanceof Error ? e.message : String(e)));
                      }}
                    >
                      {t("Supprimer")}
                    </Button>
                  )}
                  <Button size="sm" icon={FilePlus2} onClick={() => setOuvert(d.id)}>
                    {t("Remplir")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {doc && <Remplissage doc={doc} chatInitial={params.get("chat")} onClose={() => setOuvert(null)} />}
    </div>
  );
}

function Depot({ admin, outils, outilParDefaut, onDepose }: { admin: boolean; outils: OutilMetier[]; outilParDefaut: string | null; onDepose: () => Promise<void> }) {
  const [fichier, setFichier] = useState<File | null>(null);
  const [nom, setNom] = useState("");
  const [partage, setPartage] = useState<"prive" | "organisation">("prive");
  const [outil, setOutil] = useState(outilParDefaut ?? "");
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ton: "info" | "warning"; texte: string } | null>(null);

  const deposer = async () => {
    if (!fichier) return;
    setOccupe(true);
    setMessage(null);
    try {
      const d = await deposerDocumentType(fichier, { nom: nom.trim() || fichier.name.replace(/\.(docx|dotx)$/i, ""), visibilite: partage, outil: outil || undefined });
      setMessage({ ton: "info", texte: tf("Modèle gardé : {0} champ(s) trouvé(s).", d.champs.length) });
      setFichier(null);
      setNom("");
      await onDepose();
    } catch (e) {
      setMessage({ ton: "warning", texte: e instanceof Error ? e.message : String(e) });
    } finally {
      setOccupe(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5" aria-labelledby="documents-types-depot">
      <h2 id="documents-types-depot" className="text-base font-semibold">
        {t("Déposer un modèle")}
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t("Fichier Word (.docx)")} hint={t("10 Mo au plus. Les documents avec macros sont refusés.")}>
          <Input
            type="file"
            accept=".docx,.dotx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFichier(f);
              if (f && !nom) setNom(f.name.replace(/\.(docx|dotx)$/i, ""));
            }}
          />
        </Field>
        <Field label={t("Nom du modèle")}>
          <Input value={nom} maxLength={120} onChange={(e) => setNom(e.target.value)} placeholder={t("Lettre de mission, devis, attestation…")} />
        </Field>
        <Field label={t("Outil métier associé (facultatif)")} hint={t("La fiche de l'outil suggérera ce modèle.")}>
          <Select
            value={outil}
            onChange={setOutil}
            options={[{ value: "", label: t("Aucun") }, ...outils.map((o) => ({ value: o.id, label: o.titre }))]}
          />
        </Field>
        <Field label={t("Pour qui")}>
          <SegmentedTabs
            size="sm"
            value={partage}
            onChange={(v) => setPartage(v as "prive" | "organisation")}
            options={[
              { id: "prive", label: t("Pour moi") },
              { id: "organisation", label: t("Pour toute l'équipe") },
            ]}
            disabledIds={admin ? [] : ["organisation"]}
            disabledTitle={t("Réservé aux administrateurs")}
          />
        </Field>
      </div>
      {message && <InfoBox tone={message.ton}>{message.texte}</InfoBox>}
      <div className="flex justify-end">
        <Button icon={Upload} disabled={!fichier || occupe} onClick={() => void deposer()}>
          {occupe ? t("Un instant…") : t("Déposer")}
        </Button>
      </div>
    </section>
  );
}

function Remplissage({ doc, chatInitial, onClose }: { doc: DocumentType; chatInitial: string | null; onClose: () => void }) {
  const { sessions } = useSessions("chat");
  const { models } = useModels();
  const [source, setSource] = useState<Source>(chatInitial ? "chat" : "saisie");
  const [chat, setChat] = useState(chatInitial ?? "");
  const [fiche, setFiche] = useState("");
  const [documents, setDocuments] = useState<DocumentDisponible[] | null>(null);
  const [document, setDocument] = useState("");
  const [modele, setModele] = useState("");
  const [valeurs, setValeurs] = useState<Record<string, string>>({});
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ton: "info" | "warning"; texte: string } | null>(null);

  const chats = useMemo(() => [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 50), [sessions]);
  useEffect(() => {
    if (source === "chat" && !chat && chats[0]) setChat(chats[0].id);
    if (source === "document" && documents === null)
      void documentsDisponibles()
        .then((d) => setDocuments(d.filter((x) => x.aTexte)))
        .catch(() => setDocuments([]));
  }, [source, chat, chats, documents]);

  const proposer = async () => {
    setOccupe(true);
    setMessage(null);
    try {
      const r = await proposerValeurs(doc.id, {
        ...(source === "chat" ? { conversation: texteDuChat(chat, 30_000) } : {}),
        ...(source === "fiche" ? { fiche } : {}),
        ...(source === "document" ? { document } : {}),
        ...(modele ? { modele } : {}),
      });
      // Une valeur déjà saisie n'est remplacée que par une valeur proposée non vide.
      setValeurs((avant) => {
        const suite = { ...avant };
        for (const [k, v] of Object.entries(r.valeurs)) if (v.trim()) suite[k] = v;
        return suite;
      });
      setMessage({ ton: "info", texte: tf("Valeurs proposées par {0}. Relisez chacune avant d'écrire le document : un modèle peut se tromper.", r.modele) });
    } catch (e) {
      setMessage({ ton: "warning", texte: e instanceof Error ? e.message : String(e) });
    } finally {
      setOccupe(false);
    }
  };

  const produire = async () => {
    setOccupe(true);
    setMessage(null);
    try {
      const remplies = Object.fromEntries(Object.entries(valeurs).filter(([, v]) => v.trim()));
      const blob = await remplirDocumentType(doc.id, remplies);
      telecharger(blob, nomDeFichier(tf("{0} rempli", doc.nom), ".docx"));
      setMessage({ ton: "info", texte: t("Document écrit et téléchargé.") });
    } catch (e) {
      setMessage({ ton: "warning", texte: e instanceof Error ? e.message : String(e) });
    } finally {
      setOccupe(false);
    }
  };

  const vides = doc.champs.filter((c) => !valeurs[c.nom]?.trim()).length;
  const sourcePrete = source === "chat" ? Boolean(chat) : source === "fiche" ? fiche.trim().length > 0 : source === "document" ? Boolean(document) : false;

  return (
    <Modal open onClose={onClose} size="xl">
      <div className="space-y-5">
        <div className="pe-8">
          <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">{doc.nom}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{tf("{0} champ(s) à remplir.", doc.champs.length)}</p>
        </div>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("D'où viennent les valeurs")}</h3>
          <SegmentedTabs
            size="sm"
            value={source}
            onChange={(v) => setSource(v as Source)}
            options={[
              { id: "saisie", label: t("Je les saisis") },
              { id: "chat", label: t("Un Chat") },
              { id: "fiche", label: t("Une fiche") },
              { id: "document", label: t("Un document") },
            ]}
          />
          {source === "chat" && (
            <Select
              value={chat}
              onChange={setChat}
              placeholder={t("Aucun Chat")}
              options={chats.map((s) => ({ value: s.id, label: s.title || t("Nouveau Chat") }))}
            />
          )}
          {source === "fiche" && (
            <Textarea rows={5} value={fiche} onChange={(e) => setFiche(e.target.value)} placeholder={t("Collez ici la fiche du client, du dossier ou du chantier.")} />
          )}
          {source === "document" && (
            <Select
              value={document}
              onChange={setDocument}
              placeholder={documents === null ? t("Chargement…") : t("Choisissez un document de Fichiers")}
              options={(documents ?? []).map((d) => ({ value: d.id, label: d.nom, detail: d.dossier }))}
            />
          )}
          {source !== "saisie" && (
            <div className="space-y-2">
              <Select
                value={modele}
                onChange={setModele}
                options={[
                  { value: "", label: t("Un modèle de cette machine (conseillé)") },
                  ...models.map((m) => ({ value: m.uid, label: m.id, detail: m.origine === "local" || !m.origine ? t("sur cette machine") : t("hors de cette machine") })),
                ]}
              />
              <p className="text-xs text-muted-foreground">
                {modele
                  ? t("La source et les valeurs ne partent qu'au modèle choisi.")
                  : t("La source et les valeurs restent sur cette machine : seul un modèle local les lit.")}
              </p>
              <Button variant="secondary" icon={Sparkles} disabled={occupe || !sourcePrete} onClick={() => void proposer()}>
                {occupe ? t("Un instant…") : t("Proposer les valeurs")}
              </Button>
            </div>
          )}
        </section>

        <section className="space-y-3 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">{t("Valeurs à vérifier")}</h3>
          <div className="max-h-[45vh] space-y-3 overflow-y-auto pe-1">
            {doc.champs.map((c) => (
              <Field key={c.nom} label={c.nom} hint={c.genres.map(nomGenreChamp).join(", ")}>
                <Textarea
                  rows={(valeurs[c.nom] ?? "").includes("\n") ? 3 : 1}
                  value={valeurs[c.nom] ?? ""}
                  onChange={(e) => setValeurs((v) => ({ ...v, [c.nom]: e.target.value }))}
                />
              </Field>
            ))}
          </div>
          {vides > 0 && <p className="text-xs text-muted-foreground">{tf("{0} champ(s) vide(s) resteront tels quels dans le document.", vides)}</p>}
          {message && <InfoBox tone={message.ton}>{message.texte}</InfoBox>}
          <div className="flex justify-end">
            <Button icon={FileText} disabled={occupe || vides === doc.champs.length} onClick={() => void produire()}>
              {t("Écrire le document Word")}
            </Button>
          </div>
        </section>
      </div>
    </Modal>
  );
}

export default DocumentsTypesPage;
