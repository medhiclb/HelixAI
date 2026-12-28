import { apiFetch } from "@/lib/endpoint";

/**
 * Recherche unique (28/12/2026) : ⌘K ou Ctrl+K, ou la loupe de la barre
 * latérale. Les Chats, projets, tâches, réglages et l'aide se cherchent sur le
 * poste ; le texte des fichiers et des réunions, sur l'instance
 * (gateway/src/rechercheGlobale.ts), qui n'en rend que ce que la personne voit.
 */

export interface TrouveInstance {
  id: string;
  titre: string;
  ou?: string;
  date?: string;
  extrait?: string;
}
export interface ResultatInstance {
  fichiers: TrouveInstance[];
  reunions: TrouveInstance[];
  factures?: TrouveInstance[];
  partiel: boolean;
}

export async function chercherSurInstance(q: string, signal: AbortSignal): Promise<ResultatInstance | null> {
  try {
    const res = await apiFetch("/helix/recherche", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q }), signal });
    return res.ok ? ((await res.json()) as ResultatInstance) : null;
  } catch {
    return null;
  }
}

const OUVRIR = "helix:recherche-globale";
export const ouvrirRecherche = (): void => void window.dispatchEvent(new Event(OUVRIR));
export function surOuverture(f: () => void): () => void {
  window.addEventListener(OUVRIR, f);
  return () => window.removeEventListener(OUVRIR, f);
}

const mac = typeof navigator !== "undefined" && /mac/i.test(navigator.platform);
export const RACCOURCI = mac ? "⌘K" : "Ctrl+K";
/** ⌘K sur Mac, Ctrl+K ailleurs : sur Mac, Ctrl+K efface la fin de la ligne dans un champ. */
export const estLeRaccourci = (e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">, surMac = mac): boolean =>
  e.key.toLowerCase() === "k" && !e.altKey && !e.shiftKey && (surMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);
