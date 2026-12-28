import { cellule, decimales, echapper, ecrireMontant, ecrireNombre, ecrireTaux, nombreCsv, proportion, separateur } from "./facturesRegles.ts";
import { CATEGORIES, type Categorie, type Champ, type LigneTva, type Releve } from "./fraisLecture.ts";
import { locale, t, tf } from "./langue.ts";

/**
 * Règles des notes de frais (28/12/2026), sans stockage : contrôler, additionner,
 * mettre en page, écrire le CSV. Montants en entiers, comme les factures.
 *
 * Aucun taux de change n'est cherché ni supposé : une dépense dans une autre
 * devise n'entre dans le total de la note que par le montant converti que la
 * personne a saisi ; sinon elle est comptée à part, et le dit.
 */

export interface Depense {
  id: string;
  ownerId: string;
  noteId: string;
  genre: "ticket" | "km";
  /** Relue et enregistrée par la personne : elle seule compte dans les totaux. */
  relue: boolean;
  commercant: string;
  date: string;
  devise: string;
  total: number | null;
  tva: LigneTva[];
  categorie: Categorie | "";
  motif: string;
  converti?: { montant: number; devise: string };
  /** Distance en centièmes, taux par unité en millièmes de l'unité de devise : saisis tous les deux. */
  km?: { distance: number; taux: number };
  releves?: Partial<Record<Champ, Releve>>;
  /** Le modèle de la machine qui a aidé à lire. */
  modele?: string;
  piece?: { nom: string; type: "pdf" | "image"; pages: number; octets: number; empreinte: string; confiance: number | null };
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  ownerId: string;
  titre: string;
  /** La personne remboursée, telle qu'écrite sur le PDF. */
  personne: string;
  devise: string;
  createdAt: string;
  updatedAt: string;
}

export const nomCategorie = (c: Categorie | ""): string =>
  c === "repas" ? t("Repas") : c === "transport" ? t("Transport") : c === "hebergement" ? t("Hébergement") : c === "fournitures" ? t("Fournitures") : c === "autre" ? t("Autre") : "";

export const tvaDe = (d: Pick<Depense, "tva">) => d.tva.reduce((a, x) => a + x.tva, 0);

/** Distance × taux, en plus petite unité de la devise ; arrondi au plus proche, comme les factures. */
export const totalKm = (distance: number, taux: number, devise: string) => proportion(distance, taux * 10 ** (decimales(devise) ?? 2), 100_000);

export type Alerte = { quoi: "somme"; ecart: number } | { quoi: "taux"; taux: number } | { quoi: "tva" };

/**
 * HT + TVA = TTC, et HT × taux = TVA. Signalé, jamais bloqué : un pourboire ou
 * une taxe de séjour laissent un reste légitime. Deux centimes sont laissés
 * aux arrondis du commerçant.
 */
export function controler(d: Pick<Depense, "total" | "tva">): Alerte[] {
  const alertes: Alerte[] = [];
  if (d.total === null || d.tva.length === 0) return alertes;
  for (const x of d.tva) if (x.base !== null && x.taux !== null && Math.abs(proportion(x.base, x.taux, 10_000) - x.tva) > 2) alertes.push({ quoi: "taux", taux: x.taux });
  if (d.tva.every((x) => x.base !== null)) {
    const ecart = d.total - d.tva.reduce((a, x) => a + x.base! + x.tva, 0);
    if (Math.abs(ecart) > 2) alertes.push({ quoi: "somme", ecart });
  } else if (d.tva.some((x) => x.tva > (x.taux === null ? d.total! / 2 : proportion(d.total!, x.taux, 10_000 + x.taux) + 2))) alertes.push({ quoi: "tva" });
  return alertes;
}

export interface Totaux {
  /** Dans la devise de la note : dépenses dans cette devise, et montants convertis saisis. */
  total: number;
  parCategorie: { categorie: Categorie | ""; total: number }[];
  /** Tel qu'écrit sur les tickets, devise par devise. */
  parDevise: { devise: string; total: number; tva: number; parTaux: { taux: number | null; tva: number }[] }[];
  nombre: number;
  aRelire: number;
  nonConverties: number;
}

/** Ce que vaut une dépense dans la devise de la note ; `null` : pas de montant converti. */
export const valeurDans = (d: Depense, devise: string): number | null =>
  d.devise === devise ? d.total : d.converti?.devise === devise ? d.converti.montant : null;

export function additionner(depenses: Depense[], devise: string): Totaux {
  const relues = depenses.filter((d) => d.relue && d.total !== null);
  const categories = new Map<Categorie | "", number>();
  const devises = new Map<string, { total: number; taux: Map<number | null, number> }>();
  let total = 0;
  let nonConverties = 0;
  for (const d of relues) {
    const v = valeurDans(d, devise);
    if (v === null) nonConverties++;
    else {
      total += v;
      categories.set(d.categorie, (categories.get(d.categorie) ?? 0) + v);
    }
    const x = devises.get(d.devise) ?? { total: 0, taux: new Map() };
    x.total += d.total!;
    for (const l of d.tva) x.taux.set(l.taux, (x.taux.get(l.taux) ?? 0) + l.tva);
    devises.set(d.devise, x);
  }
  return {
    total,
    parCategorie: CATEGORIES.filter((c) => categories.has(c)).map((c) => ({ categorie: c, total: categories.get(c)! })),
    parDevise: [...devises].map(([code, x]) => ({
      devise: code,
      total: x.total,
      tva: [...x.taux.values()].reduce((a, b) => a + b, 0),
      parTaux: [...x.taux].map(([taux, tva]) => ({ taux, tva })).sort((a, b) => (b.taux ?? -1) - (a.taux ?? -1)),
    })),
    nombre: relues.length,
    aRelire: depenses.length - relues.length,
    nonConverties,
  };
}

export const parDate = (a: Depense, b: Depense) => (a.date || "9").localeCompare(b.date || "9") || a.createdAt.localeCompare(b.createdAt);

/* ---- Page à imprimer --------------------------------------------------------------- */

const jourEcrit = (iso: string) => (iso ? new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`)) : "");
const ecrireKm = (k: NonNullable<Depense["km"]>, devise: string) => tf("{0} km à {1} {2} le km", ecrireNombre(k.distance, 2, 0), ecrireNombre(k.taux, 3, 2), devise);
const nomTaux = (taux: number | null) => (taux === null ? t("TVA, taux non précisé") : tf("TVA {0}", ecrireTaux(taux)));

export interface Justificatif {
  /** Images JPEG des pages gardées. */
  pages: Buffer[];
  /** Pas de place ici : à prendre dans l'archive. */
  ailleurs?: boolean;
}

/**
 * La note en A4 : le tableau, les totaux, puis un justificatif par page. Tout
 * texte est échappé ici, sans exception ; les images sont des JPEG vérifiés au
 * dépôt, écrits dans la page elle-même, qui ne charge rien.
 */
export function enHtml(note: Note, depenses: Depense[], justificatifs: Map<string, Justificatif>, langue: string): string {
  const m = (v: number, devise: string) => echapper(ecrireMontant(v, devise));
  const x = additionner(depenses, note.devise);
  const e = (s: string) => echapper(s);
  const etrangeres = depenses.some((d) => d.devise !== note.devise);
  const rangs = depenses
    .map((d, i) => {
      const v = valeurDans(d, note.devise);
      const detail = [d.motif, d.km ? ecrireKm(d.km, d.devise) : ""].filter(Boolean);
      return `<tr><td class="n">${i + 1}</td><td class="j">${e(jourEcrit(d.date))}</td><td><span dir="auto">${e(d.commercant)}</span>${detail.map((s) => `<div class="petit" dir="auto">${e(s)}</div>`).join("")}</td><td>${e(nomCategorie(d.categorie))}</td><td class="n">${d.tva.length ? m(tvaDe(d), d.devise) : ""}</td><td class="n">${m(d.total ?? 0, d.devise)}</td>${etrangeres ? `<td class="n">${v === null ? e(t("à convertir")) : m(v, note.devise)}</td>` : ""}</tr>`;
    })
    .join("");
  const ligne = (nom: string, valeur: string, fort = false) => `<tr${fort ? ' class="fort"' : ""}><th>${e(nom)}</th><td class="n">${valeur}</td></tr>`;
  const taxes = x.parDevise.filter((y) => y.parTaux.length).map((y) => y.parTaux.map((p) => ligne(x.parDevise.length > 1 ? `${nomTaux(p.taux)} (${y.devise})` : nomTaux(p.taux), m(p.tva, y.devise))).join("")).join("");
  const pages = depenses
    .map((d, i) => {
      const titre = `<h2><span class="petit">${e(tf("Justificatif {0}", i + 1))}</span><br><span dir="auto">${e(d.commercant)}</span>, ${e(jourEcrit(d.date))}, ${m(d.total ?? 0, d.devise)}</h2>`;
      const j = justificatifs.get(d.id);
      if (!j) return "";
      if (j.ailleurs || j.pages.length === 0) return `<section class="absent">${titre}<p>${e(j.ailleurs ? t("Ce justificatif est dans l'archive de la note.") : t("Le fichier de ce justificatif n'a pas pu être lu."))}</p></section>`;
      return j.pages.map((p, n) => `<section class="piece">${n === 0 ? titre : ""}<img alt="" src="data:image/jpeg;base64,${p.toString("base64")}"></section>`).join("");
    })
    .join("\n");
  return `<!DOCTYPE html>
<html lang="${e(langue)}" dir="${langue === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${e(note.titre)}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<style>
  @page { size: A4; }
  body { font-family: -apple-system, "Segoe UI", "Helvetica Neue", "Noto Sans", "Hiragino Sans", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans Arabic", "Kohinoor Devanagari", "Nirmala UI", "Noto Sans Devanagari", Arial, sans-serif;
         font-size: 10pt; line-height: 1.45; color: rgb(24, 24, 27); margin: 0; overflow-wrap: anywhere; }
  h1 { font-size: 18pt; margin: 0 0 4pt; }
  h2 { font-size: 11pt; margin: 0 0 8pt; }
  .petit { font-size: 8.5pt; font-weight: normal; color: rgb(82, 82, 91); }
  table { border-collapse: collapse; }
  .liste { width: 100%; margin: 16pt 0 14pt; }
  .liste th { text-align: start; border-bottom: 1pt solid rgb(24, 24, 27); padding: 4pt 5pt; font-size: 9pt; }
  .liste td { border-bottom: 0.5pt solid rgb(212, 212, 216); padding: 5pt; vertical-align: top; }
  tr { break-inside: avoid; }
  .n, .liste th.n { text-align: end; white-space: nowrap; }
  .j { white-space: nowrap; }
  .totaux { margin-inline-start: auto; min-width: 50%; break-inside: avoid; }
  .totaux th { text-align: start; font-weight: normal; padding: 2pt 0; padding-inline-end: 12pt; }
  .totaux .fort th, .totaux .fort td { font-weight: 700; font-size: 11.5pt; border-top: 1pt solid rgb(24, 24, 27); padding-top: 5pt; }
  .piece { break-before: page; }
  .piece img { display: block; max-width: 100%; max-height: 228mm; margin: 0 auto; }
  .absent { margin-top: 18pt; break-inside: avoid; }
  [dir="rtl"] [dir="auto"] { text-align: right; }
</style></head><body>
<h1 dir="auto">${e(note.titre)}</h1>
<div class="petit" dir="auto">${e([t("Note de frais"), note.personne, tf("Imprimée le {0}", jourEcrit(new Date().toISOString().slice(0, 10)))].filter(Boolean).join(" · "))}</div>
<table class="liste"><thead><tr><th class="n">${e(t("N°"))}</th><th>${e(t("Date"))}</th><th>${e(t("Commerçant"))}</th><th>${e(t("Catégorie"))}</th><th class="n">${e(t("TVA"))}</th><th class="n">${e(t("Total TTC"))}</th>${etrangeres ? `<th class="n">${e(tf("En {0}", note.devise))}</th>` : ""}</tr></thead><tbody>${rangs}</tbody></table>
<table class="totaux">${x.parCategorie.map((c) => ligne(nomCategorie(c.categorie), m(c.total, note.devise))).join("")}${ligne(t("Total de la note"), m(x.total, note.devise), true)}${taxes}</table>
${x.nonConverties ? `<p>${e(tf("Dépenses sans montant converti, hors du total : {0}.", x.nonConverties))}</p>` : ""}
${pages}
</body></html>`;
}

/* ---- CSV ------------------------------------------------------------------------------- */

/** Une ligne par dépense ; une colonne de TVA par taux rencontré, pour qu'un total ne soit jamais compté deux fois. */
export function enCsv(depenses: Depense[], notes: Map<string, Note>, fichiers?: Map<string, string>): string {
  const virgule = separateur() === "," ? "," : ".";
  const sep = virgule === "," ? ";" : ",";
  const taux = [...new Set(depenses.flatMap((d) => d.tva.map((x) => x.taux)))].sort((a, b) => (b ?? -1) - (a ?? -1));
  const lignes: string[][] = [
    [t("Note"), t("Date"), t("Commerçant"), t("Catégorie"), t("Motif"), t("Devise"), t("Total TTC"), ...taux.map(nomTaux), t("Montant converti"), t("Devise de la note"), t("Distance (km)"), t("Taux par km"), t("Relue"), ...(fichiers ? [t("Justificatif")] : [])],
  ];
  for (const d of depenses) {
    const dec = decimales(d.devise) ?? 2;
    const note = notes.get(d.noteId);
    lignes.push([
      note?.titre ?? "", d.date, d.commercant, nomCategorie(d.categorie), d.motif, d.devise,
      d.total === null ? "" : nombreCsv(d.total, dec, virgule),
      ...taux.map((x) => { const siennes = d.tva.filter((y) => y.taux === x); return siennes.length ? nombreCsv(siennes.reduce((a, y) => a + y.tva, 0), dec, virgule) : ""; }),
      d.converti && d.converti.devise !== d.devise ? nombreCsv(d.converti.montant, decimales(d.converti.devise) ?? 2, virgule) : "",
      d.converti && d.converti.devise !== d.devise ? d.converti.devise : (note?.devise ?? ""),
      d.km ? nombreCsv(d.km.distance, 2, virgule) : "", d.km ? nombreCsv(d.km.taux, 3, virgule) : "",
      d.relue ? t("oui") : t("non"),
      ...(fichiers ? [fichiers.get(d.id) ?? ""] : []),
    ]);
  }
  return `\ufeff${lignes.map((l) => l.map((v) => cellule(v, sep)).join(sep)).join("\r\n")}\r\n`;
}
