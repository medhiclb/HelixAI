/**
 * Documents PDF écrits par l'IA (08/12/2026).
 *
 * Medhi : « on peut pas générer de pdf depuis l'IA ». Le seul chemin était
 * l'outil `bureau__creer_pdf` (bureau.ts), qui demande l'atelier Python
 * (environ 220 Mo, installé à part) : sans lui, l'outil n'était même pas
 * proposé au modèle, et le Chat n'avait aucun moyen d'enregistrer une réponse
 * en PDF. Ce module met un texte Markdown en page avec le navigateur que
 * l'application prête déjà à la passerelle (electron/rendu.cjs, `POST /pdf`) :
 * toutes les écritures (chinois, japonais, arabe de droite à gauche), les
 * tableaux et le code, sans rien installer.
 *
 * Le texte vient d'un modèle : il est échappé en entier, aucun HTML n'en est
 * gardé, et les liens ne sont conservés que vers http, https ou mailto. La
 * fenêtre qui imprime n'exécute de toute façon aucun script et ne charge rien.
 */

/** Texte d'un document au plus : un rapport de plusieurs centaines de pages. */
export const TEXTE_PDF_MAX = 1_000_000;

const echapper = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Gras, italique, code et liens dans une ligne déjà échappée. */
function enLigne(brut: string): string {
  const codes: string[] = [];
  // Le code d'abord, mis de côté : rien n'y est interprété.
  let s = brut.replace(/`([^`\n]+)`/g, (_m, c: string) => {
    codes.push(`<code>${echapper(c)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = echapper(s);
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (m, texte: string, url: string) => {
    const adresse = url.replace(/&amp;/g, "&");
    return /^(https?:|mailto:)/i.test(adresse) ? `<a href="${echapper(adresse)}">${texte}</a>` : m;
  });
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>").replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>");
  s = s.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => codes[Number(i)] ?? "");
}

const cellules = (ligne: string): string[] =>
  ligne.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

/** Markdown courant (titres, listes, citations, code, tableaux, séparateurs) vers HTML sûr. */
export function markdownVersHtml(markdown: string): string {
  const lignes = markdown.replace(/\r\n?/g, "\n").split("\n");
  const sortie: string[] = [];
  let i = 0;
  const estSpecial = (l: string) =>
    /^\s*(#{1,6}\s|```|>|[-*+]\s|\d+[.)]\s|\|)/.test(l) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(l);
  while (i < lignes.length) {
    const l = lignes[i]!;
    if (!l.trim()) {
      i++;
      continue;
    }
    const fence = /^\s*```/.exec(l);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lignes.length && !/^\s*```/.test(lignes[i]!)) code.push(lignes[i++]!);
      i++;
      sortie.push(`<pre><code>${echapper(code.join("\n"))}</code></pre>`);
      continue;
    }
    const titre = /^\s*(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (titre) {
      const n = titre[1]!.length;
      sortie.push(`<h${n} dir="auto">${enLigne(titre[2]!)}</h${n}>`);
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
      sortie.push("<hr>");
      i++;
      continue;
    }
    // Tableau : une ligne d'en-tête, puis une ligne de tirets.
    if (/^\s*\|/.test(l) && i + 1 < lignes.length && /^\s*\|?\s*:?-{2,}/.test(lignes[i + 1]!)) {
      const entete = cellules(l);
      i += 2;
      const corps: string[][] = [];
      while (i < lignes.length && /^\s*\|/.test(lignes[i]!)) corps.push(cellules(lignes[i++]!));
      sortie.push(
        `<table><thead><tr>${entete.map((c) => `<th dir="auto">${enLigne(c)}</th>`).join("")}</tr></thead><tbody>${corps
          .map((r) => `<tr>${entete.map((_c, k) => `<td dir="auto">${enLigne(r[k] ?? "")}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`,
      );
      continue;
    }
    if (/^\s*>/.test(l)) {
      const cite: string[] = [];
      while (i < lignes.length && /^\s*>/.test(lignes[i]!)) cite.push(lignes[i++]!.replace(/^\s*>\s?/, ""));
      sortie.push(`<blockquote>${markdownVersHtml(cite.join("\n"))}</blockquote>`);
      continue;
    }
    const puce = /^\s*([-*+]|\d+[.)])\s+/.exec(l);
    if (puce) {
      const ordonnee = /\d/.test(puce[1]!);
      const motif = ordonnee ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
      const elements: string[] = [];
      while (i < lignes.length && motif.test(lignes[i]!)) {
        let texte = lignes[i++]!.replace(motif, "");
        // Les lignes de suite, indentées, appartiennent au même élément.
        while (i < lignes.length && /^\s{2,}\S/.test(lignes[i]!) && !/^\s*([-*+]|\d+[.)])\s+/.test(lignes[i]!)) texte += " " + lignes[i++]!.trim();
        const tache = /^\[( |x|X)\]\s+/.exec(texte);
        elements.push(
          `<li dir="auto">${tache ? (tache[1] === " " ? "☐ " : "☑ ") : ""}${enLigne(tache ? texte.slice(tache[0].length) : texte)}</li>`,
        );
      }
      sortie.push(ordonnee ? `<ol>${elements.join("")}</ol>` : `<ul>${elements.join("")}</ul>`);
      continue;
    }
    const paragraphe: string[] = [];
    while (i < lignes.length && lignes[i]!.trim() && !(paragraphe.length && estSpecial(lignes[i]!))) paragraphe.push(lignes[i++]!.trim());
    sortie.push(`<p dir="auto">${paragraphe.map(enLigne).join("<br>")}</p>`);
  }
  return sortie.join("\n");
}

/** Le document complet : feuille de style d'impression, polices du système pour toutes les écritures. */
export function documentHtml(titre: string, markdown: string, langue = "fr"): string {
  const corps = markdownVersHtml(markdown);
  // Un titre déjà en tête du texte n'est pas répété.
  const premierTitre = /^\s*#\s+(.*)$/m.exec(markdown)?.[1]?.trim();
  const entete = titre.trim() && premierTitre !== titre.trim() ? `<h1 dir="auto">${echapper(titre.trim())}</h1>\n` : "";
  return `<!DOCTYPE html>
<html lang="${echapper(langue)}"><head><meta charset="utf-8"><title>${echapper(titre.trim() || "Document")}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  @page { size: A4; }
  body { font-family: -apple-system, "Segoe UI", "Helvetica Neue", "Noto Sans", "Hiragino Sans", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans Arabic", "Kohinoor Devanagari", "Nirmala UI", "Noto Sans Devanagari", Arial, sans-serif;
         font-size: 11pt; line-height: 1.55; color: rgb(24, 24, 27); margin: 0; }
  h1 { font-size: 20pt; line-height: 1.25; margin: 0 0 14pt; }
  h2 { font-size: 15pt; margin: 18pt 0 8pt; }
  h3 { font-size: 12.5pt; margin: 14pt 0 6pt; }
  h4, h5, h6 { font-size: 11pt; margin: 12pt 0 4pt; }
  h1, h2, h3, h4 { break-after: avoid; }
  p { margin: 0 0 8pt; }
  ul, ol { margin: 0 0 8pt; padding-inline-start: 18pt; }
  li { margin: 2pt 0; }
  blockquote { margin: 0 0 8pt; padding: 2pt 10pt; border-inline-start: 3pt solid rgb(212, 212, 216); color: rgb(63, 63, 70); }
  code { font-family: "SF Mono", Menlo, Consolas, "Liberation Mono", monospace; font-size: 9.5pt; background: rgb(244, 244, 245); padding: 0 2pt; border-radius: 2pt; }
  pre { background: rgb(244, 244, 245); padding: 8pt; border-radius: 4pt; white-space: pre-wrap; word-break: break-word; margin: 0 0 8pt; }
  pre code { background: none; padding: 0; }
  table { border-collapse: collapse; width: 100%; margin: 0 0 10pt; font-size: 10pt; }
  th, td { border: 0.6pt solid rgb(212, 212, 216); padding: 4pt 6pt; text-align: start; vertical-align: top; }
  th { background: rgb(244, 244, 245); }
  tr { break-inside: avoid; }
  hr { border: none; border-top: 0.6pt solid rgb(212, 212, 216); margin: 12pt 0; }
  a { color: rgb(37, 99, 235); }
</style></head><body>
${entete}${corps}
</body></html>`;
}

/** L'application prête-t-elle son navigateur ? Faux pour une passerelle seule (serveur). */
export const pdfDisponible = (): boolean => Boolean(process.env.HELIX_RENDU_URL && process.env.HELIX_RENDU_CLE);

/** Le PDF d'un texte Markdown, mis en page par l'application ; `null` sans application ou en cas d'échec. */
export async function produirePdf(titre: string, markdown: string, langue = "fr"): Promise<Buffer | null> {
  if (!markdown.trim() || markdown.length > TEXTE_PDF_MAX) return null;
  return pdfDepuisHtml(documentHtml(titre, markdown, langue));
}

/**
 * Le PDF d'une page écrite par la passerelle (28/12/2026 : devis et factures,
 * dont la mise en page ne tient pas en Markdown). L'appelant a tout échappé.
 */
export async function pdfDepuisHtml(html: string): Promise<Buffer | null> {
  const url = process.env.HELIX_RENDU_URL;
  const cle = process.env.HELIX_RENDU_CLE;
  if (!url || !cle) return null;
  try {
    const r = await fetch(`${url}/pdf`, {
      method: "POST",
      headers: { "Content-Type": "text/html; charset=utf-8", "X-Helix-Cle": cle },
      body: html,
      signal: AbortSignal.timeout(90_000),
    });
    if (!r.ok) return null;
    const pdf = Buffer.from(await r.arrayBuffer());
    return pdf.subarray(0, 5).toString("latin1") === "%PDF-" ? pdf : null;
  } catch {
    return null;
  }
}
