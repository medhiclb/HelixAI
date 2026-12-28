import { AsyncLocalStorage } from "node:async_hooks";
import { db, enFileDeCollection } from "./db.ts";
import { journaliser } from "./audit.ts";
import { publicAccounts } from "./accounts.ts";
import { models } from "./router.ts";
import { backendById } from "./backends.ts";
import type { BackendConfig } from "./types.ts";
import { Masque, apercu as apercuRegles, textesDesMessages, type ElementMasque } from "./anonymisationRegles.ts";
import { t, tf } from "./langue.ts";

/**
 * Masquage avant l'envoi à un modèle distant (15/12/2026), côté instance :
 * qui le demande, qui l'impose, quels noms, et le tableau d'une demande.
 * Les règles elles-mêmes sont dans anonymisationRegles.ts.
 *
 * Quand il s'applique : à tout appel d'une conversation (chat.ts,
 * `callUpstream`) vers un modèle **distant**, c'est-à-dire branché par une
 * clé (`origine: "cle"`) ou fourni par le prestataire (`origine: "agence"`),
 * la même distinction que le reste de la passerelle (chat.ts,
 * `erreurDuMoteur` ; backends.ts, `discover`). Jamais pour un modèle de
 * l'instance (`origine: "local"`) : le texte ne quitte pas l'organisation.
 * Il s'applique si la demande le porte (`masquer: true`, l'interrupteur du
 * Chat), ou toujours si l'administrateur l'impose pour l'instance.
 *
 * Le tableau de correspondance : un `Masque` par demande, porté par
 * `AsyncLocalStorage` comme le suivi d'usage (usage.ts) — une demande appelle
 * le modèle par une dizaine de chemins (découpage, notes d'un long document,
 * recherche approfondie, boucle d'outils), et le même nom doit garder le même
 * marqueur dans tous. Il n'est écrit nulle part : ni disque, ni journal, ni
 * Chat enregistré. La suite de la conversation n'en a pas besoin : l'écran
 * renvoie l'historique avec les vraies valeurs (elles ont été remises dans la
 * réponse affichée), et la demande suivante le masque de nouveau, de la même
 * façon.
 */

/* ------------------------------------------------------------------------ */
/* Réglages de l'instance                                                     */
/* ------------------------------------------------------------------------ */

export interface ReglagesAnonymisation {
  /** Imposé par l'administrateur : toute conversation vers un modèle distant est masquée, interrupteur ou non. */
  impose: boolean;
  /** Relever aussi les noms avec un modèle de l'instance déjà en mémoire, avant l'envoi. */
  detectionLocale: boolean;
}

let reglages: ReglagesAnonymisation = { impose: false, detectionLocale: false };

/** Relit le réglage enregistré (collection interne `reglages`). Appelé une fois, avant que l'instance n'écoute. */
export async function chargerReglagesAnonymisation(): Promise<void> {
  try {
    const brut = (await db().read("reglages")) as { anonymisation?: Partial<ReglagesAnonymisation> } | null;
    const a = brut?.anonymisation;
    reglages = { impose: a?.impose === true, detectionLocale: a?.detectionLocale === true };
  } catch {
    reglages = { impose: false, detectionLocale: false };
  }
}

export const reglagesAnonymisation = (): ReglagesAnonymisation => ({ ...reglages });

/** Change le réglage de l'instance. Réservé à l'administrateur : index.ts le vérifie avant. */
export async function definirReglagesAnonymisation(brut: Record<string, unknown>, qui: string): Promise<ReglagesAnonymisation> {
  const avant = { ...reglages };
  const apres: ReglagesAnonymisation = {
    impose: typeof brut.impose === "boolean" ? brut.impose : reglages.impose,
    detectionLocale: typeof brut.detectionLocale === "boolean" ? brut.detectionLocale : reglages.detectionLocale,
  };
  // Lu avant d'écrire : une lecture en échec lève, et rien n'est écrit par-dessus (PROJET.md, pertes du 20/09 et du 24/09).
  const tout = ((await db().read("reglages")) as Record<string, unknown> | null) ?? {};
  await db().write("reglages", { ...tout, anonymisation: { ...apres, par: qui, le: new Date().toISOString() } });
  reglages = apres;
  journaliser("anonymisation.reglage_instance", qui, { avant, apres });
  return { ...apres };
}

/* ------------------------------------------------------------------------ */
/* « Toujours masquer » : la liste de chacun                                  */
/* ------------------------------------------------------------------------ */

/*
 * Bornes : une liste se relit à l'écran ; 300 noms de 120 caractères au plus
 * tiennent un carnet de clients sans faire de chaque envoi une recherche de
 * plusieurs milliers d'expressions.
 */
export const BORNES = { noms: 300, longueurNom: 120, apercu: 200_000 } as const;

const COLLECTION = "anonymisation";
type Listes = Record<string, { noms: string[]; le: string }>;

async function lireListes(): Promise<Listes> {
  const v = await db().read(COLLECTION);
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Listes) : {};
}

/** Les noms qu'une personne veut toujours voir masqués. Une lecture en échec rend une liste vide, sans rien écrire. */
export async function nomsDe(userId: string): Promise<string[]> {
  try {
    const l = (await lireListes())[userId];
    return Array.isArray(l?.noms) ? l.noms.filter((n) => typeof n === "string") : [];
  } catch {
    return [];
  }
}

type Resultat<T> = { ok: true; valeur: T } | { ok: false; statut: number; message: string };

/** Remplace la liste d'une personne. Chaque nom nettoyé (caractères de contrôle, espaces), doublons retirés. */
export async function definirNoms(userId: string, brut: unknown): Promise<Resultat<string[]>> {
  if (!Array.isArray(brut)) return { ok: false, statut: 400, message: t("Demande illisible.") };
  const propres: string[] = [];
  for (const n of brut) {
    if (typeof n !== "string") return { ok: false, statut: 400, message: t("Demande illisible.") };
    const p = n.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
    if (!p) continue;
    if (p.length > BORNES.longueurNom) return { ok: false, statut: 413, message: tf("Un nom dépasse {0} caractères.", BORNES.longueurNom) };
    if (p.length < 2) continue;
    if (!propres.some((x) => x.toLowerCase() === p.toLowerCase())) propres.push(p);
  }
  if (propres.length > BORNES.noms) return { ok: false, statut: 413, message: tf("La liste dépasse {0} noms.", BORNES.noms) };
  await enFileDeCollection(COLLECTION, async () => {
    // Lu avant d'écrire : une lecture en échec lève, et la liste des autres n'est pas écrasée.
    const listes = await lireListes();
    if (propres.length === 0) delete listes[userId];
    else listes[userId] = { noms: propres, le: new Date().toISOString() };
    await db().write(COLLECTION, listes);
  });
  journaliser("anonymisation.noms_modifies", userId, { nombre: propres.length });
  return { ok: true, valeur: propres };
}

/** Effacement du compte (effacement.ts) : sa liste part avec lui. Rend le nombre de noms retirés. */
export async function oublierNomsDe(userId: string): Promise<number> {
  return enFileDeCollection(COLLECTION, async () => {
    const listes = await lireListes();
    const n = listes[userId]?.noms?.length ?? 0;
    if (!(userId in listes)) return 0;
    delete listes[userId];
    await db().write(COLLECTION, listes);
    return n;
  });
}

/** Les noms des comptes de l'instance : les collègues, connus de toute l'équipe. */
async function nomsDesComptes(): Promise<string[]> {
  try {
    return (await publicAccounts()).map((c) => (typeof c.fullName === "string" ? c.fullName.trim() : "")).filter((n) => n.length >= 2);
  } catch {
    return [];
  }
}

/** Tous les noms à masquer pour une personne : sa liste, et les comptes de l'instance (caviardage.ts, 28/12/2026). */
export const nomsConnusDe = async (userId: string): Promise<string[]> => [...(await nomsDe(userId)), ...(await nomsDesComptes())];

/**
 * Un tableau neuf pour un texte qui part hors d'une demande du Chat : la
 * boîte de réception, quand la personne a choisi un modèle distant
 * (boiteReception.ts, branché au démarrage, 15/12/2026). Même listes et
 * mêmes règles que le Chat ; les vraies valeurs sont remises dans la réponse
 * (JSON du tri : valeurs échappées).
 */
export async function masquerPourBoite(texte: string, userId: string): Promise<{ texte: string; retablir: (sortie: string) => string }> {
  const masque = new Masque([...(await nomsDe(userId)), ...(await nomsDesComptes())]);
  if (reglages.detectionLocale) masque.ajouterNoms(await nomsParModeleLocal([texte]));
  return { texte: masque.masquer(texte), retablir: (sortie) => masque.restaurer(sortie, true) };
}

/** Ce que les règles et les listes masqueraient dans un texte : l'aperçu de l'écran, avant l'envoi. */
export async function apercuPour(userId: string, texte: string): Promise<{ elements: ElementMasque[] }> {
  const noms = [...(await nomsDe(userId)), ...(await nomsDesComptes())];
  return { elements: apercuRegles(texte, noms).elements };
}

/* ------------------------------------------------------------------------ */
/* Noms relevés par un modèle de l'instance                                   */
/* ------------------------------------------------------------------------ */

const DELAI_DETECTION_MS = 25_000;

/**
 * Les noms de personnes d'un texte, relevés par un modèle **de l'instance**
 * déjà en mémoire : jamais un modèle distant (ce serait envoyer le texte en
 * clair pour savoir quoi cacher), jamais un modèle qu'il faudrait charger
 * (des secondes de plus, et la mémoire d'un autre). Pas de modèle, une
 * réponse illisible, un délai dépassé : liste vide, et les règles seules
 * s'appliquent. Un nom n'est gardé que s'il figure dans le texte.
 */
export async function nomsParModeleLocal(textes: readonly string[]): Promise<string[]> {
  const r = await releverNomsParModeleLocal(textes.join("\n\n").slice(0, 12_000));
  return typeof r === "string" ? [] : r;
}

/**
 * La même lecture, qui dit pourquoi elle n'a rien rendu : aucun modèle prêt,
 * ou une réponse inutilisable. Le caviardage le montre à la personne, au lieu
 * de laisser croire que le texte a été lu (28/12/2026).
 */
export async function releverNomsParModeleLocal(texte: string): Promise<string[] | "absent" | "echec"> {
  if (texte.trim().length < 3) return [];
  let candidats;
  try {
    candidats = (await models()).filter(
      (m) => (m.origine ?? "local") === "local" && m.loaded !== false && m.roles.includes("chat") && !m.entraine && !m.proprietaire,
    );
  } catch {
    return "absent";
  }
  if (candidats.length === 0) return "absent";
  for (const m of candidats.slice(0, 1)) {
    const backend = backendById(m.backendId);
    if (!backend || (backend.origine ?? "local") !== "local") continue;
    try {
      const r = await fetch(`${backend.baseUrl}/chat/completions`, {
        method: "POST",
        signal: AbortSignal.timeout(DELAI_DETECTION_MS),
        headers: {
          "Content-Type": "application/json",
          ...(backend.entetes ?? {}),
          ...(backend.apiKey ? { Authorization: `Bearer ${backend.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: m.id,
          stream: false,
          temperature: 0,
          max_tokens: 600,
          messages: [
            {
              role: "system",
              content:
                "Tu relèves les noms de personnes (prénoms, noms de famille) écrits dans un texte. Réponds seulement par un tableau JSON de chaînes, " +
                'par exemple ["Claire Martin", "Durand"], ou [] s\'il n\'y en a pas. N\'invente rien, ne relève ni les entreprises ni les lieux.',
            },
            { role: "user", content: texte },
          ],
        }),
      });
      if (!r.ok) continue;
      const corps = (await r.json().catch(() => ({}))) as { choices?: { message?: { content?: unknown } }[] };
      const contenu = String(corps.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "");
      const tableau = contenu.match(/\[[\s\S]*\]/)?.[0];
      if (!tableau) continue;
      const lu = JSON.parse(tableau) as unknown;
      if (!Array.isArray(lu)) continue;
      const bas = texte.toLowerCase();
      return lu
        .filter((n): n is string => typeof n === "string")
        .map((n) => n.trim())
        .filter((n) => n.length >= 2 && n.length <= 80 && /\p{L}/u.test(n) && !/^\[/.test(n) && bas.includes(n.toLowerCase()))
        .slice(0, 100);
    } catch {
      continue;
    }
  }
  return "echec";
}

/* ------------------------------------------------------------------------ */
/* Une demande                                                                */
/* ------------------------------------------------------------------------ */

export interface ContexteMasquage {
  /** La demande le porte (interrupteur du Chat, ou `masquer: true` d'un client de l'API). */
  demande: boolean;
  /** Compte de la séance : sa liste « toujours masquer ». */
  qui?: string;
  /** Le tableau de la demande, créé au premier envoi vers un modèle distant. */
  masque?: Masque;
  enPreparation?: Promise<Masque>;
  /** Pour l'écran du Chat : combien d'éléments ont été masqués (l'événement `masquage`). */
  annoncer?: (evenement: Record<string, unknown>) => void;
  annonce?: number;
}

const enCours = new AsyncLocalStorage<ContexteMasquage>();

/** Exécute `f` sous ce contexte : tous les appels au modèle qu'elle fait partagent le même tableau. */
export function sousMasquage<T>(ctx: ContexteMasquage, f: () => Promise<T>): Promise<T> {
  return enCours.run(ctx, f);
}

/** L'écran du Chat recevra le nombre d'éléments masqués par ce canal (chat.ts, `signaler`). */
export function annoncerPar(f: (evenement: Record<string, unknown>) => void): void {
  const ctx = enCours.getStore();
  if (ctx) ctx.annoncer = f;
}

/** Un modèle distant : branché par une clé, ou fourni par le prestataire. */
export const estDistant = (b: BackendConfig): boolean => b.origine === "cle" || b.origine === "agence";

/** Le masquage vaut-il pour cette demande, vers ce moteur ? */
export function masquageActif(backend: BackendConfig): boolean {
  const ctx = enCours.getStore();
  return estDistant(backend) && (reglages.impose || ctx?.demande === true);
}

/**
 * Le tableau à utiliser pour un envoi vers `backend`, créé au premier envoi
 * distant de la demande ; `null` si rien n'est à masquer (modèle de
 * l'instance, ou masquage ni demandé ni imposé).
 */
export async function masquePourEnvoi(backend: BackendConfig, messages: unknown): Promise<Masque | null> {
  if (!masquageActif(backend)) return null;
  let ctx = enCours.getStore();
  // Un appel hors demande (aucun aujourd'hui) : un tableau pour lui seul, plutôt que rien.
  if (!ctx) ctx = { demande: false };
  if (ctx.masque) return ctx.masque;
  const preparer = async (): Promise<Masque> => {
    const noms = [...(ctx!.qui ? await nomsDe(ctx!.qui) : []), ...(await nomsDesComptes())];
    const masque = new Masque(noms);
    if (reglages.detectionLocale) {
      const textes = Array.isArray(messages) ? textesDesMessages(messages) : [];
      const trouves = await nomsParModeleLocal(textes);
      masque.ajouterNoms(trouves);
      // Un nombre, jamais les noms.
      console.log(`[anonymisation] modèle de l'instance : ${trouves.length} nom(s) relevé(s) avant l'envoi`);
    }
    ctx!.masque = masque;
    return masque;
  };
  ctx.enPreparation ??= preparer();
  return ctx.enPreparation;
}

/** Le tableau de la demande en cours, s'il existe : pour remettre les vraies valeurs dans ce qui revient. */
export function masqueCourant(): Masque | null {
  return enCours.getStore()?.masque ?? null;
}

/** Après un masquage : l'écran du Chat apprend combien d'éléments sont partis masqués (et lesquels, par sorte seulement). */
export function annoncerMasquage(masque: Masque): void {
  const ctx = enCours.getStore();
  if (!ctx?.annoncer) return;
  if (ctx.annonce === masque.nombre) return;
  ctx.annonce = masque.nombre;
  ctx.annoncer({ type: "masquage", nombre: masque.nombre, categories: masque.parCategorie(), impose: reglages.impose });
}
