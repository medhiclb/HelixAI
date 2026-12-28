import { useEffect, useState } from "react";
import { Check, Copy, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import type { Banc } from "@/lib/banc";
import { dessinerImage } from "@/lib/imageBanc";
import { t } from "@/lib/i18n";

/** L'image d'un banc d'essai, montrée avant d'être copiée ou enregistrée (28/12/2026). */
export function ImageBanc({ banc, onFermer }: { banc: Banc; onFermer: () => void }) {
  const [image, setImage] = useState<{ blob: Blob; adresse: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [copiee, setCopiee] = useState(false);
  useEffect(() => {
    let vivant = true;
    let adresse = "";
    dessinerImage(banc)
      .then((blob) => {
        if (!vivant) return;
        adresse = URL.createObjectURL(blob);
        setImage({ blob, adresse });
      })
      .catch((e: unknown) => vivant && setErreur(e instanceof Error ? e.message : String(e)));
    return () => {
      vivant = false;
      if (adresse) URL.revokeObjectURL(adresse);
    };
  }, [banc]);
  const copier = async () => {
    if (!image) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": image.blob })]);
      setCopiee(true);
      setErreur(null);
    } catch {
      setErreur(t("La copie a été refusée : enregistrez l'image."));
    }
  };
  return (
    <Modal open onClose={onFermer} size="xl">
      <h3 className="pe-10 text-lg font-semibold text-foreground">{t("Image à partager")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t("Elle montre les modèles, leurs résultats et la machine. Rien n'est publié : c'est vous qui l'envoyez.")}</p>
      <div className="mt-4 flex min-h-40 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
        {image ? <img src={image.adresse} alt={t("Résultats du banc d'essai")} className="w-full" /> : !erreur && <Loader2 size={18} className="animate-spin text-muted-foreground" />}
      </div>
      {erreur && <p role="alert" className="mt-2 text-sm text-destructive">{erreur}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" icon={copiee ? Check : Copy} disabled={!image} onClick={() => void copier()}>{copiee ? t("Copiée") : t("Copier l'image")}</Button>
        <a
          href={image?.adresse}
          download={`banc-essai-${banc.createdAt.slice(0, 10)}.png`}
          aria-disabled={!image}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          <Download size={16} strokeWidth={1.75} />
          {t("Enregistrer l'image")}
        </a>
      </div>
    </Modal>
  );
}
