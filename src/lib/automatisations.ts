import { apiFetch } from "./endpoint";
import { t, tf } from "@/lib/i18n";

/**
 * Automatisations (gateway/src/automatisations.ts, 24/12/2026) : quand un mail
 * ou un document arrive, si c'est bien ce qu'on attend, relever, ranger,
 * remplir un tableau, prévenir. Tout se passe dans l'instance, fenêtre fermée
 * ou non ; l'écran règle et montre.
 */
export type Declencheur = { type: "mail"; de: string; objet: string; piece: boolean } | { type: "fichier"; dossier: string | null } | { type: "dossier"; chemin: string; dejaLa: boolean };

export interface Reglage {
  nom: string;
  active: boolean;
  quand: Declencheur;
  si: string;
  champs: string[];
  ranger: { dossier: string | null; nom: string } | null;
  /** Dossier de l'ordinateur (28/12/2026) : ranger dans ce sous-dossier, sous ce nom. */
  classer?: { sous: string; nom: string } | null;
  tableau: boolean;
  prevenir: boolean;
}

export interface LigneRelevee {
  id: string;
  quand: string;
  source: string;
  valeurs: Record<string, string>;
  aVerifier: string[];
}

export interface PassageFait {
  id: string;
  quand: string;
  source: string;
  etat: "fait" | "ecarte" | "echec";
  etapes: { ok: boolean; texte: string }[];
  /** Le fichier renommé et rangé sur le disque, et ce qu'il est devenu. */
  deplacement?: { de: string; sous: string; nom: string; etat: "prevu" | "fait" | "annule" | "echec" };
}

export interface Automatisation extends Reglage {
  id: string;
  lignes: LigneRelevee[];
  passages: PassageFait[];
  enAttente: number;
  /** Le dossier surveillé ne répond pas : disque débranché, accès refusé, instance devenue partagée. */
  pause?: { depuis: string; message: string } | null;
}

export interface EtatAutomatisations {
  automatisations: Automatisation[];
  boite: { branchee: boolean; releveMinutes: number; adresse: string | null };
  dossiers: { id: string; nom: string }[];
  bornes: { champs: number };
  /** Peut-on surveiller un dossier de cet ordinateur ? Seulement qui tient l'instance, sur son poste. */
  poste?: boolean;
}

export interface Essai {
  source: string;
  correspond: boolean;
  valeurs: Record<string, string>;
  aVerifier: string[];
  nom: string | null;
  notes: string[];
}

export interface Nouvelle {
  id: string;
  automatisation: string;
  nom: string;
  source: string;
  ok: boolean;
  quand: string;
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}
const poster = async <T,>(chemin: string, corps: unknown): Promise<T> =>
  (await lire<{ resultat: T }>(await apiFetch(`/helix/automatisations${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }))).resultat;

export const chargerAutomatisations = async (): Promise<EtatAutomatisations> => lire(await apiFetch("/helix/automatisations"));
export const nouvellesAutomatisations = async (): Promise<Nouvelle[]> => (await lire<{ nouvelles: Nouvelle[] }>(await apiFetch("/helix/automatisations/nouvelles"))).nouvelles;
export const enregistrerAutomatisation = (id: string | null, r: Reglage): Promise<Automatisation> => poster(id ? `/${id}` : "", r);
export const activerAutomatisation = (id: string, active: boolean): Promise<Automatisation> => poster(`/${id}`, { active });
export const supprimerAutomatisation = (id: string): Promise<null> => poster(`/${id}/supprimer`, {});
export const essayerAutomatisation = (r: Reglage): Promise<Essai> => poster("/essayer", r);
export const corrigerLigne = (id: string, ligne: string, champ?: string, valeur?: string): Promise<Automatisation> => poster(`/${id}/ligne`, { ligne, champ, valeur });
export const annulerRangement = (id: string, passage: string): Promise<Automatisation> => poster(`/${id}/annuler`, { passage });

/** Le dernier morceau d'un chemin, sous macOS, Linux et Windows. */
export const nomDuDossier = (chemin: string): string => chemin.split(/[\\/]/).filter(Boolean).at(-1) ?? chemin;

/** L'automatisation en une phrase, pour la reconnaître dans la liste. */
export function enPhrase(r: Reglage, dossiers: { id: string; nom: string }[]): string {
  const nomDe = (id: string | null) => (id ? (dossiers.find((d) => d.id === id)?.nom ?? t("dossier introuvable")) : t("Fichiers"));
  const debut = r.quand.type === "mail" ? t("Un e-mail arrive") : r.quand.type === "dossier" ? tf("Un document arrive dans {0}, sur cet ordinateur", nomDuDossier(r.quand.chemin)) : tf("Un document arrive dans {0}", nomDe(r.quand.dossier));
  const faire = [
    r.ranger && tf("ranger dans {0}", nomDe(r.ranger.dossier)),
    r.quand.type === "dossier" && r.classer && tf("ranger dans {0}", r.classer.sous),
    r.tableau && t("remplir le tableau"),
    r.prevenir && t("me prévenir"),
  ].filter(Boolean);
  return [debut, r.si && tf("si c'est {0}", r.si), faire.join(", ")].filter(Boolean).join(" → ");
}
