import { apiFetch } from "@/lib/endpoint";
import { t, tf } from "@/lib/i18n";
import { envoyerEnFlux } from "@/lib/televersement";

/**
 * Comparer deux documents (28/12/2026), côté écran (gateway/src/comparaison.ts).
 * L'instance lit, calcule les différences, puis fait expliquer les changements par
 * lots. Rien n'y est gardé : le résultat vit dans la page, et s'enregistre en Word
 * ou en PDF.
 */

export interface DocumentLu {
  nom: string;
  texte: string;
  coupe: boolean;
  pagesSansTexte: number;
}

export type Genre = "egal" | "ajoute" | "retire" | "modifie" | "deplace";

export interface Bloc {
  id: string;
  genre: Genre;
  avant?: { n: number; texte: string };
  apres?: { n: number; texte: string };
  morceaux?: { genre: "egal" | "ajoute" | "retire"; texte: string }[];
  chiffres: boolean;
}

export interface Comparaison {
  blocs: Bloc[];
  bilan: { ajoutes: number; retires: number; modifies: number; deplaces: number; identiques: number };
  simplifie: boolean;
}

export type Theme = "montant" | "delai" | "responsabilite" | "resiliation" | "autre";

export interface Remarque {
  bloc: string;
  theme: Theme;
  importante: boolean;
  citation: string;
  cote: "avant" | "apres";
  explication: string;
  aVerifier: boolean;
}

export const EXTENSIONS_COMPARABLES = /\.(pdf|docx|txt|md)$/i;
export const TAILLE_COMPARABLE = 15 * 1024 * 1024;

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as { resultat?: T; error?: { message?: string } };
  if (!res.ok || corps.resultat === undefined) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps.resultat;
}
const poster = async <T,>(chemin: string, corps: unknown, signal?: AbortSignal): Promise<T> =>
  lire<T>(await apiFetch(`/helix/comparaison${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps), signal }));

export const lireFichier = async (f: File): Promise<DocumentLu> => (await envoyerEnFlux<{ resultat: DocumentLu }>("/helix/comparaison/lire", { nom: f.name }, f)).resultat;
export const lireDepuisFichiers = (document: string): Promise<DocumentLu> => poster("/lire", { document });
export const comparer = (avant: DocumentLu, apres: DocumentLu): Promise<Comparaison> =>
  poster("", { avant: { nom: avant.nom, texte: avant.texte }, apres: { nom: apres.nom, texte: apres.texte } });

/* -------------------------------- expliquer --------------------------------- */

/** Au-delà, le modèle y passerait la soirée : les changements de chiffres d'abord, puis les plus longs. */
export const EXPLIQUES_MAX = 60;
const LOT = { blocs: 5, caracteres: 8000 };

/** Un changement qui touche au moins un mot : une virgule déplacée ne s'explique pas. */
const parlant = (b: Bloc) => (b.morceaux ? b.morceaux.some((m) => m.genre !== "egal" && /[\p{L}\p{N}]/u.test(m.texte)) : b.genre !== "egal" && b.genre !== "deplace");
const poids = (b: Bloc) => (b.chiffres ? 1e6 : 0) + (b.morceaux ? b.morceaux.reduce((n, m) => n + (m.genre === "egal" ? 0 : m.texte.length), 0) : (b.avant ?? b.apres)!.texte.length);

export function aExpliquer(blocs: Bloc[]): { lots: Bloc[][]; laisses: number } {
  const utiles = blocs.filter(parlant);
  const retenus = new Set([...utiles].sort((a, b) => poids(b) - poids(a)).slice(0, EXPLIQUES_MAX));
  const lots: Bloc[][] = [];
  let taille = Infinity;
  for (const b of utiles.filter((x) => retenus.has(x))) {
    const n = (b.avant?.texte.length ?? 0) + (b.apres?.texte.length ?? 0);
    if (taille + n > LOT.caracteres || lots.at(-1)!.length >= LOT.blocs) {
      lots.push([]);
      taille = 0;
    }
    lots.at(-1)!.push(b);
    taille += n;
  }
  return { lots, laisses: utiles.length - retenus.size };
}

export const expliquer = (lot: Bloc[], modele: string, signal: AbortSignal): Promise<{ remarques: Remarque[]; ecartees: number; modele: string; local: boolean; pays: string | null }> =>
  poster("/expliquer", { modele, changements: lot.map((b) => ({ id: b.id, genre: b.genre, avant: b.avant?.texte ?? "", apres: b.apres?.texte ?? "" })) }, signal);

/* ----------------------------------- dire ----------------------------------- */

export const nomGenre = (g: Genre): string => ({ egal: t("Identique"), ajoute: t("Ajouté"), retire: t("Retiré"), modifie: t("Modifié"), deplace: t("Déplacé") })[g];
export const nomTheme = (x: Theme): string => ({ montant: t("Montant"), delai: t("Délai"), responsabilite: t("Responsabilité"), resiliation: t("Résiliation"), autre: t("À noter") })[x];

/** Où se trouve le changement, en rang de paragraphe : un PDF ou un Word n'a pas de numéro de ligne. */
export function ou(b: Bloc): string {
  if (b.avant && b.apres && b.genre === "deplace") return tf("du paragraphe {0} au paragraphe {1}", b.avant.n, b.apres.n);
  return tf("paragraphe {0}", (b.apres ?? b.avant)!.n);
}

export function avertissements(avant: DocumentLu, apres: DocumentLu, c: Comparaison): string[] {
  return [
    ...[avant, apres].flatMap((d) => [
      d.coupe && tf("« {0} » est trop long : seul le début a été comparé.", d.nom),
      d.pagesSansTexte > 0 && tf("« {0} » : {1} page(s) sans texte lisible, sans doute des images, ne sont pas comparées.", d.nom, d.pagesSansTexte),
    ]),
    c.simplifie && t("Ces documents sont très longs ou très différents : certains passages sont comparés en bloc, sans le détail mot à mot."),
  ].filter((x): x is string => Boolean(x));
}

/* --------------------------------- enregistrer --------------------------------- */

/** Le texte d'un document n'est pas du Markdown : ses astérisques ne doivent rien mettre en gras. */
const brut = (s: string) => s.replace(/\s+/g, " ").replace(/[*`~_[]/g, "$&\u2060");
/** Une marque de Markdown ne prend pas si une espace la touche : les espaces sortent. */
const marquer = (s: string, marque: string) => s.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, a: string, m: string, z: string) => (m ? `${a}${marque}${brut(m)}${marque}${z}` : a + z));

/** Le résultat en Markdown, mis en page ensuite par /helix/docx ou /helix/pdf. Les changements seulement : le reste est dans les documents. */
export function enMarkdown(avant: string, apres: string, c: Comparaison, remarques: Remarque[], avertis: string[]): string {
  const cote = (b: Bloc, quoi: "retire" | "ajoute") => b.morceaux!.filter((m) => m.genre === "egal" || m.genre === quoi).map((m) => (m.genre === "egal" ? brut(m.texte) : marquer(m.texte, quoi === "retire" ? "~~" : "**"))).join("");
  const lignes = [
    `# ${t("Comparaison de documents")}`, "",
    tf("{0} : {1}", t("Ancienne version"), brut(avant)), "",
    tf("{0} : {1}", t("Nouvelle version"), brut(apres)), "",
    tf("Modifiés : {0}. Ajoutés : {1}. Retirés : {2}. Déplacés : {3}.", c.bilan.modifies, c.bilan.ajoutes, c.bilan.retires, c.bilan.deplaces), "",
    ...avertis.flatMap((a) => [`> ${brut(a)}`, ""]),
  ];
  for (const b of c.blocs) {
    if (b.genre === "egal") continue;
    lignes.push(`## ${nomGenre(b.genre)}, ${ou(b)}${b.chiffres && b.morceaux ? ` (${t("chiffres modifiés")})` : ""}`, "");
    if (b.morceaux) lignes.push(tf("{0} : {1}", t("Avant"), cote(b, "retire")), "", tf("{0} : {1}", t("Après"), cote(b, "ajoute")), "");
    // Un caractère sans largeur devant : « 1. Objet » ou « - point » resterait sinon une liste, « # » un titre.
    else lignes.push(`\u2060${brut((b.apres ?? b.avant)!.texte)}`, "");
    for (const r of remarques.filter((x) => x.bloc === b.id)) lignes.push(`> ${tf("{0} : {1}", `**${nomTheme(r.theme)}**`, brut(r.explication))} ${tf("« {0} »", brut(r.citation))}${r.aVerifier ? ` (${t("chiffre à vérifier")})` : ""}`, "");
  }
  if (remarques.length) lignes.push(t("Les explications sont rédigées par un modèle : relisez les passages cités avant de décider."));
  return lignes.join("\n");
}
