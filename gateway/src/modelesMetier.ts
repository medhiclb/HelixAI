import { createHash, randomBytes } from "node:crypto";
import { db, enFileDeCollection } from "./db.ts";
import { journaliser } from "./audit.ts";
import { publicAccounts } from "./accounts.ts";
import { competenceAcceptable } from "./competencesRegles.ts";
import * as consignes from "./consignes.ts";
import { langue, t, tf } from "./langue.ts";
import { BORNES_MODELE, langueDuModele, problemeModele, identifiantModeleValide, PROFESSIONS_MODELES, type ModeleMetier } from "./modelesMetierRegles.ts";
import assistantRh from "../../catalogue/modeles/assistant-rh.json" with { type: "json" };
import compteRenduReunion from "../../catalogue/modeles/compte-rendu-reunion.json" with { type: "json" };
import courrielsClients from "../../catalogue/modeles/courriels-clients.json" with { type: "json" };
import devisFactures from "../../catalogue/modeles/devis-factures.json" with { type: "json" };
import juridiqueSimple from "../../catalogue/modeles/juridique-simple.json" with { type: "json" };
import suiviCommercial from "../../catalogue/modeles/suivi-commercial.json" with { type: "json" };
import supportClient from "../../catalogue/modeles/support-client.json" with { type: "json" };
import veille from "../../catalogue/modeles/veille.json" with { type: "json" };
// Outils par profession (15/12/2026).
import architecteCctp from "../../catalogue/modeles/architecte-cctp.json" with { type: "json" };
import architecteChantier from "../../catalogue/modeles/architecte-chantier.json" with { type: "json" };
import architecteAppelOffres from "../../catalogue/modeles/architecte-appel-offres.json" with { type: "json" };
import architectePermis from "../../catalogue/modeles/architecte-permis.json" with { type: "json" };
import medecinCourrierConfrere from "../../catalogue/modeles/medecin-courrier-confrere.json" with { type: "json" };
import medecinSyntheseDossier from "../../catalogue/modeles/medecin-synthese-dossier.json" with { type: "json" };
import medecinConsultationDictee from "../../catalogue/modeles/medecin-consultation-dictee.json" with { type: "json" };
import medecinFichePatient from "../../catalogue/modeles/medecin-fiche-patient.json" with { type: "json" };
import avocatChronologie from "../../catalogue/modeles/avocat-chronologie.json" with { type: "json" };
import avocatTrameConclusions from "../../catalogue/modeles/avocat-trame-conclusions.json" with { type: "json" };
import avocatSynthesePieces from "../../catalogue/modeles/avocat-synthese-pieces.json" with { type: "json" };
import comptableLettreMission from "../../catalogue/modeles/comptable-lettre-mission.json" with { type: "json" };
import comptableRelancesPieces from "../../catalogue/modeles/comptable-relances-pieces.json" with { type: "json" };
import comptableSyntheseBilan from "../../catalogue/modeles/comptable-synthese-bilan.json" with { type: "json" };
import immobilierAnnonce from "../../catalogue/modeles/immobilier-annonce.json" with { type: "json" };
import immobilierCompteRenduVisite from "../../catalogue/modeles/immobilier-compte-rendu-visite.json" with { type: "json" };
import immobilierDemandesLocataires from "../../catalogue/modeles/immobilier-demandes-locataires.json" with { type: "json" };
import artisanDevisDetaille from "../../catalogue/modeles/artisan-devis-detaille.json" with { type: "json" };
import artisanCompteRenduIntervention from "../../catalogue/modeles/artisan-compte-rendu-intervention.json" with { type: "json" };
import artisanPlanningChantier from "../../catalogue/modeles/artisan-planning-chantier.json" with { type: "json" };

/**
 * Outils métier, côté instance (14/12/2026). Règles et raisons :
 * modelesMetierRegles.ts.
 *
 * ── D'où viennent les outils ───────────────────────────────────────────────
 *
 * Des fichiers du dépôt, `catalogue/modeles/<id>.json`, embarqués dans la
 * passerelle au moment de la construire (esbuild les inclut comme n'importe
 * quel module JSON) : rien n'est téléchargé, rien n'est lu sur le disque à
 * l'exécution, et un outil métier ne change qu'avec une version d'Helix. Chaque
 * fichier est relu par `problemeModele` au premier usage ; celui qui n'y entre
 * pas n'est pas proposé, et le journal de la passerelle le dit.
 * `scripts/securite.mjs` vérifie que chaque fichier du dossier est importé ici.
 *
 * ── Ce qu'installer veut dire ──────────────────────────────────────────────
 *
 * Poser, avec les moyens ordinaires de l'instance, des briques ordinaires :
 *  - un agent (collection `agents`, synchronisée), comme si la personne
 *    l'avait créé dans l'écran des agents ;
 *  - des compétences (collection `competences`, synchronisée), allumées ;
 *  - des consignes enregistrées, par `consignes.creer` lui-même (mêmes bornes,
 *    même journal, même limite de 200 par compte).
 * Aucun connecteur n'est branché : l'outil les nomme, l'écran mène à la page
 * des connecteurs, et c'est la personne qui branche. Rien ne s'exécute, rien
 * ne part : tout ce qui est posé reste du texte, modifiable et supprimable
 * ensuite comme ce qu'on écrit soi-même.
 *
 * Les écritures dans `agents` et `competences` passent par la file de leur
 * collection (db.ts), la même que la synchronisation (index.ts) : un poste
 * qui envoie sa copie pendant ce temps reçoit 409, relit et fusionne (sync.ts),
 * l'ajout fait ici n'est pas écrasé.
 *
 * ── Portée ─────────────────────────────────────────────────────────────────
 *
 *  - `moi` : tout est personnel (agent et compétences « personnel »,
 *    consignes privées) ; chacun peut installer pour soi.
 *  - `instance` : tout est partagé à l'organisation, au nom de
 *    l'administrateur qui installe ; réservé aux administrateurs (roles.ts),
 *    comme décider de ce que voit toute l'équipe.
 *
 * ── Réinstaller, désinstaller ──────────────────────────────────────────────
 *
 * L'instance garde, pour chaque installation, ce qu'elle a posé et une
 * empreinte de chaque élément tel qu'il était posé (collection interne
 * `modelesMetier`). Réinstaller ne duplique rien : un élément encore là est
 * gardé tel quel, mis à jour s'il n'a pas été touché et que l'outil a changé
 * depuis, et seul un élément supprimé entre-temps est reposé. Désinstaller ne
 * retire que ce qui est encore identique à ce qui a été posé ; un élément
 * modifié (texte, nom, partage) est laissé à la personne, et la réponse dit
 * lequel. On ne retire jamais à quelqu'un ce qu'il a fait sien.
 */

const FICHIERS: [string, unknown][] = [
  ["devis-factures", devisFactures],
  ["courriels-clients", courrielsClients],
  ["assistant-rh", assistantRh],
  ["suivi-commercial", suiviCommercial],
  ["compte-rendu-reunion", compteRenduReunion],
  ["veille", veille],
  ["support-client", supportClient],
  ["juridique-simple", juridiqueSimple],
  // Par profession (15/12/2026) : rangés par section à l'écran, dans cet ordre.
  ["architecte-cctp", architecteCctp],
  ["architecte-chantier", architecteChantier],
  ["architecte-appel-offres", architecteAppelOffres],
  ["architecte-permis", architectePermis],
  ["medecin-courrier-confrere", medecinCourrierConfrere],
  ["medecin-synthese-dossier", medecinSyntheseDossier],
  ["medecin-consultation-dictee", medecinConsultationDictee],
  ["medecin-fiche-patient", medecinFichePatient],
  ["avocat-chronologie", avocatChronologie],
  ["avocat-trame-conclusions", avocatTrameConclusions],
  ["avocat-synthese-pieces", avocatSynthesePieces],
  ["comptable-lettre-mission", comptableLettreMission],
  ["comptable-relances-pieces", comptableRelancesPieces],
  ["comptable-synthese-bilan", comptableSyntheseBilan],
  ["immobilier-annonce", immobilierAnnonce],
  ["immobilier-compte-rendu-visite", immobilierCompteRenduVisite],
  ["immobilier-demandes-locataires", immobilierDemandesLocataires],
  ["artisan-devis-detaille", artisanDevisDetaille],
  ["artisan-compte-rendu-intervention", artisanCompteRenduIntervention],
  ["artisan-planning-chantier", artisanPlanningChantier],
];

let modeles: ModeleMetier[] | null = null;

/** Les outils métier acceptés, relus une fois. */
export function modelesMetier(): ModeleMetier[] {
  if (modeles) return modeles;
  const acceptes: ModeleMetier[] = [];
  for (const [nom, brut] of FICHIERS.slice(0, BORNES_MODELE.modeles)) {
    const probleme = problemeModele(brut, nom);
    if (probleme) console.log(`[outils-metier] ${nom} refusé : ${probleme}`);
    else acceptes.push(brut as ModeleMetier);
  }
  modeles = acceptes;
  return modeles;
}

export type Portee = "moi" | "instance";
type Genre = "agent" | "competence" | "consigne";

interface ElementPose {
  genre: Genre;
  cle: string;
  id: string;
  /** Empreinte de l'élément tel qu'il a été posé : contenu et partage. */
  empreinte: string;
}

export interface Installation {
  id: string;
  modele: string;
  version: string;
  portee: Portee;
  /** Qui l'a installé (pour `moi`, la personne même). */
  ownerId: string;
  langue: string;
  elements: ElementPose[];
  installeLe: string;
  misAJourLe: string;
}

export interface Qui {
  userId: string;
  groupes: string[];
  admin: boolean;
}

type Resultat<T> = { ok: true; valeur: T } | { ok: false; statut: number; message: string };

const COLLECTION = "modelesMetier";
const enFile = <T>(travail: () => Promise<T>) => enFileDeCollection(COLLECTION, travail);

/**
 * Lecture : une collection absente est vide ; une collection illisible arrête
 * tout (on n'écrit jamais une liste vide par-dessus ce qu'on n'a pas pu lire,
 * pertes du 20/09 et du 24/09).
 */
async function charger(): Promise<Installation[]> {
  const v = await db().read(COLLECTION);
  return Array.isArray(v) ? (v as Installation[]).filter((x) => x && typeof x.modele === "string" && Array.isArray(x.elements)) : [];
}

const empreinte = (valeurs: unknown[]) => createHash("sha256").update(JSON.stringify(valeurs)).digest("hex");
const empreinteConsigne = (c: { titre: string; texte: string; visibilite: string }) => empreinte(["consigne", c.titre, c.texte, c.visibilite]);
const empreinteCompetence = (c: Record<string, unknown>) => empreinte(["competence", c.nom, c.quand, c.instructions, c.fichiers ?? [], c.visibilite]);
// Une liste de groupes vide et une liste absente disent la même chose : un poste peut écrire l'une ou l'autre.
const groupesDe = (v: unknown) => (Array.isArray(v) && v.length > 0 ? v : []);
const empreinteAgent = (a: Record<string, unknown>) => empreinte(["agent", a.name, a.description, a.instructions, a.visibility, groupesDe(a.groupIds)]);

const tableau = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x)) : [];

/** Même forme que les identifiants des postes (src/lib/store/storage.ts, `newId`), préfixée. */
const nouvelId = () => `om${Date.now().toString(36)}${randomBytes(6).toString("hex")}`;

/** Ce que l'outil veut poser, dans une langue : une liste plate d'éléments. */
interface Voulu {
  genre: Genre;
  cle: string;
  /** Pour une consigne : titre, texte ; une compétence : nom, quand, instructions ; un agent : nom, description, instructions. */
  a: string;
  b: string;
  c: string;
}

function voulus(m: ModeleMetier, l: string): Voulu[] {
  const liste: Voulu[] = [];
  if (m.agent) liste.push({ genre: "agent", cle: "agent", a: m.agent.nom[l], b: m.agent.description[l], c: m.agent.instructions[l] });
  for (const x of m.competences) liste.push({ genre: "competence", cle: x.cle, a: x.nom[l], b: x.quand[l], c: x.instructions[l] });
  for (const x of m.consignes) liste.push({ genre: "consigne", cle: x.cle, a: x.titre[l], b: x.texte[l], c: "" });
  return liste;
}

/* ---- Lecture et écriture des briques ------------------------------------- */

/** L'empreinte actuelle d'un élément posé, ou `null` s'il n'existe plus. */
async function empreinteActuelle(e: ElementPose): Promise<string | null> {
  if (e.genre === "consigne") {
    const c = await consignes.consigneParId(e.id);
    return c ? empreinteConsigne(c) : null;
  }
  const liste = tableau(await db().read(e.genre === "agent" ? "agents" : "competences"));
  const x = liste.find((i) => i.id === e.id);
  if (!x) return null;
  return e.genre === "agent" ? empreinteAgent(x) : empreinteCompetence(x);
}

async function organisationDe(userId: string): Promise<string> {
  return (await publicAccounts()).find((c) => c.id === userId)?.organisationId ?? "org_default";
}

interface Contexte {
  qui: Qui;
  portee: Portee;
  modele: ModeleMetier;
  organisationId: string;
}

/** Pose un élément ; rend son identifiant et son empreinte, ou un message. */
async function poser(v: Voulu, x: Contexte): Promise<Resultat<{ id: string; empreinte: string }>> {
  const partage = x.portee === "instance";
  const maintenant = new Date().toISOString();
  const etiquette = { id: x.modele.id, cle: v.cle, version: x.modele.version };
  if (v.genre === "consigne") {
    const r = await consignes.creer({ titre: v.a, texte: v.b, visibilite: partage ? "organisation" : "prive" }, x.qui);
    return r.ok ? { ok: true, valeur: { id: r.valeur.id, empreinte: empreinteConsigne(r.valeur) } } : r;
  }
  if (v.genre === "competence") {
    const c: Record<string, unknown> = {
      id: nouvelId(),
      nom: v.a.trim(),
      quand: v.b.trim(),
      instructions: v.c.trim(),
      active: true,
      visibilite: partage ? "organisation" : "personnel",
      ownerId: x.qui.userId,
      organisationId: x.organisationId,
      createdAt: maintenant,
      updatedAt: maintenant,
      origine: "modele",
      modeleMetier: etiquette,
    };
    // Les bornes d'une compétence ordinaire : la synchronisation refuserait le reste (authz.ts).
    if (!competenceAcceptable(c)) return { ok: false, statut: 422, message: t("Cet outil métier ne tient pas dans les bornes d'une compétence. Rien n'a été installé.") };
    await enFileDeCollection("competences", async () => {
      const liste = tableau(await db().read("competences"));
      await db().write("competences", [c, ...liste]);
    });
    return { ok: true, valeur: { id: c.id as string, empreinte: empreinteCompetence(c) } };
  }
  const a: Record<string, unknown> = {
    id: nouvelId(),
    name: v.a.trim(),
    description: v.b.trim(),
    instructions: v.c.trim(),
    visibility: partage ? "organisation" : "personnel",
    hidePrompt: false,
    ownerId: x.qui.userId,
    organisationId: x.organisationId,
    toolsEnabled: true,
    createdAt: maintenant,
    updatedAt: maintenant,
    modeleMetier: etiquette,
  };
  await enFileDeCollection("agents", async () => {
    const liste = tableau(await db().read("agents"));
    await db().write("agents", [a, ...liste]);
  });
  return { ok: true, valeur: { id: a.id as string, empreinte: empreinteAgent(a) } };
}

/** Remplace le contenu d'un élément resté tel qu'il avait été posé (l'outil a changé depuis). */
async function mettreAJour(e: ElementPose, v: Voulu, x: Contexte): Promise<string | null> {
  if (e.genre === "consigne") {
    const r = await consignes.modifier(e.id, { titre: v.a, texte: v.b }, x.qui);
    return r.ok ? empreinteConsigne(r.valeur) : null;
  }
  const collection = e.genre === "agent" ? "agents" : "competences";
  return enFileDeCollection(collection, async () => {
    const liste = tableau(await db().read(collection));
    const i = liste.findIndex((o) => o.id === e.id);
    if (i < 0) return null;
    const maintenant = new Date().toISOString();
    const etiquette = { id: x.modele.id, cle: v.cle, version: x.modele.version };
    const nouveau =
      e.genre === "agent"
        ? { ...liste[i], name: v.a.trim(), description: v.b.trim(), instructions: v.c.trim(), updatedAt: maintenant, modeleMetier: etiquette }
        : { ...liste[i], nom: v.a.trim(), quand: v.b.trim(), instructions: v.c.trim(), updatedAt: maintenant, modeleMetier: etiquette };
    if (e.genre === "competence" && !competenceAcceptable(nouveau)) return null;
    liste[i] = nouveau;
    await db().write(collection, liste);
    return e.genre === "agent" ? empreinteAgent(nouveau) : empreinteCompetence(nouveau);
  });
}

/** Retire un élément posé. Faux s'il n'a pas pu l'être. */
async function retirer(e: ElementPose, qui: Qui): Promise<boolean> {
  if (e.genre === "consigne") return (await consignes.supprimer(e.id, qui)).ok;
  const collection = e.genre === "agent" ? "agents" : "competences";
  return enFileDeCollection(collection, async () => {
    const liste = tableau(await db().read(collection));
    const reste = liste.filter((o) => o.id !== e.id);
    if (reste.length === liste.length) return false;
    await db().write(collection, reste);
    return true;
  });
}

/* ---- Ce que l'écran reçoit ------------------------------------------------ */

function etat(i: Installation | undefined, m: ModeleMetier) {
  return i ? { version: i.version, langue: i.langue, installeLe: i.installeLe, misAJourLe: i.misAJourLe, elements: i.elements.length, aJour: i.version === m.version } : null;
}

/** La liste, dans la langue de l'écran (avec repli), et l'état des installations de la personne et de l'instance. */
export async function lister(qui: Qui, langueVoulue?: unknown) {
  const installations = await charger();
  return {
    admin: qui.admin,
    modeles: modelesMetier().map((m) => {
      const l = langueDuModele(m.langues, langueVoulue ?? langue());
      return {
        id: m.id,
        version: m.version,
        icone: m.icone,
        profession: m.profession ?? null,
        langue: l,
        langues: m.langues,
        titre: m.titre[l],
        description: m.description[l],
        connecteurs: m.connecteurs,
        agent: m.agent ? { nom: m.agent.nom[l], description: m.agent.description[l], instructions: m.agent.instructions[l] } : null,
        competences: m.competences.map((c) => ({ cle: c.cle, nom: c.nom[l], quand: c.quand[l], instructions: c.instructions[l] })),
        consignes: m.consignes.map((c) => ({ cle: c.cle, titre: c.titre[l], texte: c.texte[l] })),
        installe: {
          moi: etat(installations.find((i) => i.modele === m.id && i.portee === "moi" && i.ownerId === qui.userId), m),
          instance: etat(installations.find((i) => i.modele === m.id && i.portee === "instance"), m),
        },
      };
    }),
  };
}

const portee = (v: unknown): Portee | null => (v === "moi" || v === "instance" ? v : null);

function lireDemande(brut: Record<string, unknown>, qui: Qui): Resultat<{ modele: ModeleMetier; portee: Portee }> {
  if (!identifiantModeleValide(brut.id)) return { ok: false, statut: 400, message: t("Outil métier inconnu.") };
  const p = portee(brut.portee);
  if (!p) return { ok: false, statut: 400, message: t("Choisissez pour qui installer : vous seul, ou toute l'instance.") };
  if (p === "instance" && !qui.admin) {
    return { ok: false, statut: 403, message: t("Seul un administrateur peut installer ou retirer un outil métier pour toute l'instance.") };
  }
  const modele = modelesMetier().find((m) => m.id === brut.id);
  if (!modele) return { ok: false, statut: 404, message: t("Outil métier inconnu.") };
  return { ok: true, valeur: { modele, portee: p } };
}

export interface BilanInstallation {
  crees: number;
  misAJour: number;
  deja: number;
  /** Éléments que la personne a modifiés : laissés tels quels. */
  gardes: number;
}

/**
 * Installe, ou réinstalle sans rien dupliquer. Un échec en route retire ce
 * qui vient d'être posé par cet appel, et rien d'autre.
 */
export function installer(brut: Record<string, unknown>, qui: Qui): Promise<Resultat<BilanInstallation>> {
  return enFile(async () => {
    const demande = lireDemande(brut, qui);
    if (!demande.ok) return demande;
    const { modele, portee: p } = demande.valeur;
    const liste = await charger();
    const avant = liste.find((i) => i.modele === modele.id && i.portee === p && (p === "instance" || i.ownerId === qui.userId));
    const l = avant && modele.langues.includes(avant.langue) ? avant.langue : langueDuModele(modele.langues, brut.langue ?? langue());
    const x: Contexte = { qui, portee: p, modele, organisationId: await organisationDe(qui.userId) };
    const bilan: BilanInstallation = { crees: 0, misAJour: 0, deja: 0, gardes: 0 };
    const elements: ElementPose[] = [];
    const posesIci: ElementPose[] = [];
    for (const v of voulus(modele, l)) {
      const e = avant?.elements.find((o) => o.genre === v.genre && o.cle === v.cle);
      const actuelle = e ? await empreinteActuelle(e) : null;
      if (e && actuelle !== null) {
        if (actuelle !== e.empreinte) {
          bilan.gardes += 1;
          elements.push(e);
          continue;
        }
        if (avant!.version !== modele.version) {
          const nouvelle = await mettreAJour(e, v, x);
          if (nouvelle && nouvelle !== e.empreinte) {
            bilan.misAJour += 1;
            elements.push({ ...e, empreinte: nouvelle });
            continue;
          }
        }
        bilan.deja += 1;
        elements.push(e);
        continue;
      }
      const r = await poser(v, x);
      if (!r.ok) {
        for (const o of posesIci) await retirer(o, qui);
        return r;
      }
      const pose = { genre: v.genre, cle: v.cle, ...r.valeur };
      posesIci.push(pose);
      elements.push(pose);
      bilan.crees += 1;
    }
    // Ce qu'une version précédente avait posé et que celle-ci ne pose plus reste suivi : la désinstallation le retirera.
    for (const e of avant?.elements ?? []) if (!elements.some((o) => o.genre === e.genre && o.cle === e.cle)) elements.push(e);
    const maintenant = new Date().toISOString();
    const installation: Installation = {
      id: avant?.id ?? `omi_${randomBytes(9).toString("base64url")}`,
      modele: modele.id,
      version: modele.version,
      portee: p,
      ownerId: avant?.ownerId ?? qui.userId,
      langue: l,
      elements,
      installeLe: avant?.installeLe ?? maintenant,
      misAJourLe: maintenant,
    };
    await db().write(COLLECTION, [...liste.filter((i) => i !== avant), installation]);
    // Des faits : quel outil, pour qui, combien d'éléments ; jamais leur texte.
    journaliser("modele_metier.installe", qui.userId, { modele: modele.id, version: modele.version, portee: p, ...bilan, reinstallation: Boolean(avant) });
    return { ok: true, valeur: bilan };
  });
}

export interface BilanRetrait {
  retires: number;
  /** Absents : supprimés à la main entre-temps. */
  absents: number;
  /** Modifiés par la personne, donc laissés : leur genre et leur nom actuel. */
  gardes: { genre: Genre; nom: string }[];
}

async function nomActuel(e: ElementPose): Promise<string> {
  if (e.genre === "consigne") return (await consignes.consigneParId(e.id))?.titre ?? "";
  const x = tableau(await db().read(e.genre === "agent" ? "agents" : "competences")).find((o) => o.id === e.id);
  return String((e.genre === "agent" ? x?.name : x?.nom) ?? "");
}

/** Désinstalle : retire ce qui est resté tel qu'il a été posé, laisse le reste et le dit. */
export function desinstaller(brut: Record<string, unknown>, qui: Qui): Promise<Resultat<BilanRetrait>> {
  return enFile(async () => {
    const demande = lireDemande(brut, qui);
    if (!demande.ok) return demande;
    const { modele, portee: p } = demande.valeur;
    const liste = await charger();
    const inst = liste.find((i) => i.modele === modele.id && i.portee === p && (p === "instance" || i.ownerId === qui.userId));
    if (!inst) return { ok: false, statut: 404, message: t("Cet outil métier n'est pas installé.") };
    const bilan: BilanRetrait = { retires: 0, absents: 0, gardes: [] };
    for (const e of inst.elements) {
      const actuelle = await empreinteActuelle(e);
      if (actuelle === null) bilan.absents += 1;
      else if (actuelle === e.empreinte && (await retirer(e, qui))) bilan.retires += 1;
      else bilan.gardes.push({ genre: e.genre, nom: await nomActuel(e) });
    }
    await db().write(COLLECTION, liste.filter((i) => i !== inst));
    journaliser("modele_metier.desinstalle", qui.userId, { modele: modele.id, portee: p, retires: bilan.retires, absents: bilan.absents, gardes: bilan.gardes.length });
    return { ok: true, valeur: bilan };
  });
}

/** Phrase de bilan, pour l'écran : dans la langue de qui demande. */
export function phraseInstallation(b: BilanInstallation): string {
  const morceaux = [
    b.crees ? tf("{0} élément(s) installé(s)", b.crees) : "",
    b.misAJour ? tf("{0} mis à jour", b.misAJour) : "",
    b.deja ? tf("{0} déjà en place", b.deja) : "",
    b.gardes ? tf("{0} modifié(s) par vous, laissé(s) tel(s) quel(s)", b.gardes) : "",
  ].filter(Boolean);
  return morceaux.join(", ") + ".";
}

/** Les installations faites par une personne, pour l'export de ses données. */
export async function modelesMetierDe(userId: string): Promise<Installation[]> {
  return (await charger()).filter((i) => i.ownerId === userId);
}

/** Effacement d'un compte : ses installations partent (ce qu'elles avaient posé part avec ses données, effacement.ts). */
export function oublierModelesMetierDe(userId: string): Promise<number> {
  return enFile(async () => {
    const liste = await charger();
    const reste = liste.filter((i) => i.ownerId !== userId);
    if (reste.length !== liste.length) await db().write(COLLECTION, reste);
    return liste.length - reste.length;
  });
}

/* ---- Démarrage guidé par métier (15/12/2026) ------------------------------- */

/*
 * « Quel est votre métier ? » : une étape du démarrage, passable, que l'on
 * retrouve ensuite dans la page des outils métier. Le choix ne pose rien :
 * il range les outils à proposer (ceux de la profession, puis quelques outils
 * généraux utiles à ce métier), que l'écran montre avant toute installation ;
 * installer reste l'appel ordinaire `installer`, outil par outil, au clic de
 * la personne. Le modèle conseillé pour la machine vient de la mise en route
 * (provision.ts, `conseilPourLaMachine`) : rien n'est téléchargé d'ici.
 *
 * Le métier est une préférence de chacun (collection interne `metiers`),
 * jamais synchronisée, rendue dans l'export et effacée avec le compte. « passe »
 * retient que la personne a passé l'étape, pour ne plus la lui montrer.
 */

export const METIERS = [...PROFESSIONS_MODELES, "autre"] as const;
export type Metier = (typeof METIERS)[number];

/** Les outils généraux proposés en plus de ceux de la profession : ce qui sert vraiment à ce métier. */
const GENERAUX_PAR_METIER: Record<Metier, string[]> = {
  architecte: ["compte-rendu-reunion", "devis-factures", "courriels-clients"],
  /*
   * Rien qui suggère un connecteur extérieur pour un cabinet médical
   * (SECURITE.md § 83) : chaque outil général en nomme au moins un. Les
   * quatre outils des médecins seulement.
   */
  medecin: [],
  avocat: ["compte-rendu-reunion", "courriels-clients"],
  "expert-comptable": ["devis-factures", "courriels-clients", "compte-rendu-reunion"],
  immobilier: ["courriels-clients", "suivi-commercial"],
  artisan: ["devis-factures", "courriels-clients"],
  autre: ["courriels-clients", "devis-factures", "compte-rendu-reunion"],
};

/** Les identifiants proposés pour un métier : la profession d'abord, puis les généraux ; seulement des outils acceptés. */
export function propositionPourMetier(metier: Metier): string[] {
  const acceptes = modelesMetier();
  const deLaProfession = acceptes.filter((m) => metier !== "autre" && m.profession === metier).map((m) => m.id);
  const generaux = GENERAUX_PAR_METIER[metier].filter((id) => acceptes.some((m) => m.id === id && !m.profession));
  return [...deLaProfession, ...generaux];
}

const COLLECTION_METIERS = "metiers";
interface ChoixMetier {
  userId: string;
  metier: Metier | "passe";
  choisiLe: string;
}

async function chargerMetiers(): Promise<ChoixMetier[]> {
  const v = await db().read(COLLECTION_METIERS);
  return Array.isArray(v) ? (v as ChoixMetier[]).filter((x) => x && typeof x.userId === "string" && typeof x.metier === "string") : [];
}

/** Le métier choisi par une personne, « passe » si elle a passé l'étape, `null` si on ne lui a encore rien demandé. */
export async function metierDe(userId: string): Promise<string | null> {
  return (await chargerMetiers()).find((c) => c.userId === userId)?.metier ?? null;
}

/** Ce que l'écran du démarrage montre : le choix de la personne et, pour chaque métier, les outils proposés. */
export async function demarrage(qui: Qui) {
  return {
    metier: await metierDe(qui.userId),
    metiers: METIERS.map((cle) => ({ cle, outils: propositionPourMetier(cle) })),
  };
}

/** Retient un métier, « passe », ou `null` pour oublier le choix (l'étape sera reproposée). Rien n'est installé. */
export function choisirMetier(brut: Record<string, unknown>, qui: Qui): Promise<Resultat<{ metier: string | null; outils: string[] }>> {
  return enFileDeCollection(COLLECTION_METIERS, async () => {
    const v = brut.metier;
    if (v !== null && v !== "passe" && !(METIERS as readonly unknown[]).includes(v)) return { ok: false, statut: 400, message: t("Métier inconnu.") };
    const liste = (await chargerMetiers()).filter((c) => c.userId !== qui.userId);
    if (v !== null) liste.push({ userId: qui.userId, metier: v as Metier | "passe", choisiLe: new Date().toISOString() });
    await db().write(COLLECTION_METIERS, liste);
    journaliser("modele_metier.metier", qui.userId, { metier: v });
    return { ok: true, valeur: { metier: v as string | null, outils: v === null || v === "passe" ? [] : propositionPourMetier(v as Metier) } };
  });
}

/** Effacement d'un compte : son choix part. */
export function oublierMetierDe(userId: string): Promise<number> {
  return enFileDeCollection(COLLECTION_METIERS, async () => {
    const liste = await chargerMetiers();
    const reste = liste.filter((c) => c.userId !== userId);
    if (reste.length !== liste.length) await db().write(COLLECTION_METIERS, reste);
    return liste.length - reste.length;
  });
}
