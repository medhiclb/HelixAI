import { t } from "@/lib/i18n";

/**
 * Remettre un fichier à la personne. À part de pdf.ts (24/12/2026) : un tableau
 * de réponse s'enregistre sans rien demander à l'instance, et ce chemin ne doit
 * pas entraîner avec lui toute la liaison avec elle.
 */

/** Un nom de fichier sûr sur les trois systèmes, lettres de toutes les langues gardées. */
export function nomDeFichier(titre: string, extension: string): string {
  const base = titre.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${base || t("document")}${extension}`;
}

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
