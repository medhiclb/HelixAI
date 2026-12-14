import { apiFetch } from "./endpoint";
import type { GatewayModel } from "./gateway";
import { t } from "@/lib/i18n";

/**
 * Arène de modèles du Chat (14/12/2026) : une même question posée à deux
 * modèles, les deux réponses côte à côte, et un vote. L'instance ne garde que
 * le vote (gateway/src/arene.ts) : les deux modèles, le résultat, la date.
 * Les réponses, elles, restent dans le Chat comme toute réponse.
 */

export type Cote = "a" | "b";
export type ResultatVote = "a" | "b" | "egalite";

export interface VoteArene {
  id: string;
  modeleA: string;
  modeleB: string;
  resultat: ResultatVote;
  aveugle: boolean;
  date: string;
}

export interface LigneClassement {
  modele: string;
  parties: number;
  victoires: number;
  defaites: number;
  egalites: number;
  score: number;
}

export interface EtatArene {
  votes: VoteArene[];
  total: number;
  classement: LigneClassement[];
  /** Présent pour un administrateur seulement : l'agrégat de l'instance, en nombres. */
  instance?: { classement: LigneClassement[]; votes: number; personnes: number };
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}

export async function lireArene(): Promise<EtatArene> {
  return lire<EtatArene>(await apiFetch("/helix/arene"));
}

/** Envoie un vote : aucun contenu, seulement les modèles et le résultat. `id` évite qu'un double envoi compte deux fois. */
export async function enregistrerVote(v: { id: string; modeleA: string; modeleB: string; resultat: ResultatVote; aveugle: boolean }): Promise<void> {
  await lire(
    await apiFetch("/helix/arene/votes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: v.id, modeleA: v.modeleA, modeleB: v.modeleB, resultat: v.resultat, aveugle: v.aveugle }),
    }),
  );
}

export async function effacerMesVotes(): Promise<number> {
  return (await lire<{ effaces: number }>(await apiFetch("/helix/arene/effacer", { method: "POST" }))).effaces;
}

/**
 * Un modèle de la machine ou des machines de l'instance (LM Studio,
 * llama.cpp, cluster, moteur désigné), par opposition à un service distant.
 * Inconnu (le modèle a disparu de la liste) : compté comme local, c'est le
 * cas prudent.
 */
export const estLocal = (m: Pick<GatewayModel, "origine"> | undefined): boolean => !m || !m.origine || m.origine === "local";

/**
 * Les deux réponses s'écrivent-elles en même temps ?
 *
 * Deux modèles locaux, non : la passerelle charge chaque modèle à la demande,
 * et décharge ceux qui sont au repos quand le nouveau ne tient pas à côté
 * (gateway/src/backends.ts, `faireLaPlace`) ; mais elle ne décharge jamais un
 * modèle en train de répondre. Lancés ensemble, le second se chargerait à côté
 * du premier, et sur un Mac de 16 Go deux modèles de 8 milliards de
 * paramètres font basculer la machine sur le disque (constaté le 26/09/2026
 * avec Qwen3 8B et Qwen3-VL 8B). L'une après l'autre, le premier a fini
 * quand le second arrive, et peut lui laisser sa place.
 *
 * Au moins un modèle distant : en parallèle, la machine ne porte qu'un modèle.
 */
export const enParallele = (a: Pick<GatewayModel, "origine"> | undefined, b: Pick<GatewayModel, "origine"> | undefined): boolean =>
  !(estLocal(a) && estLocal(b));

/**
 * Déroule les deux réponses : ensemble, ou l'une après l'autre. `lancer` ne
 * doit jamais lever d'erreur (chaque côté garde la sienne). Arrêtée pendant la
 * première, la seconde ne part pas : `annulee` le dit pour elle.
 */
export async function deroulerArene(
  parallele: boolean,
  lancer: (cote: Cote) => Promise<void>,
  signal: AbortSignal,
  annulee: (cote: Cote) => void,
): Promise<void> {
  if (parallele) {
    await Promise.all([lancer("a"), lancer("b")]);
    return;
  }
  await lancer("a");
  if (signal.aborted) {
    annulee("b");
    return;
  }
  await lancer("b");
}

/** Le nom lisible d'un modèle : celui de la liste s'il y est, sinon l'identifiant sans le moteur (`lmstudio/qwen/qwen3-8b` → `qwen/qwen3-8b`). */
export function nomDuModele(uid: string, modeles: Pick<GatewayModel, "uid" | "id">[] = []): string {
  return modeles.find((m) => m.uid === uid)?.id ?? (uid.includes("/") ? uid.slice(uid.indexOf("/") + 1) : uid);
}
