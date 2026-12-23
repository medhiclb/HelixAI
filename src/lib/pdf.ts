import { apiFetch } from "./endpoint";
import { langue, t } from "@/lib/i18n";

/**
 * Une réponse du Chat enregistrée en PDF (08/12/2026, Medhi : « on peut pas
 * générer de pdf depuis l'IA »). L'instance met le texte en page avec le
 * navigateur de l'application (gateway/src/pdf.ts) ; une instance qui n'en a
 * pas (passerelle seule sur un serveur, ou plus ancienne) laisse la main à
 * l'impression du navigateur, qui propose « Enregistrer en PDF ».
 */

/** Le titre d'un document : son premier titre Markdown, sinon sa première ligne. */
export function titreDuTexte(texte: string): string {
  const titre = /^\s*#{1,6}\s+(.+?)\s*#*\s*$/m.exec(texte)?.[1];
  const premiere = texte.split("\n").find((l) => l.trim())?.replace(/[*_`#>]/g, "").trim() ?? "";
  return (titre ?? premiere).replace(/[*_`]/g, "").slice(0, 80).trim();
}

/** Un nom de fichier sûr sur les trois systèmes, lettres de toutes les langues gardées. */
export function nomDeFichier(titre: string, extension: string): string {
  const base = titre.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${base || t("document")}${extension}`;
}

export const nomDeFichierPdf = (titre: string): string => nomDeFichier(titre, ".pdf");

/** Exportée pour l'export d'un Chat entier (exportChat.ts, 14/12/2026). */
export function telecharger(blob: Blob, nom: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Impression d'un contenu déjà mis en forme à l'écran, dans un cadre caché :
 * le navigateur propose d'enregistrer en PDF. Le HTML vient de l'affichage de
 * la réponse (TexteRiche, qui n'interprète jamais de HTML du modèle).
 */
function imprimer(html: string, titre: string): void {
  const cadre = document.createElement("iframe");
  cadre.setAttribute("aria-hidden", "true");
  cadre.style.cssText = "position:fixed;width:0;height:0;border:0;inset-inline-start:-9999px";
  document.body.appendChild(cadre);
  const doc = cadre.contentDocument;
  if (!doc) return cadre.remove();
  doc.open();
  doc.write(
    `<!DOCTYPE html><html lang="${langue()}"><head><meta charset="utf-8"><title></title>` +
      `<style>body{font-family:system-ui,sans-serif;font-size:11pt;line-height:1.55;margin:16mm}table{border-collapse:collapse}th,td{border:1px solid currentColor;padding:3pt 6pt}pre{white-space:pre-wrap}</style></head><body></body></html>`,
  );
  doc.close();
  doc.title = titre;
  doc.body.innerHTML = html;
  // Les commandes de l'écran (« Copier » d'un bloc de code) n'ont rien à faire sur le papier.
  doc.querySelectorAll("[data-hors-export]").forEach((e) => e.remove());
  cadre.contentWindow?.focus();
  cadre.contentWindow?.print();
  setTimeout(() => cadre.remove(), 60_000);
}

/** Enregistre `texte` (Markdown) en PDF ; `html` sert à l'impression si l'instance ne fait pas le PDF. */
export async function exporterPdf(texte: string, html: string): Promise<void> {
  const titre = titreDuTexte(texte);
  const res = await apiFetch("/helix/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ titre, contenu: texte, langue: langue() }),
  }).catch(() => null);
  if (res?.ok && res.headers.get("Content-Type")?.startsWith("application/pdf")) {
    telecharger(await res.blob(), nomDeFichierPdf(titre));
    return;
  }
  // 503 : passerelle seule ; 404 : instance plus ancienne. Le reste est une vraie erreur.
  if (res && res.status !== 503 && res.status !== 404) {
    const corps = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(corps?.error?.message ?? t("Le PDF n'a pas pu être mis en page. Réessayez."));
  }
  imprimer(html, titre);
}

const TYPE_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * Enregistre `texte` (Markdown) en document Word (08/12/2026). L'instance écrit
 * le fichier elle-même (gateway/src/ooxml.ts), sans navigateur ni atelier : il
 * n'y a donc pas de repli par l'impression. Une instance plus ancienne (404) le
 * dit au lieu d'échouer en silence.
 */
export async function exporterDocx(texte: string): Promise<void> {
  const titre = titreDuTexte(texte);
  const res = await apiFetch("/helix/docx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ titre, contenu: texte, langue: langue() }),
  }).catch(() => null);
  if (res?.ok && res.headers.get("Content-Type")?.startsWith(TYPE_DOCX)) {
    telecharger(await res.blob(), nomDeFichier(titre, ".docx"));
    return;
  }
  if (res?.status === 404) throw new Error(t("Cette instance ne sait pas encore écrire de document Word : mettez-la à jour."));
  const corps = res ? ((await res.json().catch(() => null)) as { error?: { message?: string } } | null) : null;
  throw new Error(corps?.error?.message ?? t("Le document Word n'a pas pu être écrit. Réessayez."));
}
