import { createHash, randomBytes } from "node:crypto";
import { db, enFileDeCollection } from "./db.ts";
import { journaliser } from "./audit.ts";
import { models, resolve } from "./router.ts";
import { CONSIGNES_CODE } from "./allegementCode.ts";
import { AGENT_PETIT } from "./petitsModeles.ts";
import { t, tf } from "./langue.ts";
import type { ModelInfo } from "./types.ts";

/**
 * Sous-agents personnalisés de l'écran Code (14/12/2026).
 *
 * L'agent de code (OpenCode) confie déjà des sous-tâches à ses deux
 * sous-agents livrés, `general` et `explore` (outil `task`). Chacun peut
 * désormais décrire les siens dans Helix : un nom, une description (c'est elle
 * que l'agent principal lit pour décider de lui confier une tâche), une
 * consigne, les outils permis, et un modèle.
 *
 * ── Définis dans Helix, jamais par le projet ────────────────────────────────
 *
 * OpenCode sait lire des agents dans le dossier du projet
 * (`.opencode/agent/*.md`) ; c'est coupé (`OPENCODE_DISABLE_PROJECT_CONFIG`,
 * test d'intrusion du 27/09/2026 : un dépôt cloné ne doit apporter ni agent,
 * ni greffon, ni droit). Les sous-agents de cette page passent par la seule
 * configuration qu'écrit la passerelle (opencode.ts, `writeConfig`).
 *
 * ── Ce qu'OpenCode 1.18.32 en fait, lu dans son code ────────────────────────
 *
 * (Binaire posé par Helix, `opencode --version` : 1.18.32 ; lu dans le code
 * embarqué le 14/12/2026.)
 *  - `agent.<nom>` accepte `mode` (« subagent », « primary », « all »),
 *    `description`, `prompt`, `model` (« fournisseur/modèle »), `variant`,
 *    `temperature`, `top_p`, `steps`, `hidden`, `permission`, `disable`
 *    (service `Agent.state`). Un agent inconnu part des droits par défaut
 *    d'OpenCode (`"*": "allow"`), puis reçoit ceux de la configuration
 *    globale, puis les siens : la **dernière** règle qui correspond l'emporte
 *    (`Permission.evaluate`, `findLast`).
 *  - L'outil `task` demande la permission `task` avec le nom du sous-agent
 *    pour motif, aux droits de l'agent qui l'appelle : un sous-agent refusé
 *    (`deny`) ne se lance pas. Et la liste des sous-agents écrite dans la
 *    description de `task` ne garde que ceux que l'agent appelant a le droit
 *    de lancer (`ToolRegistry.describeTask`).
 *  - `edit`, `write` et `apply_patch` demandent tous la permission `edit`,
 *    avec le chemin relatif au projet pour motif ; un outil dont la dernière
 *    règle est `deny` sur `*` disparaît de ceux proposés au modèle
 *    (`Permission.disabled`). Les motifs sont des jokers où `*` couvre aussi
 *    les « / » (`Wildcard.match`) : `*.md` vaut pour `docs/guide.md`.
 *  - Un sous-agent sans modèle prend celui du message qui l'a lancé.
 *
 * ── Un serveur pour toute l'instance, des sous-agents pour chacun ───────────
 *
 * Un seul OpenCode sert toutes les personnes de l'instance, et il ne lit sa
 * configuration qu'au démarrage. Les sous-agents de tous y sont donc écrits,
 * chacun sous un nom propre à son auteur (`relecteur-u1a2b3c4d`) ; l'agent
 * principal de chacun (`helix-code-u1a2b3c4d`, les consignes de `build`) n'a
 * le droit de lancer que `general`, `explore` et ses sous-agents à lui.
 * `build` n'en lance aucun personnalisé. Ainsi l'agent d'une personne ne voit
 * jamais la description ni le nom des sous-agents d'une autre.
 *
 * ── La barrière d'approbation reste entière ─────────────────────────────────
 *
 * Un outil non coché est `deny` pour ce sous-agent. Un outil coché ne reçoit
 * **rien** de plus : il garde la règle de la configuration globale (`ask`,
 * tranchée à chaque demande par la barrière de Helix selon le niveau de
 * l'instance ; les connecteurs `helix_*`, que la passerelle soumet elle-même à
 * la barrière, outilsCode.ts). Jamais `allow` sur un outil d'action. Un
 * sous-agent ne lance pas lui-même de sous-agent (`task: deny`).
 *
 * ── La mémoire d'un poste de 16 Go ─────────────────────────────────────────
 *
 * Un sous-agent prend le modèle de la session, ou un modèle **distant**.
 * Jamais un autre modèle de cette machine : l'agent principal attend le
 * sous-agent, LM Studio chargerait le second modèle à côté du premier, ou le
 * déchargerait puis le rechargerait à chaque aller-retour (`faireLaPlace`,
 * backends.ts, ne décharge jamais un modèle en train de répondre : deux
 * sous-agents en parallèle chargeraient les deux ensemble). Sur un Mac de
 * 16 Go, deux modèles de 8 milliards de paramètres saturent la mémoire (le
 * poste se fige, constaté le 30/09/2026 avec trop de travaux en parallèle).
 * Une file d'un seul modèle local à la fois aurait fait attendre l'agent
 * principal sur son propre sous-agent : refuser à l'écran, avec la raison, est
 * plus simple et plus honnête. Les modèles distants peuvent tourner en
 * parallèle.
 *
 * Collection interne, chiffrée (db.ts), bornée, dans l'export et l'effacement
 * du compte (export.ts, effacement.ts).
 */

export const OUTILS_SOUS_AGENT = ["lire", "chercher", "modifier", "commandes", "web", "connecteurs"] as const;
export type OutilSousAgent = (typeof OUTILS_SOUS_AGENT)[number];

export interface SousAgentCode {
  id: string;
  ownerId: string;
  /** Identifiant sûr (a-z, 0-9, tirets), unique pour son auteur. */
  nom: string;
  description: string;
  consigne: string;
  outils: OutilSousAgent[];
  /** Extensions auxquelles l'écriture est limitée (« md ») ; vide : tout le projet. N'a de sens qu'avec « modifier ». */
  extensions: string[];
  /** `uid` d'un modèle distant ; absent : celui de la session. */
  modele?: string;
  /** Clé de l'exemple d'où il vient. */
  exemple?: string;
  createdAt: string;
  updatedAt: string;
}

type Resultat<T> = { ok: true; valeur: T } | { ok: false; statut: number; message: string };

const COLLECTION = "sousAgentsCode";

/*
 * Bornes. La description part au modèle à chaque demande de la session (dans
 * la description de `task`) : 300 caractères suffisent à dire quand s'en
 * servir. La consigne est relue à chaque appel du sous-agent : 6 000
 * caractères, une page et demie. Vingt par compte : au-delà, l'agent principal
 * lit une longue liste à chaque demande pour en choisir un.
 */
export const BORNES = { nom: 40, description: 300, consigne: 6000, parCompte: 20, extensions: 10 } as const;

/**
 * Noms que personne ne prend : les agents d'OpenCode (`build`, `plan`, ses
 * deux sous-agents, ses agents cachés de titre, résumé et compaction) et celui
 * de Helix pour les petits modèles. Le nom écrit chez OpenCode porte de toute
 * façon le suffixe de son auteur et ne peut pas les écraser ; les refuser
 * évite qu'une personne croie avoir remplacé `explore`.
 */
export const NOMS_RESERVES: readonly string[] = ["build", "plan", "general", "explore", "compaction", "title", "summary", AGENT_PETIT];

const NOM = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EXTENSION = /^[a-z0-9]{1,10}$/;

/* ------------------------------ noms chez OpenCode ------------------------------ */

/** Huit chiffres hexadécimaux tirés du compte : stables, sans dire qui il est. */
export function empreinteCompte(userId: string): string {
  return createHash("sha256").update(`helix-sous-agents:${userId}`).digest("hex").slice(0, 8);
}

/** Le nom du sous-agent chez OpenCode : le sien, suivi de son auteur. */
export const cleOpenCode = (s: Pick<SousAgentCode, "nom" | "ownerId">): string => `${s.nom}-u${empreinteCompte(s.ownerId)}`;

/** L'agent principal d'une personne qui a des sous-agents. */
export const agentPrincipalDe = (userId: string): string => `helix-code-u${empreinteCompte(userId)}`;

/** Le nom affiché d'un sous-agent à partir de son nom chez OpenCode (écran : src/lib/code.ts fait de même). */
export function nomAffiche(cle: string): string | undefined {
  return /^([a-z0-9]+(?:-[a-z0-9]+)*)-u[0-9a-f]{8}$/.exec(cle)?.[1];
}

/* -------------------------------- configuration -------------------------------- */

/** Les sous-agents que lancent tous les agents principaux, livrés avec OpenCode. */
const SOUS_AGENTS_LIVRES = { general: "allow", explore: "allow" } as const;

/**
 * Permission `task` d'un agent principal : `general`, `explore`, et les
 * sous-agents de son auteur. Rien d'autre (`"*": "deny"` d'abord : la
 * dernière règle qui correspond l'emporte).
 */
export function tachesPermises(cles: string[] = []): Record<string, "allow" | "deny"> {
  return { "*": "deny", ...SOUS_AGENTS_LIVRES, ...Object.fromEntries(cles.map((c) => [c, "allow" as const])) };
}

/**
 * Les droits d'un sous-agent, à ajouter après ceux de la configuration
 * globale. Un outil décoché : `deny`. Un outil coché : aucune règle (la
 * globale s'applique), sauf l'écriture limitée à des extensions, où seul le
 * reste du projet est refusé et les extensions gardent `ask`. Aucune valeur
 * `allow` ne sort d'ici : c'est contrôlé par la batterie de sécurité.
 */
export function droitsSousAgent(s: Pick<SousAgentCode, "outils" | "extensions">): Record<string, string | Record<string, string>> {
  const a = new Set(s.outils);
  const d: Record<string, string | Record<string, string>> = {
    // Pas de sous-agent de sous-agent, pas de liste de tâches à lui, aucune question en attente.
    task: "deny",
    todowrite: "deny",
    todoread: "deny",
  };
  const refuser = (...cles: string[]) => {
    for (const c of cles) d[c] = "deny";
  };
  if (!a.has("lire")) refuser("read", "list");
  if (!a.has("chercher")) refuser("glob", "grep", "lsp");
  if (!a.has("modifier")) refuser("edit", "write", "apply_patch");
  else if (s.extensions.length) {
    const limite = { "*": "deny", ...Object.fromEntries(s.extensions.map((e) => [`*.${e}`, "ask"])) };
    for (const c of ["edit", "write", "apply_patch"]) d[c] = { ...limite };
  }
  if (!a.has("commandes")) refuser("bash");
  if (!a.has("web")) refuser("webfetch", "websearch", "codesearch");
  if (!a.has("connecteurs")) refuser("helix_*");
  return d;
}

/**
 * La consigne d'un sous-agent : les règles de Helix d'abord (sécurité, dossier
 * du projet, approbations : CONSIGNES_CODE), puis celle de son auteur. Elle
 * remplace celle d'OpenCode, comme pour `build` et `general`.
 */
export function consigneOpenCode(s: Pick<SousAgentCode, "consigne">): string {
  return `${CONSIGNES_CODE}\n\nYou are a sub-agent: do the task you are given, then answer with one message for the agent that called you.\n\nInstructions from the user for this sub-agent:\n${s.consigne}`;
}

export interface AgentsPersonnels {
  /** Entrées à ajouter à `agent` dans la configuration d'OpenCode. */
  agent: Record<string, Record<string, unknown>>;
  /** Agent principal de chaque personne qui a des sous-agents. */
  principaux: Record<string, string>;
  /** Empreinte de ce qui est écrit : change dès qu'un sous-agent change. */
  signature: string;
}

/**
 * Pur : de la liste des sous-agents à ce qu'en lit OpenCode. `modeleDe` rend
 * le nom du modèle chez OpenCode (`helix/<id>`) d'un sous-agent qui en a un et
 * dont le modèle est servi, sinon rien (il suit alors la session).
 */
export function construireAgents(liste: SousAgentCode[], modeleDe: (s: SousAgentCode) => string | undefined = () => undefined): AgentsPersonnels {
  const agent: Record<string, Record<string, unknown>> = {};
  const parCompte = new Map<string, string[]>();
  const tries = [...liste].sort((a, b) => a.ownerId.localeCompare(b.ownerId) || a.nom.localeCompare(b.nom));
  for (const s of tries) {
    if (!NOM.test(s.nom) || NOMS_RESERVES.includes(s.nom)) continue;
    const cle = cleOpenCode(s);
    const modele = modeleDe(s);
    agent[cle] = {
      mode: "subagent",
      description: s.description,
      prompt: consigneOpenCode(s),
      ...(modele ? { model: modele } : {}),
      permission: droitsSousAgent(s),
    };
    parCompte.set(s.ownerId, [...(parCompte.get(s.ownerId) ?? []), cle]);
  }
  const principaux: Record<string, string> = {};
  for (const [ownerId, cles] of parCompte) {
    const nom = agentPrincipalDe(ownerId);
    principaux[ownerId] = nom;
    // Les consignes et les droits de `build`, plus le droit de lancer ses propres sous-agents.
    agent[nom] = {
      mode: "primary",
      hidden: true,
      description: "Coding agent of one person of this instance, with their own sub-agents.",
      prompt: CONSIGNES_CODE,
      permission: { task: tachesPermises(cles) },
    };
  }
  const signature = createHash("sha256").update(JSON.stringify(agent)).digest("hex").slice(0, 16);
  return { agent, principaux, signature };
}

/* ------------------------------------ magasin ----------------------------------- */

async function charger(): Promise<SousAgentCode[]> {
  const v = await db().read(COLLECTION);
  return Array.isArray(v) ? (v as SousAgentCode[]) : [];
}

const enFile = <T>(travail: () => Promise<T>) => enFileDeCollection(COLLECTION, travail);

/** Une ligne, sans caractère de contrôle. */
function ligne(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

/** Texte : retours à la ligne et tabulations gardés, le reste des caractères de contrôle retiré. */
function texte(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
}

/** Un modèle distant que cette personne peut utiliser, ou la raison du refus. */
export function verdictModele(m: Pick<ModelInfo, "backendKind" | "origine"> | undefined): "local" | "distant" | "inconnu" {
  if (!m) return "inconnu";
  return m.backendKind === "lmstudio" || m.backendKind === "llamacpp" || m.backendKind === "exo" ? "local" : "distant";
}

async function lireModele(brut: unknown, userId: string): Promise<Resultat<string | undefined>> {
  if (brut === undefined || brut === null || brut === "") return { ok: true, valeur: undefined };
  if (typeof brut !== "string" || brut.length > 300) return { ok: false, statut: 400, message: t("Modèle illisible.") };
  const choix = await resolve({ model: brut, acces: userId });
  if ("error" in choix) return { ok: false, statut: 400, message: choix.error };
  if (verdictModele(choix.model) === "local") {
    return {
      ok: false,
      statut: 400,
      message: t("Un sous-agent ne peut pas prendre un autre modèle de cette machine : deux modèles chargés ensemble saturent la mémoire d'un poste ordinaire. Gardez « Celui de la session », ou choisissez un modèle distant."),
    };
  }
  return { ok: true, valeur: choix.model.uid };
}

/**
 * Tout le contenu vérifié. Trop long : refusé (413), jamais coupé en silence.
 * `avant` : les champs absents gardent leur valeur.
 */
async function lireContenu(
  brut: Record<string, unknown>,
  userId: string,
  avant?: SousAgentCode,
): Promise<Resultat<Pick<SousAgentCode, "nom" | "description" | "consigne" | "outils" | "extensions" | "modele">>> {
  const nom = brut.nom === undefined && avant ? avant.nom : typeof brut.nom === "string" ? brut.nom.trim() : "";
  const description = brut.description === undefined && avant ? avant.description : ligne(brut.description);
  const consigne = brut.consigne === undefined && avant ? avant.consigne : texte(brut.consigne);
  if (!nom) return { ok: false, statut: 400, message: t("Donnez un nom au sous-agent.") };
  if (nom.length > BORNES.nom || !NOM.test(nom)) {
    return { ok: false, statut: 400, message: tf("Le nom s'écrit en minuscules sans accent, chiffres et tirets, {0} caractères au plus (par exemple « relecteur »).", BORNES.nom) };
  }
  if (NOMS_RESERVES.includes(nom) || nom.startsWith("helix")) {
    return { ok: false, statut: 400, message: tf("« {0} » est réservé à l'agent de code : choisissez un autre nom.", nom) };
  }
  if (!description) return { ok: false, statut: 400, message: t("Décrivez quand l'agent doit faire appel à ce sous-agent.") };
  if ([...description].length > BORNES.description) return { ok: false, statut: 413, message: tf("La description dépasse {0} caractères.", BORNES.description) };
  if (!consigne) return { ok: false, statut: 400, message: t("La consigne du sous-agent est vide.") };
  if (consigne.length > BORNES.consigne) return { ok: false, statut: 413, message: tf("La consigne dépasse {0} caractères.", BORNES.consigne) };

  let outils: OutilSousAgent[];
  if (brut.outils === undefined && avant) outils = avant.outils;
  else {
    if (!Array.isArray(brut.outils) || brut.outils.some((o) => !(OUTILS_SOUS_AGENT as readonly unknown[]).includes(o))) {
      return { ok: false, statut: 400, message: t("Liste d'outils illisible.") };
    }
    outils = OUTILS_SOUS_AGENT.filter((o) => (brut.outils as unknown[]).includes(o));
  }
  let extensions: string[];
  if (brut.extensions === undefined && avant) extensions = avant.extensions;
  else {
    const liste = Array.isArray(brut.extensions) ? brut.extensions : [];
    const propres = [...new Set(liste.map((e) => (typeof e === "string" ? e.trim().replace(/^\*?\./, "").toLowerCase() : "")))];
    if (propres.some((e) => !EXTENSION.test(e))) return { ok: false, statut: 400, message: t("Une extension s'écrit en lettres et chiffres, sans point (par exemple « md »).") };
    if (propres.length > BORNES.extensions) return { ok: false, statut: 400, message: tf("{0} extensions au plus.", BORNES.extensions) };
    extensions = propres;
  }
  if (!outils.includes("modifier")) extensions = [];

  let modele: string | undefined;
  if (brut.modele === undefined && avant) modele = avant.modele;
  else {
    const lu = await lireModele(brut.modele, userId);
    if (!lu.ok) return lu;
    modele = lu.valeur;
  }
  return { ok: true, valeur: { nom, description, consigne, outils, extensions, ...(modele ? { modele } : {}) } };
}

/** Ses sous-agents, par nom. */
export async function lister(userId: string): Promise<SousAgentCode[]> {
  return (await charger()).filter((s) => s.ownerId === userId).sort((a, b) => a.nom.localeCompare(b.nom));
}

export function creer(brut: Record<string, unknown>, userId: string): Promise<Resultat<SousAgentCode>> {
  return enFile(async () => {
    const contenu = await lireContenu(brut, userId);
    if (!contenu.ok) return contenu;
    const liste = await charger();
    const siens = liste.filter((s) => s.ownerId === userId);
    if (siens.length >= BORNES.parCompte) {
      return { ok: false, statut: 409, message: tf("Vous avez déjà {0} sous-agents : supprimez-en un avant d'en ajouter.", BORNES.parCompte) };
    }
    if (siens.some((s) => s.nom === contenu.valeur.nom)) {
      return { ok: false, statut: 409, message: tf("Vous avez déjà un sous-agent « {0} ».", contenu.valeur.nom) };
    }
    const maintenant = new Date().toISOString();
    const exemple = typeof brut.exemple === "string" && /^[a-z0-9-]{1,40}$/.test(brut.exemple) ? brut.exemple : undefined;
    const s: SousAgentCode = {
      id: `sag_${randomBytes(9).toString("base64url")}`,
      ownerId: userId,
      ...contenu.valeur,
      ...(exemple ? { exemple } : {}),
      createdAt: maintenant,
      updatedAt: maintenant,
    };
    await db().write(COLLECTION, [...liste, s]);
    // Des faits, jamais la consigne : elle peut nommer un client ou un projet.
    journaliser("code.sous_agent_cree", userId, { sousAgent: s.id, nom: s.nom, outils: s.outils, modele: s.modele ? "distant" : "session" });
    return { ok: true, valeur: s };
  });
}

/** Seul son auteur le modifie ; celui d'un autre répond 404, comme s'il n'existait pas. */
export function modifier(id: string, brut: Record<string, unknown>, userId: string): Promise<Resultat<SousAgentCode>> {
  return enFile(async () => {
    const liste = await charger();
    const s = liste.find((x) => x.id === id && x.ownerId === userId);
    if (!s) return { ok: false, statut: 404, message: t("Sous-agent introuvable.") };
    const contenu = await lireContenu(brut, userId, s);
    if (!contenu.ok) return contenu;
    if (contenu.valeur.nom !== s.nom && liste.some((x) => x.ownerId === userId && x.id !== id && x.nom === contenu.valeur.nom)) {
      return { ok: false, statut: 409, message: tf("Vous avez déjà un sous-agent « {0} ».", contenu.valeur.nom) };
    }
    const nouveau: SousAgentCode = { ...s, ...contenu.valeur, updatedAt: new Date().toISOString() };
    // Revenu à « celui de la session » : l'ancien modèle ne reste pas.
    if (!contenu.valeur.modele) delete nouveau.modele;
    await db().write(COLLECTION, liste.map((x) => (x.id === id ? nouveau : x)));
    journaliser("code.sous_agent_modifie", userId, { sousAgent: id, nom: nouveau.nom, outils: nouveau.outils, modele: nouveau.modele ? "distant" : "session" });
    return { ok: true, valeur: nouveau };
  });
}

export function supprimer(id: string, userId: string): Promise<Resultat<null>> {
  return enFile(async () => {
    const liste = await charger();
    const s = liste.find((x) => x.id === id && x.ownerId === userId);
    if (!s) return { ok: false, statut: 404, message: t("Sous-agent introuvable.") };
    await db().write(COLLECTION, liste.filter((x) => x.id !== id));
    journaliser("code.sous_agent_supprime", userId, { sousAgent: id, nom: s.nom });
    return { ok: true, valeur: null };
  });
}

/** Pour l'export de ses données. */
export async function sousAgentsDe(userId: string): Promise<SousAgentCode[]> {
  return (await charger()).filter((s) => s.ownerId === userId);
}

/** Effacement d'un compte : ses sous-agents partent. */
export function oublierSousAgentsDe(userId: string): Promise<number> {
  return enFile(async () => {
    const liste = await charger();
    const reste = liste.filter((s) => s.ownerId !== userId);
    if (reste.length !== liste.length) await db().write(COLLECTION, reste);
    return liste.length - reste.length;
  });
}

/**
 * Modèles qu'on peut donner à un sous-agent : ceux, distants, que cette
 * personne peut utiliser pour le code ou le Chat. Pour le sélecteur de l'écran.
 */
export async function modelesProposes(userId: string): Promise<{ uid: string; nom: string; fournisseur: string }[]> {
  return (await models())
    .filter((m) => (!m.proprietaire || m.proprietaire === userId) && verdictModele(m) === "distant" && (m.roles.includes("code") || m.roles.includes("chat")))
    .map((m) => ({ uid: m.uid, nom: m.id, fournisseur: m.backendLabel }));
}

/* ----------------------------- ce qu'OpenCode a lu ----------------------------- */

/**
 * Ce qu'a lu l'OpenCode en marche (sa configuration n'est relue qu'au
 * démarrage) : l'agent principal de chacun n'est demandé que s'il y figure,
 * sans quoi la demande échouerait (« Agent not found »).
 */
let ecrits: AgentsPersonnels = { agent: {}, principaux: {}, signature: "" };

/**
 * Prépare les sous-agents pour la configuration d'OpenCode. `servis` : les
 * modèles écrits dans la configuration (`helix/<id>`). Un modèle qui n'y est
 * plus (clé retirée, service éteint) : le sous-agent suit la session. Un
 * magasin illisible : aucun sous-agent personnalisé, et la raison au journal ;
 * jamais une liste vide écrite à sa place.
 */
export async function preparerAgents(servis: Set<string>): Promise<AgentsPersonnels> {
  let liste: SousAgentCode[];
  try {
    liste = await charger();
  } catch (err) {
    console.warn(`[code] sous-agents illisibles, aucun n'est proposé à l'agent : ${err instanceof Error ? err.message : String(err)}`);
    return { agent: {}, principaux: {}, signature: "illisible" };
  }
  const tous = liste.some((s) => s.modele) ? await models().catch(() => [] as ModelInfo[]) : [];
  return construireAgents(liste, (s) => {
    if (!s.modele) return undefined;
    const m = tous.find((x) => x.uid === s.modele && (!x.proprietaire || x.proprietaire === s.ownerId));
    return m && verdictModele(m) === "distant" && servis.has(m.id) ? `helix/${m.id}` : undefined;
  });
}

export function noterAgentsEcrits(a: AgentsPersonnels): void {
  ecrits = a;
}

export const signatureEcrite = (): string => ecrits.signature;

/** L'agent principal à demander pour cette personne, s'il est dans la configuration lue. */
export function agentPrincipalEcrit(userId: string | undefined): string | undefined {
  return userId ? ecrits.principaux[userId] : undefined;
}
