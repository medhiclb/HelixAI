import { useState } from "react";
import { Copy, Globe, ListPlus, Lock, Pencil, Plus, Trash2, Users } from "lucide-react";
import { SettingsPage, SettingsRow, Card } from "@/components/settings/SettingsShell";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { SearchInput } from "@/components/ui/SearchInput";
import { ChoixVisibilite } from "@/pages/BibliothequePage";
import { useGroupes, type Groupe } from "@/lib/groupes";
import type { Visibilite } from "@/lib/bibliotheque";
import {
  BORNES,
  creerConsigne,
  exemplesDeConsignes,
  filtrerConsignes,
  modifierConsigne,
  nomsDesVariables,
  prevenirConsignes,
  supprimerConsigne,
  useConsignes,
  type Consigne,
  type DonneesConsigne,
} from "@/lib/consignes";
import { t, tf } from "@/lib/i18n";

type Filtre = "toutes" | "miennes" | "partagees";
type Ouverte = { genre: "nouvelle"; initial?: Partial<DonneesConsigne> } | { genre: "existante"; consigne: Consigne };

/**
 * Réglages, « Consignes » (14/12/2026) : la bibliothèque de consignes
 * réutilisables, appelées dans le Chat par « / ». On y crée, modifie,
 * duplique, supprime et filtre ; on y trouve aussi quelques exemples, ajoutés
 * seulement si on clique. Les droits sont ceux de l'instance
 * (gateway/src/consignes.ts) : l'écran ne fait que les montrer.
 */
export function ConsignesSettings() {
  const { liste, erreur } = useConsignes();
  const { etat: groupes } = useGroupes();
  const mesGroupes = (groupes?.groupes ?? []).filter((g) => g.estMembre);
  const [ouverte, setOuverte] = useState<Ouverte | null>(null);
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState<Filtre>("toutes");
  const [erreurAction, setErreurAction] = useState<string | null>(null);
  const [ajoutEnCours, setAjoutEnCours] = useState<string | null>(null);

  const consignes = liste ?? [];
  const visibles = filtrerConsignes(
    consignes.filter((c) => filtre === "toutes" || (filtre === "miennes" ? c.estAuteur : !c.estAuteur)),
    recherche,
  );
  const exemples = exemplesDeConsignes();
  const miennes = consignes.filter((c) => c.estAuteur);

  const dupliquer = async (c: Consigne) => {
    setErreurAction(null);
    try {
      // Une copie est à soi et privée : on la partage ensuite si on veut.
      await creerConsigne({ titre: tf("{0} (copie)", c.titre).slice(0, BORNES.titre), texte: c.texte, visibilite: "prive", groupes: [] });
      prevenirConsignes();
    } catch (err) {
      setErreurAction(err instanceof Error ? err.message : String(err));
    }
  };

  const ajouterExemple = async (x: { cle: string; titre: string; texte: string }) => {
    setErreurAction(null);
    setAjoutEnCours(x.cle);
    try {
      await creerConsigne({ titre: x.titre, texte: x.texte, visibilite: "prive", groupes: [], exemple: x.cle });
      prevenirConsignes();
    } catch (err) {
      setErreurAction(err instanceof Error ? err.message : String(err));
    } finally {
      setAjoutEnCours(null);
    }
  };

  const filtres: { id: Filtre; label: string }[] = [
    { id: "toutes", label: t("Toutes") },
    { id: "miennes", label: t("Les miennes") },
    { id: "partagees", label: t("Partagées avec moi") },
  ];

  return (
    <SettingsPage
      title={t("Consignes")}
      subtitle={t("Vos demandes habituelles, enregistrées une fois et rappelées dans le Chat en tapant « / » au début du champ.")}
    >
      <SettingsRow
        title={t("Vos consignes")}
        desc={t("Un titre court et le texte à insérer. Écrivez {{sujet}} pour une partie à remplir : une fois la consigne insérée, Tab sélectionne chaque variable à tour de rôle.")}
      >
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              containerClassName="min-w-[200px] flex-1"
              placeholder={t("Chercher une consigne")}
              aria-label={t("Chercher une consigne")}
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
            />
            <div role="group" aria-label={t("Filtrer")} className="flex gap-1">
              {filtres.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filtre === f.id}
                  onClick={() => setFiltre(f.id)}
                  className={
                    filtre === f.id
                      ? "rounded-full border border-ring bg-muted px-3 py-1 text-xs text-foreground"
                      : "rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-muted"
                  }
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {liste === null && !erreur && <p className="mt-4 text-sm text-muted-foreground">{t("Chargement des consignes...")}</p>}
          {/* Lecture ratée : on le dit, et la liste d'avant (s'il y en avait une) reste affichée. */}
          {erreur && <InfoBox tone="warning" className="mt-4">{erreur}</InfoBox>}
          {liste !== null && consignes.length === 0 && (
            <p className="mt-4 text-sm text-muted-foreground">{t("Aucune consigne pour l'instant. Créez-en une, ou partez d'un exemple ci-dessous.")}</p>
          )}
          {liste !== null && consignes.length > 0 && visibles.length === 0 && (
            <p className="mt-4 text-sm text-muted-foreground">{t("Aucune consigne ne correspond.")}</p>
          )}
          {visibles.length > 0 && (
            <ul className="mt-2 divide-y divide-border">
              {visibles.map((c) => (
                <LigneConsigne
                  key={c.id}
                  consigne={c}
                  groupes={groupes?.groupes ?? []}
                  onOuvrir={() => setOuverte({ genre: "existante", consigne: c })}
                  onDupliquer={() => void dupliquer(c)}
                />
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button icon={Plus} onClick={() => setOuverte({ genre: "nouvelle" })} disabled={miennes.length >= BORNES.parCompte}>
              {t("Créer une consigne")}
            </Button>
            {miennes.length >= BORNES.parCompte && (
              <span className="text-xs text-muted-foreground">{tf("{0} consignes au plus par compte.", BORNES.parCompte)}</span>
            )}
          </div>
          {erreurAction && <p className="mt-2 text-xs text-destructive">{erreurAction}</p>}
        </Card>
      </SettingsRow>

      <SettingsRow title={t("Partage")} desc={t("Qui voit une consigne, et qui la modifie.")}>
        <InfoBox tone="muted" leading={<Users size={15} strokeWidth={1.75} />}>
          {t("Une consigne est à vous seul, à des groupes dont vous êtes membre, ou à toute l'équipe. Ceux avec qui vous la partagez la lisent et l'utilisent ; vous seul la modifiez, la partagez autrement ou la supprimez. Un administrateur peut corriger ou retirer une consigne partagée, jamais en lire une privée. Pour adapter la consigne d'un collègue, dupliquez-la : la copie est à vous.")}
        </InfoBox>
      </SettingsRow>

      <SettingsRow title={t("Exemples")} desc={t("À ajouter si vous le souhaitez, puis à adapter. Ajoutés pour vous seul.")} last>
        <Card>
          <ul className="divide-y divide-border">
            {exemples.map((x) => {
              const deja = miennes.some((c) => c.exemple === x.cle);
              return (
                <li key={x.cle} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">{x.titre}</p>
                    <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">{x.texte}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={Plus}
                    disabled={deja || liste === null || ajoutEnCours !== null}
                    onClick={() => void ajouterExemple(x)}
                  >
                    {deja ? t("Ajoutée") : t("Ajouter")}
                  </Button>
                </li>
              );
            })}
          </ul>
        </Card>
      </SettingsRow>

      {ouverte && (
        <EditeurConsigne
          consigne={ouverte.genre === "existante" ? ouverte.consigne : null}
          initial={ouverte.genre === "nouvelle" ? ouverte.initial : undefined}
          mesGroupes={mesGroupes}
          onFermer={() => setOuverte(null)}
        />
      )}
    </SettingsPage>
  );
}

function PastillePartage({ consigne, groupes }: { consigne: Consigne; groupes: Groupe[] }) {
  if (consigne.visibilite === "organisation") {
    return (
      <span className="inline-flex items-center gap-1">
        <Globe size={12} strokeWidth={1.75} /> {consigne.estAuteur ? t("Partagée à toute l'équipe") : t("Partagée par un collègue")}
      </span>
    );
  }
  if (consigne.visibilite === "groupes") {
    const noms = consigne.groupes.map((id) => groupes.find((g) => g.id === id)?.nom ?? t("Groupe supprimé"));
    return (
      <span className="inline-flex items-center gap-1">
        <Users size={12} strokeWidth={1.75} /> {consigne.estAuteur ? tf("Partagée à {0}", noms.join(", ")) : tf("Partagée par un collègue à {0}", noms.join(", "))}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <Lock size={12} strokeWidth={1.75} /> {t("Pour vous seul")}
    </span>
  );
}

function LigneConsigne({
  consigne,
  groupes,
  onOuvrir,
  onDupliquer,
}: {
  consigne: Consigne;
  groupes: Groupe[];
  onOuvrir: () => void;
  onDupliquer: () => void;
}) {
  const variables = nomsDesVariables(consigne.texte);
  return (
    <li className="flex items-start gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{consigne.titre}</p>
        <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">{consigne.texte}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
          <PastillePartage consigne={consigne} groupes={groupes} />
          {variables.length > 0 && <span>{tf("Variables : {0}", variables.join(", "))}</span>}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="sm" icon={Pencil} onClick={onOuvrir}>
          {consigne.modifiable ? t("Modifier") : t("Lire")}
        </Button>
        <Button variant="ghost" size="sm" icon={Copy} aria-label={tf("Dupliquer {0}", consigne.titre)} title={t("Dupliquer")} onClick={onDupliquer} />
      </div>
    </li>
  );
}

function EditeurConsigne({
  consigne,
  initial,
  mesGroupes,
  onFermer,
}: {
  consigne: Consigne | null;
  initial?: Partial<DonneesConsigne>;
  mesGroupes: Groupe[];
  onFermer: () => void;
}) {
  const lectureSeule = consigne !== null && !consigne.modifiable;
  // Le partage est le choix de l'autrice : un administrateur qui corrige une consigne partagée n'y touche pas.
  const partageModifiable = consigne === null || consigne.estAuteur;
  const [titre, setTitre] = useState(consigne?.titre ?? initial?.titre ?? "");
  const [texte, setTexte] = useState(consigne?.texte ?? initial?.texte ?? "");
  const [vis, setVis] = useState<{ v: Visibilite; g: string[] }>({
    v: consigne?.visibilite ?? initial?.visibilite ?? "prive",
    g: consigne?.groupes ?? initial?.groupes ?? [],
  });
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);

  const probleme = !titre.trim()
    ? t("Donnez un titre à la consigne.")
    : !texte.trim()
      ? t("La consigne est vide.")
      : texte.length > BORNES.texte
        ? tf("La consigne dépasse {0} caractères.", BORNES.texte)
        : vis.v === "groupes" && vis.g.length === 0
          ? t("Choisissez au moins un groupe dont vous êtes membre.")
          : null;

  const enregistrer = async () => {
    if (probleme || lectureSeule) return;
    setEnvoi(true);
    setErreur(null);
    try {
      if (consigne) {
        await modifierConsigne(consigne.id, partageModifiable ? { titre, texte, visibilite: vis.v, groupes: vis.g } : { titre, texte });
      } else {
        await creerConsigne({ titre, texte, visibilite: vis.v, groupes: vis.g, ...(initial?.exemple ? { exemple: initial.exemple } : {}) });
      }
      prevenirConsignes();
      onFermer();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
    } finally {
      setEnvoi(false);
    }
  };

  const supprimer = async () => {
    if (!consigne) return;
    setEnvoi(true);
    setErreur(null);
    try {
      await supprimerConsigne(consigne.id);
      prevenirConsignes();
      onFermer();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
      setEnvoi(false);
    }
  };

  const variables = nomsDesVariables(texte);
  const titreFenetre = lectureSeule ? t("Consigne partagée") : consigne ? t("Modifier la consigne") : t("Créer une consigne");

  return (
    <Modal open onClose={onFermer} size="lg">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void enregistrer();
        }}
      >
        <h2 className="text-lg font-semibold text-foreground">{titreFenetre}</h2>
        {lectureSeule && (
          <p className="text-sm text-muted-foreground">{t("Écrite par un collègue et partagée avec vous : vous pouvez la lire, l'utiliser dans le Chat et la dupliquer pour l'adapter, pas la modifier.")}</p>
        )}
        {consigne && !consigne.estAuteur && consigne.modifiable && (
          <InfoBox tone="muted">{t("Écrite par un collègue. Vous l'administrez : vous pouvez en corriger le titre et le texte, ou la supprimer. Son partage reste le choix de son autrice.")}</InfoBox>
        )}
        <Field label={t("Titre")} hint={t("Ce qui s'affiche dans le menu « / » du Chat.")}>
          <Input
            autoFocus={!lectureSeule}
            readOnly={lectureSeule}
            maxLength={BORNES.titre}
            placeholder={t("Résumer un document")}
            value={titre}
            onChange={(e) => setTitre(e.target.value)}
          />
        </Field>
        <Field
          label={t("Texte")}
          hint={tf("Inséré tel quel dans le champ du Chat, que vous relisez avant d'envoyer. {0} caractères au plus.", BORNES.texte)}
          error={texte.length > BORNES.texte ? tf("La consigne dépasse {0} caractères.", BORNES.texte) : undefined}
        >
          <Textarea
            rows={9}
            readOnly={lectureSeule}
            placeholder={t("Résume le document joint en cinq points, pour {{public}}.")}
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
          />
        </Field>
        <p className="text-xs text-muted-foreground">
          {variables.length > 0
            ? tf("Variables à remplir : {0}.", variables.map((v) => `{{${v}}}`).join(", "))
            : t("Aucune variable. Écrivez par exemple {{sujet}} pour une partie à remplir au moment d'envoyer.")}
          {" "}
          {tf("{0} / {1} caractères.", texte.length, BORNES.texte)}
        </p>
        {partageModifiable && !lectureSeule && (
          <Field label={t("Qui la voit")}>
            <ChoixVisibilite visibilite={vis.v} groupes={vis.g} mesGroupes={mesGroupes} onChange={(v, g) => setVis({ v, g })} />
          </Field>
        )}
        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {consigne?.modifiable &&
              (confirmer ? (
                <span className="flex items-center gap-2 text-sm">
                  {t("Supprimer pour de bon ?")}
                  <Button variant="destructive" size="sm" disabled={envoi} onClick={() => void supprimer()}>
                    {t("Supprimer")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmer(false)}>
                    {t("Annuler")}
                  </Button>
                </span>
              ) : (
                <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setConfirmer(true)}>
                  {t("Supprimer")}
                </Button>
              ))}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onFermer}>
              {lectureSeule ? t("Fermer") : t("Annuler")}
            </Button>
            {!lectureSeule && (
              <Button type="submit" icon={consigne ? undefined : ListPlus} disabled={Boolean(probleme) || envoi} title={probleme ?? undefined}>
                {consigne ? t("Enregistrer") : t("Créer")}
              </Button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default ConsignesSettings;
