import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, Download, FilePlus2, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { useDemandeOuverture } from "@/hooks/useDemandeOuverture";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import {
  agir,
  archiverFactures,
  chargerFactures,
  creerDocument,
  decimales,
  enregistrerFiche,
  exporterCsv,
  jourEcrit,
  montant,
  nomType,
  pourcent,
  saisie,
  supprimerBrouillon,
  supprimerFiche,
  telechargerDocument,
  type Action,
  type Client,
  type DocumentFacture,
  type Entreprise,
  type Factures,
} from "@/lib/factures";
import { LANGUES, t, tf } from "@/lib/i18n";

/**
 * Devis et factures (28/12/2026, gateway/src/factures.ts). Trois onglets :
 * documents, clients, entreprises. Un brouillon se modifie et se supprime ;
 * une fois validé, le document porte son numéro et l'écran n'offre plus que
 * les suites permises (réponse, facture, acompte, avoir, paiement).
 *
 * Tous les totaux viennent de l'instance. La validation se fait en deux
 * temps : enregistrer et relire, puis émettre, avec l'empreinte de ce qui est
 * affiché. L'écran dit ce qu'il n'est pas : rien ne part à l'administration.
 */

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function FacturesPage() {
  const [f, setF] = useState<Factures | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [onglet, setOnglet] = useState("documents");
  const [ouvert, setOuvert] = useState<string | null>(null);
  useDemandeOuverture("facture", setOuvert);
  const [fiche, setFiche] = useState<{ genre: "entreprises" | "clients"; id: string | null } | null>(null);

  const recharger = useCallback(async () => {
    try {
      setF(await chargerFactures());
      setErreur(null);
    } catch (e) {
      // La liste d'avant reste : ce qu'on n'a pas pu lire ne s'affiche pas comme vide.
      setErreur(message(e));
    }
  }, []);
  useEffect(() => {
    void recharger();
  }, [recharger]);

  const essayer = async (travail: () => Promise<unknown>) => {
    try {
      await travail();
      await recharger();
    } catch (e) {
      setErreur(message(e));
    }
  };
  const nouveau = (type: "devis" | "facture") =>
    void essayer(async () => {
      const d = await creerDocument({ type, lignes: [{ designation: "" }] });
      setOuvert(d.id);
    });

  const doc = f?.documents.find((d) => d.id === ouvert) ?? null;
  const pret = Boolean(f && f.emetteurs.length > 0);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-6 p-5 pb-12 sm:p-8 lg:p-10">
        <header className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Receipt size={18} aria-hidden="true" />
            <Link to="/services" className="hover:text-foreground hover:underline">
              {t("Services")}
            </Link>
          </div>
          <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">{t("Devis et factures")}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("Cette page calcule et prépare vos documents. Elle n'envoie rien, ni à vos clients ni à l'administration, et n'est pas une plateforme agréée de facturation électronique.")}
          </p>
        </header>

        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        {!f && !erreur && <p className="text-sm text-muted-foreground">{t("Chargement…")}</p>}
        {f && (
          <>
            <SegmentedTabs
              value={onglet}
              onChange={setOnglet}
              options={[
                { id: "documents", label: t("Documents") },
                { id: "clients", label: t("Clients") },
                { id: "entreprises", label: t("Mes entreprises") },
              ]}
            />
            {!pret && onglet !== "entreprises" && (
              <InfoBox>
                <p>{t("Commencez par la fiche de votre entreprise : elle figure sur chaque document.")}</p>
                <Button size="sm" className="mt-2" onClick={() => setFiche({ genre: "entreprises", id: null })}>
                  {t("Remplir la fiche")}
                </Button>
              </InfoBox>
            )}

            {onglet === "documents" && (
              <section className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button icon={FilePlus2} disabled={!pret} onClick={() => nouveau("devis")}>
                    {t("Nouveau devis")}
                  </Button>
                  <Button variant="secondary" icon={FilePlus2} disabled={!pret} onClick={() => nouveau("facture")}>
                    {t("Nouvelle facture")}
                  </Button>
                  <span className="flex-1" />
                  <Button variant="ghost" icon={Download} onClick={() => void essayer(exporterCsv)}>
                    {t("Exporter en CSV")}
                  </Button>
                  <Button variant="ghost" icon={Download} onClick={() => void essayer(archiverFactures)}>
                    {t("Tout enregistrer")}
                  </Button>
                </div>
                {f.documents.length === 0 && (
                  <p className="text-sm text-muted-foreground">{t("Aucun document. Vous pouvez aussi demander dans un Chat : « Fais un devis pour… ».")}</p>
                )}
                <ul className="divide-y divide-border rounded-2xl border border-border bg-card empty:hidden">
                  {f.documents.map((d) => (
                    <li key={d.id}>
                      <button type="button" onClick={() => setOuvert(d.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-start transition-colors hover:bg-muted/40">
                        <span className="min-w-0 flex-1 basis-48">
                          <span className="block text-sm font-medium [overflow-wrap:anywhere]">
                            {nomType(d.type)} {d.numero}
                          </span>
                          <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
                            {[d.client || t("Client à choisir"), d.contenu.objet, jourEcrit(d.emisLe)].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{etatDe(d)}</span>
                        <span className="text-sm font-medium tabular-nums">{montant(d.type === "avoir" ? -d.totaux.ttc : d.totaux.net.ttc, d.contenu.devise)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {onglet !== "documents" && (
              <section className="space-y-4">
                <Button icon={Plus} onClick={() => setFiche({ genre: onglet as "clients" | "entreprises", id: null })}>
                  {onglet === "clients" ? t("Nouveau client") : t("Nouvelle entreprise")}
                </Button>
                <ul className="divide-y divide-border rounded-2xl border border-border bg-card empty:hidden">
                  {(onglet === "clients" ? f.clients : f.emetteurs).map((x) => (
                    <li key={x.id} className="flex items-center gap-2 px-4 py-3">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium [overflow-wrap:anywhere]">{x.nom}</span>
                        <span className="block truncate text-xs text-muted-foreground">{x.adresse}</span>
                      </span>
                      <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setFiche({ genre: onglet as "clients" | "entreprises", id: x.id })}>
                        {t("Modifier")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={Trash2}
                        onClick={() => {
                          if (window.confirm(tf("Supprimer « {0} » ?", x.nom))) void essayer(() => supprimerFiche(onglet as "clients" | "entreprises", x.id));
                        }}
                      >
                        {t("Supprimer")}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      {f && doc && doc.etat === "brouillon" && <Editeur key={doc.id} doc={doc} f={f} onClose={() => setOuvert(null)} onChange={recharger} onNouveauClient={() => setFiche({ genre: "clients", id: null })} />}
      {f && doc && doc.etat === "valide" && <Emis key={doc.id} doc={doc} onClose={() => setOuvert(null)} onChange={recharger} onOuvrir={setOuvert} />}
      {f && fiche && (
        <Fiche
          key={`${fiche.genre}-${fiche.id}`}
          genre={fiche.genre}
          depart={fiche.genre === "clients" ? f.clients.find((x) => x.id === fiche.id) : f.emetteurs.find((x) => x.id === fiche.id)}
          mentionsFr={f.mentionsFr}
          onClose={() => setFiche(null)}
          onGarde={async () => {
            setFiche(null);
            await recharger();
          }}
        />
      )}
    </div>
  );
}

function etatDe(d: DocumentFacture): string {
  if (d.etat === "brouillon") return d.parChat ? t("Brouillon, préparé dans un Chat") : t("Brouillon");
  if (d.type === "devis") return d.facture ? t("Facturé") : d.reponse?.etat === "accepte" ? t("Accepté") : d.reponse ? t("Refusé") : t("En attente de réponse");
  if (d.type === "avoir") return t("Émis");
  return d.annulee ? t("Annulée par un avoir") : d.paye ? tf("Payée le {0}", jourEcrit(d.paye.le)) : t("À encaisser");
}

/* ---- Totaux, tels que l'instance les a calculés ------------------------------------ */

function LesTotaux({ d }: { d: DocumentFacture }) {
  const m = (v: number) => montant(v, d.contenu.devise);
  const rang = (nom: string, v: string, fort = false) => (
    <div className={fort ? "flex justify-between gap-6 border-t border-border pt-1.5 font-semibold" : "flex justify-between gap-6 text-muted-foreground"}>
      <dt>{nom}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  );
  return (
    <dl className="ms-auto w-full max-w-sm space-y-1 text-sm" aria-live="polite">
      {d.totaux.remise > 0 && rang(t("Remise"), m(-d.totaux.remise))}
      {rang(t("Total HT"), m(d.totaux.ht))}
      {!d.franchise && d.totaux.parTaux.map((p) => <div key={p.taux}>{rang(tf("TVA {0} sur {1}", pourcent(p.taux), m(p.base)), m(p.tva))}</div>)}
      {rang(t("Total TTC"), m(d.totaux.ttc), true)}
      {d.acomptes.map((a) => (
        <div key={a.numero}>{rang(tf("Acompte {0}", a.numero), m(-a.ttc))}</div>
      ))}
      {d.acomptes.length > 0 && rang(t("Reste à payer"), m(d.totaux.net.ttc), true)}
    </dl>
  );
}

/* Les trois fenêtres sont exportées pour l'essai (scripts/essai-factures.mjs), qui les dessine sans navigateur. */

/* ---- Brouillon ------------------------------------------------------------------------ */

interface LigneSaisie {
  designation: string;
  quantite: string;
  unite: string;
  prix: string;
  remise: string;
  taux: string;
}

function depuis(d: DocumentFacture) {
  const c = d.contenu;
  const dec = decimales(c.devise);
  return {
    ...c,
    emetteurId: d.emetteurId,
    clientId: d.clientId,
    lignes: c.lignes.map((l): LigneSaisie => ({ designation: l.designation, quantite: saisie(l.quantite, 3), unite: l.unite, prix: saisie(l.prix, dec, dec), remise: l.remise ? saisie(l.remise, 2) : "", taux: saisie(l.taux, 2) })),
    remise: { type: c.remise?.type ?? ("pourcent" as "pourcent" | "montant"), valeur: c.remise ? saisie(c.remise.valeur, c.remise.type === "montant" ? dec : 2) : "" },
  };
}
type Formulaire = ReturnType<typeof depuis>;

export function Editeur({ doc, f, onClose, onChange, onNouveauClient }: { doc: DocumentFacture; f: Factures; onClose: () => void; onChange: () => Promise<void>; onNouveauClient: () => void }) {
  const [x, setX] = useState<Formulaire>(() => depuis(doc));
  /** Ce que l'instance a calculé pour la saisie en cours. */
  const [vu, setVu] = useState(doc);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  /** Enregistré, relu, prêt à émettre : c'est ce document-là, avec son empreinte, qui part. */
  const [relu, setRelu] = useState<DocumentFacture | null>(null);
  const modifie = useRef(false);
  const tour = useRef(0);
  const e = f.emetteurs.find((y) => y.id === x.emetteurId);
  const lie = Boolean(doc.origine);

  const change = (p: Partial<Formulaire>) => {
    modifie.current = true;
    setX((v) => ({ ...v, ...p }));
  };
  const ligne = (i: number, p: Partial<LigneSaisie>) => change({ lignes: x.lignes.map((l, j) => (j === i ? { ...l, ...p } : l)) });

  // Le total suit la saisie, calculé par l'instance ; une réponse en retard est ignorée.
  useEffect(() => {
    if (!modifie.current) return;
    const moi = ++tour.current;
    const minuterie = setTimeout(() => {
      agir(doc.id, "calculer", x).then(
        (v) => {
          if (tour.current !== moi) return;
          setVu(v);
          setErreur(null);
        },
        (err: unknown) => {
          if (tour.current === moi) setErreur(message(err));
        },
      );
    }, 350);
    return () => clearTimeout(minuterie);
  }, [x, doc.id]);

  const faire = async (travail: () => Promise<void>) => {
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
  const enregistrer = async () => {
    const d = await agir(doc.id, "", x);
    tour.current++;
    modifie.current = false;
    setVu(d);
    await onChange();
    return d;
  };
  const fermer = () => {
    if (modifie.current && !window.confirm(t("Fermer sans enregistrer vos changements ?"))) return;
    onClose();
  };

  if (relu) {
    return (
      <Modal open onClose={() => setRelu(null)} size="md">
        <div className="space-y-4">
          <h2 className="pe-8 text-xl font-semibold">{relu.type === "devis" ? t("Émettre ce devis ?") : relu.type === "avoir" ? t("Émettre cet avoir ?") : t("Émettre cette facture ?")}</h2>
          <p className="text-sm [overflow-wrap:anywhere]">
            {relu.entreprise} → {relu.client || t("Client à choisir")}
          </p>
          <LesTotaux d={relu} />
          {(relu.manques ?? []).length > 0 && (
            <InfoBox tone="warning">
              <p>{t("Il semble manquer :")}</p>
              <ul className="list-disc ps-5">
                {relu.manques!.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </InfoBox>
          )}
          <p className="text-sm text-muted-foreground">
            {relu.type === "devis"
              ? t("Il recevra son numéro et ne pourra plus être modifié ni supprimé. Vous pourrez le dupliquer.")
              : t("Le document recevra son numéro et ne pourra plus être modifié ni supprimé. Une facture se corrige ensuite par un avoir.")}
          </p>
          {relu.type !== "devis" && relu.francais && relu.clientProfessionnel && (
            <p className="text-sm text-muted-foreground">
              {t("Entre entreprises françaises, un PDF ne suffit plus : la facture passe par une plateforme agréée, depuis le 1er septembre 2026 pour les grandes entreprises et les ETI, à partir du 1er septembre 2027 pour les autres.")}
            </p>
          )}
          {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setRelu(null)}>
              {t("Continuer à modifier")}
            </Button>
            <Button
              disabled={occupe}
              onClick={() =>
                void faire(async () => {
                  await agir(relu.id, "valider", { confirme: true, empreinte: relu.empreinte });
                  await onChange();
                })
              }
            >
              {occupe ? t("Un instant…") : t("Émettre")}
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  const optionsClient = [...(x.clientId ? [] : [{ value: "", label: t("Client à choisir") }]), ...f.clients.map((k) => ({ value: k.id, label: k.nom, ...(k.adresse ? { detail: k.adresse } : {}) }))];
  return (
    <Modal open onClose={fermer} size="xl" className="!max-w-5xl">
      <div className="space-y-5">
        <div className="pe-8">
          <h2 className="text-xl font-semibold">
            {nomType(doc.type)} · {t("Brouillon")}
          </h2>
          {doc.origine && <p className="text-sm text-muted-foreground">{doc.type === "avoir" ? tf("Corrige la facture {0}, pour {1}.", doc.origine.numero, doc.client) : tf("Suit le devis {0}, pour {1}.", doc.origine.numero, doc.client)}</p>}
          {doc.parChat && <p className="text-sm text-muted-foreground">{t("Préparé par un modèle dans un Chat : relisez chaque ligne et chaque prix.")}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {!lie && f.emetteurs.length > 1 && (
            <Field label={t("Entreprise")}>
              <Select value={x.emetteurId} onChange={(emetteurId) => change({ emetteurId })} options={f.emetteurs.map((y) => ({ value: y.id, label: y.nom }))} />
            </Field>
          )}
          {!lie && (
            <Field label={t("Client")}>
              <div className="flex gap-2">
                <Select className="min-w-0 flex-1" value={x.clientId} onChange={(clientId) => change({ clientId })} options={optionsClient} />
                <Button variant="secondary" icon={Plus} aria-label={t("Nouveau client")} title={t("Nouveau client")} onClick={onNouveauClient} />
              </div>
            </Field>
          )}
          <Field label={t("Objet")}>
            <Input value={x.objet} maxLength={200} onChange={(ev) => change({ objet: ev.target.value })} />
          </Field>
        </div>

        <section className="space-y-3" aria-label={t("Lignes")}>
          {x.lignes.map((l, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-border p-3 sm:grid-cols-12">
              <div className="col-span-2 sm:col-span-12">
                <Textarea rows={l.designation.includes("\n") ? 3 : 1} aria-label={t("Désignation")} placeholder={t("Désignation")} value={l.designation} onChange={(ev) => ligne(i, { designation: ev.target.value })} />
              </div>
              <Case nom={t("Quantité")} large="sm:col-span-2" valeur={l.quantite} onChange={(v) => ligne(i, { quantite: v })} />
              <Case nom={t("Unité")} large="sm:col-span-2" valeur={l.unite} texte onChange={(v) => ligne(i, { unite: v })} />
              <Case nom={t("Prix unitaire HT")} large="sm:col-span-3" valeur={l.prix} onChange={(v) => ligne(i, { prix: v })} />
              <Case nom={t("Remise %")} large="sm:col-span-2" valeur={l.remise} onChange={(v) => ligne(i, { remise: v })} />
              {!vu.franchise && <Case nom={t("TVA %")} large="sm:col-span-2" valeur={l.taux} onChange={(v) => ligne(i, { taux: v })} />}
              <div className="flex items-end justify-end sm:col-span-1">
                <button type="button" aria-label={t("Supprimer la ligne")} title={t("Supprimer la ligne")} className="rounded-lg p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => change({ lignes: x.lignes.filter((_, j) => j !== i) })}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            icon={Plus}
            onClick={() => change({ lignes: [...x.lignes, { designation: "", quantite: "1", unite: "", prix: "", remise: "", taux: x.lignes.at(-1)?.taux ?? saisie(e?.tauxDefaut ?? 0, 2) }] })}
          >
            {t("Ajouter une ligne")}
          </Button>
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Remise sur le total")}>
            <div className="flex gap-2">
              <Input className="min-w-0 flex-1" inputMode="decimal" value={x.remise.valeur} onChange={(ev) => change({ remise: { ...x.remise, valeur: ev.target.value } })} />
              <Select
                className="w-28"
                value={x.remise.type}
                onChange={(v) => change({ remise: { ...x.remise, type: v as "pourcent" | "montant" } })}
                options={[
                  { value: "pourcent", label: "%" },
                  { value: "montant", label: x.devise },
                ]}
              />
            </div>
          </Field>
          <LesTotaux d={vu} />
        </div>

        <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-3">
          <Jour nom={doc.type === "devis" ? t("Date d'exécution prévue") : t("Date de la vente ou de la prestation")} valeur={x.dateOperation} onChange={(dateOperation) => change({ dateOperation })} />
          {doc.type === "devis" && <Jour nom={t("Valable jusqu'au")} valeur={x.validite} onChange={(validite) => change({ validite })} />}
          {(doc.type === "facture" || doc.type === "acompte") && <Jour nom={t("À payer avant le")} valeur={x.echeance} onChange={(echeance) => change({ echeance })} />}
          <Field label={t("Nature de l'opération")}>
            <Select
              value={x.nature}
              onChange={(v) => change({ nature: v as Formulaire["nature"] })}
              options={[
                { value: "", label: t("Non précisée") },
                { value: "biens", label: t("Livraison de biens") },
                { value: "services", label: t("Prestation de services") },
                { value: "mixte", label: t("Biens et services") },
              ]}
            />
          </Field>
          <Field label={t("Bon de commande")}>
            <Input value={x.bonCommande} maxLength={100} onChange={(ev) => change({ bonCommande: ev.target.value })} />
          </Field>
          {!lie && (
            <Field label={t("Devise")}>
              <Input value={x.devise} maxLength={3} onChange={(ev) => change({ devise: ev.target.value.toUpperCase() })} />
            </Field>
          )}
          <Field label={t("Langue du document")}>
            <Select value={x.langue} onChange={(l) => change({ langue: l })} options={LANGUES.map((l) => ({ value: l.code, label: l.natif }))} />
          </Field>
          <Field label={t("Adresse de livraison")} hint={t("Si elle diffère de celle du client.")}>
            <Textarea rows={2} value={x.livraison} onChange={(ev) => change({ livraison: ev.target.value })} />
          </Field>
          <Field label={t("Mention de TVA")} hint={t("Par exemple Autoliquidation, ou l'article d'exonération.")}>
            <Textarea rows={2} value={x.mentionTva} onChange={(ev) => change({ mentionTva: ev.target.value })} />
          </Field>
          <Field label={t("Notes et conditions")}>
            <Textarea rows={2} value={x.notes} onChange={(ev) => change({ notes: ev.target.value })} />
          </Field>
        </div>

        {(vu.manques ?? []).length > 0 && (
          <p className="text-sm text-muted-foreground">
            {t("Il semble manquer :")} {vu.manques!.join(" ; ")}.
          </p>
        )}
        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="ghost"
            icon={Trash2}
            disabled={occupe}
            onClick={() => {
              if (!window.confirm(t("Supprimer ce brouillon ?"))) return;
              void faire(async () => {
                await supprimerBrouillon(doc.id);
                onClose();
                await onChange();
              });
            }}
          >
            {t("Supprimer")}
          </Button>
          <span className="flex-1" />
          <Button variant="ghost" icon={Download} disabled={occupe} onClick={() => void faire(async () => telechargerDocument(await enregistrer()))}>
            {t("Aperçu PDF")}
          </Button>
          <Button variant="secondary" disabled={occupe} onClick={() => void faire(async () => void (await enregistrer()))}>
            {t("Enregistrer")}
          </Button>
          <Button disabled={occupe} onClick={() => void faire(async () => setRelu(await enregistrer()))}>
            {t("Relire et émettre")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Case({ nom, valeur, onChange, large, texte }: { nom: string; valeur: string; onChange: (v: string) => void; large: string; texte?: boolean }) {
  return (
    <label className={large}>
      <span className="mb-1 block text-xs text-muted-foreground">{nom}</span>
      <Input inputMode={texte ? undefined : "decimal"} value={valeur} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Jour({ nom, valeur, onChange }: { nom: string; valeur: string; onChange: (v: string) => void }) {
  return (
    <Field label={nom}>
      <Input type="date" value={valeur} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/* ---- Document émis --------------------------------------------------------------------- */

export function Emis({ doc: d, onClose, onChange, onOuvrir }: { doc: DocumentFacture; onClose: () => void; onChange: () => Promise<void>; onOuvrir: (id: string) => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [acompte, setAcompte] = useState("30");
  const facture = d.type === "facture" || d.type === "acompte";

  const faire = async (travail: () => Promise<unknown>) => {
    setOccupe(true);
    setErreur(null);
    try {
      await travail();
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  };
  const suite = (action: Action, corps?: unknown) => void faire(async () => void (await agir(d.id, action, corps), await onChange()));
  /** Une action qui crée un brouillon : on l'ouvre. */
  const creer = (action: Action, corps?: unknown) =>
    void faire(async () => {
      const n = await agir(d.id, action, corps);
      await onChange();
      onOuvrir(n.id);
    });

  return (
    <Modal open onClose={onClose} size="lg">
      <div className="space-y-5">
        <div className="pe-8">
          <h2 className="text-xl font-semibold">
            {nomType(d.type)} {d.numero}
          </h2>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {[d.client, jourEcrit(d.emisLe), etatDe(d)].join(" · ")}
          </p>
          {d.origine && <p className="text-sm text-muted-foreground">{d.type === "avoir" ? tf("Corrige la facture {0}, pour {1}.", d.origine.numero, d.client) : tf("Suit le devis {0}, pour {1}.", d.origine.numero, d.client)}</p>}
        </div>
        <ul className="divide-y divide-border text-sm">
          {d.contenu.lignes.map((l, i) => (
            <li key={i} className="flex justify-between gap-4 py-2">
              <span className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">
                {l.designation}
                <span className="block text-xs text-muted-foreground">
                  {saisie(l.quantite, 3)} {l.unite} × {montant(l.prix, d.contenu.devise)}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{montant(d.totaux.lignes[i] ?? 0, d.contenu.devise)}</span>
            </li>
          ))}
        </ul>
        <LesTotaux d={d} />
        {facture && !d.annulee && d.reste !== undefined && d.reste !== d.totaux.net.ttc && <p className="text-end text-sm">{tf("Après avoirs : {0}", montant(d.reste, d.contenu.devise))}</p>}

        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        {d.type === "devis" && d.reponse?.etat === "accepte" && !d.facture && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            <label className="flex items-center gap-2 text-sm">
              {t("Acompte en %")}
              <Input className="w-20" inputMode="decimal" value={acompte} onChange={(e) => setAcompte(e.target.value)} />
            </label>
            <Button variant="secondary" disabled={occupe} onClick={() => creer("facturer", { acompte })}>
              {t("Facturer un acompte")}
            </Button>
            <Button disabled={occupe} onClick={() => creer("facturer")}>
              {t("Transformer en facture")}
            </Button>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          {d.type === "devis" && !d.facture && d.reponse?.etat !== "refuse" && (
            <Button variant="ghost" disabled={occupe} onClick={() => suite("reponse", { reponse: "refuse" })}>
              {t("Marquer refusé")}
            </Button>
          )}
          {d.type === "devis" && !d.facture && d.reponse?.etat !== "accepte" && (
            <Button variant="secondary" disabled={occupe} onClick={() => suite("reponse", { reponse: "accepte" })}>
              {t("Marquer accepté")}
            </Button>
          )}
          {facture && !d.annulee && (
            <Button variant="ghost" disabled={occupe} onClick={() => creer("avoir")}>
              {t("Corriger par un avoir")}
            </Button>
          )}
          {(d.type === "devis" || d.type === "facture") && (
            <Button variant="ghost" icon={Copy} disabled={occupe} onClick={() => creer("dupliquer")}>
              {t("Dupliquer")}
            </Button>
          )}
          {facture && !d.annulee && (
            <Button variant="secondary" disabled={occupe} onClick={() => suite("paiement", { paye: !d.paye })}>
              {d.paye ? t("Marquer non payée") : t("Marquer payée")}
            </Button>
          )}
          <Button icon={Download} disabled={occupe} onClick={() => void faire(() => telechargerDocument(d))}>
            {t("Télécharger le PDF")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* ---- Fiches ------------------------------------------------------------------------------ */

export function Fiche({ genre, depart, mentionsFr, onClose, onGarde }: { genre: "entreprises" | "clients"; depart?: Entreprise | Client; mentionsFr: Factures["mentionsFr"]; onClose: () => void; onGarde: () => Promise<void> }) {
  const [x, setX] = useState<Record<string, string | boolean | number>>(() => {
    if (depart) return { ...depart, ...("tauxDefaut" in depart ? { tauxDefaut: saisie(depart.tauxDefaut, 2) } : {}) } as Record<string, string | boolean | number>;
    if (genre === "clients") return { professionnel: true, pays: "FR" };
    return { pays: "FR", devise: "EUR", tauxDefaut: "20", delaiJours: "30", prefixe: "F", prefixeDevis: "D", premierNumero: "1", mentionFranchise: mentionsFr.franchise, penalites: mentionsFr.penalites, escompte: mentionsFr.escompte };
  });
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const francais = String(x.pays ?? "").toUpperCase() === "FR";
  const e = depart && "facturesEmises" in depart ? depart : null;

  const champ = (cle: string, nom: string, options: { hint?: string; lignes?: number; fige?: boolean; requis?: boolean } = {}) => (
    <Field label={nom} hint={options.hint} required={options.requis}>
      {options.lignes ? (
        <Textarea rows={options.lignes} value={String(x[cle] ?? "")} onChange={(ev) => setX((v) => ({ ...v, [cle]: ev.target.value }))} />
      ) : (
        <Input disabled={options.fige} value={String(x[cle] ?? "")} onChange={(ev) => setX((v) => ({ ...v, [cle]: ev.target.value }))} />
      )}
    </Field>
  );
  const bascule = (cle: string, nom: string) => (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span>{nom}</span>
      <Switch label={nom} checked={x[cle] === true} onChange={(v) => setX((y) => ({ ...y, [cle]: v }))} />
    </div>
  );
  const garder = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      await enregistrerFiche(genre, depart?.id ?? null, x);
      await onGarde();
    } catch (err) {
      setErreur(message(err));
      setOccupe(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="lg">
      <div className="space-y-4">
        <h2 className="pe-8 text-xl font-semibold">{genre === "clients" ? t("Client") : t("Mon entreprise")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {champ("nom", t("Nom"), { requis: true })}
          {champ("pays", t("Pays (deux lettres)"), { hint: t("FR pour la France. Ailleurs, aucune mention n'est réclamée.") })}
          {champ("adresse", t("Adresse"), { lignes: 3 })}
          <div className="space-y-4">
            {champ("identifiant", francais ? t("SIREN ou SIRET") : t("Numéro d'enregistrement"))}
            {champ("tvaIntra", t("Numéro de TVA"))}
          </div>
          {champ("email", t("E-mail"))}
          {genre === "entreprises" && champ("telephone", t("Téléphone"))}
        </div>
        {genre === "clients" && bascule("professionnel", t("Client professionnel"))}
        {genre === "entreprises" && (
          <>
            {francais && bascule("entrepreneurIndividuel", t("Entrepreneur individuel"))}
            <div className="grid gap-4 sm:grid-cols-2">
              {champ("formeJuridique", t("Forme juridique"))}
              {champ("capital", t("Capital social"))}
              {champ("iban", t("Coordonnées bancaires (IBAN)"))}
              {champ("delaiJours", t("Délai de paiement, en jours"))}
              {champ("devise", t("Devise"))}
              {champ("tauxDefaut", t("Taux de TVA habituel, en %"))}
            </div>
            {bascule("franchise", t("Franchise de TVA : je ne facture pas la TVA"))}
            {x.franchise === true && champ("mentionFranchise", t("Mention de franchise"))}
            {francais && x.franchise !== true && bascule("tvaDebits", t("Option pour la TVA sur les débits"))}
            <div className="grid gap-4 sm:grid-cols-2">
              {champ("penalites", t("Pénalités de retard"), { lignes: 2 })}
              {champ("escompte", t("Escompte"), { lignes: 2 })}
              {champ("assurance", t("Assurance professionnelle"), { lignes: 2, hint: t("Obligatoire pour certains métiers, comme le bâtiment.") })}
              {champ("mentions", t("Autres mentions"), { lignes: 2 })}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {champ("prefixe", t("Préfixe des factures"), { fige: e?.facturesEmises })}
              {champ("premierNumero", t("Premier numéro"), { fige: e?.facturesEmises })}
              {champ("prefixeDevis", t("Préfixe des devis"), { fige: e?.devisEmis })}
            </div>
            <p className="text-xs text-muted-foreground">
              {t("Les numéros se suivent sans trou. Si vous facturez déjà ailleurs pour cette entreprise, ou à plusieurs, choisissez un préfixe que personne d'autre n'utilise. Ces réglages se figent à la première émission.")}
            </p>
          </>
        )}
        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t("Annuler")}
          </Button>
          <Button disabled={occupe || !String(x.nom ?? "").trim()} onClick={() => void garder()}>
            {occupe ? t("Un instant…") : t("Enregistrer")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default FacturesPage;
