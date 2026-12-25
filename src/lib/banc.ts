import { apiFetch } from "./endpoint";
import { t } from "@/lib/i18n";

/**
 * Banc d'essai des modèles, côté interface (25/12/2026). Tout est mesuré et
 * noté par l'instance (gateway/src/banc.ts) ; ici on lit, on range et on
 * compare. Un classement ne mélange jamais deux bancs différents : mêmes
 * questions, même langue, même réglage de réflexion (`cleQualite`).
 */

export type Statut = "attente" | "encours" | "terminee" | "arretee" | "interrompue";
export type ModeQuestion = "contient" | "exact" | "nombre" | "juge";
export type Note = [number, number];

export interface QuestionPerso {
  id: string;
  question: string;
  attendu: string;
  mode: ModeQuestion;
}
export interface OptionsBanc {
  modeles: string[];
  vitesse: boolean;
  helix: "rapide" | "complet" | null;
  gsm8k: number;
  mmlu: number;
  miennes: boolean;
  reflexion: boolean;
  langue: "fr" | "en";
  juge?: string;
}
export interface ModeleBanc {
  uid: string;
  nom: string;
  origine: "local" | "agence" | "cle";
  params?: string;
  octets?: number;
  statut: "attente" | "encours" | "termine" | "echec";
  message?: string;
  chargementMs?: number;
  vitesse?: { debit: number; premierMotMs: number; lecture?: number; longPremierMotMs?: number; exacte: boolean };
  notes: Record<string, Note>;
  aNoter?: number;
  jetons: { entree: number; sortie: number };
  dureeMs: number;
  cout?: { montant: number; devise: string };
}
export interface Banc {
  id: string;
  statut: Statut;
  options: OptionsBanc;
  versionQuestions: number;
  mmluLangue?: string;
  machine: { memoireGo: number; processeur: string; carte?: string; carteGo?: number };
  modeles: ModeleBanc[];
  fait: number;
  total: number;
  message?: string;
  createdAt: string;
  etape: { modele: string; groupe: string } | null;
}
export interface EtatBanc {
  bancs: Banc[];
  questions: QuestionPerso[];
  domaines: string[];
  parDomaine: { rapide: number; complet: number };
  taillesJeu: number[];
  mmluLangue: string;
  /** Un banc d'une autre personne occupe la machine ; `id` pour l'administrateur seulement. */
  ailleurs: { fait: number; total: number; id?: string } | null;
  bornes: { modeles: number; questions: number };
}
export interface ReponseBanc {
  juste: boolean | null;
  texte: string;
  raison?: string;
  ms: number;
}
export interface DetailBanc {
  banc: Banc;
  questions: { id: string; groupe: string; question: string; attendu: string; noteeParModele: boolean; reponses: Record<string, ReponseBanc> }[];
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}
const poster = async <T>(chemin: string, corps: unknown = {}): Promise<T> =>
  lire<T>(await apiFetch(chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }));

export const lireBancs = async () => lire<EtatBanc>(await apiFetch("/helix/banc"));
export const lireDetailBanc = async (id: string) => lire<DetailBanc>(await apiFetch(`/helix/banc/${encodeURIComponent(id)}`));
export const lancerBanc = (o: OptionsBanc) => poster<{ banc: Banc }>("/helix/banc", o);
export const agirBanc = (id: string, action: "arreter" | "reprendre" | "supprimer") => poster<unknown>(`/helix/banc/${encodeURIComponent(id)}/${action}`);
export const ajouterQuestion = (q: Omit<QuestionPerso, "id">) => poster<unknown>("/helix/banc/questions", { questions: [q] });
export const importerQuestions = (csv: string) => poster<{ questions: QuestionPerso[] }>("/helix/banc/questions", { csv });
export const supprimerQuestion = (id: string) => poster<unknown>(`/helix/banc/questions/${encodeURIComponent(id)}/supprimer`);

export function nomGroupe(g: string): string {
  switch (g) {
    case "raisonnement": return t("Raisonnement");
    case "consignes": return t("Suivi des consignes");
    case "extraction": return t("Extraction de données");
    case "code": return t("Code");
    case "outils": return t("Usage des outils");
    case "documents": return t("Lecture de documents");
    case "langue": return t("Langue");
    case "prudence": return t("Résistance aux pièges");
    case "gsm8k": return "GSM8K";
    case "mmlu": return "MMLU";
    case "miennes": return t("Vos questions");
    case "vitesse": return t("Vitesse");
    case "chargement": return t("Chargement du modèle");
    case "notation": return t("Notation de vos questions");
    default: return g;
  }
}

export const taux = (n?: Note): number | null => (n && n[1] > 0 ? n[0] / n[1] : null);

/** Moyenne des domaines Helix ; rien tant qu'il en manque un : deux moyennes partielles ne se comparent pas. */
export function noteGlobale(m: Pick<ModeleBanc, "notes">, domaines: string[], attendu: number): number | null {
  const v = domaines.map((d) => m.notes[d]);
  if (v.length === 0 || v.some((n) => !n || n[1] < attendu)) return null;
  return v.reduce((s, n) => s + n![0] / n![1], 0) / v.length;
}

/**
 * L'intervalle de Wilson à 95 % : sur 24 questions, deux de plus ou de moins ne
 * départagent personne, et l'écran doit le montrer.
 */
export function fourchette(justes: number, posees: number): [number, number] {
  if (posees === 0) return [0, 1];
  const z = 1.96;
  const p = justes / posees;
  const d = 1 + (z * z) / posees;
  const c = p + (z * z) / (2 * posees);
  const e = z * Math.sqrt((p * (1 - p)) / posees + (z * z) / (4 * posees * posees));
  return [Math.max(0, (c - e) / d), Math.min(1, (c + e) / d)];
}

/** Ce qui doit être pareil pour comparer deux résultats. */
export const cleQualite = (b: Pick<Banc, "options" | "versionQuestions">): string =>
  [b.options.helix ?? "-", b.options.langue, b.options.reflexion ? "r" : "-", b.versionQuestions].join("|");

export interface LigneClassement {
  uid: string;
  nom: string;
  origine: ModeleBanc["origine"];
  global: number | null;
  /** Justes et posées, tous domaines Helix confondus. */
  compte: Note;
  notes: Record<string, Note>;
  vitesse?: ModeleBanc["vitesse"];
  date: string;
}

/**
 * Le dernier résultat de chaque modèle, parmi les bancs de même réglage. La
 * vitesse vient du dernier banc qui l'a mesurée, quel que soit le réglage : la
 * réflexion ne la change pas. Les bancs arrivent du plus récent au plus ancien.
 */
export function classer(bancs: Banc[], cle: string, domaines: string[], parDomaine: EtatBanc["parDomaine"]): LigneClassement[] {
  const lignes = new Map<string, LigneClassement>();
  for (const b of bancs.filter((x) => cleQualite(x) === cle)) {
    for (const m of b.modeles) {
      if (m.statut !== "termine" || lignes.has(m.uid)) continue;
      const posees = domaines.map((d) => m.notes[d] ?? ([0, 0] as Note));
      lignes.set(m.uid, {
        uid: m.uid,
        nom: m.nom,
        origine: m.origine,
        global: b.options.helix ? noteGlobale(m, domaines, parDomaine[b.options.helix]) : null,
        compte: [posees.reduce((s, n) => s + n[0], 0), posees.reduce((s, n) => s + n[1], 0)],
        notes: m.notes,
        vitesse: m.vitesse ?? bancs.flatMap((x) => x.modeles).find((x) => x.uid === m.uid && x.vitesse)?.vitesse,
        date: b.createdAt,
      });
    }
  }
  const rang = (l: LigneClassement) => l.global ?? taux(l.notes.mmlu) ?? taux(l.notes.gsm8k) ?? taux(l.notes.miennes) ?? -1;
  return [...lignes.values()].sort((a, b) => rang(b) - rang(a) || (b.vitesse?.debit ?? 0) - (a.vitesse?.debit ?? 0));
}

/** Une cellule ouverte dans un tableur ne doit pas devenir une formule. */
export const cellule = (v: unknown): string => {
  const s = v === null || v === undefined ? "" : String(v);
  const sur = /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? `'${s}` : s;
  return /[",;\n\r]/.test(sur) ? `"${sur.replace(/"/g, '""')}"` : sur;
};

/** Une ligne par question et par modèle. */
export function enCsv(d: DetailBanc): string {
  const lignes: unknown[][] = [["modele", "groupe", "question", "attendu", "juste", "raison", "duree_ms", "reponse"]];
  for (const m of d.banc.modeles) {
    for (const q of d.questions) {
      const r = q.reponses[m.uid];
      if (r) lignes.push([m.nom, q.groupe, q.question, q.attendu, r.juste === null ? "" : r.juste ? 1 : 0, r.raison ?? "", r.ms, r.texte]);
    }
  }
  return `\ufeff${lignes.map((l) => l.map(cellule).join(",")).join("\r\n")}\r\n`;
}

export function enregistrerFichier(nom: string, contenu: string, type: string): void {
  const adresse = URL.createObjectURL(new Blob([contenu], { type }));
  const lien = document.createElement("a");
  lien.href = adresse;
  lien.download = nom;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
}
