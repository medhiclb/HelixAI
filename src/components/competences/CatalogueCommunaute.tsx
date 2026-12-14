import { useState } from "react";
import { BookOpen, Check, ExternalLink, Loader2, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/settings/SettingsShell";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import {
  donneesInstallation,
  installee,
  langueParDefaut,
  lireCatalogue,
  lireCompetenceCatalogue,
  nomDeLangue,
  texteDe,
  type CompetenceCatalogue,
  type ListeCatalogue,
} from "@/lib/catalogueCompetences";
import type { Competence, DonneesCompetence } from "@/lib/store/competences";
import { t, tf } from "@/lib/i18n";

/**
 * « Catalogue de la communauté », dans Réglages, Compétences (14/12/2026).
 *
 * Rien n'est demandé à GitHub avant le clic sur « Parcourir le catalogue ».
 * Une compétence s'ouvre en entier (auteur, licence, description, texte,
 * fichiers joints) avant le bouton « Installer ». Une lecture ratée laisse la
 * liste déjà affichée et ne touche à aucune compétence installée.
 */
export function CatalogueCommunaute({
  competences,
  moi,
  creer,
}: {
  competences: Competence[];
  moi: string;
  creer: (donnees: DonneesCompetence) => unknown;
}) {
  const [liste, setListe] = useState<ListeCatalogue | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState<CompetenceCatalogue | null>(null);
  const [lecture, setLecture] = useState<string | null>(null);
  const [langueChoisie, setLangueChoisie] = useState("fr");
  const [erreurLecture, setErreurLecture] = useState<string | null>(null);

  const parcourir = async () => {
    setOccupe(true);
    setErreur(null);
    const r = await lireCatalogue();
    // En cas d'échec, la liste déjà affichée reste : on ne remplace jamais ce qu'on a par du vide.
    if (r.ok) setListe(r.valeur);
    else setErreur(r.message);
    setOccupe(false);
  };

  const lire = async (id: string) => {
    setLecture(id);
    setErreurLecture(null);
    const r = await lireCompetenceCatalogue(id);
    setLecture(null);
    if (!r.ok) {
      setErreurLecture(r.message);
      return;
    }
    setLangueChoisie(langueParDefaut(r.valeur.langues));
    setOuverte(r.valeur);
  };

  const variante = ouverte?.variantes[langueChoisie];
  const deja = ouverte ? installee(competences, moi, ouverte.id) : undefined;
  const donnees = ouverte ? donneesInstallation(ouverte, langueChoisie) : null;

  return (
    <Card>
      <InfoBox tone="muted" leading={<ShieldCheck size={15} strokeWidth={1.75} />}>
        {t("Des compétences proposées par la communauté et relues avant d'entrer dans le dépôt du projet. Ce catalogue est celui de votre version : chaque fichier est vérifié par son empreinte avant d'être montré. Une compétence du catalogue n'est que du texte : aucun script, aucun programme, aucun droit en plus. Vous lisez tout avant d'installer, et elle devient une compétence personnelle comme les autres.")}
      </InfoBox>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" icon={liste ? RefreshCw : BookOpen} disabled={occupe} onClick={() => void parcourir()}>
          {occupe ? t("Lecture en cours...") : liste ? t("Relire le catalogue") : t("Parcourir le catalogue")}
        </Button>
        {liste && (
          <a className="inline-flex items-center gap-1 text-xs text-muted-foreground underline" href={liste.page} target="_blank" rel="noreferrer noopener">
            <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
            {tf("Le catalogue sur GitHub ({0})", liste.revision)}
          </a>
        )}
      </div>
      {erreur && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {erreur}
        </p>
      )}
      {erreurLecture && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {erreurLecture}
        </p>
      )}
      {liste && liste.competences.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{t("Le catalogue de cette version ne contient encore aucune compétence.")}</p>}
      {liste && liste.competences.length > 0 && (
        <ul className="mt-3 divide-y divide-border">
          {liste.competences.map((c) => {
            const presente = installee(competences, moi, c.id);
            return (
              <li key={c.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">{texteDe(c.nom, c.langues)}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{texteDe(c.description, c.langues)}</p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                    <span>{tf("par {0}", c.auteur)}</span>
                    <span>{c.licence}</span>
                    <span>{tf("version {0}", c.version)}</span>
                    <span>{c.langues.map(nomDeLangue).join(", ")}</span>
                    {presente && <span>{t("Installée")}</span>}
                  </p>
                </div>
                <Button variant="secondary" size="sm" icon={BookOpen} disabled={lecture !== null} aria-busy={lecture === c.id} onClick={() => void lire(c.id)}>
                  {lecture === c.id ? <Loader2 size={14} className="animate-spin" aria-label={t("Lecture en cours...")} /> : t("Lire")}
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={Boolean(ouverte)} onClose={() => setOuverte(null)} size="xl">
        {ouverte && variante && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-foreground">{variante.nom}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{variante.quand}</p>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
              <dt className="text-muted-foreground">{t("Auteur")}</dt>
              <dd className="text-foreground">{ouverte.auteur}</dd>
              <dt className="text-muted-foreground">{t("Licence")}</dt>
              <dd className="text-foreground">{ouverte.licence}</dd>
              <dt className="text-muted-foreground">{t("Version")}</dt>
              <dd className="text-foreground">{ouverte.version}</dd>
              <dt className="text-muted-foreground">{t("Source")}</dt>
              <dd className="break-all">
                <a className="underline" href={ouverte.page} target="_blank" rel="noreferrer noopener">
                  {ouverte.page}
                </a>
              </dd>
            </dl>
            {ouverte.langues.length > 1 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label={t("Langue de la compétence")}>
                {ouverte.langues.map((l) => (
                  <Button key={l} size="sm" variant={l === langueChoisie ? "primary" : "secondary"} aria-pressed={l === langueChoisie} onClick={() => setLangueChoisie(l)}>
                    {nomDeLangue(l)}
                  </Button>
                ))}
              </div>
            )}
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("Manière de faire, texte complet")}</p>
              <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted p-3 text-sm text-foreground" dir="auto">
                {variante.instructions}
              </pre>
            </div>
            {ouverte.fichiers.map((f) => (
              <div key={f.nom}>
                <p className="mb-1 text-xs font-medium text-muted-foreground">{tf("Fichier joint : {0}", f.nom)}</p>
                <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted p-3 text-xs text-foreground" dir="auto">
                  {f.contenu}
                </pre>
              </div>
            ))}
            {deja && <p className="text-xs text-muted-foreground">{tf("Déjà installée (version {0}). Installer de nouveau ajoute une seconde copie.", deja.catalogue?.version ?? "")}</p>}
            {!donnees && <p className="text-xs text-destructive">{t("Cette compétence ne tient pas dans les limites d'une compétence : elle ne peut pas être installée.")}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => setOuverte(null)}>
                {t("Fermer")}
              </Button>
              <Button
                icon={deja ? Check : Plus}
                disabled={!donnees}
                onClick={() => {
                  if (!donnees) return;
                  creer(donnees);
                  setOuverte(null);
                }}
              >
                {t("Installer pour moi")}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}
