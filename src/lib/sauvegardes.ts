import { apiFetch } from "@/lib/endpoint";
import { t, tf } from "@/lib/i18n";

/** Sauvegardes de l'instance (gateway/src/sauvegarde.ts, 24/12/2026). L'administrateur seul. */
export interface EtatSauvegarde {
  configuree: boolean;
  active?: boolean;
  dossier?: string;
  heure?: string;
  garder?: number;
  reussie?: { le: string; nom: string; octets: number; fichiers: number; nonLus: string[] } | null;
  echec?: { le: string; message: string } | null;
  avancement: { quoi: "sauvegarde" | "verification" | "restauration"; fait: number; total: number } | null;
  enCours: boolean;
  restauration: { ok: boolean; sauvegardeDu: string; avant: string; detail?: string } | null;
}

export interface SauvegardeTrouvee {
  nom: string;
  le: string;
  octets: number;
}

async function rendre<T>(r: Response): Promise<T> {
  const corps = (await r.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!r.ok) throw new Error(corps.error?.message ?? tf("Demande refusée ({0}).", r.status));
  return corps as T;
}

async function poster<T>(chemin: string, corps: Record<string, unknown> = {}): Promise<T> {
  let r: Response;
  try {
    r = await apiFetch(`/helix/sauvegarde/${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  } catch {
    throw new Error(t("L'instance n'a pas répondu."));
  }
  return rendre<T>(r);
}

export const lireSauvegarde = async () => rendre<EtatSauvegarde>(await apiFetch("/helix/sauvegarde"));
export const reglerSauvegarde = (d: Record<string, unknown>) => poster<EtatSauvegarde>("regler", d);
export const lancerSauvegarde = () => poster<{ ok: true }>("lancer");
export const oublierRestauration = () => poster<{ ok: true }>("vue");
export const listerSauvegardes = async (dossier: string) => (await poster<{ sauvegardes: SauvegardeTrouvee[] }>("lister", { dossier })).sauvegardes;
export const restaurerSauvegarde = (d: Record<string, unknown>) => poster<{ ok: true; relance: boolean }>("restaurer", d);

/** Une phrase au hasard : cinq groupes de cinq signes sans 0/O ni 1/I/L, environ 123 bits. */
export function phraseAuHasard(): string {
  const signes = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let phrase = "";
  while (phrase.replace(/-/g, "").length < 25) {
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    // 248 = 8 × 31 : au-delà, le reste favoriserait les premiers signes.
    if (n === undefined || n >= 248) continue;
    if (phrase && phrase.replace(/-/g, "").length % 5 === 0 && !phrase.endsWith("-")) phrase += "-";
    phrase += signes[n % 31];
  }
  return phrase;
}
