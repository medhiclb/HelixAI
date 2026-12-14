import { useEffect, useState } from "react";
import { HardDrive, Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/endpoint";
import { Button } from "@/components/ui/Button";
import { t, tf } from "@/lib/i18n";

/**
 * Le réglage « Lire le modèle en partie depuis le disque » (14/12/2026,
 * gateway/src/moteurDisque.ts) : désactivé par défaut, l'administrateur seul
 * le change. Rien ne s'affiche hors d'un Mac à puce Apple (la passerelle dit
 * `possible: false`). Une seule phrase pour dire ce que c'est : des modèles
 * plus gros que la mémoire, plus lents qu'un modèle qui y tient.
 */

interface Plan {
  ok: boolean;
  cacheMio: number;
  contexte: number;
  detail: { disponible: number; reserve: number; horsExperts: number; conversation: number; tampons: number; experts: number };
}
interface Modele {
  id: string;
  fichier: string;
  octets: number;
  experts: number;
  expertsUtilises: number;
  charge: boolean;
  plan?: Plan;
}
interface Etat {
  possible: boolean;
  actif: boolean;
  memoire: number;
  disponible: number | null;
  modeles: Modele[];
  admin: boolean;
}

const go = (octets: number) => (octets / 1e9).toFixed(1);

export function MoteurDisque() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);

  const lire = async () => {
    const r = await apiFetch("/helix/moteur-disque");
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error?.message ?? t("L'instance n'a pas répondu."));
    return d as Etat;
  };
  useEffect(() => {
    let actif = true;
    void lire()
      .then((d) => {
        if (actif) setEtat(d);
      })
      .catch((e) => {
        if (actif) setErreur(e instanceof Error ? e.message : String(e));
      });
    return () => {
      actif = false;
    };
  }, []);

  const basculer = async () => {
    if (!etat) return;
    setOccupe(true);
    setErreur("");
    try {
      const r = await apiFetch("/helix/moteur-disque", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actif: !etat.actif }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error?.message ?? t("L'instance n'a pas répondu."));
      setEtat(await lire());
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  };

  if (!etat?.possible) return erreur ? <p role="alert" className="text-sm text-destructive">{erreur}</p> : null;

  return (
    <section className="space-y-3" aria-busy={occupe}>
      <h2 className="flex items-center gap-2 text-sm font-medium">
        <HardDrive size={18} aria-hidden="true" />
        {t("Lire le modèle en partie depuis le disque")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("Pour des modèles plus gros que la mémoire ; plus lents qu'un modèle qui tient en mémoire.")}</p>
      <p className="text-sm font-medium">{etat.actif ? t("Activé") : t("Désactivé")}</p>
      {etat.modeles.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("Aucun modèle de cette machine ne s'y prête : il faut un modèle à experts (MoE) au format GGUF, plus gros que la mémoire, dans le dossier des modèles.")}
        </p>
      ) : (
        <ul className="space-y-2 text-sm">
          {etat.modeles.map((m) => (
            <li key={m.id} className="rounded-xl bg-muted p-3">
              <p className="font-medium break-all">{m.fichier}</p>
              <p className="text-muted-foreground">
                {tf("{0} Go, {1} experts par couche dont {2} servent à chaque mot.", go(m.octets), m.experts, m.expertsUtilises)}
                {m.charge ? ` ${t("En mémoire.")}` : ""}
              </p>
              {m.plan &&
                (m.plan.ok ? (
                  <p className="text-muted-foreground">
                    {tf(
                      "Avec la mémoire libre de cet instant : {0} Go d'experts gardés en mémoire, le reste lu sur le disque. Calcul : {1} Go disponibles, moins {2} Go de réserve pour le système, et {3} Go pour le reste du modèle, la conversation ({4} jetons) et les calculs.",
                      go(m.plan.cacheMio * 1024 * 1024),
                      go(m.plan.detail.disponible),
                      go(m.plan.detail.reserve),
                      go(m.plan.detail.horsExperts + m.plan.detail.conversation + m.plan.detail.tampons),
                      m.plan.contexte,
                    )}
                  </p>
                ) : (
                  <p className="text-muted-foreground">
                    {tf("Pas assez de mémoire libre en ce moment ({0} Go disponibles) : fermez des applications avant de le choisir.", go(m.plan.detail.disponible))}
                  </p>
                ))}
            </li>
          ))}
        </ul>
      )}
      {etat.actif && etat.modeles.length > 0 && (
        <p className="text-xs text-muted-foreground">{t("Ces modèles apparaissent dans le choix du modèle. Le calcul est refait au moment du chargement.")}</p>
      )}
      {etat.admin && (
        <Button disabled={occupe} icon={occupe ? Loader2 : HardDrive} onClick={() => void basculer()}>
          {etat.actif ? t("Désactiver la lecture depuis le disque") : t("Activer la lecture depuis le disque")}
        </Button>
      )}
      {erreur && (
        <p role="alert" className="text-sm text-destructive">
          {erreur}
        </p>
      )}
    </section>
  );
}

export default MoteurDisque;
