import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FirstRun } from "@/components/onboarding/FirstRun";
import { useModels } from "@/hooks/useModels";
import { useProfile } from "@/hooks/useProfile";

/**
 * La mise en route, atteignable à tout moment (24/12/2026, ticket 19).
 *
 * Elle ne s'affichait que sans aucun modèle. Qui avait d'abord branché une clé
 * en ligne ne la voyait jamais : le sélecteur ne proposait rien d'installable
 * faute de moteur, et la page « Modèles » renvoyait vers cet écran
 * introuvable. Ici : le moteur, puis le modèle conseillé, puis le Chat, avec
 * le modèle qui vient d'être posé déjà choisi.
 */
export function PremierModelePage() {
  const navigate = useNavigate();
  const { models, refresh } = useModels();
  const { update } = useProfile();
  const [pret, setPret] = useState(false);
  const local = models.find((m) => (!m.origine || m.origine === "local") && !m.entraine && m.surCetteMachine?.etat !== "defaillant");
  useEffect(() => {
    if (!pret) return;
    if (local) {
      update({ preferredModelUid: local.uid });
      navigate("/", { replace: true });
      return;
    }
    // La liste des modèles met un instant à suivre ; au-delà, le Chat s'ouvre et la relira lui-même.
    const minuterie = window.setTimeout(() => navigate("/", { replace: true }), 5_000);
    return () => window.clearTimeout(minuterie);
  }, [pret, local, navigate, update]);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <FirstRun onReady={() => { refresh(); setPret(true); }} />
    </div>
  );
}
