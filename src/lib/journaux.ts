import { apiFetch } from "@/lib/endpoint";
import { tf } from "@/lib/i18n";

/** Client des journaux et du diagnostic de Code (gateway/src/journal.ts, opencode.ts). */

export type NiveauJournal = "info" | "avertissement" | "erreur";

export interface LigneJournal {
  n: number;
  quand: string;
  niveau: NiveauJournal;
  texte: string;
}

export interface DiagnosticCode {
  chemin: string | null;
  version: string | null;
  origine: "helix" | "profil" | "machine" | null;
  enMarche: boolean;
  donneesSeparees: boolean;
  erreur: string | null;
  installation: { enCours: boolean; pourcent: number | null; erreur: string | null };
  verification: { enCours: boolean; resultat: "demarre" | "reinstalle" | "echec" | null };
}

/** Le refus de l'instance, dans ses mots quand elle en a donné. */
async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? tf("Demande refusée ({0}).", res.status));
  return corps;
}

export async function lireJournal(depuis: number): Promise<LigneJournal[]> {
  return (await lire<{ lignes: LigneJournal[] }>(await apiFetch(`/helix/journal?depuis=${depuis}`))).lignes;
}

export async function lireDiagnosticCode(): Promise<DiagnosticCode> {
  return lire<DiagnosticCode>(await apiFetch("/helix/code/diagnostic"));
}

export async function verifierMoteurCode(): Promise<void> {
  await lire(await apiFetch("/helix/code/verifier", { method: "POST" }));
}
