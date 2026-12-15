import { apiFetch } from "./endpoint";
import { t } from "@/lib/i18n";
import type { CompteRendu, Gabarit } from "./reunions";

/**
 * Rendez-vous métier (gateway/src/rendezVous.ts, 15/12/2026) : une fiche de
 * préparation avant, un compte rendu, des tâches et un courriel de suite
 * après. Tout ce que le modèle rédige est un brouillon à relire.
 */

export type TypeLien = "document" | "chat" | "reunion" | "projet" | "rendezVous";

export interface LienVu {
  type: TypeLien;
  id: string;
  /** Absent quand l'élément ne vous est plus accessible : son nom ne s'affiche pas. */
  nom?: string;
  accessible: boolean;
}

export interface Fiche {
  historique: string;
  points: string[];
  pieces: string[];
  questions: string[];
  sources: { type: TypeLien | "notes"; id: string; nom: string }[];
  ecartes: number;
  modele: string;
  origine: "local" | "agence";
  pays?: string;
  redigeLe: string;
  automatique?: boolean;
}

export interface TacheProposee {
  tache: string;
  qui?: string;
  echeance?: string;
  creee?: string;
}

export interface Suivi {
  taches: TacheProposee[];
  courriel: { objet: string; corps: string } | null;
  modele: string;
  origine: "local" | "agence";
  pays?: string;
  redigeLe: string;
  envoyeLe?: string;
}

export interface RendezVous {
  id: string;
  titre: string;
  debut: string;
  fin?: string;
  lieu?: string;
  participants: string[];
  evenement?: string;
  gabarit: Gabarit;
  liens: LienVu[];
  notesAvant: string;
  etatFiche?: "preparation" | "erreur";
  messageFiche?: string;
  fiche?: Fiche;
  reunionId?: string;
  reunion: { id: string; titre: string; statut: string; aCompteRendu: boolean } | null;
  notesApres: string;
  etatApres?: "redaction" | "erreur";
  messageApres?: string;
  compteRendu?: CompteRendu & { repris?: boolean };
  suivi?: Suivi;
  /** La boîte de l'instance peut envoyer : le bouton d'envoi s'affiche (après relecture). */
  envoiPossible: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReglagesRendezVous {
  preparationVeille: boolean;
  heureVeille: number;
}

export interface EvenementAgenda {
  evenement: string;
  titre: string;
  debut: string;
  fin: string;
  lieu: string;
  participants: string[];
}

export interface SourcesPossibles {
  documents: { id: string; nom: string }[];
  chats: { id: string; nom: string }[];
  reunions: { id: string; nom: string; aCompteRendu: boolean }[];
  projets: { id: string; nom: string }[];
  rendezVous: { id: string; nom: string; debut: string }[];
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}
const poster = (chemin: string, corps: unknown = {}) =>
  apiFetch(chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
const chemin = (id: string, action = "") => `/helix/rendez-vous/${encodeURIComponent(id)}${action ? `/${action}` : ""}`;
const un = async (r: Promise<Response>) => (await lire<{ rendezVous: RendezVous }>(await r)).rendezVous;

export const chargerRendezVous = async (): Promise<{ rendezVous: RendezVous[]; reglages: ReglagesRendezVous; agenda: boolean }> =>
  lire(await apiFetch("/helix/rendez-vous"));
export const lireRendezVous = (id: string) => un(apiFetch(chemin(id)));
export const creerRendezVous = (d: { titre: string; debut: string; fin?: string; lieu?: string; participants?: string[]; evenement?: string; gabarit?: Gabarit }) =>
  un(poster("/helix/rendez-vous", d));
export const modifierRendezVous = (id: string, d: Record<string, unknown>) => un(poster(chemin(id), d));
export const preparerFiche = (id: string) => un(poster(chemin(id, "preparer")));
export const redigerSuite = (id: string) => un(poster(chemin(id, "rediger")));
/** À n'appeler qu'au clic de la personne qui a choisi les tâches : la passerelle exige `confirme`. */
export const noterTachesCreees = (id: string, creees: { indice: number; id: string }[]) => un(poster(chemin(id, "taches"), { confirme: true, creees }));
/** À n'appeler qu'au second clic, après avoir montré destinataires, objet et texte. */
export const envoyerCourrielSuite = (id: string, d: { a: string; objet: string; corps: string }) => un(poster(chemin(id, "courriel"), { ...d, confirme: true }));
export const supprimerRendezVous = async (id: string): Promise<void> => {
  await lire(await poster(chemin(id, "supprimer")));
};
export const sourcesPossibles = async (): Promise<SourcesPossibles> => lire(await apiFetch("/helix/rendez-vous/sources"));
export const agendaAVenir = async (): Promise<EvenementAgenda[]> =>
  (await lire<{ evenements: EvenementAgenda[] }>(await apiFetch("/helix/rendez-vous/agenda?jours=14"))).evenements;
export const modifierReglagesRendezVous = async (d: Partial<ReglagesRendezVous>): Promise<ReglagesRendezVous> =>
  (await lire<{ reglages: ReglagesRendezVous }>(await poster("/helix/rendez-vous/reglages", d))).reglages;

export function nomTypeLien(type: TypeLien | "notes"): string {
  return type === "document"
    ? t("Document")
    : type === "chat"
      ? t("Chat")
      : type === "reunion"
        ? t("Réunion enregistrée")
        : type === "projet"
          ? t("Projet")
          : type === "rendezVous"
            ? t("Rendez-vous précédent")
            : t("Vos notes");
}
