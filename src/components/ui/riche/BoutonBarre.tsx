import { useState, type ReactNode } from "react";
import { Check, Copy, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { copierTexte } from "@/lib/pressePapiers";

/** Un petit bouton au-dessus d'un bloc de réponse : code, schéma ou tableau (24/12/2026). */
export function BoutonBarre({ icone: Icone, erreur, titre, onClick, children }: { icone: LucideIcon; erreur?: boolean; titre?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={titre} onClick={onClick} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-background hover:text-foreground">
      <Icone size={12} strokeWidth={1.75} className={cn("shrink-0", erreur && "text-destructive")} />
      {children}
    </button>
  );
}

/** « Copier », qui dit ensuite ce qui s'est passé. `valeur` n'est calculée qu'au clic. */
export function BoutonCopie({ valeur, titre }: { valeur: () => string; titre?: string }) {
  const [etat, setEtat] = useState<"copie" | "echec" | null>(null);
  const copier = async () => {
    setEtat((await copierTexte(valeur())) ? "copie" : "echec");
    setTimeout(() => setEtat(null), 2000);
  };
  return (
    <BoutonBarre icone={etat === "copie" ? Check : etat === "echec" ? TriangleAlert : Copy} erreur={etat === "echec"} titre={titre} onClick={() => void copier()}>
      {etat === "copie" ? t("Copié") : etat === "echec" ? t("Copie impossible") : t("Copier")}
    </BoutonBarre>
  );
}
