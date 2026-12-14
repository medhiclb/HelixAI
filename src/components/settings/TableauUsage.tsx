import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Download, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { Card } from "@/components/settings/SettingsShell";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import {
  PERIODES_TABLEAU,
  jetons,
  lireTableau,
  telechargerCsvUsage,
  type Chiffres,
  type OrigineModele,
  type PeriodeTableau,
  type SurfaceUsage,
  type TableauUsage as Tableau,
} from "@/lib/usage";
import { formaterDate } from "@/lib/formats";
import { locale, t, tf } from "@/lib/i18n";

/**
 * Tableau d'usage (14/12/2026).
 *
 * L'administrateur voit l'usage de toute l'instance : par personne, par
 * modèle, par surface, jour par jour, et le détail en CSV. Chacun voit le
 * sien, et seulement le sien. Le choix ne se fait pas ici : la passerelle
 * refuse la vue de l'instance (403) à qui ne l'administre pas, et l'écran se
 * replie alors sur « mes chiffres ».
 *
 * Tout vient de gateway/src/usage.ts. Les jetons sont ceux que le moteur a
 * rendus, ou une estimation dite comme telle ; une demande comptée avant ce
 * relevé n'a ni surface ni issue, et l'écran le dit au lieu de l'inventer.
 */

/** La date d'un jour (AAAA-MM-JJ), à midi pour qu'aucun fuseau ne la fasse glisser. */
const jourCourt = (iso: string) => formaterDate(`${iso}T12:00:00`);

const entier = (n: number) => n.toLocaleString(locale());

/** Durée moyenne d'une demande, en secondes ; rien quand aucune demande n'est comptée. */
function dureeMoyenne(c: Chiffres): string {
  if (c.demandes === 0) return "";
  const s = c.dureeMs / c.demandes / 1000;
  return tf("{0} s", s.toLocaleString(locale(), { maximumFractionDigits: s < 10 ? 1 : 0 }));
}

function nomSurface(s: SurfaceUsage): string {
  switch (s) {
    case "chat":
      return t("Chat");
    case "cowork":
      return t("Cowork");
    case "code":
      return t("Code");
    case "agents":
      return t("Agents et tâches");
    case "api":
      return t("API (clés personnelles)");
    case "autre":
      return t("Autres fonctions");
    default:
      return t("Avant le relevé des surfaces");
  }
}

function nomOrigine(o: OrigineModele | null): string {
  if (o === "local") return t("Local");
  if (o === "cloud") return t("Cloud");
  if (o === "cle-personnelle") return t("Clé personnelle");
  return "";
}

/** Jetons par jour, en barres : un jour sans activité reste visible, à zéro. */
function Barres({ jours }: { jours: Tableau["jours"] }) {
  const points = jours.map((j) => j.entree + j.sortie);
  if (points.length === 0 || points.every((p) => p === 0)) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{t("Aucune consommation sur cette période.")}</p>;
  }
  const w = 620;
  const h = 180;
  const pad = { l: 44, r: 10, t: 12, b: 24 };
  const max = Math.max(...points) * 1.1;
  const pas = (w - pad.l - pad.r) / points.length;
  const largeur = Math.max(1, pas * 0.7);
  const y = (v: number) => pad.t + (1 - v / max) * (h - pad.t - pad.b);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full text-foreground" role="img" aria-label={t("Jetons consommés par jour")}>
      {[0, max / 2, max].map((g) => (
        <g key={g}>
          <line x1={pad.l} x2={w - pad.r} y1={y(g)} y2={y(g)} stroke="hsl(var(--border))" strokeDasharray="3 3" />
          <text x={pad.l - 8} y={y(g) + 3} textAnchor="end" className="fill-muted-foreground" fontSize="10">
            {jetons(Math.round(g))}
          </text>
        </g>
      ))}
      {points.map((v, i) =>
        v > 0 ? (
          <rect key={jours[i].jour} x={pad.l + i * pas + (pas - largeur) / 2} y={y(v)} width={largeur} height={Math.max(0.5, y(0) - y(v))} rx={Math.min(2, largeur / 2)} fill="currentColor" opacity="0.75">
            <title>{`${jourCourt(jours[i].jour)} : ${jetons(v)} ${t("jetons")}, ${tf("{0} demandes", entier(jours[i].demandes))}`}</title>
          </rect>
        ) : null,
      )}
      <text x={pad.l} y={h - 6} className="fill-muted-foreground" fontSize="10">
        {jourCourt(jours[0].jour)}
      </text>
      {jours.length > 1 && (
        <text x={w - pad.r} y={h - 6} textAnchor="end" className="fill-muted-foreground" fontSize="10">
          {jourCourt(jours[jours.length - 1].jour)}
        </text>
      )}
    </svg>
  );
}

/** Jetons d'une ligne, avec la part estimée quand il y en a une. */
function Jetons({ c, n }: { c: Chiffres; n: number }) {
  return (
    <>
      {jetons(n)}
      {c.estimes > 0 && (
        <span className="block text-[11px] text-muted-foreground" title={t("Le moteur n'a pas rapporté ses jetons pour ces appels : ils sont estimés à partir de la longueur des échanges.")}>
          {tf("{0} appels estimés", entier(c.estimes))}
        </span>
      )}
    </>
  );
}

/** Tableau générique : une colonne de nom, puis les compteurs. */
function TableChiffres<T extends Chiffres>({
  titre,
  lignes,
  nom,
  cle,
  colonneEnPlus,
}: {
  titre: string;
  lignes: T[];
  nom: (l: T) => ReactNode;
  cle: (l: T) => string;
  colonneEnPlus?: { titre: string; valeur: (l: T) => string };
}) {
  return (
    <Card>
      <p className="mb-2 text-sm font-semibold text-foreground">{titre}</p>
      {lignes.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">{t("Rien sur cette période.")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-start text-xs text-muted-foreground">
                <th className="pb-2 font-medium" aria-label={titre} />
                {colonneEnPlus && <th className="pb-2 font-medium">{colonneEnPlus.titre}</th>}
                <th className="pb-2 text-end font-medium">{t("Demandes")}</th>
                <th className="pb-2 text-end font-medium">{t("Erreurs")}</th>
                <th className="pb-2 text-end font-medium">{t("Arrêtées")}</th>
                <th className="pb-2 text-end font-medium">{t("Entrée")}</th>
                <th className="pb-2 text-end font-medium">{t("Sortie")}</th>
                <th className="pb-2 text-end font-medium">{t("Durée moyenne")}</th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={cle(l)} className="border-t border-border align-top">
                  <td className="max-w-[14rem] py-2 pe-2">{nom(l)}</td>
                  {colonneEnPlus && <td className="py-2 pe-2 text-xs text-muted-foreground">{colonneEnPlus.valeur(l)}</td>}
                  <td className="py-2 text-end tabular-nums">{entier(l.demandes)}</td>
                  <td className="py-2 text-end tabular-nums">{l.erreurs ? entier(l.erreurs) : ""}</td>
                  <td className="py-2 text-end tabular-nums">{l.arretees ? entier(l.arretees) : ""}</td>
                  <td className="py-2 text-end tabular-nums">
                    <Jetons c={l} n={l.entree} />
                  </td>
                  <td className="py-2 text-end tabular-nums">{jetons(l.sortie)}</td>
                  <td className="py-2 text-end tabular-nums">{dureeMoyenne(l)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function TableauUsage() {
  const [periode, setPeriode] = useState<PeriodeTableau>("30j");
  /** `null` tant qu'on ne sait pas : la première lecture de l'instance le dit (200 ou 403). */
  const [administre, setAdministre] = useState<boolean | null>(null);
  const [portee, setPortee] = useState<"moi" | "instance">("instance");
  const [tableau, setTableau] = useState<Tableau | null | undefined>(undefined);
  const [csv, setCsv] = useState<"pret" | "en-cours" | "echec">("pret");

  const relire = useCallback(() => {
    setTableau(undefined);
    void lireTableau(portee, periode).then((r) => {
      if (r === "refuse") {
        // Pas administrateur : la passerelle l'a dit. On montre ses propres chiffres.
        setAdministre(false);
        setPortee("moi");
        return;
      }
      if (r && portee === "instance") setAdministre(true);
      setTableau(r);
    });
  }, [portee, periode]);
  useEffect(relire, [relire]);

  const exporter = async () => {
    setCsv("en-cours");
    setCsv((await telechargerCsvUsage(portee, periode)) ? "pret" : "echec");
  };

  const entete = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {administre && (
          <SegmentedTabs
            options={[
              { id: "instance", label: t("Toute l'instance") },
              { id: "moi", label: t("Moi seulement") },
            ]}
            value={portee}
            onChange={(id) => setPortee(id as "moi" | "instance")}
            size="sm"
          />
        )}
        <SegmentedTabs
          options={PERIODES_TABLEAU.map((p) => ({ id: p.valeur, label: p.nom }))}
          value={periode}
          onChange={(id) => setPeriode(id as PeriodeTableau)}
          size="sm"
        />
      </div>
      <Button size="sm" variant="secondary" icon={Download} disabled={csv === "en-cours" || !tableau} onClick={() => void exporter()}>
        {t("Exporter en CSV")}
      </Button>
    </div>
  );

  // La phrase sur la vie privée : toujours là, avant les chiffres.
  const viePrivee = (
    <InfoBox tone="muted" leading={<ShieldCheck size={15} strokeWidth={1.75} />}>
      {t("Ce qui est compté, pour chaque demande : la date, le compte, l'écran, le modèle et son origine, les jetons, la durée et l'issue. Ce qui ne l'est jamais : le contenu des messages, les questions, les réponses et les noms de fichiers.")}
    </InfoBox>
  );

  if (tableau === undefined) {
    return (
      <div className="space-y-6">
        {entete}
        {viePrivee}
        <Card className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 size={16} className="animate-spin" /> {t("Lecture de l'usage...")}
        </Card>
      </div>
    );
  }

  if (tableau === null) {
    return (
      <div className="space-y-6">
        {entete}
        <InfoBox tone="warning" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
          {t("L'usage ne peut pas être lu : l'instance ne répond pas, ou votre séance a expiré.")}
        </InfoBox>
      </div>
    );
  }

  const { totaux } = tableau;
  const instance = tableau.portee === "instance";
  const cartes = [
    { nom: t("Demandes"), valeur: entier(totaux.demandes), aide: totaux.erreurs || totaux.arretees ? tf("{0} en erreur, {1} arrêtées", entier(totaux.erreurs), entier(totaux.arretees)) : undefined },
    { nom: t("Jetons en entrée"), valeur: jetons(totaux.entree) },
    { nom: t("Jetons en sortie"), valeur: jetons(totaux.sortie) },
    instance
      ? { nom: t("Comptes actifs"), valeur: entier(totaux.comptesActifs) }
      : { nom: t("Durée moyenne"), valeur: dureeMoyenne(totaux) || "-" },
  ];

  return (
    <div className="space-y-6">
      {entete}
      {viePrivee}

      {administre === false && (
        <p className="text-xs text-muted-foreground">{t("Vous voyez votre propre usage. Celui de toute l'instance est réservé à l'administrateur.")}</p>
      )}

      {tableau.illisible && (
        <InfoBox tone="warning" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
          {t("Le registre d'usage de cette instance ne peut pas être lu : rien n'est affiché comme s'il était vide, et rien n'est écrit par-dessus.")}
        </InfoBox>
      )}
      {csv === "echec" && (
        <InfoBox tone="warning" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
          {t("L'export n'a pas pu être téléchargé. Réessayez.")}
        </InfoBox>
      )}

      <div className="grid gap-3 cq-sm:grid-cols-2 cq-lg:grid-cols-4">
        {cartes.map((c) => (
          <Card key={c.nom}>
            <p className="text-xs text-muted-foreground">{c.nom}</p>
            <p className="mt-1 text-xl font-semibold text-foreground">{c.valeur}</p>
            {c.aide && <p className="mt-0.5 text-[11px] text-muted-foreground">{c.aide}</p>}
          </Card>
        ))}
      </div>

      <Card>
        <p className="mb-3 text-sm font-semibold text-foreground">{t("Jetons par jour")}</p>
        <Barres jours={tableau.jours} />
      </Card>

      {instance && (
        <TableChiffres
          titre={t("Par personne")}
          lignes={tableau.personnes}
          cle={(p) => p.compte}
          nom={(p) => <span className={p.genre === "compte" ? "text-foreground" : "text-muted-foreground"}>{p.nom}</span>}
        />
      )}

      <TableChiffres
        titre={t("Par modèle")}
        lignes={tableau.modeles}
        cle={(m) => m.uid}
        nom={(m) => (
          <span className="block min-w-0" title={m.uid}>
            <span className="block truncate text-xs text-foreground">{m.uid === "-" ? t("Aucun modèle (demande refusée avant le choix)") : m.nom}</span>
            {m.service && <span className="block truncate text-[11px] text-muted-foreground">{m.service}</span>}
          </span>
        )}
        colonneEnPlus={{ titre: t("Origine"), valeur: (m) => nomOrigine(m.origine) }}
      />

      <TableChiffres
        titre={t("Par surface")}
        lignes={tableau.surfaces}
        cle={(s) => s.surface}
        nom={(s) => <span className="text-xs text-foreground">{nomSurface(s.surface)}</span>}
        colonneEnPlus={{ titre: t("Appels au moteur"), valeur: (s) => entier(s.appels) }}
      />

      <div className="space-y-1 text-xs text-muted-foreground">
        {totaux.estimes > 0 && (
          <p>
            {tf(
              "{0} appels au moteur sur {1} n'ont pas rapporté leurs jetons : pour eux, les jetons sont estimés à partir de la longueur des échanges.",
              entier(totaux.estimes),
              entier(totaux.appels),
            )}
          </p>
        )}
        {tableau.surfaces.some((s) => s.surface === "avant-releve") && (
          <p>
            {tableau.demandesDepuis
              ? tf("Les demandes, leur durée, leur issue et leur surface sont comptées depuis le {0} ; avant, seuls les jetons et les appels au moteur le sont.", jourCourt(tableau.demandesDepuis))
              : t("Sur cette période, seuls les jetons et les appels au moteur sont comptés : les demandes, leur durée, leur issue et leur surface le sont depuis la version qui a ajouté ce tableau.")}
          </p>
        )}
        {tableau.retireAvant && (
          <p>{tf("Pour tenir dans sa taille ({0} lignes), le registre a retiré les jours avant le {1}.", entier(tableau.lignesMax), jourCourt(tableau.retireAvant))}</p>
        )}
        <p>
          {t("Un jour, un compte, un modèle et une surface forment une ligne : les chiffres sont additionnés, jamais gardés demande par demande. Conservation :")}{" "}
          {tf("{0} mois.", Math.round(tableau.conservationJours / 30))}
        </p>
      </div>
    </div>
  );
}

export default TableauUsage;
