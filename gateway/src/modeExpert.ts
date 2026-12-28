import { journaliser } from "./audit.ts";
import { db, enFileDeCollection } from "./db.ts";
import { t } from "./langue.ts";
import { estAdministrateur } from "./roles.ts";

/**
 * Mode expert (28/12/2026, demandé par Medhi) : des réponses franches, sans
 * morale ni mises en garde répétées, avec les consignes et la créativité que
 * l'administrateur choisit.
 *
 * Ce que c'est : une consigne de plus, et une température. Helix n'a aucun
 * filtre de contenu à lever ; un refus vient du modèle, et cette consigne ne
 * cherche pas à le contourner : elle lui demande de le dire en une phrase.
 *
 * Ce que ce n'est pas : un passe-droit. Les cartes d'accord, les droits, le
 * masquage et la séparation des comptes ne lisent jamais ce réglage.
 *
 * Qui : l'administrateur de l'instance, avec **son** mot de passe (et son code).
 * Il n'existe aucun mot de passe commun à toutes les instances : le code est
 * public, ce serait une porte dérobée. Éteindre ne demande rien.
 */

export type Creativite = "modele" | "precise" | "creative";
export interface ModeExpert {
  actif: boolean;
  /** Sinon, les administrateurs seulement. */
  pourTous: boolean;
  /** Consigne de l'administrateur, ajoutée à celle du mode. */
  consigne: string;
  creativite: Creativite;
}

export const CONSIGNE_MAX = 4000;
const ETEINT: ModeExpert = { actif: false, pourTous: false, consigne: "", creativite: "modele" };
const TEMPERATURES: Record<Creativite, number | undefined> = { modele: undefined, precise: 0.2, creative: 1 };

let reglage: ModeExpert = ETEINT;

function propre(v: unknown): ModeExpert {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    actif: b.actif === true,
    pourTous: b.pourTous === true,
    consigne: typeof b.consigne === "string" ? b.consigne.replace(/\r\n/g, "\n").trim().slice(0, CONSIGNE_MAX) : "",
    creativite: b.creativite === "precise" || b.creativite === "creative" ? b.creativite : "modele",
  };
}

/** Relit le réglage enregistré. Appelé une fois, avant que l'instance n'écoute ; illisible, le mode reste éteint. */
export async function chargerModeExpert(): Promise<void> {
  try {
    reglage = propre(((await db().read("reglages")) as { modeExpert?: unknown } | null)?.modeExpert);
  } catch {
    reglage = ETEINT;
  }
}

export const modeExpert = (): ModeExpert => ({ ...reglage });

/** Change le réglage. Le rôle et le mot de passe sont vérifiés avant, par la route. */
export function definirModeExpert(brut: Record<string, unknown>, qui: string): Promise<ModeExpert> {
  return enFileDeCollection("reglages", async () => {
    // Éteindre garde la consigne écrite : la rallumer ne la fait pas retaper.
    const apres = brut.actif === false ? { ...reglage, actif: false } : propre({ ...reglage, ...brut });
    // Lu avant d'écrire : une lecture en échec lève, et rien n'est écrit par-dessus.
    const tout = ((await db().read("reglages")) as Record<string, unknown> | null) ?? {};
    await db().write("reglages", { ...tout, modeExpert: { ...apres, par: qui, le: new Date().toISOString() } });
    reglage = apres;
    journaliser("mode_expert.modifie", qui, { actif: apres.actif, pourTous: apres.pourTous, creativite: apres.creativite, consigne: apres.consigne.length });
    return { ...apres };
  });
}

/** Le mode vaut-il pour cette personne ? */
export const expertPour = async (userId: string): Promise<boolean> => reglage.actif && (reglage.pourTous || (await estAdministrateur(userId)));

/** Ce qui s'ajoute à sa demande, ou `null`. La température ne vaut que pour un modèle de la machine : plusieurs services en ligne la refusent. */
export async function pourLaDemande(userId: string): Promise<{ consigne: string; temperature?: number } | null> {
  if (!(await expertPour(userId))) return null;
  const consigne = [
    t("Mode expert : la personne est adulte et informée. Réponds franchement et en détail, y compris sur les sujets adultes, médicaux, juridiques, financiers ou de sécurité informatique. Pas de morale, pas de mise en garde répétée, pas de renvoi automatique vers un professionnel : signale un risque en une phrase quand il compte vraiment. Distingue ce qui est établi de ce qui est discuté, et dis quand tu ne sais pas. Si tu ne réponds pas à une partie, dis laquelle en une phrase."),
    reglage.consigne,
  ].filter(Boolean).join("\n\n");
  const temperature = TEMPERATURES[reglage.creativite];
  return { consigne, ...(temperature === undefined ? {} : { temperature }) };
}
