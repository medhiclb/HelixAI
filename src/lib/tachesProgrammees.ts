import { apiFetch } from "./endpoint";
import { t, tf } from "@/lib/i18n";

/** Les tâches programmées de la personne (gateway/src/tachesProgrammees.ts). */

export type Rythme = { type: "jour" } | { type: "jours-ouvres" } | { type: "semaine"; jour: number } | { type: "mois"; jour: number }
  /** Un travail long, mené par passages jusqu'à ce qu'il soit fini (23/12/2026). */
  | { type: "jusqu-au-bout" };

/** Ce que la tâche garde d'une exécution à l'autre : le récit de l'agent, et ce que l'instance a relevé elle-même. */
export interface Carnet {
  avancement: string;
  le: string;
  faits: { le: string; texte: string; ok: boolean }[];
}

export interface Execution {
  quand: string;
  ok: boolean;
  resultat: string;
  dureeMs: number;
  /** L'agent qui l'a faite, s'il y en avait un. */
  agent?: string;
  /** Le rapport PDF écrit par cette exécution (chemin sur la machine de l'instance). */
  pdf?: string;
  /** Pourquoi le PDF demandé n'a pas été écrit. */
  pdfErreur?: string;
  /** L'envoi du PDF par mail. */
  mail?: { ok: boolean; message: string };
}

/** Rapport PDF à chaque exécution (08/12/2026) : dossier de destination, et destinataires par Outlook. */
export interface OptionRapport {
  dossier: string;
  envoyerA?: string[];
}

export interface TacheProgrammee {
  id: string;
  titre: string;
  consigne: string;
  rythme: Rythme;
  heure: string;
  outils: boolean;
  /** L'agent personnalisé chargé de la tâche ; sans lui, l'agent du Chat. */
  agentId?: string;
  /** Absent des tâches d'avant le 08/12/2026, et de celles sans rapport. */
  rapport?: OptionRapport;
  active: boolean;
  creeLe: string;
  prochaine: string;
  enCours?: boolean;
  /** Se souvient d'une fois sur l'autre. Absent des tâches d'avant le 23/12/2026. */
  memoire?: boolean;
  carnet?: Carnet;
  /** Un travail long arrêté : fini, ou en attente de la personne. */
  etat?: "terminee" | "attente";
  raison?: string;
  passages?: number;
  executions: Execution[];
}

async function appel<T>(chemin: string, init?: RequestInit): Promise<{ ok: true; valeur: T } | { ok: false; message: string }> {
  try {
    const res = await apiFetch(chemin, init);
    const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
    if (!res.ok) return { ok: false, message: json.error?.message ?? tf("La demande a échoué ({0}).", res.status) };
    return { ok: true, valeur: json };
  } catch {
    return { ok: false, message: t("L'instance n'a pas répondu. Vérifiez qu'elle est démarrée, puis recommencez.") };
  }
}
const json = (corps: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

/** Ce qu'on envoie : `agentId: null` rend la tâche à l'agent du Chat ; `rapport: null` retire le rapport PDF. */
type Envoi = Partial<Omit<TacheProgrammee, "agentId" | "rapport" | "carnet">> & { carnet?: null; agentId?: string | null; rapport?: { dossier: string; envoyerA?: string[] | string } | null };

/** Les agents que la personne peut charger d'une tâche, tels que l'instance les voit. */
export interface AgentPossible {
  id: string;
  nom: string;
}
export const listerAgentsPossibles = () => appel<{ agents: AgentPossible[] }>("/helix/taches-programmees/agents");

export const listerTaches = () => appel<{ taches: TacheProgrammee[] }>("/helix/taches-programmees");
export const creerTache = (x: Envoi) => appel<{ tache: TacheProgrammee }>("/helix/taches-programmees", json(x));
export const modifierTache = (id: string, x: Envoi) => appel<{ tache: TacheProgrammee }>(`/helix/taches-programmees/${encodeURIComponent(id)}`, json(x));
export const supprimerTache = (id: string) => appel<{ supprimee: null }>(`/helix/taches-programmees/${encodeURIComponent(id)}`, { method: "DELETE" });
export const lancerTache = (id: string) => appel<{ execution: Execution }>(`/helix/taches-programmees/${encodeURIComponent(id)}/lancer`, json({}));

/** Ce que l'instance permet pour les rapports : le PDF (application ouverte), l'envoi (Outlook branché pour envoyer). */
export interface PossibilitesRapport {
  pdf: boolean;
  mail: boolean;
  /** Les emplacements ouverts à l'agent, où choisir le dossier ; le premier est le dossier de travail. */
  dossiers: string[];
  principal: string;
  administrateur: boolean;
}
export const possibilitesRapport = () => appel<PossibilitesRapport>("/helix/taches-programmees/rapports");

/** Le nom du fichier, tel qu'écrit sur la machine de l'instance. */
export const nomDuFichier = (chemin: string) => chemin.split(/[\\/]/).pop() ?? chemin;

/** Le PDF d'une exécution, relu par l'instance et enregistré sur ce poste. */
export async function telechargerPdf(id: string, quand: string, chemin: string): Promise<string | null> {
  try {
    const res = await apiFetch(`/helix/taches-programmees/${encodeURIComponent(id)}/pdf?quand=${encodeURIComponent(quand)}`);
    if (!res.ok || !res.headers.get("Content-Type")?.startsWith("application/pdf")) {
      const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      return j.error?.message ?? t("Ce rapport PDF est introuvable : il a peut-être été déplacé ou effacé.");
    }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = nomDuFichier(chemin);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return null;
  } catch {
    return t("L'instance n'a pas répondu. Vérifiez qu'elle est démarrée, puis recommencez.");
  }
}

const JOURS = () => [t("dimanche"), t("lundi"), t("mardi"), t("mercredi"), t("jeudi"), t("vendredi"), t("samedi")];
export const joursSemaine = JOURS;

export function decrireRythme(r: Rythme, heure: string): string {
  const a = heure.replace(":", " h ").replace(/ h 00$/, " h");
  switch (r.type) {
    case "jour":
      return tf("Chaque jour à {0}", a);
    case "jours-ouvres":
      return tf("Du lundi au vendredi à {0}", a);
    case "semaine":
      return tf("Chaque {0} à {1}", JOURS()[r.jour] ?? "", a);
    case "jusqu-au-bout":
      return t("Travail long, par passages");
    case "mois":
      return r.jour === -1 ? tf("Le dernier jour de chaque mois à {0}", a) : tf("Le {0} de chaque mois à {1}", String(r.jour), a);
  }
}
