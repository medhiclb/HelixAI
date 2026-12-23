import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TriangleAlert } from "lucide-react";
import { InfoBox } from "@/components/ui/InfoBox";
import { Button } from "@/components/ui/Button";
import { copierTexte } from "@/lib/pressePapiers";
import { t } from "@/lib/i18n";

/**
 * Une erreur de l'écran Code. Le message exact reste lisible et copiable pour
 * comprendre un signalement, et mène aux journaux, où le moteur se répare
 * (23/12/2026).
 */
export function ErreurCode({ message }: { message: string }) {
  const navigate = useNavigate();
  const [copie, setCopie] = useState(false);
  const [refus, setRefus] = useState(false);
  useEffect(() => {
    setCopie(false);
    setRefus(false);
  }, [message]);

  const copier = async () => {
    const ok = await copierTexte(message);
    setCopie(ok);
    setRefus(!ok);
  };

  return (
    <InfoBox tone="warning" className="mt-4" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
      <p className="whitespace-pre-wrap break-words">{message}</p>
      <div className="mt-1 flex flex-wrap gap-1">
        <Button variant="ghost" size="sm" onClick={() => void copier()}>
          {copie ? t("Copié") : t("Copier")}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => navigate("/parametres/journaux")}>
          {t("Ouvrir les journaux")}
        </Button>
      </div>
      {refus && <p role="status">{t("Sélectionnez le message pour le copier manuellement.")}</p>}
    </InfoBox>
  );
}
