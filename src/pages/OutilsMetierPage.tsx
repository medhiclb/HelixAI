import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Boxes,
  Building2,
  Calculator,
  Check,
  DraftingCompass,
  HardHat,
  Stethoscope,
  Download,
  LifeBuoy,
  Mail,
  NotebookPen,
  Plug,
  Radar,
  Receipt,
  Scale,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  Bot,
  MessageSquareText,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { SearchInput } from "@/components/ui/SearchInput";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { langue, t, tf } from "@/lib/i18n";
import { nomDeLangue } from "@/lib/catalogueCompetences";
import { ChoixMetier } from "@/components/onboarding/ChoixMetier";
import { listerDocumentsTypes, type DocumentType } from "@/lib/documentsTypes";
import {
  chargerOutils,
  desinstallerOutil,
  installerOutil,
  nombreElements,
  nomConnecteur,
  nomSection,
  noteSection,
  sectionDe,
  SECTIONS_OUTILS,
  type SectionOutils,
  type ListeOutils,
  type OutilMetier,
  type Portee,
} from "@/lib/outilsMetier";

/**
 * Outils métier (14/12/2026, demandé par Medhi : « en 2 clics tu peux créer
 * un logiciel métier ou un truc du style, une bibliothèque de trucs déjà
 * prêts »). Ouvert depuis Services : une carte par outil, puis sa fiche, qui
 * dit tout ce qui sera posé avant de le poser, et pour qui. Les briques sont
 * ordinaires (agent, compétences, consignes) : on les retrouve et on les
 * change à leur place habituelle. L'instance décide des droits
 * (gateway/src/modelesMetier.ts) ; l'écran ne fait que les montrer.
 */

const ICONES: Record<string, LucideIcon> = {
  facture: Receipt,
  courrier: Mail,
  rh: Users,
  commercial: TrendingUp,
  reunion: NotebookPen,
  veille: Radar,
  support: LifeBuoy,
  juridique: Scale,
  architecture: DraftingCompass,
  sante: Stethoscope,
  comptabilite: Calculator,
  immobilier: Building2,
  chantier: HardHat,
};

export function OutilsMetierPage() {
  const [liste, setListe] = useState<ListeOutils | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");
  const [ouvert, setOuvert] = useState<string | null>(null);
  // Par profession (15/12/2026) : « toutes » montre chaque section l'une après l'autre.
  const [filtre, setFiltre] = useState<SectionOutils | "toutes">("toutes");

  const recharger = useCallback(async () => {
    try {
      setListe(await chargerOutils());
      setErreur(null);
    } catch (e) {
      // La liste d'avant reste en place : on n'affiche pas « rien » à la place de ce qu'on n'a pas pu lire.
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => void recharger(), [recharger]);

  const outils = (liste?.modeles ?? []).filter(
    (o) =>
      (filtre === "toutes" || sectionDe(o) === filtre) &&
      `${o.titre} ${o.description} ${nomSection(sectionDe(o))}`.toLocaleLowerCase().includes(recherche.trim().toLocaleLowerCase()),
  );
  const presentes = SECTIONS_OUTILS.filter((s) => (liste?.modeles ?? []).some((o) => sectionDe(o) === s));
  const sections = SECTIONS_OUTILS.map((s) => ({ s, outils: outils.filter((o) => sectionDe(o) === s) })).filter((x) => x.outils.length > 0);
  const outil = liste?.modeles.find((o) => o.id === ouvert) ?? null;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-8 p-5 pb-12 sm:p-8 lg:p-10">
        <header className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Boxes size={18} aria-hidden="true" />
            <Link to="/services" className="hover:text-foreground hover:underline">
              {t("Services")}
            </Link>
            <span aria-hidden="true">/</span>
            <span>{t("Outils métier")}</span>
          </div>
          <h1 className="max-w-2xl text-3xl font-semibold leading-tight sm:text-4xl">{t("Des outils prêts pour votre métier.")}</h1>
          <p className="max-w-2xl text-muted-foreground">
            {t("Chaque outil installe d'un coup un assistant, des manières de faire et des consignes. Tout reste modifiable ensuite, et aucun service n'est branché sans vous.")}
          </p>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("Pour les professions tenues au secret ou qui manient des données sensibles : les textes restent sur votre instance tant que vous utilisez un modèle local et aucun connecteur extérieur.")}
          </p>
        </header>

        {/* Démarrage guidé par métier (15/12/2026) : le choix fait à l'accueil se change ici. */}
        <ChoixMetier mode="page" />

        <div className="space-y-3">
          <div className="max-w-md">
            <SearchInput value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={t("Rechercher un outil")} aria-label={t("Rechercher un outil")} />
          </div>
          {presentes.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("Filtrer par profession")}>
              {(["toutes", ...presentes] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={filtre === s}
                  onClick={() => setFiltre(s)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    filtre === s ? "border-accent bg-accent/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s === "toutes" ? t("Toutes les professions") : nomSection(s)}
                </button>
              ))}
            </div>
          )}
        </div>

        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        {!liste && !erreur && <p className="text-sm text-muted-foreground">{t("Chargement des outils métier…")}</p>}
        {liste && outils.length === 0 && <p className="text-sm text-muted-foreground">{t("Aucun outil ne correspond à la recherche.")}</p>}

        {sections.map((x) => (
          <section key={x.s} className="space-y-4" aria-labelledby={`section-${x.s}`}>
            <div className="space-y-1">
              <h2 id={`section-${x.s}`} className="text-xl font-semibold">
                {nomSection(x.s)}
              </h2>
              {noteSection(x.s) && <p className="max-w-3xl text-sm text-muted-foreground">{noteSection(x.s)}</p>}
            </div>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {x.outils.map((o) => {
                const Icone = ICONES[o.icone] ?? Boxes;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setOuvert(o.id)}
                    className="group flex min-h-56 flex-col rounded-3xl border border-border bg-card p-6 text-start transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="mb-5 flex items-center justify-between gap-3">
                      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/10 text-accent">
                        <Icone size={24} strokeWidth={1.5} aria-hidden="true" />
                      </span>
                      <span className="flex flex-wrap justify-end gap-1.5 text-xs font-medium">
                        {o.installe.moi && <Pastille>{t("Installé pour vous")}</Pastille>}
                        {o.installe.instance && <Pastille>{t("Installé pour l'équipe")}</Pastille>}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold">{o.titre}</h3>
                    <p className="mb-5 mt-2 text-sm leading-relaxed text-muted-foreground">{o.description}</p>
                    <span className="mt-auto text-xs text-muted-foreground">{tf("{0} élément(s) à installer", nombreElements(o))}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      {outil && liste && <FicheOutil outil={outil} admin={liste.admin} onClose={() => setOuvert(null)} onChange={recharger} />}
    </div>
  );
}

function Pastille({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-success">
      <Check size={12} aria-hidden="true" />
      {children}
    </span>
  );
}

/** Un élément de la liste « ce qui sera installé », son texte entier à déplier. */
function Element({ icone: Icone, titre, sousTitre, texte }: { icone: LucideIcon; titre: string; sousTitre?: string; texte: string }) {
  return (
    <li className="rounded-xl border border-border p-3">
      <div className="flex items-start gap-2.5">
        <Icone size={16} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{titre}</p>
          {sousTitre && <p className="text-xs text-muted-foreground">{sousTitre}</p>}
          <details className="mt-1.5">
            <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("Lire le texte")}</summary>
            <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{texte}</p>
          </details>
        </div>
      </div>
    </li>
  );
}

function FicheOutil({ outil, admin, onClose, onChange }: { outil: OutilMetier; admin: boolean; onClose: () => void; onChange: () => Promise<void> }) {
  const [portee, setPortee] = useState<Portee>("moi");
  const [occupe, setOccupe] = useState(false);
  const [bilan, setBilan] = useState<{ ton: "info" | "warning"; texte: string } | null>(null);
  const installe = outil.installe[portee];
  const Icone = ICONES[outil.icone] ?? Boxes;
  // Documents types rattachés à cet outil (15/12/2026, documentsTypes.ts).
  const [modelesDoc, setModelesDoc] = useState<DocumentType[]>([]);
  useEffect(() => {
    void listerDocumentsTypes()
      .then((l) => setModelesDoc(l.documents.filter((d) => d.outil === outil.id)))
      .catch(() => undefined);
  }, [outil.id]);

  const agir = async (quoi: "installer" | "desinstaller") => {
    setOccupe(true);
    setBilan(null);
    try {
      if (quoi === "installer") {
        const r = await installerOutil(outil.id, portee);
        setBilan({ ton: "info", texte: r.message });
      } else {
        const r = await desinstallerOutil(outil.id, portee);
        const lignes = [tf("{0} élément(s) retiré(s).", r.retires)];
        if (r.absents) lignes.push(tf("{0} élément(s) déjà supprimé(s) avant.", r.absents));
        if (r.gardes.length) lignes.push(tf("Laissé(s) parce que vous les avez modifiés : {0}.", r.gardes.map((g) => g.nom || t("sans nom")).join(", ")));
        setBilan({ ton: r.gardes.length ? "warning" : "info", texte: lignes.join(" ") });
      }
      await onChange();
    } catch (e) {
      setBilan({ ton: "warning", texte: e instanceof Error ? e.message : String(e) });
    } finally {
      setOccupe(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="xl">
      <div className="space-y-5">
        <div className="flex items-start gap-3 pe-8">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <Icone size={22} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-xl font-semibold">{outil.titre}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{outil.description}</p>
          </div>
        </div>

        {noteSection(sectionDe(outil)) && <InfoBox tone="warning">{noteSection(sectionDe(outil))}</InfoBox>}

        {outil.langue !== langue() && (
          <InfoBox tone="muted">{tf("Le contenu de cet outil est en {0} : il n'existe pas encore dans votre langue. Vous pourrez le modifier après l'installation.", nomDeLangue(outil.langue))}</InfoBox>
        )}

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("Ce qui sera installé")}</h3>
          <ul className="space-y-2">
            {outil.agent && (
              <Element icone={Bot} titre={tf("Agent : {0}", outil.agent.nom)} sousTitre={outil.agent.description} texte={outil.agent.instructions} />
            )}
            {outil.competences.map((c) => (
              <Element key={c.cle} icone={Sparkles} titre={tf("Compétence : {0}", c.nom)} sousTitre={c.quand} texte={c.instructions} />
            ))}
            {outil.consignes.map((c) => (
              <Element key={c.cle} icone={MessageSquareText} titre={tf("Consigne : {0}", c.titre)} sousTitre={t("À rappeler dans le Chat en tapant « / »")} texte={c.texte} />
            ))}
          </ul>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("Documents types")}</h3>
          <p className="text-xs text-muted-foreground">
            {modelesDoc.length > 0
              ? tf("Modèles Word suggérés pour cet outil : {0}.", modelesDoc.map((d) => d.nom).join(", "))
              : t("Déposez vos modèles Word (lettre, devis, attestation…) : leurs champs se remplissent depuis un Chat ou une fiche.")}{" "}
            <Link to={`/services/documents-types?outil=${encodeURIComponent(outil.id)}`} className="font-medium underline underline-offset-2 hover:text-foreground">
              {t("Ouvrir les documents types")}
            </Link>
          </p>
        </section>

        {outil.connecteurs.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t("Services utiles à brancher")}</h3>
            <p className="text-xs text-muted-foreground">{t("L'outil fonctionne sans eux. Ils ne sont jamais branchés pour vous : c'est vous qui décidez, dans Connecteurs.")}</p>
            <div className="flex flex-wrap items-center gap-2">
              {outil.connecteurs.map((c) => (
                <span key={c} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs">
                  <Plug size={12} aria-hidden="true" />
                  {nomConnecteur(c)}
                </span>
              ))}
              <Link to="/parametres/mcp" className="text-xs font-medium underline underline-offset-2 hover:text-foreground">
                {t("Ouvrir les connecteurs")}
              </Link>
            </div>
          </section>
        )}

        <section className="space-y-3 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">{t("Pour qui")}</h3>
          <SegmentedTabs
            size="sm"
            value={portee}
            onChange={(v) => {
              setPortee(v as Portee);
              setBilan(null);
            }}
            options={[
              { id: "moi", label: t("Pour moi") },
              { id: "instance", label: t("Pour toute l'équipe") },
            ]}
            disabledIds={admin ? [] : ["instance"]}
            disabledTitle={t("Réservé aux administrateurs")}
          />
          <p className="text-xs text-muted-foreground">
            {portee === "moi"
              ? t("Tout est à vous seul : l'agent, les compétences et les consignes sont personnels.")
              : t("Tout est partagé à l'équipe, à votre nom : chacun voit l'agent, les compétences et les consignes, et les employés reçoivent les compétences. Vous seul, ou un autre administrateur, pouvez les retirer.")}
          </p>
          {installe && (
            <p className="text-xs text-muted-foreground">
              {installe.aJour
                ? tf("Installé le {0}. Réinstaller ne duplique rien : seul ce que vous avez supprimé est reposé.", new Date(installe.installeLe).toLocaleDateString())
                : tf("Installé en version {0} ; la version {1} est disponible. Réinstaller met à jour ce que vous n'avez pas modifié.", installe.version, outil.version)}
            </p>
          )}
          {bilan && <InfoBox tone={bilan.ton}>{bilan.texte}</InfoBox>}
          {installe && (
            <p className="text-xs text-muted-foreground">
              {t("Retrouvez l'agent dans le sélecteur d'agent du Chat et dans Agents, les compétences dans Réglages, Compétences, et les consignes en tapant « / » dans le Chat.")}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {installe && (
              <Button variant="secondary" icon={Trash2} disabled={occupe} onClick={() => void agir("desinstaller")}>
                {t("Désinstaller")}
              </Button>
            )}
            <Button icon={Download} disabled={occupe || (portee === "instance" && !admin)} onClick={() => void agir("installer")}>
              {occupe ? t("Un instant…") : installe ? t("Réinstaller") : t("Installer")}
            </Button>
          </div>
          {installe && (
            <p className="text-end text-xs text-muted-foreground">{t("Désinstaller ne retire que ce que vous n'avez pas modifié.")}</p>
          )}
        </section>
      </div>
    </Modal>
  );
}
