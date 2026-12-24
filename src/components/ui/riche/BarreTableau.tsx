import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { t } from "@/lib/i18n";
import { nomDeFichier, telecharger } from "@/lib/fichierLocal";
import { enTabulations, type Tableau } from "@/lib/rendu/tableau";
import { BoutonBarre, BoutonCopie } from "./BoutonBarre";

const TYPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** « Copier » et « Excel » au-dessus d'un tableau (24/12/2026). Le classeur s'écrit sur le poste, et son code ne se lit qu'au clic. */
export function BarreTableau({ tableau }: { tableau: Tableau }) {
  const [echec, setEchec] = useState(false);
  const enregistrer = async () => {
    try {
      const { classeurXlsx } = await import("@/lib/rendu/classeur");
      telecharger(new Blob([classeurXlsx(tableau, t("Tableau")) as BlobPart], { type: TYPE_XLSX }), nomDeFichier(t("Tableau"), ".xlsx"));
      setEchec(false);
    } catch {
      setEchec(true);
    }
  };
  return (
    <div data-hors-export className="flex select-none items-center justify-end gap-1 pb-0.5 text-xs text-muted-foreground">
      <BoutonCopie titre={t("Copier le tableau, à coller dans un tableur")} valeur={() => enTabulations(tableau)} />
      <BoutonBarre icone={FileSpreadsheet} erreur={echec} titre={t("Enregistrer le tableau en classeur Excel")} onClick={() => void enregistrer()}>
        {echec ? t("Enregistrement impossible") : t("Excel")}
      </BoutonBarre>
    </div>
  );
}
