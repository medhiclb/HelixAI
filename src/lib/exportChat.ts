import type { Session, StoredMessage } from "@/lib/store/sessions";
import { allAccounts } from "@/lib/store/accounts";
import { exporterDocx, exporterPdf, nomDeFichier, telecharger } from "@/lib/pdf";
import { formaterDateHeure } from "@/lib/formats";
import { t, tf } from "@/lib/i18n";

/**
 * Un Chat entier enregistré en Markdown, PDF ou Word (14/12/2026).
 *
 * Jusqu'ici on n'enregistrait qu'une réponse (menu sous chaque réponse,
 * MessageList.tsx). Le Chat entier reprend les mêmes routes de l'instance :
 * `/helix/pdf` et `/helix/docx`, qui mettent en page du Markdown. Ce qui part
 * dans le fichier :
 *  - chaque message, précédé de son auteur : « Vous » (ou le nom de la
 *    propriétaire du Chat, pour une personne à qui il est partagé) et le
 *    modèle ou l'agent qui a répondu ;
 *  - le nom des pièces jointes et la description des images créées (le
 *    contenu des pièces n'est pas gardé avec le Chat, il ne peut pas suivre) ;
 *  - **jamais la réflexion du modèle** : ni le champ `reasoning`, ni un bloc
 *    `<think>` resté dans le texte, ni les lignes de contrôle que la passerelle
 *    demande au modèle.
 */

/**
 * Taille au-delà de laquelle l'instance refuse de mettre en page : la même
 * que `TEXTE_PDF_MAX` (gateway/src/pdf.ts) et `TEXTE_DOCX_MAX`
 * (gateway/src/ooxml.ts). Un Chat plus long est refusé ici, clairement, avant
 * d'envoyer quoi que ce soit ; le Markdown, écrit sur le poste, n'a pas de
 * borne.
 */
export const TAILLE_MAX_MISE_EN_PAGE = 1_000_000;

/**
 * Même nettoyage que l'affichage d'une réponse (`sansMarqueursInternes`,
 * MessageList.tsx, recopié ici : ce fichier est en cours de travail
 * ailleurs). La réflexion restée dans le texte et les lignes de contrôle de la
 * passerelle ne sont pas pour le lecteur.
 */
export function sansReflexion(texte: string): string {
  return texte
    .replace(/<think>[\s\S]*?(?:<\/think>\s*|$)/g, "")
    .replace(/[ \t]*\/no_think\b/g, "")
    .replace(/[ \t]*V[ÉE]RIFI[ÉE][ \t]*:[ \t]*(?:TOUT EST FAIT|INCOMPLET)[^\n]*/gi, "")
    .replace(/^[ \t]*RIEN A FAIRE[ \t]*$/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Une ligne de titre Markdown sûre : sur une ligne, sans dièse de tête qui la changerait de niveau. */
const surUneLigne = (texte: string) => texte.replace(/\s+/g, " ").replace(/^#+\s*/, "").trim();

function auteurDe(message: StoredMessage, session: Session, moi: string): string {
  if (message.role === "user") {
    if (session.ownerId === moi) return t("Vous");
    const proprietaire = allAccounts().find((a) => a.id === session.ownerId);
    return proprietaire?.fullName ? surUneLigne(proprietaire.fullName) : t("Propriétaire du Chat");
  }
  if (session.agentId && session.agentNom) return surUneLigne(session.agentNom);
  return session.modelUid ? tf("Modèle ({0})", surUneLigne(session.modelUid)) : t("Modèle");
}

/** Le Chat en Markdown, prêt à enregistrer ou à mettre en page. */
export function chatEnMarkdown(session: Session, moi: string, maintenant = new Date()): string {
  const titre = surUneLigne(session.title) || t("Chat");
  const quand = formaterDateHeure(maintenant).replace(/[\u2066-\u2069]/g, "");
  const blocs: string[] = [`# ${titre}`, `_${tf("Chat exporté le {0}", quand)}_`];
  for (const m of session.messages) {
    const texte = m.role === "assistant" ? sansReflexion(m.content ?? "") : (m.content ?? "").trim();
    const lignes: string[] = [`## ${auteurDe(m, session, moi)}`];
    if (texte) lignes.push(texte);
    const pieces = (m.pieces ?? []).map((p) => surUneLigne(p.nom)).filter(Boolean);
    if (pieces.length > 0) lignes.push(`_${tf("Pièces jointes : {0}", pieces.join(", "))}_`);
    if (m.image) lignes.push(`_${tf("Image créée : {0}", surUneLigne(m.image.description) || t("sans description"))}_`);
    // Un message sans rien à montrer (réponse arrêtée avant le premier mot) ne fait pas de section vide.
    if (lignes.length > 1) blocs.push(lignes.join("\n\n"));
  }
  return `${blocs.join("\n\n")}\n`;
}

/** Le Markdown en HTML échappé, pour l'impression du navigateur quand l'instance ne fait pas le PDF. */
function enHtmlBrut(markdown: string): string {
  const echappe = markdown.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<pre style="white-space:pre-wrap;font-family:inherit">${echappe}</pre>`;
}

export type FormatExport = "md" | "pdf" | "docx";

/**
 * Enregistre le Chat dans le format choisi. Lève une erreur au message
 * lisible : Chat vide, trop long pour une mise en page, ou refus de l'instance.
 */
export async function exporterChat(session: Session, moi: string, format: FormatExport): Promise<void> {
  if (session.messages.length === 0) throw new Error(t("Ce Chat ne contient encore aucun message."));
  const texte = chatEnMarkdown(session, moi);
  if (format === "md") {
    telecharger(new Blob([texte], { type: "text/markdown;charset=utf-8" }), nomDeFichier(session.title || t("Chat"), ".md"));
    return;
  }
  if (texte.length > TAILLE_MAX_MISE_EN_PAGE) {
    throw new Error(
      format === "pdf"
        ? t("Ce Chat est trop long pour un PDF (plus d'un million de caractères). Enregistrez-le en Markdown : ce format n'a pas de limite.")
        : t("Ce Chat est trop long pour un document Word (plus d'un million de caractères). Enregistrez-le en Markdown : ce format n'a pas de limite."),
    );
  }
  if (format === "pdf") await exporterPdf(texte, enHtmlBrut(texte));
  else await exporterDocx(texte);
}
