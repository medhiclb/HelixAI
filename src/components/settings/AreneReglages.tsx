import { useCallback, useEffect, useState } from "react";
import { Scale, Trash2 } from "lucide-react";
import { SettingsPage, SettingsRow, Card } from "@/components/settings/SettingsShell";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { effacerMesVotes, lireArene, nomDuModele, type EtatArene, type LigneClassement } from "@/lib/arene";
import { formaterDate } from "@/lib/formats";
import { locale, t, tf } from "@/lib/i18n";

/**
 * Réglages, « Arène des modèles » (14/12/2026) : le classement tiré des votes
 * de l'arène du Chat. Le sien, et pour un administrateur celui de l'instance
 * (des totaux par modèle, jamais qui a voté quoi : gateway/src/arene.ts). Les
 * votes ne portent aucun contenu : deux modèles, le résultat, la date.
 */
export function AreneSettings() {
  const [etat, setEtat] = useState<EtatArene | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [travail, setTravail] = useState(false);

  const relire = useCallback(() => {
    lireArene()
      .then((e) => {
        setEtat(e);
        setErreur(null);
      })
      // Lecture ratée : on le dit, et ce qui était affiché reste.
      .catch((err: unknown) => setErreur(err instanceof Error ? err.message : String(err)));
  }, []);
  useEffect(relire, [relire]);

  const effacer = async () => {
    setTravail(true);
    try {
      await effacerMesVotes();
      setConfirmer(false);
      relire();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
    } finally {
      setTravail(false);
    }
  };

  return (
    <SettingsPage
      title={t("Arène des modèles")}
      subtitle={t("Dans le Chat, « Comparer deux modèles » du menu « + » pose la même question à deux modèles. Vos votes donnent ce classement.")}
    >
      <SettingsRow title={t("Votre classement")} desc={t("D'après vos votes seulement.")}>
        <Card>
          {etat === null && !erreur && <p className="text-sm text-muted-foreground">{t("Chargement du classement...")}</p>}
          {erreur && <InfoBox tone="warning" className="mb-3">{erreur}</InfoBox>}
          {etat && etat.classement.length === 0 && (
            <p className="text-sm text-muted-foreground">{t("Aucun vote pour l'instant. Dans le Chat, ouvrez le menu « + » et choisissez « Comparer deux modèles ».")}</p>
          )}
          {etat && etat.classement.length > 0 && (
            <>
              <TableClassement lignes={etat.classement} />
              <p className="mt-3 text-xs text-muted-foreground">{tf("{0} vote(s) en tout.", etat.total)}</p>
            </>
          )}
        </Card>
      </SettingsRow>

      {etat?.instance && (
        <SettingsRow title={t("Classement de l'instance")} desc={t("Vous administrez cette instance : les votes de toutes les personnes, additionnés.")}>
          <Card>
            {etat.instance.classement.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("Personne n'a encore voté sur cette instance.")}</p>
            ) : (
              <>
                <TableClassement lignes={etat.instance.classement} />
                <p className="mt-3 text-xs text-muted-foreground">
                  {tf("{0} vote(s) de {1} personne(s). Des totaux seulement : ni qui a voté quoi, ni quand.", etat.instance.votes, etat.instance.personnes)}
                </p>
              </>
            )}
          </Card>
        </SettingsRow>
      )}

      <SettingsRow title={t("Vos derniers votes")} desc={t("Ce qui est gardé : les deux modèles, le résultat, la date. Jamais la question ni les réponses.")} last>
        <Card>
          {etat && etat.votes.length === 0 && <p className="text-sm text-muted-foreground">{t("Aucun vote.")}</p>}
          {etat && etat.votes.length > 0 && (
            <ul className="divide-y divide-border text-sm">
              {etat.votes.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-2">
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere] text-foreground">
                    {v.resultat === "egalite"
                      ? tf("Égalité entre {0} et {1}", nomDuModele(v.modeleA), nomDuModele(v.modeleB))
                      : tf("{0} préféré à {1}", nomDuModele(v.resultat === "a" ? v.modeleA : v.modeleB), nomDuModele(v.resultat === "a" ? v.modeleB : v.modeleA))}
                    {v.aveugle && <span className="text-muted-foreground"> {t("(à l'aveugle)")}</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">{formaterDate(v.date)}</span>
                </li>
              ))}
            </ul>
          )}
          {etat && etat.total > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {confirmer ? (
                <>
                  <span className="text-xs text-foreground">{tf("Effacer vos {0} vote(s) ? Ils quittent aussi le classement de l'instance.", etat.total)}</span>
                  <Button variant="secondary" size="sm" onClick={() => setConfirmer(false)} disabled={travail}>
                    {t("Annuler")}
                  </Button>
                  <Button size="sm" icon={Trash2} onClick={() => void effacer()} disabled={travail}>
                    {t("Effacer mes votes")}
                  </Button>
                </>
              ) : (
                <Button variant="secondary" size="sm" icon={Trash2} onClick={() => setConfirmer(true)}>
                  {t("Effacer mes votes")}
                </Button>
              )}
            </div>
          )}
        </Card>
      </SettingsRow>
    </SettingsPage>
  );
}

function TableClassement({ lignes }: { lignes: LigneClassement[] }) {
  const pourcent = (x: number) => x.toLocaleString(locale(), { style: "percent", maximumFractionDigits: 0 });
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-start text-xs text-muted-foreground">
            <th className="py-1.5 pe-3 text-start font-medium">{t("Modèle")}</th>
            <th className="py-1.5 pe-3 text-end font-medium">{t("Score")}</th>
            <th className="py-1.5 pe-3 text-end font-medium">{t("Victoires")}</th>
            <th className="py-1.5 pe-3 text-end font-medium">{t("Égalités")}</th>
            <th className="py-1.5 pe-3 text-end font-medium">{t("Défaites")}</th>
            <th className="py-1.5 text-end font-medium">{t("Comparaisons")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {lignes.map((l) => (
            <tr key={l.modele}>
              <td className="py-1.5 pe-3 text-foreground [overflow-wrap:anywhere]">
                <span className="inline-flex items-center gap-1.5">
                  <Scale size={12} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />
                  {nomDuModele(l.modele)}
                </span>
              </td>
              <td className="py-1.5 pe-3 text-end tabular-nums text-foreground">{pourcent(l.score)}</td>
              <td className="py-1.5 pe-3 text-end tabular-nums">{l.victoires}</td>
              <td className="py-1.5 pe-3 text-end tabular-nums">{l.egalites}</td>
              <td className="py-1.5 pe-3 text-end tabular-nums">{l.defaites}</td>
              <td className="py-1.5 text-end tabular-nums">{l.parties}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">{t("Score : victoires et moitié des égalités, sur le nombre de comparaisons.")}</p>
    </div>
  );
}
