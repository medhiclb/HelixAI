import { AsyncLocalStorage } from "node:async_hooks";
import { db } from "./db.ts";
import { tousLesBackends } from "./config.ts";
import { models } from "./router.ts";
import { journaliser } from "./audit.ts";
import type { BackendKind, ModelInfo } from "./types.ts";
import { t, tf } from "./langue.ts";
import { fournisseurDuBackend, prixPublie, type Devise } from "./prixPublies.ts";

/**
 * Consommation des modèles : ce que l'écran « Mon usage » affiche.
 *
 * Cet écran a longtemps montré un budget, une courbe de coûts et une table de
 * modèles entièrement inventés, alors que la passerelle ne comptait rien. Un
 * tableau de bord faux est pire qu'un écran vide : il a l'air d'une mesure.
 * Tout ce qui est rendu ici vient donc de trois sources, et de trois seulement :
 *
 *  1. **Les jetons lus dans la réponse du moteur.** Un moteur compatible OpenAI
 *     (LM Studio, et les hébergeurs européens : Mistral, Scaleway, OVH) renvoie
 *     `usage` quand on le lui demande par `stream_options.include_usage`. Ce
 *     sont ses propres chiffres, pas les nôtres.
 *  2. **Une estimation, marquée comme telle**, quand le moteur ne dit rien :
 *     elle part du nombre de caractères. Elle ne se confond jamais avec une
 *     mesure : les deux sont additionnées dans des compteurs séparés, et
 *     l'écran dit laquelle il affiche.
 *  3. **Les tarifs des modèles distants**, dans cet ordre :
 *      - un tarif saisi à la main, qui l'emporte toujours et est marqué comme
 *        tel, dans sa devise (euros pour un tarif saisi avant que la devise
 *        existe : c'était la seule que l'écran proposait) ;
 *      - sinon, le prix publié par le fournisseur qui sert le modèle
 *        (prixPublies.ts), avec la même correspondance de noms que les notes
 *        (« cle-…/ », suffixes de date : nomsModeles.ts). L'écran écrit « prix
 *        publié par {fournisseur}, relevé du {date} », avec le lien, et dit le
 *        coût « estimé » : cache, lots et paliers gratuits n'y sont pas ;
 *      - sinon, « tarif non renseigné », et rien n'est compté : jamais zéro.
 *     Un modèle local n'a toujours pas de tarif.
 *
 *     Jusqu'au 27/09/2026, il n'y avait **aucun prix par défaut** : un tarif
 *     recopié serait faux le jour où l'hébergeur le change. Medhi a changé la
 *     règle ce jour-là (« dans mon usage ça serait sympa d'avoir le tarif de
 *     tous les modèles cloud ») ; le risque demeure, et l'écran le dit par la
 *     date du relevé et le lien vers la page.
 *
 * Les devises ne se convertissent pas : aucun taux n'est inventé. Chaque coût
 * reste dans la devise de son tarif, et les totaux se font devise par devise
 * (« 1,20 $ + 0,30 € »).
 */

/* ------------------------------------------------------------------ */
/* Local ou distant                                                    */
/* ------------------------------------------------------------------ */

/**
 * Un modèle local tourne sur le matériel du client : son poste (LM Studio) ou
 * son cluster (exo). Il ne coûte aucun frais d'API, seulement l'électricité et
 * la machine, que l'instance ne mesure pas et ne prétend pas mesurer.
 *
 * Tout backend compatible OpenAI ajouté par le profil de déploiement est tenu
 * pour distant, même s'il tourne en réalité dans la salle serveur du client :
 * l'instance ne peut pas le savoir. Dans ce cas, renseigner un tarif de 0 € le
 * dit explicitement, plutôt que de le supposer.
 */
export function estLocal(kind: BackendKind | string | undefined): boolean {
  return kind === "lmstudio" || kind === "llamacpp" || kind === "exo";
}

/* ------------------------------------------------------------------ */
/* Registre                                                            */
/* ------------------------------------------------------------------ */

interface Compteurs {
  requetes: number;
  entree: number;
  sortie: number;
  /** Part de `sortie` passée à raisonner, quand le moteur la précise. */
  raisonnement: number;
}

/**
 * Où la demande a été faite (14/12/2026, tableau d'usage de l'administrateur).
 *  - `chat`   : le Chat de l'application ;
 *  - `cowork` : Cowork, la surface qui agit ;
 *  - `code`   : Helix Code, par le relais d'OpenCode (clé `X-Helix-Relais`) ;
 *  - `agents` : employés OpenClaw, tâches programmées, cartes de tâches ;
 *  - `api`    : une clé d'API personnelle (clesApi.ts) ;
 *  - `autre`  : tout le reste (fonctions de l'instance appelées hors d'une
 *               demande, client de l'API au seul jeton d'instance).
 * Décidée par la passerelle d'après ce qui authentifie la demande ; l'écran
 * ne peut dire que `chat`, `cowork` ou `agents`, et seulement pour une séance.
 */
export const SURFACES = ["chat", "cowork", "code", "agents", "api", "autre"] as const;
export type Surface = (typeof SURFACES)[number];
export const estSurface = (v: unknown): v is Surface => typeof v === "string" && (SURFACES as readonly string[]).includes(v);

/**
 * D'où vient le modèle : la machine (`local`), un service distant de
 * l'instance ou de l'équipe (`cloud`), ou la clé d'un fournisseur branchée par
 * une personne pour elle seule (`cle-personnelle`, fournisseurs.ts).
 */
export type Origine = "local" | "cloud" | "cle-personnelle";

export function origineDe(model: { backendKind?: BackendKind | string; proprietaire?: string }): Origine {
  if (estLocal(model.backendKind)) return "local";
  return model.proprietaire ? "cle-personnelle" : "cloud";
}

/**
 * Compteurs d'une surface, dans une ligne (jour, compte, modèle).
 *
 * Deux choses différentes, comptées séparément :
 *  - les **appels au moteur** (`appels`, jetons) : une demande découpée ou à
 *    outils en fait plusieurs ;
 *  - les **demandes** (`demandes`, issue, durée) : une par réponse que la
 *    passerelle a rendue, du premier octet reçu au dernier envoyé.
 * Aucun texte : ni message, ni question, ni nom de fichier, ni titre.
 */
interface ParSurface {
  appels: number;
  entree: number;
  sortie: number;
  /** Appels dont les jetons sont estimés (le moteur ne les a pas rapportés). */
  estimes: number;
  demandes: number;
  erreurs: number;
  arretees: number;
  /** Durée cumulée des demandes, en millisecondes. */
  dureeMs: number;
}

interface Ligne {
  backend: string;
  local: boolean;
  /** Jetons lus dans la réponse du moteur. */
  exact: Compteurs;
  /** Jetons estimés faute de réponse du moteur. Jamais mêlés aux premiers. */
  estime: Compteurs;
  /** Absente d'une ligne écrite avant le 14/12/2026. */
  origine?: Origine;
  /**
   * Le détail par surface, depuis le 14/12/2026. Une ligne plus ancienne n'en
   * a pas : ses jetons sont rendus sous « avant le relevé des surfaces »,
   * jamais attribués à une surface au hasard.
   */
  surfaces?: Partial<Record<Surface, ParSurface>>;
}

/** Jour (AAAA-MM-JJ, heure de l'instance), puis compte, puis modèle (uid). */
type Jours = Record<string, Record<string, Record<string, Ligne>>>;

interface Registre {
  version: 1;
  jours: Jours;
  /**
   * Premier jour gardé après qu'une borne de taille a retiré les plus anciens
   * (`LIGNES_MAX`) ; absent tant que rien n'a été retiré pour cette raison.
   */
  retireAvant?: string;
}

interface Tarif {
  /** Par million de jetons d'entrée, dans `devise`. */
  entree: number;
  /** Par million de jetons de sortie, dans `devise`. */
  sortie: number;
  /** Absente d'un tarif saisi avant le 27/09/2026 : c'était alors toujours des euros. */
  devise?: Devise;
  /** Horodatage ISO de la saisie. */
  depuis: string;
  /** Compte qui l'a saisi. */
  par: string;
}

/**
 * Compte sous lequel ranger une requête sans séance.
 *
 * Un client de l'API au seul jeton d'instance (un script de la machine) ne
 * dit pas qui parle. Ces requêtes sont comptées quand même, et rendues à
 * l'administrateur sous « sans séance » dans le tableau d'usage, jamais à une
 * personne : les attribuer à quelqu'un serait inventer. L'écran Code, qui
 * passait aussi par ici, est rangé depuis le 14/12/2026 au nom de la
 * propriétaire de sa session (voir `enregistrer`).
 */
const SANS_SEANCE = "sans-seance";

/**
 * Conservation : 13 mois.
 *
 * De quoi comparer un mois à celui de l'année précédente, pas davantage : un
 * journal qui grossit sans fin est réécrit à chaque requête, et finit par
 * peser sur chacune d'elles.
 */
const CONSERVATION_JOURS = 396;

/**
 * Borne de taille : lignes (jour × compte × modèle) gardées au plus.
 *
 * Le registre est réécrit (coalescé) après chaque mesure : sans borne, une
 * grande équipe sur treize mois en ferait un fichier de plusieurs dizaines de
 * mégaoctets. Au-delà, les jours les plus anciens partent d'abord, et le
 * rapport le dit (`retireAvant`). Mesuré le 14/12/2026 : une ligne avec trois
 * surfaces fait environ 450 octets en JSON, 20 000 lignes environ 9 Mo.
 */
export const LIGNES_MAX = Math.max(100, Number(process.env.HELIX_USAGE_LIGNES_MAX ?? 20_000) || 20_000);

/** Modèle d'une demande refusée avant qu'un modèle soit choisi (aucun modèle disponible, modèle réservé). */
const SANS_MODELE = "-";

/**
 * Un jeton vaut environ quatre caractères, pour le français comme pour
 * l'anglais, avec les tokeniseurs des modèles courants. C'est un ordre de
 * grandeur, et c'est pour cela que la mesure qui en sort porte la mention
 * « estimée ».
 */
const CARACTERES_PAR_JETON = 4;

const vide = (): Compteurs => ({ requetes: 0, entree: 0, sortie: 0, raisonnement: 0 });

/**
 * Jour calendaire à l'heure de l'instance.
 *
 * Pas l'heure universelle : une requête envoyée à 1 h du matin à Paris, en
 * été, tomberait sinon sur la veille, et « aujourd'hui » à l'écran ne serait
 * pas le même jour que celui de la personne qui regarde.
 */
function jourDe(date: Date): string {
  const a = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const j = String(date.getDate()).padStart(2, "0");
  return `${a}-${m}-${j}`;
}

/** Jour situé `n` jours avant `date`, en jours calendaires. */
function joursAvant(date: Date, n: number): Date {
  // Midi, pour qu'un changement d'heure ne fasse jamais sauter ou doubler un jour.
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  d.setDate(d.getDate() - n);
  return d;
}

let registre: Registre | null = null;
let tarifs: Record<string, Tarif> | null = null;
/**
 * Registre ou tarifs présents mais illisibles. Ils valaient `{}` jusqu'au
 * 27/09/2026, et la première mesure ou le premier tarif saisi remplaçait tout
 * ce qu'on n'avait pas pu lire. Ils restent désormais `null` : rien n'est écrit
 * par-dessus (règle du projet, pertes du 20/09 et du 24/09).
 */
let illisible = { registre: false, tarifs: false };
let chargement: Promise<void> | null = null;

function estLigne(v: unknown): v is Ligne {
  return typeof v === "object" && v !== null && "exact" in v && "estime" in v;
}

/**
 * Relit registre et tarifs, une fois. Un magasin illisible n'est pas pris pour
 * un magasin vide : il reste `null`, rien n'est écrit par-dessus, et la
 * lecture est retentée à l'appel suivant.
 */
async function charger(): Promise<void> {
  if (chargement) return chargement;
  chargement = (async () => {
    try {
      const brut = (await db().read("usage")) as Registre | null;
      registre =
        brut && typeof brut === "object" && typeof brut.jours === "object" && brut.jours !== null
          ? { version: 1, jours: brut.jours, ...(typeof brut.retireAvant === "string" ? { retireAvant: brut.retireAvant } : {}) }
          : { version: 1, jours: {} };
      illisible.registre = false;
    } catch (err) {
      console.error("[usage] registre illisible, rien n'est écrit par-dessus :", err instanceof Error ? err.message : err);
      registre = null;
      illisible.registre = true;
    }
    try {
      const brut = await db().read("tarifs");
      tarifs = brut && typeof brut === "object" ? (brut as Record<string, Tarif>) : {};
      illisible.tarifs = false;
    } catch (err) {
      console.error("[usage] tarifs illisibles, rien n'est écrit par-dessus :", err instanceof Error ? err.message : err);
      tarifs = null;
      illisible.tarifs = true;
    }
    if (illisible.registre || illisible.tarifs) chargement = null;
  })();
  return chargement;
}

/** Pour les essais : oublie ce qui a été lu ; la lecture suivante repart du magasin. */
export function oublierLecture(): void {
  registre = null;
  tarifs = null;
  illisible = { registre: false, tarifs: false };
  chargement = null;
}

/*
 * Écritures coalescées.
 *
 * Une demande découpée enchaîne des dizaines de requêtes au moteur en quelques
 * secondes. Écrire le registre à chaque fois, en parallèle, ferait se croiser
 * les écritures. On n'en garde qu'une en cours ; celles qui arrivent pendant
 * sont fondues dans la suivante, qui part avec l'état le plus récent.
 */
let ecriture: Promise<void> | null = null;
let enAttente = false;

function persister(): void {
  if (ecriture) {
    enAttente = true;
    return;
  }
  ecriture = (async () => {
    try {
      do {
        enAttente = false;
        purger();
        await db().write("usage", registre);
      } while (enAttente);
    } catch (err) {
      // Une mesure perdue ne doit jamais faire tomber une conversation.
      console.error("[usage] registre non écrit :", err instanceof Error ? err.message : err);
    } finally {
      ecriture = null;
    }
  })();
}

/** Retire les jours au-delà de la conservation, puis les plus anciens si la borne de taille est dépassée. */
function purger(): void {
  if (!registre) return;
  const limite = jourDe(joursAvant(new Date(), CONSERVATION_JOURS));
  for (const jour of Object.keys(registre.jours)) {
    if (jour < limite) delete registre.jours[jour];
  }
  const jours = Object.keys(registre.jours).sort();
  let lignes = 0;
  for (const jour of jours) {
    for (const parModele of Object.values(registre.jours[jour] ?? {})) lignes += Object.keys(parModele ?? {}).length;
  }
  // Le jour en cours n'est jamais retiré : c'est lui qu'on est en train de compter.
  while (lignes > LIGNES_MAX && jours.length > 1) {
    const jour = jours.shift()!;
    for (const parModele of Object.values(registre.jours[jour] ?? {})) lignes -= Object.keys(parModele ?? {}).length;
    delete registre.jours[jour];
    registre.retireAvant = jours[0];
    console.log(`[usage] borne de ${LIGNES_MAX} lignes atteinte : le ${jour} est retiré du registre.`);
  }
}

/* ------------------------------------------------------------------ */
/* Enregistrement d'une requête                                        */
/* ------------------------------------------------------------------ */

export interface Mesure {
  entree: number;
  sortie: number;
  raisonnement: number;
  /** Lue dans la réponse du moteur (vrai) ou estimée par les caractères (faux). */
  exacte: boolean;
}

/** Ce que le relevé sait d'un modèle : de quoi le ranger et dire d'où il vient. */
export type ModeleMesure = Pick<ModelInfo, "uid" | "backendId" | "backendKind"> & { proprietaire?: string };

/* ------------------------------------------------------------------ */
/* Suivi d'une demande (14/12/2026)                                    */
/* ------------------------------------------------------------------ */

/**
 * Ce que la passerelle sait de la demande en cours : sa surface, le compte à
 * qui la ranger quand il n'y a pas de séance (Code : la propriétaire de la
 * session), le modèle une fois choisi, et si une erreur a été dite.
 *
 * Porté par `AsyncLocalStorage` (module de Node, aucune dépendance) plutôt que
 * passé d'appel en appel : une demande du Chat fait des appels au moteur par
 * une dizaine de chemins (découpage, notes, recherche approfondie, mémoire,
 * `completer`…), et chacun aurait dû recevoir la surface. Un appel fait hors
 * de toute demande (une réunion résumée, une image décrite) n'a pas de suivi :
 * il est rangé sous `autre`.
 */
export interface Suivi {
  surface: Surface;
  compte?: string;
  modele?: ModeleMesure;
  erreur: boolean;
}

const enCours = new AsyncLocalStorage<Suivi>();

export function nouveauSuivi(surface: Surface, compte?: string): Suivi {
  return { surface, ...(compte ? { compte } : {}), erreur: false };
}

/** Exécute `f` sous ce suivi : les appels au moteur qu'elle fait lui sont rattachés. */
export function sousSuivi<T>(suivi: Suivi, f: () => Promise<T>): Promise<T> {
  return enCours.run(suivi, f);
}

export function suiviCourant(): Suivi | undefined {
  return enCours.getStore();
}

/** Une erreur a été dite au client pendant la demande en cours. */
export function noterErreur(): void {
  const s = enCours.getStore();
  if (s) s.erreur = true;
}

/** Le modèle choisi pour la demande en cours. */
export function noterModele(model: ModeleMesure): void {
  const s = enCours.getStore();
  if (s) s.modele = { uid: model.uid, backendId: model.backendId, backendKind: model.backendKind, ...(model.proprietaire ? { proprietaire: model.proprietaire } : {}) };
}

export type Issue = "ok" | "erreur" | "arretee";

const videSurface = (): ParSurface => ({ appels: 0, entree: 0, sortie: 0, estimes: 0, demandes: 0, erreurs: 0, arretees: 0, dureeMs: 0 });

/** La ligne (jour, compte, modèle), créée au besoin, avec sa surface. */
function ligneDe(compte: string, model: ModeleMesure | undefined, surface: Surface): { ligne: Ligne; parSurface: ParSurface } | null {
  if (!registre) return null;
  const jour = jourDe(new Date());
  const parCompte = (registre.jours[jour] ??= {});
  const parModele = (parCompte[compte] ??= {});
  const uid = model?.uid ?? SANS_MODELE;
  const ligne = (parModele[uid] ??= {
    backend: model?.backendId ?? SANS_MODELE,
    local: model ? estLocal(model.backendKind) : false,
    exact: vide(),
    estime: vide(),
  });
  if (model) ligne.origine = origineDe(model);
  const surfaces = (ligne.surfaces ??= {});
  const parSurface = (surfaces[surface] ??= videSurface());
  return { ligne, parSurface };
}

/**
 * Clôt une demande : son issue et sa durée, rangées avec son modèle et sa
 * surface. Ne lève jamais d'exception.
 */
export function terminerDemande(suivi: Suivi, qui: string | undefined, issue: Issue, dureeMs: number): void {
  const compte = qui || suivi.compte || SANS_SEANCE;
  const modele = suivi.modele;
  void charger()
    .then(() => {
      const l = ligneDe(compte, modele, suivi.surface);
      if (!l) return;
      l.parSurface.demandes += 1;
      if (issue === "erreur") l.parSurface.erreurs += 1;
      if (issue === "arretee") l.parSurface.arretees += 1;
      l.parSurface.dureeMs += Math.max(0, Math.round(dureeMs));
      persister();
    })
    .catch((err: unknown) => console.error("[usage] demande non comptée :", err instanceof Error ? err.message : err));
}

/** Ajoute une requête au registre. Ne lève jamais d'exception. */
export function enregistrer(
  qui: string | undefined,
  model: ModeleMesure,
  mesure: Mesure,
): void {
  // Lu tout de suite : après `await`, on serait encore dans le même contexte, mais autant ne pas en dépendre.
  const suivi = enCours.getStore();
  void charger()
    .then(() => {
      if (!registre) return;
      /*
       * Code, par le relais : OpenCode n'a pas de séance, mais la session a une
       * propriétaire (sessionsCode.ts), vérifiée par la clé du relais. Ses
       * appels lui sont rangés depuis le 14/12/2026 ; ils allaient avant sous
       * « sans séance », rendus à personne.
       */
      const compte = qui || suivi?.compte || SANS_SEANCE;
      const l = ligneDe(compte, model, suivi?.surface ?? "autre");
      if (!l) return;
      const cible = mesure.exacte ? l.ligne.exact : l.ligne.estime;
      cible.requetes += 1;
      cible.entree += mesure.entree;
      cible.sortie += mesure.sortie;
      cible.raisonnement += mesure.raisonnement;
      l.parSurface.appels += 1;
      l.parSurface.entree += mesure.entree;
      l.parSurface.sortie += mesure.sortie;
      if (!mesure.exacte) l.parSurface.estimes += 1;
      persister();
    })
    .catch((err: unknown) =>
      console.error("[usage] mesure perdue :", err instanceof Error ? err.message : err),
    );
}

/** `usage` au format OpenAI, s'il est présent et lisible. */
function lireUsage(valeur: unknown): Omit<Mesure, "exacte"> | null {
  if (!valeur || typeof valeur !== "object") return null;
  const u = valeur as {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    completion_tokens_details?: { reasoning_tokens?: unknown } | null;
  };
  const entier = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  const entree = entier(u.prompt_tokens);
  const sortie = entier(u.completion_tokens);
  // Sans ces deux nombres, ce n'est pas une mesure : on retombera sur l'estimation.
  if (entree === null || sortie === null) return null;
  return {
    entree,
    sortie,
    raisonnement: entier(u.completion_tokens_details?.reasoning_tokens) ?? 0,
  };
}

/** Caractères de texte envoyés au moteur : ce sur quoi s'appuie l'estimation d'entrée. */
function caracteresEnvoyes(payload: Record<string, unknown>): number {
  let total = 0;
  const messages = Array.isArray(payload.messages) ? payload.messages : [];
  for (const m of messages as { content?: unknown; tool_calls?: unknown }[]) {
    if (typeof m?.content === "string") total += m.content.length;
    else if (Array.isArray(m?.content)) {
      /*
       * Seul le texte compte. Une capture d'écran en base64 fait des
       * centaines de milliers de caractères : la compter ferait passer une
       * image pour un roman, et l'estimation serait fausse d'un facteur cent.
       */
      for (const p of m.content as { type?: string; text?: string }[]) {
        if (p?.type === "text" && typeof p.text === "string") total += p.text.length;
      }
    }
    if (Array.isArray(m?.tool_calls)) total += JSON.stringify(m.tool_calls).length;
  }
  // Les définitions d'outils partent avec chaque requête, et le moteur les lit.
  if (Array.isArray(payload.tools)) total += JSON.stringify(payload.tools).length;
  return total;
}

const enJetons = (caracteres: number) => Math.ceil(caracteres / CARACTERES_PAR_JETON);

/**
 * Relevé d'une requête au moteur, du départ à la fin de la réponse.
 *
 * On lui présente chaque fragment reçu ; il retient le dernier `usage` vu, et
 * compte au passage les caractères produits pour le cas où le moteur n'en
 * renverrait aucun. `clore()` enregistre, une seule fois.
 */
export class Releve {
  private readonly qui: string | undefined;
  private readonly model: ModeleMesure;
  private readonly caracteresEntree: number;
  private usage: Omit<Mesure, "exacte"> | null = null;
  private caracteresSortie = 0;
  private caracteresRaisonnement = 0;
  private clos = false;

  // Champs explicites : Node exécute ce fichier en retirant simplement les
  // types, et ne gère pas les propriétés déclarées dans la signature.
  constructor(
    qui: string | undefined,
    model: ModeleMesure,
    payload: Record<string, unknown>,
  ) {
    this.qui = qui;
    this.model = model;
    this.caracteresEntree = caracteresEnvoyes(payload);
  }

  /** Un fragment de flux (`chat.completion.chunk`). */
  observer(json: unknown): void {
    try {
      if (!json || typeof json !== "object") return;
      const fragment = json as {
        usage?: unknown;
        choices?: {
          delta?: {
            content?: unknown;
            reasoning_content?: unknown;
            tool_calls?: { function?: { name?: unknown; arguments?: unknown } }[];
          };
        }[];
      };
      /*
       * `usage` arrive dans un fragment à part, dont `choices` est vide. Il
       * est lu ici, avant tout le reste, pour qu'aucun test sur `choices` ne
       * puisse le faire sauter.
       */
      const lu = lireUsage(fragment.usage);
      if (lu) this.usage = lu;

      const delta = fragment.choices?.[0]?.delta;
      if (!delta) return;
      if (typeof delta.content === "string") this.caracteresSortie += delta.content.length;
      if (typeof delta.reasoning_content === "string") {
        this.caracteresRaisonnement += delta.reasoning_content.length;
      }
      for (const appel of delta.tool_calls ?? []) {
        const f = appel?.function;
        if (typeof f?.name === "string") this.caracteresSortie += f.name.length;
        if (typeof f?.arguments === "string") this.caracteresSortie += f.arguments.length;
      }
    } catch {
      /* une mesure ne doit jamais faire échouer la conversation */
    }
  }

  /** Une réponse complète (`stream: false`), comme celle de la planification. */
  observerReponse(json: unknown): void {
    try {
      if (!json || typeof json !== "object") return;
      const rep = json as {
        usage?: unknown;
        choices?: {
          message?: {
            content?: unknown;
            reasoning_content?: unknown;
            tool_calls?: { function?: { name?: unknown; arguments?: unknown } }[];
          };
        }[];
      };
      const message = rep.choices?.[0]?.message;
      this.observer({
        usage: rep.usage,
        choices: message ? [{ delta: message }] : [],
      });
    } catch {
      /* idem */
    }
  }

  /** Enregistre la requête : exacte si le moteur a parlé, estimée sinon. */
  clore(): void {
    if (this.clos) return;
    this.clos = true;
    const mesure: Mesure = this.usage
      ? { ...this.usage, exacte: true }
      : {
          entree: enJetons(this.caracteresEntree),
          sortie: enJetons(this.caracteresSortie + this.caracteresRaisonnement),
          raisonnement: enJetons(this.caracteresRaisonnement),
          exacte: false,
        };
    enregistrer(this.qui, this.model, mesure);
  }
}

/** Relève et enregistre une réponse complète (`stream: false`) en un appel. */
export function releverReponse(
  qui: string | undefined,
  model: ModeleMesure,
  payload: Record<string, unknown>,
  reponse: unknown,
): void {
  const releve = new Releve(qui, model, payload);
  releve.observerReponse(reponse);
  releve.clore();
}

/**
 * Lit un flux SSE brut par morceaux, sans le modifier, et présente chaque
 * fragment JSON à `surJson`. Sert au relais, qui retransmet les octets tels
 * quels : on lit une copie, on ne touche jamais à ce qui part vers le client.
 */
export function lecteurSSE(surJson: (json: unknown) => void): (morceau: Uint8Array) => void {
  const decodeur = new TextDecoder();
  let tampon = "";
  return (morceau) => {
    try {
      tampon += decodeur.decode(morceau, { stream: true });
      const evenements = tampon.split(/\r?\n\r?\n/);
      tampon = evenements.pop() ?? "";
      for (const evenement of evenements) {
        for (const ligne of evenement.split(/\r?\n/)) {
          if (!ligne.startsWith("data:")) continue;
          const brut = ligne.slice(5).trim();
          if (!brut || brut === "[DONE]") continue;
          try {
            surJson(JSON.parse(brut));
          } catch {
            /* fragment illisible : le client en jugera, pas nous */
          }
        }
      }
    } catch {
      /* idem */
    }
  };
}

/* ------------------------------------------------------------------ */
/* `stream_options` : demandé, et abandonné si le moteur le refuse     */
/* ------------------------------------------------------------------ */

/** Backends qui ont refusé `stream_options` puis accepté la même requête sans. */
const refusStreamOptions = new Set<string>();

/**
 * Corps à envoyer au moteur, avec la demande de consommation quand elle a un
 * sens : en flux seulement. En `stream: false`, `usage` est de toute façon dans
 * la réponse, et OpenAI refuse `stream_options` hors flux.
 */
export function avecMesure(
  backendId: string,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  if (payload.stream !== true) {
    if (!("stream_options" in payload)) return payload;
    const { stream_options: _retire, ...sans } = payload;
    return sans;
  }
  if (refusStreamOptions.has(backendId)) return payload;
  const existant =
    payload.stream_options && typeof payload.stream_options === "object"
      ? (payload.stream_options as Record<string, unknown>)
      : {};
  return { ...payload, stream_options: { ...existant, include_usage: true } };
}

/** Le même corps, sans `stream_options` : pour le second essai. */
export function sansMesure(payload: Record<string, unknown>): Record<string, unknown> {
  const { stream_options: _retire, ...sans } = payload;
  return sans;
}

/**
 * Faut-il réessayer sans `stream_options` après ce code ?
 *
 * Un moteur qui ne connaît pas le champ répond 400 ou 422. Une erreur
 * d'authentification ou une limite de débit n'a rien à voir avec lui : les
 * rejouer ne ferait que doubler la charge.
 */
export function refusPossible(status: number): boolean {
  return status >= 400 && status < 500 && ![401, 403, 408, 429].includes(status);
}

/** Retient qu'un backend ne veut pas de `stream_options`, pour ne plus le lui envoyer. */
export function noterRefus(backendId: string): void {
  if (!refusStreamOptions.has(backendId)) {
    refusStreamOptions.add(backendId);
    console.log(
      `[usage] ${backendId} refuse stream_options : sa consommation sera estimée.`,
    );
  }
}

/* ------------------------------------------------------------------ */
/* Tarifs                                                              */
/* ------------------------------------------------------------------ */

/** Un euro (ou un dollar) par jeton : au-delà, c'est une faute de frappe, pas un tarif. */
const TARIF_MAX = 1_000_000;

const DEVISES: readonly Devise[] = ["EUR", "USD"];

/** Devise d'un tarif saisi : euros quand elle manque (tarifs d'avant le 27/09/2026). */
export const deviseDuTarif = (t: { devise?: unknown }): Devise =>
  DEVISES.includes(t.devise as Devise) ? (t.devise as Devise) : "EUR";

/** Nature du modèle d'après son identifiant qualifié, même s'il est hors ligne. */
function backendDe(uid: string): { id: string; kind: BackendKind; catalogue?: string; baseUrl?: string } | null {
  const id = uid.split("/")[0];
  const b = tousLesBackends().find((x) => x.id === id);
  return b ? { id: b.id, kind: b.kind, catalogue: b.catalogue, baseUrl: b.baseUrl } : null;
}

/** Ce que l'écran montre d'un prix publié : de quoi le citer. */
export interface PrixCite {
  entree: number;
  sortie: number;
  devise: Devise;
  fournisseur: string;
  page: string;
  releveLe: string;
}

/**
 * Ce que l'écran montre d'un modèle : son nom, et le service qui le sert
 * (28/09/2026). Mon usage montrait l'identifiant technique
 * (« cle-3f9a…/gpt-4o-mini »), illisible pour qui a branché sa clé. Le service
 * est son nom dans Helix (celui donné à la clé) ; une clé retirée depuis ne
 * laisse que le nom du modèle.
 */
export function designation(uid: string): { nom: string; service?: string } {
  const id = uid.split("/")[0] ?? "";
  const b = tousLesBackends().find((x) => x.id === id);
  const nom = uid.startsWith(`${id}/`) && uid.length > id.length + 1 ? uid.slice(id.length + 1) : uid;
  return b ? { nom, service: b.label } : { nom };
}

/** Le prix publié pour un modèle distant, par son fournisseur, ou rien. */
export function prixPublieDe(
  uid: string,
  backend: { id: string; kind: BackendKind | string; catalogue?: string; baseUrl?: string } | null,
  le = new Date(),
): PrixCite | null {
  if (!backend || estLocal(backend.kind)) return null;
  const f = fournisseurDuBackend(backend);
  if (!f) return null;
  const idModele = uid.startsWith(`${backend.id}/`) ? uid.slice(backend.id.length + 1) : uid;
  const p = prixPublie(f.id, idModele, { le });
  return p
    ? { entree: p.tarif.entree, sortie: p.tarif.sortie, devise: p.tarif.devise, fournisseur: p.fournisseur.nom, page: p.fournisseur.page, releveLe: p.fournisseur.releveLe }
    : null;
}

/**
 * Coût d'un modèle sur la période, d'après ses jetons : le tarif saisi s'il y
 * en a un, sinon le prix publié, sinon rien. Jamais zéro faute de tarif.
 */
export function coutDuModele(
  c: { entree: number; sortie: number; requetesEstimees: number },
  local: boolean,
  saisi: Tarif | undefined,
  publie: PrixCite | null,
): Cout {
  if (local) return { statut: "gratuit" };
  const montant = (p: { entree: number; sortie: number }) => (c.entree * p.entree + c.sortie * p.sortie) / 1_000_000;
  if (saisi) {
    return { statut: "calcule", source: "saisi", montant: montant(saisi), devise: deviseDuTarif(saisi), estime: c.requetesEstimees > 0 };
  }
  if (publie) {
    return {
      statut: "calcule",
      source: "publie",
      montant: montant(publie),
      devise: publie.devise,
      // Toujours estimé : le prix publié ne sait rien du cache, des lots ni des paliers gratuits.
      estime: true,
      publie: { fournisseur: publie.fournisseur, page: publie.page, releveLe: publie.releveLe },
    };
  }
  return { statut: "non-renseigne" };
}

export type ResultatTarif = { ok: true } | { ok: false; raison: string };

/**
 * Renseigne, change ou retire le tarif d'un modèle distant.
 *
 * `entree` et `sortie` à `null` : le tarif est retiré, et l'écran repasse à
 * « tarif non renseigné ». Un modèle local est refusé : il n'a pas de frais
 * d'API, et un tarif saisi par erreur lui en inventerait.
 */
export async function definirTarif(
  corps: unknown,
  qui: string,
): Promise<ResultatTarif> {
  await charger();
  // Illisibles : on n'écrit pas une table de tarifs par-dessus celle qu'on n'a pas pu lire.
  if (!tarifs) return { ok: false, raison: t("Tarifs illisibles sur cette instance.") };

  const c = (corps ?? {}) as { modele?: unknown; entree?: unknown; sortie?: unknown; devise?: unknown };
  if (typeof c.modele !== "string" || !c.modele.includes("/")) {
    return { ok: false, raison: t("« modele » doit être l'identifiant complet, par exemple « mistral/mistral-large ».") };
  }
  const backend = backendDe(c.modele);
  if (!backend) return { ok: false, raison: tf("Moteur inconnu pour « {0} ».", c.modele) };
  if (estLocal(backend.kind)) {
    return {
      ok: false,
      raison: t("Ce modèle est local : il n'a pas de frais d'API, il n'y a pas de tarif à renseigner."),
    };
  }

  const ancien = tarifs[c.modele] ?? null;

  if (c.entree === null && c.sortie === null) {
    delete tarifs[c.modele];
  } else {
    const valide = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= TARIF_MAX;
    if (!valide(c.entree) || !valide(c.sortie)) {
      return {
        ok: false,
        raison:
          t("Les deux prix sont requis, par million de jetons, et doivent être des nombres positifs ou nuls."),
      };
    }
    if (c.devise !== undefined && !DEVISES.includes(c.devise as Devise)) {
      return { ok: false, raison: t("« devise » doit valoir EUR ou USD.") };
    }
    tarifs[c.modele] = {
      entree: c.entree as number,
      sortie: c.sortie as number,
      devise: (c.devise as Devise | undefined) ?? "EUR",
      depuis: new Date().toISOString(),
      par: qui,
    };
  }

  await db().write("tarifs", tarifs);
  const resume = (x: Tarif | null) => (x ? { entree: x.entree, sortie: x.sortie, devise: deviseDuTarif(x) } : null);
  journaliser("tarif.modifie", qui, {
    modele: c.modele,
    ancien: resume(ancien),
    nouveau: resume(tarifs[c.modele] ?? null),
  });
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Rapport                                                             */
/* ------------------------------------------------------------------ */

export const PERIODES = ["jour", "semaine", "mois", "tout"] as const;
export type Periode = (typeof PERIODES)[number];

export function estPeriode(v: unknown): v is Periode {
  return typeof v === "string" && (PERIODES as readonly string[]).includes(v);
}

interface CompteursRendus extends Compteurs {
  /** Requêtes dont la consommation est estimée, et non lue dans la réponse. */
  requetesEstimees: number;
}

/**
 * Coût d'un modèle sur la période.
 *  - `gratuit`       : modèle local, aucun frais d'API ;
 *  - `non-renseigne` : modèle distant sans tarif saisi ni prix publié connu,
 *                      aucun montant n'est calculé ;
 *  - `calcule`       : jetons × tarif, dans la devise du tarif ; `source` dit
 *                      s'il a été saisi ou publié ; `estime` si une part des
 *                      jetons l'est, et toujours pour un prix publié.
 */
export type Cout =
  | { statut: "gratuit" }
  | { statut: "non-renseigne" }
  | {
      statut: "calcule";
      montant: number;
      devise: Devise;
      estime: boolean;
      source: "saisi" | "publie";
      publie?: { fournisseur: string; page: string; releveLe: string };
    };

export interface Rapport {
  periode: Periode;
  du: string;
  au: string;
  totaux: CompteursRendus & {
    /** Somme des coûts calculés, devise par devise : aucun taux de change n'est inventé. */
    couts: { devise: Devise; montant: number }[];
    /** Un coût au moins est estimé (jetons estimés, ou prix publié). */
    coutEstime: boolean;
    /** Modèles distants utilisés sur la période et restés sans tarif. */
    sansTarif: number;
  };
  modeles: (CompteursRendus & {
    uid: string;
    /** Le nom du modèle et son service, pour l'écran (`designation`). */
    nom: string;
    service?: string;
    backend: string;
    local: boolean;
    cout: Cout;
  })[];
  jours: { jour: string; entree: number; sortie: number; requetes: number }[];
  /** Modèles distants connus, pour la saisie des tarifs, avec le prix publié quand il est connu. */
  distants: {
    uid: string;
    nom: string;
    service?: string;
    backend: string;
    tarif: { entree: number; sortie: number; devise: Devise; depuis: string } | null;
    publie: PrixCite | null;
  }[];
  /** Les tarifs saisis n'ont pas pu être lus : aucun coût distant n'est calculé, rien n'est réécrit. */
  tarifsIllisibles: boolean;
  conservationJours: number;
}

const fusion = (ligne: Ligne): CompteursRendus => ({
  requetes: ligne.exact.requetes + ligne.estime.requetes,
  entree: ligne.exact.entree + ligne.estime.entree,
  sortie: ligne.exact.sortie + ligne.estime.sortie,
  raisonnement: ligne.exact.raisonnement + ligne.estime.raisonnement,
  requetesEstimees: ligne.estime.requetes,
});

/**
 * Consommation d'un compte, et de lui seul, sur une période.
 *
 * Le compte vient de la séance, jamais d'un paramètre : il n'existe aucun
 * moyen, par cette fonction, de lire la consommation d'un collègue.
 */
export async function rapport(compte: string, periode: Periode): Promise<Rapport> {
  await charger();
  const jours = registre?.jours ?? {};
  const maintenant = new Date();
  const au = jourDe(maintenant);

  // « Tout » commence au premier jour où ce compte a consommé, pas treize mois
  // plus tôt : une courbe de quatre cents jours plats n'apprend rien.
  const premierJour =
    Object.keys(jours)
      .filter((j) => jours[j]?.[compte])
      .sort()[0] ?? au;
  const du =
    periode === "jour"
      ? au
      : periode === "semaine"
        ? jourDe(joursAvant(maintenant, 6))
        : periode === "mois"
          ? jourDe(joursAvant(maintenant, 29))
          : premierJour < au
            ? premierJour
            : au;

  // Tous les jours de la période, y compris ceux sans activité : un creux
  // dans la courbe est une information, un jour absent en est une autre.
  const serie: Rapport["jours"] = [];
  for (let d = joursAvant(maintenant, 0); jourDe(d) >= du; d = joursAvant(d, 1)) {
    serie.unshift({ jour: jourDe(d), entree: 0, sortie: 0, requetes: 0 });
  }

  const parModele = new Map<string, { backend: string; local: boolean; c: CompteursRendus }>();
  for (const point of serie) {
    const lignes = jours[point.jour]?.[compte];
    if (!lignes) continue;
    for (const [uid, ligne] of Object.entries(lignes)) {
      if (!estLigne(ligne)) continue;
      const f = fusion(ligne);
      /*
       * Une ligne sans appel au moteur : une demande refusée avant tout appel
       * (14/12/2026, compte des demandes). Elle sert au tableau d'usage ; ici,
       * elle ajouterait un modèle à zéro requête, ou « - ».
       */
      if (uid === SANS_MODELE || f.requetes === 0) continue;
      point.entree += f.entree;
      point.sortie += f.sortie;
      point.requetes += f.requetes;
      const cumul = parModele.get(uid) ?? {
        backend: ligne.backend,
        local: ligne.local,
        c: { requetes: 0, entree: 0, sortie: 0, raisonnement: 0, requetesEstimees: 0 },
      };
      cumul.c.requetes += f.requetes;
      cumul.c.entree += f.entree;
      cumul.c.sortie += f.sortie;
      cumul.c.raisonnement += f.raisonnement;
      cumul.c.requetesEstimees += f.requetesEstimees;
      parModele.set(uid, cumul);
    }
  }

  const tableTarifs = tarifs ?? {};
  const tarifsIllisibles = tarifs === null;
  /*
   * Tarifs illisibles : un tarif saisi existe peut-être, et le prix publié ne
   * doit pas passer devant lui. Aucun coût distant n'est donc calculé, et
   * l'écran dit pourquoi.
   */
  const publieDe = (uid: string) => (tarifsIllisibles ? null : prixPublieDe(uid, backendDe(uid)));
  const modeles: Rapport["modeles"] = [...parModele.entries()]
    .map(([uid, { backend, local, c }]) => {
      const cout = coutDuModele(c, local, tableTarifs[uid], local ? null : publieDe(uid));
      return { uid, ...designation(uid), backend, local, ...c, cout };
    })
    .sort((a, b) => b.entree + b.sortie - (a.entree + a.sortie));

  const totaux: Rapport["totaux"] = {
    requetes: 0,
    entree: 0,
    sortie: 0,
    raisonnement: 0,
    requetesEstimees: 0,
    couts: [],
    coutEstime: false,
    sansTarif: 0,
  };
  for (const m of modeles) {
    totaux.requetes += m.requetes;
    totaux.entree += m.entree;
    totaux.sortie += m.sortie;
    totaux.raisonnement += m.raisonnement;
    totaux.requetesEstimees += m.requetesEstimees;
    if (m.cout.statut === "calcule") {
      const devise = m.cout.devise;
      const cumul = totaux.couts.find((x) => x.devise === devise);
      if (cumul) cumul.montant += m.cout.montant;
      else totaux.couts.push({ devise, montant: m.cout.montant });
      if (m.cout.estime) totaux.coutEstime = true;
    } else if (m.cout.statut === "non-renseigne") totaux.sansTarif += 1;
  }

  /*
   * Modèles distants proposés à la saisie d'un tarif : ceux que l'instance
   * découvre en ce moment, ceux qui ont déjà un tarif, et ceux que **ce
   * compte** a utilisés et qui sont hors ligne aujourd'hui : un modèle utilisé
   * hier doit pouvoir être tarifé demain. Pas ceux des collègues : même sans
   * chiffre, la liste des modèles qu'une autre personne a sollicités ne
   * regarde qu'elle.
   */
  const distants = new Map<string, string>();
  try {
    for (const m of await models()) {
      if (!estLocal(m.backendKind)) distants.set(m.uid, m.backendId);
    }
  } catch {
    /* découverte indisponible : on s'en tient à ce qui a déjà servi */
  }
  for (const parCompte of Object.values(jours)) {
    for (const [uid, ligne] of Object.entries(parCompte[compte] ?? {})) {
      if (estLigne(ligne) && !ligne.local && uid !== SANS_MODELE) distants.set(uid, ligne.backend);
    }
  }
  for (const uid of Object.keys(tableTarifs)) {
    const b = backendDe(uid);
    if (b) distants.set(uid, b.id);
  }

  return {
    periode,
    du,
    au,
    totaux,
    modeles,
    jours: serie,
    distants: [...distants.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([uid, backend]) => {
        const t = tableTarifs[uid];
        return {
          uid,
          ...designation(uid),
          backend,
          tarif: t ? { entree: t.entree, sortie: t.sortie, devise: deviseDuTarif(t), depuis: t.depuis } : null,
          publie: publieDe(uid),
        };
      }),
    tarifsIllisibles,
    conservationJours: CONSERVATION_JOURS,
  };
}

/**
 * Consommation d'un compte, jour par jour et modèle par modèle, telle qu'elle
 * est enregistrée : pour l'export de ses données (droit d'accès). Même règle
 * que `rapport` : le compte vient de la séance, jamais d'un paramètre.
 */
type LigneExportee = CompteursRendus & {
  backend: string;
  local: boolean;
  /** Depuis le 14/12/2026 : d'où vient le modèle, et le détail par surface (demandes, issue, durée). */
  origine?: Origine;
  surfaces?: Partial<Record<Surface, ParSurface>>;
};

export async function consommationDe(compte: string): Promise<{
  conservationJours: number;
  jours: Record<string, Record<string, LigneExportee>>;
}> {
  await charger();
  const sortie: Record<string, Record<string, LigneExportee>> = {};
  for (const [jour, parCompte] of Object.entries(registre?.jours ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    const lignes = parCompte[compte];
    if (!lignes) continue;
    for (const [uid, ligne] of Object.entries(lignes)) {
      if (!estLigne(ligne)) continue;
      (sortie[jour] ??= {})[uid] = {
        backend: ligne.backend,
        local: ligne.local,
        ...fusion(ligne),
        ...(ligne.origine ? { origine: ligne.origine } : {}),
        ...(ligne.surfaces ? { surfaces: structuredClone(ligne.surfaces) } : {}),
      };
    }
  }
  return { conservationJours: CONSERVATION_JOURS, jours: sortie };
}

/**
 * Efface la consommation d'un compte, tous jours confondus (droit à
 * l'effacement). Les totaux des collègues ne bougent pas : chaque ligne est
 * rangée par compte, rien n'est agrégé en dehors d'elle.
 */
export async function oublierCompte(compte: string, autres: readonly string[] = []): Promise<number> {
  await charger();
  let lignes = 0;
  /*
   * `autres` : les employés OpenClaw de la personne (« employe:<id> »,
   * employes.ts), effacés avec elle depuis le 14/12/2026. Leur consommation
   * restait sinon au registre sous un identifiant que plus rien ne nommait.
   */
  for (const parCompte of Object.values(registre?.jours ?? {})) {
    for (const c of [compte, ...autres]) {
      if (parCompte[c]) {
        lignes += Object.keys(parCompte[c]!).length;
        delete parCompte[c];
      }
    }
  }
  if (lignes > 0) {
    persister();
    await ecriture;
  }
  return lignes;
}

/* ------------------------------------------------------------------ */
/* Tableau d'usage (14/12/2026)                                        */
/* ------------------------------------------------------------------ */

/**
 * Périodes du tableau : 7 jours, 30 jours, 12 mois (365 jours), aujourd'hui
 * compris. Distinctes de celles de « Mon usage » (`PERIODES`), qui restent.
 */
export const PERIODES_TABLEAU = ["7j", "30j", "12m"] as const;
export type PeriodeTableau = (typeof PERIODES_TABLEAU)[number];
export const estPeriodeTableau = (v: unknown): v is PeriodeTableau =>
  typeof v === "string" && (PERIODES_TABLEAU as readonly string[]).includes(v);
const JOURS_DE: Record<PeriodeTableau, number> = { "7j": 7, "30j": 30, "12m": 365 };

/**
 * Surface d'une ligne écrite avant le 14/12/2026 : ses jetons sont connus,
 * pas l'écran d'où ils venaient ni le nombre de demandes.
 */
export const AVANT_RELEVE = "avant-releve";
export type SurfaceRendue = Surface | typeof AVANT_RELEVE;

export interface Chiffres {
  /** Demandes rendues par la passerelle (une par réponse). */
  demandes: number;
  erreurs: number;
  arretees: number;
  dureeMs: number;
  /** Appels au moteur (plusieurs par demande découpée ou à outils). */
  appels: number;
  entree: number;
  sortie: number;
  /** Appels dont les jetons sont estimés et non rapportés par le moteur. */
  estimes: number;
}

const zero = (): Chiffres => ({ demandes: 0, erreurs: 0, arretees: 0, dureeMs: 0, appels: 0, entree: 0, sortie: 0, estimes: 0 });

function ajouter(a: Chiffres, b: Chiffres): void {
  a.demandes += b.demandes;
  a.erreurs += b.erreurs;
  a.arretees += b.arretees;
  a.dureeMs += b.dureeMs;
  a.appels += b.appels;
  a.entree += b.entree;
  a.sortie += b.sortie;
  a.estimes += b.estimes;
}

/** Un nombre lu du magasin : entier positif, sinon zéro (une ligne abîmée ne fausse pas un total). */
const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

/** Les chiffres d'une ligne, surface par surface ; une ligne ancienne est rendue sous `AVANT_RELEVE`. */
function parSurfaces(ligne: Ligne): [SurfaceRendue, Chiffres][] {
  if (ligne.surfaces && typeof ligne.surfaces === "object") {
    const rendu: [SurfaceRendue, Chiffres][] = [];
    for (const [surface, c] of Object.entries(ligne.surfaces)) {
      if (!estSurface(surface) || !c || typeof c !== "object") continue;
      rendu.push([
        surface,
        { demandes: n(c.demandes), erreurs: n(c.erreurs), arretees: n(c.arretees), dureeMs: n(c.dureeMs), appels: n(c.appels), entree: n(c.entree), sortie: n(c.sortie), estimes: n(c.estimes) },
      ]);
    }
    return rendu;
  }
  const f = fusion(ligne);
  return [[AVANT_RELEVE, { ...zero(), appels: n(f.requetes), entree: n(f.entree), sortie: n(f.sortie), estimes: n(f.requetesEstimees) }]];
}

/** Une ligne du détail : de quoi écrire le CSV. Aucun texte venu d'une conversation. */
export interface LigneDetail extends Chiffres {
  jour: string;
  compte: string;
  modele: string;
  origine: Origine | null;
  surface: SurfaceRendue;
}

export interface Tableau {
  periode: PeriodeTableau;
  du: string;
  au: string;
  totaux: Chiffres & {
    /** Comptes de personnes qui ont fait au moins un appel ou une demande (ni employés, ni « sans séance »). */
    comptesActifs: number;
  };
  /** Par compte : l'identifiant ; le nom est ajouté par la route, qui connaît les comptes. */
  personnes: (Chiffres & { compte: string })[];
  modeles: (Chiffres & { uid: string; nom: string; service?: string; origine: Origine | null })[];
  surfaces: (Chiffres & { surface: SurfaceRendue })[];
  jours: { jour: string; demandes: number; entree: number; sortie: number }[];
  /** Le registre n'a pas pu être lu : rien n'est rendu comme s'il était vide. */
  illisible: boolean;
  conservationJours: number;
  lignesMax: number;
  /** Des jours ont été retirés pour tenir la borne de taille : le premier jour gardé. */
  retireAvant?: string;
  /** Le premier jour où les demandes sont comptées (surfaces relevées), sur la période. */
  demandesDepuis?: string;
}

/**
 * Le tableau d'usage, pour un compte (`comptes` d'un élément) ou pour toute
 * l'instance (`comptes` absent). Le filtre est posé par la route, d'après la
 * séance et le rôle, jamais d'après un paramètre de l'adresse.
 */
export async function tableau(
  periode: PeriodeTableau,
  options: { comptes?: readonly string[]; detail?: boolean; estEmploye?: (compte: string) => boolean } = {},
): Promise<Tableau & { detail?: LigneDetail[] }> {
  await charger();
  const illisible = registre === null;
  const jours = registre?.jours ?? {};
  const maintenant = new Date();
  const au = jourDe(maintenant);
  const du = jourDe(joursAvant(maintenant, JOURS_DE[periode] - 1));
  const garde = options.comptes ? new Set(options.comptes) : null;

  const serie: Tableau["jours"] = [];
  for (let d = joursAvant(maintenant, 0); jourDe(d) >= du; d = joursAvant(d, 1)) {
    serie.unshift({ jour: jourDe(d), demandes: 0, entree: 0, sortie: 0 });
  }
  const indexJour = new Map(serie.map((p, i) => [p.jour, i]));

  const totaux = zero();
  const parPersonne = new Map<string, Chiffres>();
  const parModele = new Map<string, Chiffres & { origine: Origine | null }>();
  const parSurface = new Map<SurfaceRendue, Chiffres>();
  const detail: LigneDetail[] = [];
  let demandesDepuis: string | undefined;

  for (const jour of Object.keys(jours).sort()) {
    const i = indexJour.get(jour);
    if (i === undefined) continue;
    const parCompte = jours[jour];
    if (!parCompte || typeof parCompte !== "object") continue;
    for (const [compte, lignes] of Object.entries(parCompte)) {
      if (garde && !garde.has(compte)) continue;
      if (!lignes || typeof lignes !== "object") continue;
      for (const [uid, ligne] of Object.entries(lignes)) {
        if (!estLigne(ligne)) continue;
        const origine = uid === SANS_MODELE ? null : (ligne.origine ?? (ligne.local ? "local" : null));
        for (const [surface, c] of parSurfaces(ligne)) {
          if (surface !== AVANT_RELEVE && !demandesDepuis) demandesDepuis = jour;
          ajouter(totaux, c);
          const point = serie[i]!;
          point.demandes += c.demandes;
          point.entree += c.entree;
          point.sortie += c.sortie;
          const p = parPersonne.get(compte) ?? zero();
          ajouter(p, c);
          parPersonne.set(compte, p);
          const m = parModele.get(uid) ?? { ...zero(), origine };
          ajouter(m, c);
          if (!m.origine && origine) m.origine = origine;
          parModele.set(uid, m);
          const s = parSurface.get(surface) ?? zero();
          ajouter(s, c);
          parSurface.set(surface, s);
          if (options.detail) detail.push({ jour, compte, modele: uid, origine, surface, ...c });
        }
      }
    }
  }

  const parVolume = <T extends Chiffres>(a: T, b: T) => b.entree + b.sortie - (a.entree + a.sortie) || b.demandes - a.demandes;
  const estEmploye = options.estEmploye ?? ((c: string) => c.startsWith("employe:"));
  const comptesActifs = [...parPersonne.entries()].filter(
    ([c, v]) => c !== SANS_SEANCE && !estEmploye(c) && (v.appels > 0 || v.demandes > 0),
  ).length;

  return {
    periode,
    du,
    au,
    totaux: { ...totaux, comptesActifs },
    personnes: [...parPersonne.entries()].map(([compte, c]) => ({ compte, ...c })).sort(parVolume),
    modeles: [...parModele.entries()]
      .map(([uid, c]) => ({ uid, ...(uid === SANS_MODELE ? { nom: SANS_MODELE } : designation(uid)), ...c }))
      .sort(parVolume),
    surfaces: [...parSurface.entries()].map(([surface, c]) => ({ surface, ...c })).sort(parVolume),
    jours: serie,
    illisible,
    conservationJours: CONSERVATION_JOURS,
    lignesMax: LIGNES_MAX,
    ...(registre?.retireAvant && registre.retireAvant > du ? { retireAvant: registre.retireAvant } : {}),
    ...(demandesDepuis ? { demandesDepuis } : {}),
    ...(options.detail ? { detail } : {}),
  };
}

/** Compte rangé sans séance (jeton d'instance seul) : nommé par l'écran, jamais attribué à quelqu'un. */
export const COMPTE_SANS_SEANCE = SANS_SEANCE;
/** Modèle d'une demande refusée avant tout choix de modèle. */
export const MODELE_AUCUN = SANS_MODELE;

/**
 * Le détail en CSV (séparateur virgule, UTF-8 avec BOM pour les tableurs).
 *
 * Une cellule qui commence par `=`, `+`, `-`, `@`, une tabulation ou un retour
 * est préfixée d'une apostrophe : un nom de compte comme « =HYPERLINK(…) »
 * deviendrait sinon une formule à l'ouverture dans un tableur (injection CSV).
 */
export function enCsv(detail: readonly LigneDetail[], nomDe: (compte: string) => string): string {
  const cellule = (v: string | number | null): string => {
    if (v === null) return "";
    if (typeof v === "number") return String(v);
    const sur = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(sur) ? `"${sur.replace(/"/g, '""')}"` : sur;
  };
  const entete = ["jour", "personne", "compte", "modele", "origine", "surface", "demandes", "erreurs", "arretees", "duree_ms", "appels_moteur", "jetons_entree", "jetons_sortie", "appels_estimes"];
  const lignes = [entete.join(",")];
  for (const l of [...detail].sort((a, b) => a.jour.localeCompare(b.jour) || a.compte.localeCompare(b.compte) || a.modele.localeCompare(b.modele))) {
    lignes.push(
      [l.jour, nomDe(l.compte), l.compte, l.modele, l.origine, l.surface, l.demandes, l.erreurs, l.arretees, l.dureeMs, l.appels, l.entree, l.sortie, l.estimes]
        .map(cellule)
        .join(","),
    );
  }
  return "\uFEFF" + lignes.join("\r\n") + "\r\n";
}
