import { apiFetch } from "./endpoint";
import { t } from "@/lib/i18n";

/**
 * Lire le texte d'une image (24/12/2026) : l'instance s'en charge
 * (gateway/src/ocr.ts), rien ne part ailleurs. La langue suit celle de
 * l'interface, portée par chaque requête.
 */
export class LectureImpossible extends Error {
  /** Vrai quand aucune page n'y arrivera : moteur absent, langue pas encore téléchargée, séance fermée. */
  definitive: boolean;
  constructor(message: string, definitive: boolean) {
    super(message);
    this.definitive = definitive;
  }
}

export const EXTENSIONS_IMAGES = ["png", "jpg", "jpeg", "webp", "bmp"];
/** Le plus grand côté envoyé : au-delà, on ne lit pas mieux et l'instance refuse les images démesurées. */
const COTE_MAX = 4000;

export const lireImage = async (image: Blob): Promise<string> => (await lireImageDetaillee(image)).texte;

/** Le texte, et la confiance que le moteur s'accorde (0 à 100) : les notes de frais la montrent (28/12/2026). */
export async function lireImageDetaillee(image: Blob): Promise<{ texte: string; confiance: number | null }> {
  let r: Response;
  try {
    r = await apiFetch("/helix/ocr", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: image });
  } catch {
    throw new LectureImpossible(t("L'instance n'a pas répondu."), true);
  }
  const corps = (await r.json().catch(() => ({}))) as { texte?: string; confiance?: number; error?: { message?: string } };
  if (!r.ok) throw new LectureImpossible(corps.error?.message ?? t("Cette page n'a pas pu être lue."), [401, 404, 501, 503].includes(r.status));
  return { texte: corps.texte ?? "", confiance: corps.confiance ?? null };
}

/** Le texte d'un fichier image : redressé et ramené à un JPEG, quel que soit son format. */
export async function lireFichierImage(fichier: Blob): Promise<string> {
  const bitmap = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  const echelle = Math.min(1, COTE_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * echelle));
  canvas.height = Math.max(1, Math.round(bitmap.height * echelle));
  const c = canvas.getContext("2d");
  if (!c) throw new LectureImpossible(t("image illisible"), false);
  // Un PNG transparent deviendrait noir en JPEG, texte compris.
  c.fillStyle = "white";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const jpeg = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.92));
  if (!jpeg) throw new LectureImpossible(t("image illisible"), false);
  return lireImage(jpeg);
}
