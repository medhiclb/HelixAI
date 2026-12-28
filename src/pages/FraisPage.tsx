import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Archive, Camera, Car, Download, FilePlus2, Loader2, Pencil, Plus, ScanText, Trash2, Upload, X, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/cn";
import { decimales, jourEcrit, montant, pourcent, saisie } from "@/lib/factures";
import {
  ACCEPTES,
  CATEGORIES,
  chargerFrais,
  controlerDepense,
  deposerTicket,
  enregistrerDepense,
  enregistrerNote,
  exporterNote,
  nomCategorie,
  pieceDe,
  rangerDepense,
  saisirDepense,
  supprimerDepense,
  supprimerNote,
  type Categorie,
  type Champ,
  type Depense,
  type Frais,
  type Note,
  type Releve,
} from "@/lib/frais";
import { t, tf } from "@/lib/i18n";
import { useUtilisateurCourant } from "@/lib/store/identity";

/**
 * Notes de frais (28/12/2026, gateway/src/frais.ts). On dépose des photos ou
 * des PDF, on relit chaque ticket à côté de son image, on exporte la note.
 *
 * Sous chaque champ, la ligne du ticket d'où il vient. Un champ vide dit
 * pourquoi, avec ce qui a été vu à reprendre d'un clic. Rien ne compte dans un
 * total avant d'avoir été enregistré.
 */

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** Un téléphone ou une tablette : le bouton photo y ouvre l'appareil. */
const tactile = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

export function FraisPage() {
  const [f, setF] = useState<Frais | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  /** Les tickets que l'instance n'a pas pris, ou mal lus, chacun avec sa raison. */
  const [remarques, setRemarques] = useState<{ nom: string; texte: string }[]>([]);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [nouvelle, setNouvelle] = useState<"ticket" | "km" | null>(null);
  const [fiche, setFiche] = useState<{ note: Note | null } | null>(null);
  const [lecture, setLecture] = useState<{ fait: number; total: number } | null>(null);
  const [survol, setSurvol] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const photo = useRef<HTMLInputElement>(null);
  const fichiers = useRef<HTMLInputElement>(null);

  const recharger = useCallback(async () => {
    try {
      const lu = await chargerFrais();
      setF(lu);
      // La note la plus récente d'abord ; une note supprimée ailleurs ne reste pas choisie.
      setNoteId((n) => (n !== null && (n === "" || lu.notes.some((x) => x.id === n)) ? n : (lu.notes[0]?.id ?? "")));
      setErreur(null);
      return lu;
    } catch (e) {
      // La liste d'avant reste : ce qu'on n'a pas pu lire ne s'affiche pas comme vide.
      setErreur(message(e));
      return null;
    }
  }, []);
  useEffect(() => void recharger(), [recharger]);

  const essayer = async (travail: () => Promise<unknown>) => {
    setOccupe(true);
    try {
      await travail();
      await recharger();
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  };

  const deposer = async (liste: File[]) => {
    if (!f || liste.length === 0 || lecture) return;
    const ou = noteId ?? "";
    setRemarques([]);
    let premiere: string | null = null;
    // Un par un : la lecture d'image occupe la machine, et l'ordre des tickets est gardé.
    for (const [i, fichier] of liste.entries()) {
      setLecture({ fait: i + 1, total: liste.length });
      try {
        const { depense, avertissement } = await deposerTicket(fichier, ou, f.bornes);
        premiere ??= depense.id;
        if (avertissement) setRemarques((r) => [...r, { nom: fichier.name, texte: avertissement }]);
      } catch (e) {
        setRemarques((r) => [...r, { nom: fichier.name, texte: message(e) }]);
      }
      await recharger();
    }
    setLecture(null);
    if (liste.length === 1 && premiere) setOuverte(premiere);
  };

  const note = f?.notes.find((n) => n.id === noteId) ?? null;
  const siennes = f?.depenses.filter((d) => d.noteId === (note?.id ?? "")) ?? [];
  const aRanger = f?.depenses.filter((d) => d.noteId === "").length ?? 0;
  const depense = f?.depenses.find((d) => d.id === ouverte) ?? null;
  const aRelire = siennes.filter((d) => !d.relue);
  const exporter = (format: "pdf" | "csv" | "archive") => void essayer(() => exporterNote(note, format));

  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setSurvol(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSurvol(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setSurvol(false);
        void deposer([...e.dataTransfer.files]);
      }}
    >
      <div className="mx-auto max-w-4xl space-y-6 p-5 pb-12 sm:p-8 lg:p-10">
        <header className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <ScanText size={18} aria-hidden="true" />
            <Link to="/services" className="hover:text-foreground hover:underline">
              {t("Services")}
            </Link>
          </div>
          <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">{t("Notes de frais")}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("Vos tickets sont lus sur votre instance. Relisez chaque valeur à côté de l'image. Gardez vos tickets selon les règles de votre entreprise.")}
          </p>
        </header>

        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        {!f && !erreur && <p className="text-sm text-muted-foreground">{t("Chargement…")}</p>}
        {f && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                className="min-w-0 flex-1 basis-56 sm:max-w-sm"
                value={noteId ?? ""}
                onChange={setNoteId}
                options={[...f.notes.map((n) => ({ value: n.id, label: n.titre, detail: montant(n.totaux.total, n.devise) })), { value: "", label: tf("À ranger ({0})", aRanger) }]}
              />
              {note && <Button variant="ghost" icon={Pencil} aria-label={t("Modifier la note")} title={t("Modifier la note")} onClick={() => setFiche({ note })} />}
              <Button variant="secondary" icon={FilePlus2} onClick={() => setFiche({ note: null })}>
                {t("Nouvelle note")}
              </Button>
            </div>

            <section className={cn("space-y-3 rounded-2xl border border-dashed p-5 text-center transition-colors", survol ? "border-primary bg-primary/5" : "border-border")}>
              <div className="flex flex-wrap justify-center gap-2">
                {tactile() && (
                  <Button icon={Camera} disabled={Boolean(lecture)} onClick={() => photo.current?.click()}>
                    {t("Photographier un ticket")}
                  </Button>
                )}
                <Button variant={tactile() ? "secondary" : "primary"} icon={Upload} disabled={Boolean(lecture)} onClick={() => fichiers.current?.click()}>
                  {t("Choisir des tickets")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {lecture ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    {tf("Lecture du ticket {0} sur {1}…", lecture.fait, lecture.total)}
                  </span>
                ) : (
                  t("Photos JPEG, PNG ou WebP, et PDF, 15 Mo au plus. Posez le ticket à plat, bien éclairé.")
                )}
              </p>
              <input ref={photo} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => (void deposer([...(e.target.files ?? [])]), (e.target.value = ""))} />
              <input ref={fichiers} type="file" accept={ACCEPTES} multiple className="hidden" onChange={(e) => (void deposer([...(e.target.files ?? [])]), (e.target.value = ""))} />
              <div className="flex flex-wrap justify-center gap-1">
                <Button variant="ghost" size="sm" icon={Plus} onClick={() => setNouvelle("ticket")}>
                  {t("Saisir sans ticket")}
                </Button>
                <Button variant="ghost" size="sm" icon={Car} onClick={() => setNouvelle("km")}>
                  {t("Ajouter des kilomètres")}
                </Button>
              </div>
            </section>
            {remarques.length > 0 && (
              <InfoBox tone="warning">
                <ul className="space-y-1">
                  {remarques.map((r, i) => (
                    <li key={i}>
                      <strong>{r.nom}</strong> : {r.texte}
                    </li>
                  ))}
                </ul>
              </InfoBox>
            )}

            {siennes.length === 0 ? (
              <p className="text-sm text-muted-foreground">{note ? t("Cette note est vide : déposez un premier ticket.") : t("Rien à ranger.")}</p>
            ) : (
              <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
                {siennes.map((d) => (
                  <li key={d.id}>
                    <button type="button" onClick={() => setOuverte(d.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-start transition-colors hover:bg-muted/40">
                      <span className="min-w-0 flex-1 basis-40">
                        <span className="block text-sm font-medium [overflow-wrap:anywhere]">
                          <bdi>{d.commercant || d.piece?.nom || t("Ticket")}</bdi>
                        </span>
                        <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">{[jourEcrit(d.date), d.categorie && nomCategorie(d.categorie), d.motif].filter(Boolean).join(" · ")}</span>
                      </span>
                      {!d.relue && <Etiquette fort>{t("À relire")}</Etiquette>}
                      {d.doublons.length > 0 && <Etiquette>{t("Doublon ?")}</Etiquette>}
                      {d.relue && note && d.devise !== note.devise && d.converti?.devise !== note.devise && <Etiquette>{t("À convertir")}</Etiquette>}
                      <span className="text-sm font-medium tabular-nums">{d.total === null ? "" : d.devise ? montant(d.total, d.devise) : saisie(d.total, 2, 2)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {siennes.length > 0 && (
              <section className="space-y-4">
                {note && <LesTotaux note={note} />}
                {aRelire.length > 0 && <p className="text-sm text-muted-foreground">{tf("À relire avant d'exporter : {0}.", aRelire.length)}</p>}
                <div className="flex flex-wrap justify-end gap-2">
                  {note && (
                    <Button icon={Download} disabled={occupe || aRelire.length > 0} onClick={() => exporter("pdf")}>
                      {t("PDF avec justificatifs")}
                    </Button>
                  )}
                  <Button variant="secondary" icon={Download} disabled={occupe || aRelire.length > 0} onClick={() => exporter("csv")}>
                    {t("CSV")}
                  </Button>
                  <Button variant="ghost" icon={Archive} disabled={occupe} onClick={() => exporter("archive")}>
                    {t("Archive")}
                  </Button>
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {f && (depense || nouvelle) && (
        <Relecture
          key={depense?.id ?? nouvelle}
          depense={depense}
          genre={depense?.genre ?? nouvelle ?? "ticket"}
          note={f.notes.find((n) => n.id === (depense ? depense.noteId : noteId)) ?? null}
          notes={f.notes}
          suivante={depense ? (aRelire.find((d) => d.id !== depense.id)?.id ?? null) : null}
          onClose={() => {
            setOuverte(null);
            setNouvelle(null);
          }}
          onOuvrir={setOuverte}
          onChange={recharger}
        />
      )}
      {f && fiche && (
        <FicheNote
          note={fiche.note}
          contenu={fiche.note ? f.depenses.filter((d) => d.noteId === fiche.note!.id).length : 0}
          onClose={() => setFiche(null)}
          onGarde={async (id) => {
            setFiche(null);
            await recharger();
            setNoteId(id);
          }}
        />
      )}
    </div>
  );
}

const Etiquette = ({ children, fort }: { children: ReactNode; fort?: boolean }) => (
  <span className={cn("rounded-full px-2 py-0.5 text-xs", fort ? "bg-warning/15 text-foreground" : "bg-muted text-muted-foreground")}>{children}</span>
);

/* ---- Totaux, tels que l'instance les a calculés ------------------------------------- */

const nomTaux = (taux: number | null) => (taux === null ? t("TVA, taux non précisé") : tf("TVA {0}", pourcent(taux)));

function LesTotaux({ note }: { note: Note }) {
  const x = note.totaux;
  const rang = (nom: string, v: string, fort = false) => (
    <div className={fort ? "flex justify-between gap-6 border-t border-border pt-1.5 font-semibold" : "flex justify-between gap-6 text-muted-foreground"}>
      <dt>{nom}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  );
  return (
    <dl className="ms-auto w-full max-w-sm space-y-1 text-sm">
      {x.parCategorie.map((c) => (
        <div key={c.categorie}>{rang(nomCategorie(c.categorie), montant(c.total, note.devise))}</div>
      ))}
      {rang(t("Total de la note"), montant(x.total, note.devise), true)}
      {x.parDevise.flatMap((d) => d.parTaux.map((p) => <div key={`${d.devise}${p.taux}`}>{rang(nomTaux(p.taux), montant(p.tva, d.devise))}</div>))}
      {x.nonConverties > 0 && <p className="pt-1 text-xs text-muted-foreground">{tf("Dépenses sans montant converti, hors du total : {0}.", x.nonConverties)}</p>}
    </dl>
  );
}

/* ---- Relire une dépense --------------------------------------------------------------- */

interface Saisie {
  commercant: string;
  date: string;
  devise: string;
  total: string;
  categorie: Categorie | "";
  motif: string;
  converti: string;
  distance: string;
  tauxKm: string;
  tva: { taux: string; base: string; tva: string }[];
}

function depuis(d: Depense | null, genre: "ticket" | "km", devise: string): Saisie {
  const dec = decimales(d?.devise || devise || "EUR");
  return {
    commercant: d?.commercant ?? "",
    date: d?.date ?? "",
    // Un ticket dont la devise n'est pas lue reste sans devise ; une saisie à la main part de celle de la note.
    devise: d ? d.devise : devise,
    total: d?.total != null ? saisie(d.total, dec, dec) : "",
    categorie: d?.categorie ?? (genre === "km" ? "transport" : ""),
    motif: d?.motif ?? "",
    converti: d?.converti ? saisie(d.converti.montant, decimales(d.converti.devise), decimales(d.converti.devise)) : "",
    distance: d?.km ? saisie(d.km.distance, 2) : "",
    tauxKm: d?.km ? saisie(d.km.taux, 3, 2) : "",
    tva: (d?.tva ?? []).map((x) => ({ taux: x.taux === null ? "" : saisie(x.taux, 2), base: x.base === null ? "" : saisie(x.base, dec, dec), tva: saisie(x.tva, dec, dec) })),
  };
}

/** La fenêtre est exportée pour l'essai (scripts/essai-frais.mjs), qui la dessine sans navigateur. */
export function Relecture({
  depense: d,
  genre,
  note,
  notes,
  suivante,
  onClose,
  onOuvrir,
  onChange,
}: {
  depense: Depense | null;
  genre: "ticket" | "km";
  note: Note | null;
  notes: Note[];
  /** Une autre dépense à relire dans la même note : on y passe en enregistrant. */
  suivante: string | null;
  onClose: () => void;
  onOuvrir: (id: string) => void;
  onChange: () => Promise<unknown>;
}) {
  const [x, setX] = useState<Saisie>(() => depuis(d, genre, note?.devise ?? "EUR"));
  /** Ce que l'instance dit de la saisie en cours : contrôles, doublons, total des kilomètres. */
  const [vu, setVu] = useState(d);
  const [touches, setTouches] = useState<Partial<Record<Champ, true>>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const modifie = useRef(false);
  const tour = useRef(0);

  const change = (p: Partial<Saisie>, champ?: Champ) => {
    modifie.current = true;
    if (champ) setTouches((v) => ({ ...v, [champ]: true }));
    setX((v) => ({ ...v, ...p }));
  };

  useEffect(() => {
    if (!d || !modifie.current) return;
    const moi = ++tour.current;
    const minuterie = setTimeout(() => {
      // Une saisie en cours est souvent illisible : l'erreur attend l'enregistrement.
      controlerDepense(d.id, x).then(
        (v) => tour.current === moi && setVu(v),
        () => undefined,
      );
    }, 400);
    return () => clearTimeout(minuterie);
  }, [x, d]);

  const faire = async (travail: () => Promise<void>) => {
    setOccupe(true);
    setErreur(null);
    try {
      await travail();
    } catch (err) {
      setErreur(message(err));
      setOccupe(false);
    }
  };
  const enregistrer = () =>
    void faire(async () => {
      if (d) await enregistrerDepense(d.id, x);
      else await saisirDepense({ ...x, genre, note: note?.id ?? "" });
      modifie.current = false;
      await onChange();
      if (suivante) onOuvrir(suivante);
      else onClose();
    });
  const fermer = () => {
    if (modifie.current && !window.confirm(t("Fermer sans enregistrer vos changements ?"))) return;
    onClose();
  };

  // Une dépense déjà enregistrée n'a plus à rappeler comment elle a été lue.
  const releve = (c: Champ): Releve | undefined => (d && !d.relue && !touches[c] ? d.releves?.[c] : undefined);
  const dec = decimales(x.devise || "EUR");
  const etrangere = note && x.devise.length === 3 && x.devise !== note.devise;
  const ligneTva = (i: number, p: Partial<Saisie["tva"][number]>) => change({ tva: x.tva.map((l, j) => (j === i ? { ...l, ...p } : l)) }, "tva");
  const suiteVide = suivante !== null && d !== null && !d.relue;

  return (
    <Modal open onClose={fermer} size="xl" className={cn("max-sm:p-4", d?.piece && "!max-w-5xl")}>
      <div className="space-y-5">
        <div className="pe-8">
          <h2 className="text-xl font-semibold">{genre === "km" ? t("Kilomètres") : d ? (d.relue ? t("Dépense") : t("Relire le ticket")) : t("Dépense sans ticket")}</h2>
          {d && !d.relue && d.piece && (
            <p className="text-sm text-muted-foreground">
              {(d.piece.confiance ?? 100) < 60 ? t("La photo est difficile à lire : vérifiez chaque valeur.") : t("Vérifiez chaque valeur avec l'image. Ce qui n'était pas sûr est resté vide.")}
            </p>
          )}
        </div>
        {(vu?.doublons ?? []).map((y) => (
          <InfoBox key={y.id} tone="warning">
            {y.memeFichier ? tf("Ce fichier est déjà déposé : {0}, {1}.", y.commercant || t("Ticket"), jourEcrit(y.date) || t("sans date")) : tf("Doublon probable : même commerçant, même jour et même total que {0}, {1}.", y.commercant, jourEcrit(y.date))}
          </InfoBox>
        ))}

        <div className={cn("grid gap-5", d?.piece && "lg:grid-cols-2")}>
          {d?.piece && <Piece depense={d} />}
          <div className="space-y-4">
            <Champs nom={genre === "km" ? t("Trajet") : t("Commerçant")} releve={releve("commercant")} onChoisir={(v) => change({ commercant: String(v) }, "commercant")}>
              <Input dir="auto" value={x.commercant} maxLength={120} placeholder={genre === "km" ? t("Lyon, Grenoble, aller et retour") : undefined} onChange={(ev) => change({ commercant: ev.target.value }, "commercant")} />
            </Champs>
            <Champs nom={t("Date")} releve={releve("date")} ecrire={(v) => jourEcrit(String(v))} onChoisir={(v) => change({ date: String(v) }, "date")}>
              <Input type="date" value={x.date} onChange={(ev) => change({ date: ev.target.value }, "date")} />
            </Champs>
            {genre === "km" ? (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Distance (km)")}>
                  <Input inputMode="decimal" value={x.distance} onChange={(ev) => change({ distance: ev.target.value })} />
                </Field>
                <Field label={t("Taux par km")} hint={t("Celui de votre entreprise.")}>
                  <Input inputMode="decimal" value={x.tauxKm} onChange={(ev) => change({ tauxKm: ev.target.value })} />
                </Field>
                {vu?.total != null && d && <p className="col-span-2 text-sm font-medium">{tf("Total : {0}", montant(vu.total, vu.devise || "EUR"))}</p>}
              </div>
            ) : (
              <Champs nom={t("Total TTC")} releve={releve("total")} ecrire={(v) => (x.devise ? montant(Number(v), x.devise) : saisie(Number(v), dec, dec))} onChoisir={(v) => change({ total: saisie(Number(v), dec, dec) }, "total")}>
                <Input inputMode="decimal" value={x.total} onChange={(ev) => change({ total: ev.target.value }, "total")} />
              </Champs>
            )}
            <Champs nom={t("Devise")} releve={releve("devise")} onChoisir={(v) => change({ devise: String(v) }, "devise")}>
              <Input value={x.devise} maxLength={3} placeholder="EUR" onChange={(ev) => change({ devise: ev.target.value.toUpperCase() }, "devise")} />
            </Champs>
            {etrangere && (
              <Field label={tf("Montant converti en {0}", note.devise)} hint={t("Facultatif. Reprenez celui de votre relevé bancaire : aucun taux de change n'est calculé ici.")}>
                <Input inputMode="decimal" value={x.converti} onChange={(ev) => change({ converti: ev.target.value })} />
              </Field>
            )}
            <Champs nom={t("Catégorie")} releve={releve("categorie")} ecrire={(v) => nomCategorie(v as Categorie)} onChoisir={(v) => change({ categorie: v as Categorie }, "categorie")}>
              <Select value={x.categorie} placeholder={t("À choisir")} onChange={(v) => change({ categorie: v as Categorie }, "categorie")} options={CATEGORIES.map((c) => ({ value: c, label: nomCategorie(c) }))} />
            </Champs>
            {genre === "ticket" && (
              <Champs nom={t("TVA")} releve={releve("tva")} absent={t("Pas de TVA détaillée lue sur ce ticket.")} onChoisir={() => undefined}>
                <div className="space-y-2">
                  {x.tva.map((l, i) => (
                    <div key={i} className="flex items-end gap-2">
                      <Case nom={t("Taux %")} valeur={l.taux} onChange={(taux) => ligneTva(i, { taux })} />
                      <Case nom={t("HT")} valeur={l.base} onChange={(base) => ligneTva(i, { base })} />
                      <Case nom={t("TVA")} valeur={l.tva} onChange={(tva) => ligneTva(i, { tva })} />
                      <button type="button" aria-label={t("Supprimer la ligne")} title={t("Supprimer la ligne")} className="rounded-lg p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => change({ tva: x.tva.filter((_, j) => j !== i) }, "tva")}>
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  <Button variant="ghost" size="sm" icon={Plus} onClick={() => change({ tva: [...x.tva, { taux: "", base: "", tva: "" }] }, "tva")}>
                    {t("Ajouter un taux")}
                  </Button>
                </div>
              </Champs>
            )}
            {(vu?.alertes ?? []).map((a, i) => (
              <InfoBox key={i} tone="warning">
                {a.quoi === "somme"
                  ? tf("HT + TVA ne donne pas le total : écart de {0}. Un pourboire ou une taxe de séjour peuvent l'expliquer.", montant(a.ecart, x.devise || "EUR"))
                  : a.quoi === "taux"
                    ? tf("La TVA à {0} ne correspond pas à son montant HT.", pourcent(a.taux))
                    : t("La TVA est trop élevée pour ce total.")}
              </InfoBox>
            ))}
            <Field label={t("Objet de la dépense")}>
              <Input dir="auto" value={x.motif} maxLength={300} placeholder={t("Déjeuner avec un client")} onChange={(ev) => change({ motif: ev.target.value })} />
            </Field>
            {d && notes.length > 0 && (
              <Field label={t("Note")}>
                <Select
                  value={d.noteId}
                  disabled={occupe}
                  onChange={(v) => void faire(async () => (await rangerDepense(d.id, v), await onChange(), setOccupe(false)))}
                  options={[...notes.map((n) => ({ value: n.id, label: n.titre })), { value: "", label: t("À ranger") }]}
                />
              </Field>
            )}
            {d?.modele && !d.relue && <p className="text-xs text-muted-foreground">{tf("Lecture aidée par {0}, sur cette machine.", d.modele)}</p>}
          </div>
        </div>

        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        <div className="flex flex-wrap justify-end gap-2">
          {d && (
            <Button
              variant="ghost"
              icon={Trash2}
              disabled={occupe}
              onClick={() => {
                if (!window.confirm(d.piece ? t("Supprimer cette dépense et son justificatif ?") : t("Supprimer cette dépense ?"))) return;
                void faire(async () => {
                  await supprimerDepense(d.id);
                  onClose();
                  await onChange();
                });
              }}
            >
              {t("Supprimer")}
            </Button>
          )}
          <span className="flex-1" />
          <Button disabled={occupe} onClick={enregistrer}>
            {occupe ? t("Un instant…") : suiteVide ? t("Enregistrer et relire le suivant") : t("Enregistrer")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Un champ, et dessous d'où vient sa valeur, ou pourquoi il est vide. */
function Champs({ nom, releve: r, absent, ecrire = String, onChoisir, children }: { nom: string; releve?: Releve; absent?: string; ecrire?: (v: string | number) => string; onChoisir: (v: string | number) => void; children: ReactNode }) {
  const raison =
    r?.etat === "absent"
      ? (absent ?? t("Pas trouvé sur le ticket."))
      : r?.etat !== "douteux"
        ? ""
        : r.raison === "abime" || (r.raison === "ambigu" && !r.propositions?.length)
          ? t("Mal imprimé ou mal lu, à vérifier.")
          : r.raison === "incoherent"
            ? t("Ne tombe pas juste avec le reste du ticket, à vérifier.")
            : r.raison === "date"
              ? t("Date improbable, à vérifier.")
              : t("Plusieurs lectures possibles, à choisir.");
  return (
    <Field label={nom}>
      {children}
      {r && (
        <div className="space-y-1.5 text-xs text-muted-foreground">
          {raison && <p className={r.etat === "douteux" ? "font-medium text-foreground" : undefined}>{raison}</p>}
          {r.etat === "modele" && <p>{t("Proposé par un modèle de cette machine, à vérifier.")}</p>}
          {r.extrait && (
            <p className="[overflow-wrap:anywhere]">
              {t("Sur le ticket :")} <q dir="auto">{r.extrait}</q>
            </p>
          )}
          {r.etat === "douteux" && (r.propositions ?? []).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {r.propositions!.map((p) => (
                <button key={p} type="button" dir="auto" className="rounded-full border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted" onClick={() => onChoisir(p)}>
                  {ecrire(p)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Field>
  );
}

function Case({ nom, valeur, onChange }: { nom: string; valeur: string; onChange: (v: string) => void }) {
  return (
    <label className="min-w-0 flex-1">
      <span className="mb-1 block text-xs text-muted-foreground">{nom}</span>
      <Input inputMode="decimal" value={valeur} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** Le justificatif, page par page ; un clic l'agrandit. Le texte lu et le PDF d'origine se téléchargent. */
function Piece({ depense: d }: { depense: Depense }) {
  const [pages, setPages] = useState<string[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [grand, setGrand] = useState(false);
  const [texte, setTexte] = useState<string | null>(null);
  const nombre = d.piece?.pages ?? 0;
  useEffect(() => {
    let vivant = true;
    const adresses: string[] = [];
    void (async () => {
      try {
        for (let i = 1; i <= nombre; i++) {
          const adresse = URL.createObjectURL(await pieceDe(d.id, `p${i}`));
          adresses.push(adresse);
          if (!vivant) return URL.revokeObjectURL(adresse);
          setPages([...adresses]);
        }
      } catch (e) {
        if (vivant) setErreur(message(e));
      }
    })();
    return () => {
      vivant = false;
      adresses.forEach((a) => URL.revokeObjectURL(a));
    };
  }, [d.id, nombre]);
  return (
    <div className="min-w-0 space-y-2 lg:sticky lg:top-0 lg:self-start">
      <div className="max-h-[40vh] overflow-auto rounded-xl border border-border bg-muted/40 lg:max-h-[70vh]">
        {pages.map((p, i) => (
          <button key={p} type="button" onClick={() => setGrand((v) => !v)} aria-label={grand ? t("Réduire l'image") : t("Agrandir l'image")} className={cn("block", grand ? "w-[220%] cursor-zoom-out" : "w-full cursor-zoom-in")}>
            <img src={p} alt={tf("Justificatif, page {0}", i + 1)} className="w-full" />
          </button>
        ))}
        {erreur && <p className="p-4 text-sm">{erreur}</p>}
      </div>
      <div className="flex flex-wrap gap-1">
        <Button variant="ghost" size="sm" icon={ZoomIn} onClick={() => setGrand((v) => !v)}>
          {grand ? t("Réduire l'image") : t("Agrandir l'image")}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => (texte === null ? void pieceDe(d.id, "texte").then((b) => b.text()).then(setTexte, (e: unknown) => setErreur(message(e))) : setTexte(null))}>
          {texte === null ? t("Voir le texte lu") : t("Masquer le texte lu")}
        </Button>
      </div>
      {texte !== null && (
        <pre dir="auto" className="max-h-60 overflow-auto whitespace-pre-wrap rounded-xl bg-muted/60 p-3 text-xs [overflow-wrap:anywhere]">
          {texte.trim() || t("Aucun texte lu.")}
        </pre>
      )}
    </div>
  );
}

/* ---- La note ------------------------------------------------------------------------------ */

function FicheNote({ note, contenu, onClose, onGarde }: { note: Note | null; contenu: number; onClose: () => void; onGarde: (id: string) => Promise<void> }) {
  const moi = useUtilisateurCourant();
  const [titre, setTitre] = useState(note?.titre ?? "");
  const [personne, setPersonne] = useState(note?.personne ?? moi.fullName ?? "");
  const [devise, setDevise] = useState(note?.devise ?? "EUR");
  const [avec, setAvec] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const faire = async (travail: () => Promise<void>) => {
    setOccupe(true);
    setErreur(null);
    try {
      await travail();
    } catch (e) {
      setErreur(message(e));
      setOccupe(false);
    }
  };
  return (
    <Modal open onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void faire(async () => onGarde((await enregistrerNote(note?.id ?? null, { titre, personne, devise })).id));
        }}
      >
        <h2 className="pe-8 text-xl font-semibold">{note ? t("Modifier la note") : t("Nouvelle note")}</h2>
        <Field label={t("Titre")}>
          <Input autoFocus dir="auto" value={titre} maxLength={120} placeholder={t("Déplacement Lyon, décembre")} onChange={(e) => setTitre(e.target.value)} />
        </Field>
        <Field label={t("Au nom de")}>
          <Input dir="auto" value={personne} maxLength={120} onChange={(e) => setPersonne(e.target.value)} />
        </Field>
        <Field label={t("Devise du remboursement")}>
          <Input value={devise} maxLength={3} onChange={(e) => setDevise(e.target.value.toUpperCase())} />
        </Field>
        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="submit" disabled={occupe}>
            {t("Enregistrer")}
          </Button>
        </div>
        {note && (
          <div className="space-y-2 border-t border-border pt-4 text-sm">
            {contenu > 0 && (
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-0.5" checked={avec} onChange={(e) => setAvec(e.target.checked)} />
                <span>{tf("Supprimer aussi ses dépenses et leurs justificatifs ({0}). Sinon, elles reviennent dans « À ranger ».", contenu)}</span>
              </label>
            )}
            <Button
              variant={avec ? "destructive" : "ghost"}
              icon={Trash2}
              disabled={occupe}
              onClick={() => {
                if (!window.confirm(tf("Supprimer « {0} » ?", note.titre))) return;
                void faire(async () => {
                  await supprimerNote(note.id, avec);
                  await onGarde("");
                });
              }}
            >
              {t("Supprimer la note")}
            </Button>
          </div>
        )}
      </form>
    </Modal>
  );
}
