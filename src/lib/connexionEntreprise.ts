import { apiFetch } from "@/lib/endpoint";
import { langue, t, tf } from "@/lib/i18n";

/** Se connecter avec le compte de l'entreprise (gateway/src/connexionEntreprise.ts, 24/12/2026). */
export type ModeEntreprise = "oidc" | "annuaire";

/** Ce que voit l'écran de connexion : les portes ouvertes, et leur nom. */
export interface PortesEntreprise {
  oidc: { nom: string } | null;
  annuaire: { nom: string } | null;
}

interface CommunVu {
  active: boolean;
  essaye: boolean;
  secretPose: boolean;
  nom: string;
  entree: "demande" | "auto";
  groupeRequis?: string;
  correspondances: { distant: string; groupe: string }[];
  autorite?: string;
}
export interface OidcVu extends CommunVu {
  genre: "microsoft" | "google" | "autre";
  emetteur: string;
  clientId: string;
  tenant?: string;
  domaines: string[];
  revendicationGroupes: string;
  adresse?: string;
}
export interface AnnuaireVu extends CommunVu {
  genre: "ad" | "ldap";
  hote: string;
  port: number;
  securite: "ldaps" | "starttls";
  compteDn: string;
  base: string;
  filtre: string;
}
export interface ReglagesEntreprise {
  oidc: OidcVu | null;
  annuaire: AnnuaireVu | null;
  /** Durée des séances, en heures. */
  duree: number;
  filtres: { ad: string; ldap: string };
  retours: string[];
  groupes: { id: string; nom: string }[];
  demandes: { id: string; mode: ModeEntreprise; nom: string; email: string; le: string }[];
  comptes: { id: string; nom: string; email: string; mode: ModeEntreprise; seule: boolean; verifieLe: string; ferme: "administrateur" | "annuaire" | null }[];
  chiffrement: boolean;
}
export interface MonLien {
  lien: { mode: ModeEntreprise; relieLe: string; seule: boolean; nom: string } | null;
  oidc: { nom: string } | null;
  annuaire: { nom: string } | null;
  duree: number;
}
export interface BilanEssai {
  identite: { nom: string; email: string; adresseVerifiee: boolean; groupes: string[] | null };
  exclu?: string;
}

export interface ReponseEntreprise {
  ok: boolean;
  corps: Record<string, unknown> & { error?: { message?: string; code?: string } };
}

/**
 * `neuf` : le navigateur n'est encore rattaché à rien, et l'interface vient de
 * l'instance elle-même. Il n'y a alors ni jeton ni adresse retenus.
 */
export async function appelerEntreprise(sous: string, corps?: Record<string, unknown>, neuf = false): Promise<ReponseEntreprise> {
  const chemin = `/helix/entreprise${sous ? `/${sous}` : ""}`;
  const options: RequestInit = corps ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) } : {};
  let r: Response;
  try {
    r = neuf
      ? await fetch(`${window.location.origin}${chemin}`, { ...options, headers: { ...(options.headers as Record<string, string> | undefined), "X-Helix-Langue": langue() } })
      : await apiFetch(chemin, options);
  } catch {
    throw new Error(t("L'instance n'a pas répondu."));
  }
  const lu = (await r.json().catch(() => ({}))) as ReponseEntreprise["corps"];
  // Une réponse sans message : le code, plutôt que rien.
  if (!r.ok && !lu.error?.message) lu.error = { ...lu.error, message: tf("Demande refusée ({0}).", r.status) };
  return { ok: r.ok, corps: lu };
}

export async function demanderEntreprise<T>(sous: string, corps?: Record<string, unknown>): Promise<T> {
  const r = await appelerEntreprise(sous, corps);
  if (!r.ok) throw new Error(r.corps.error?.message);
  return r.corps as T;
}

/** Les portes ouvertes. En cas de doute (instance plus ancienne, injoignable) : aucune. */
export async function portesEntreprise(neuf = false): Promise<PortesEntreprise | null> {
  const r = await appelerEntreprise("", undefined, neuf).catch(() => null);
  if (!r?.ok) return null;
  const p = r.corps as unknown as PortesEntreprise;
  return p.oidc || p.annuaire ? { oidc: p.oidc ?? null, annuaire: p.annuaire ?? null } : null;
}
