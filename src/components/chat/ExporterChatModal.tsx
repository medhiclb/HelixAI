import { useState } from "react";
import { Check, Download, FileText, FileType, Loader2, TriangleAlert } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { getSession } from "@/lib/store/sessions";
import { currentUser } from "@/lib/store/identity";
import { exporterChat, type FormatExport } from "@/lib/exportChat";
import { t, tf } from "@/lib/i18n";

/**
 * « Exporter le Chat » (14/12/2026) : le Chat entier en Markdown, PDF ou Word,
 * depuis la barre latérale. Une fenêtre plutôt qu'un menu au survol : la
 * rangée d'actions disparaît dès que la souris quitte la ligne, et l'écriture
 * d'un PDF prend quelques secondes, qu'il faut pouvoir suivre et dont l'échec
 * doit se lire.
 */
export function ExporterChatModal({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const session = getSession(sessionId);
  const [travail, setTravail] = useState<FormatExport | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  if (!session) return null;

  const lancer = async (format: FormatExport) => {
    setTravail(format);
    setErreur(null);
    setFait(null);
    try {
      await exporterChat(session, currentUser().id, format);
      setFait(format === "md" ? t("Markdown enregistré") : format === "pdf" ? t("PDF enregistré") : t("Word enregistré"));
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
    } finally {
      setTravail(null);
    }
  };

  const choix: { format: FormatExport; libelle: string; icone: typeof FileText }[] = [
    { format: "md", libelle: t("Markdown (.md)"), icone: FileText },
    { format: "pdf", libelle: t("PDF"), icone: FileType },
    { format: "docx", libelle: t("Word (.docx)"), icone: FileType },
  ];

  return (
    <Modal open onClose={onClose} size="sm">
      <h2 className="flex items-center gap-2 pe-8 text-lg font-semibold text-foreground">
        <Download size={19} strokeWidth={1.75} />{" "}{t("Exporter le Chat")}
      </h2>
      <p dir="auto" className="mt-1 truncate text-sm text-muted-foreground" title={session.title}>
        {session.title}
      </p>
      <p className="mt-3 text-sm text-muted-foreground">
        {tf("Tous les messages ({0}), avec leur auteur et le nom des pièces jointes. La réflexion du modèle n'est pas reprise.", session.messages.length)}
      </p>
      <div className="mt-4 flex flex-col gap-2">
        {choix.map(({ format, libelle, icone }) => (
          <Button
            key={format}
            variant="secondary"
            icon={travail === format ? Loader2 : icone}
            disabled={travail !== null || session.messages.length === 0}
            onClick={() => void lancer(format)}
            className="justify-start"
          >
            {libelle}
          </Button>
        ))}
      </div>
      {fait && (
        <InfoBox className="mt-3" leading={<Check size={15} strokeWidth={2.5} />}>
          {fait}
        </InfoBox>
      )}
      {erreur && (
        <InfoBox tone="warning" className="mt-3" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
          {erreur}
        </InfoBox>
      )}
      <div className="mt-5 flex justify-end">
        <Button variant="ghost" onClick={onClose}>
          {t("Fermer")}
        </Button>
      </div>
    </Modal>
  );
}

export default ExporterChatModal;
