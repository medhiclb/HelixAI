import { apiFetch } from "@/lib/endpoint";
import { locale, t } from "@/lib/i18n";
import { envoyerEnFlux } from "@/lib/televersement";

/**
 * Traduire un document (24/12/2026), côté écran. Le travail se fait sur
 * l'instance (gateway/src/traductions.ts) : l'écran dépose, suit, récupère.
 */

export interface Traduction {
  id: string;
  nom: string;
  genre: "docx" | "pptx";
  langue: string;
  statut: "encours" | "terminee" | "arretee" | "echec" | "interrompue";
  /** De 0 à 100 ; `null` quand rien n'avance. */
  part: number | null;
  modele: string | null;
  local: boolean | null;
  pays: string | null;
  paragraphes: number;
  bilan: { nonTraduits: number; simplifies: number; inchanges: number; glossaire: number; table: boolean } | null;
  message: string | null;
  createdAt: string;
  expireLe: string | null;
}

export interface ListeTraductions {
  traductions: Traduction[];
  langues: string[];
  bornes: { octets: number; jours: number };
}

export interface OptionsTraduction {
  langue: string;
  glossaire: string;
  /** Absent : un modèle de cette machine, et aucun autre. */
  modele?: string;
}

/** Ce qui se traduit : les formats dont on sait garder la mise en page. */
export const EXTENSIONS_TRADUCTIBLES = /\.(docx|pptx)$/i;

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}

const poster = (chemin: string, corps: unknown) =>
  apiFetch(chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

export async function listerTraductions(): Promise<ListeTraductions> {
  return lire(await apiFetch("/helix/traductions"));
}

export async function traduireFichier(fichier: File, options: OptionsTraduction): Promise<Traduction> {
  return (await envoyerEnFlux<{ traduction: Traduction }>("/helix/traductions", { nom: fichier.name, ...options }, fichier)).traduction;
}

export async function traduireDepuisFichiers(document: string, options: OptionsTraduction): Promise<Traduction> {
  return (await lire<{ traduction: Traduction }>(await poster("/helix/traductions/depuis-fichiers", { document, ...options }))).traduction;
}

export async function agirSurTraduction(id: string, action: "arreter" | "reprendre" | "supprimer"): Promise<void> {
  await lire(await poster(`/helix/traductions/${encodeURIComponent(id)}/${action}`, {}));
}

/** Le document traduit, sous un nom qui ne remplace pas l'original : « Rapport (en).docx ». */
export async function documentTraduit(x: Traduction): Promise<File> {
  const res = await apiFetch(`/helix/traductions/${encodeURIComponent(x.id)}/resultat`);
  if (!res.ok) await lire(res);
  return new File([await res.blob()], x.nom.replace(EXTENSIONS_TRADUCTIBLES, ` (${x.langue}).$1`), { type: res.headers.get("Content-Type") ?? "" });
}

/** « Anglais », « English », « 英语 » : le nom d'une langue dans celle de l'écran. */
export function nomDeLangue(code: string): string {
  try {
    const nom = new Intl.DisplayNames([locale()], { type: "language" }).of(code) ?? code;
    return nom.charAt(0).toLocaleUpperCase(locale()) + nom.slice(1);
  } catch {
    return code;
  }
}
