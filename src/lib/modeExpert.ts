import { apiFetch } from "@/lib/endpoint";
import { t } from "@/lib/i18n";

/** Mode expert de l'instance (28/12/2026, gateway/src/modeExpert.ts). */
export type Creativite = "modele" | "precise" | "creative";
export interface EtatExpert {
  /** Le mode vaut pour la personne connectée. */
  pourMoi: boolean;
  /** Le réglage entier : à l'administrateur seul. */
  reglage?: { actif: boolean; pourTous: boolean; consigne: string; creativite: Creativite };
  consigneMax?: number;
}

async function appeler(corps?: unknown): Promise<EtatExpert> {
  const r = await apiFetch("/helix/mode-expert", corps === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  const d = (await r.json().catch(() => ({}))) as EtatExpert & { error?: { message?: string } };
  if (!r.ok) throw new Error(d.error?.message ?? t("L'instance n'a pas répondu."));
  return d;
}
export const lireModeExpert = () => appeler();
export const eteindreModeExpert = () => appeler({ actif: false });
export const reglerModeExpert = (v: { pourTous: boolean; consigne: string; creativite: Creativite; motDePasse: string; code: string }) => appeler({ actif: true, ...v });
