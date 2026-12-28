import { createHash, randomBytes } from "node:crypto";
import { db, enFileDeCollection } from "./db.ts";
import { journaliser } from "./audit.ts";
import { dansLaLangue, langue, t, tf, type Langue } from "./langue.ts";
import { pdfDepuisHtml } from "./pdf.ts";
import { zipper } from "./ooxml.ts";
import * as R from "./facturesRegles.ts";
import type { Acompte, Client, Contenu, Emetteur, Imprimable, ParTaux, Totaux, TypeDocument, VueClient, VueEmetteur } from "./facturesRegles.ts";

/**
 * Devis et factures (28/12/2026). Chacun tient ses entreprises émettrices, ses
 * clients et ses documents ; personne d'autre ne les voit, administrateur
 * compris.
 *
 *  - **Un modèle ne fait que préparer.** Son seul outil (`factures__preparer`)
 *    crée un brouillon ; valider, encaisser, corriger n'existent que par les
 *    routes de l'écran, avec la séance de la personne.
 *  - **Les montants sont calculés ici** (facturesRegles.ts), en entiers. Les
 *    totaux envoyés par l'écran ou par un modèle sont ignorés.
 *  - **Un document validé est figé** : ce qui l'imprime (entreprise, client,
 *    lignes, acomptes, totaux) est recopié dedans, et aucune route ne le
 *    modifie ni ne le supprime. Une facture se corrige par un avoir. Seuls
 *    s'ajoutent, à côté, la réponse à un devis et la date d'encaissement.
 *  - **Le numéro naît à la validation**, dans la file de la collection, et
 *    s'écrit dans le même fichier que le document qui le porte (renommage
 *    atomique, poussé jusqu'au disque, db.ts). Une coupure laisse donc ou bien
 *    l'état d'avant, ou bien le numéro avec sa facture : jamais un trou, ni un
 *    doublon. Valider deux fois le même document rend le même numéro.
 *  - Factures, acomptes et avoirs partagent une seule suite par entreprise et
 *    par année ; les devis ont la leur.
 *  - On valide ce qu'on a vu : l'écran renvoie l'empreinte du brouillon
 *    affiché. Si le client, l'entreprise ou un acompte a changé entre-temps,
 *    la validation est refusée et la personne relit.
 */

export interface Qui {
  userId: string;
}

interface Origine {
  id: string;
  numero: string;
  date: string;
}

export interface DocumentFacture {
  id: string;
  ownerId: string;
  type: TypeDocument;
  etat: "brouillon" | "valide";
  emetteurId: string;
  clientId: string;
  contenu: Contenu;
  /** Le devis (acompte, facture) ou la facture corrigée (avoir). */
  origine?: Origine;
  /** Repris du document d'origine : le client s'il a été retiré depuis, et le régime de TVA pour un avoir. */
  heritage?: { client: VueClient; franchise: boolean; mentionFranchise: string };
  numero?: string;
  emisLe?: string;
  fige?: { emetteur: VueEmetteur; client: VueClient; acomptes: Acompte[]; totaux: Totaux };
  reponse?: { etat: "accepte" | "refuse"; le: string };
  paye?: { le: string };
  /** Préparé par un modèle, depuis un Chat. */
  parChat?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface Base {
  emetteurs: Emetteur[];
  clients: Client[];
  documents: DocumentFacture[];
}

type Resultat<T> = { ok: true; valeur: T } | { ok: false; statut: number; message: string };
const non = (statut: number, message: string): { ok: false; statut: number; message: string } => ({ ok: false, statut, message });

const COLLECTION = "factures";
export const BORNES = { emetteurs: 10, clients: 2000, documents: 5000, corps: 512 * 1024 } as const;
const enFile = <T>(travail: () => Promise<T>) => enFileDeCollection(COLLECTION, travail);

/** Absente : vide. Présente mais d'une autre forme : on s'arrête, rien n'est écrit par-dessus. */
async function charger(): Promise<Base> {
  const v = await db().read(COLLECTION);
  if (v === null || v === undefined) return { emetteurs: [], clients: [], documents: [] };
  const b = v as Partial<Base>;
  if (typeof v !== "object" || !Array.isArray(b.emetteurs) || !Array.isArray(b.clients) || !Array.isArray(b.documents)) {
    throw new Error("collection « factures » d'une forme inattendue : rien n'est écrit par-dessus");
  }
  return b as Base;
}
const ecrire = (b: Base) => db().write(COLLECTION, b);

const id = (prefixe: string) => `${prefixe}_${randomBytes(12).toString("hex")}`;
const maintenant = () => new Date().toISOString();

/** Le jour, à l'heure de la machine de l'instance. */
export function aujourdhui(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const plusJours = (jour: string, n: number) => new Date(Date.parse(`${jour}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const emisParEntreprise = (e: Emetteur, serie: "facture" | "devis") => Object.keys(e.compteurs).some((k) => k.startsWith(`${serie}:`));

/* ---- Entreprises et clients ----------------------------------------------------- */

const paysSur = (v: unknown, defaut: string) => (typeof v === "string" && /^[A-Za-z]{2}$/.test(v.trim()) ? v.trim().toUpperCase() : defaut);

export function vueEmetteur(e: Emetteur): VueEmetteur {
  const { id: _i, ownerId: _o, compteurs: _c, derniereEmission: _d, createdAt: _a, updatedAt: _u, prefixe: _p, prefixeDevis: _q, premierNumero: _n, ...reste } = e;
  return reste;
}
export function vueClient(k: Client): VueClient {
  const { id: _i, ownerId: _o, createdAt: _a, updatedAt: _u, ...reste } = k;
  return reste;
}
const emetteurPourEcran = ({ ownerId: _o, compteurs: _c, derniereEmission: _d, ...e }: Emetteur, tout: Emetteur) => ({
  ...e,
  facturesEmises: emisParEntreprise(tout, "facture"),
  devisEmis: emisParEntreprise(tout, "devis"),
});
const clientPourEcran = ({ ownerId: _o, ...k }: Client) => k;

export function enregistrerEmetteur(idVoulu: string | null, brut: Record<string, unknown>, qui: Qui): Promise<Resultat<ReturnType<typeof emetteurPourEcran>>> {
  return enFile(async () => {
    const b = await charger();
    const siens = b.emetteurs.filter((e) => e.ownerId === qui.userId);
    const avant = idVoulu ? siens.find((e) => e.id === idVoulu) : undefined;
    if (idVoulu && !avant) return non(404, t("Entreprise introuvable."));
    if (!avant && siens.length >= BORNES.emetteurs) return non(409, tf("{0} entreprises au plus.", BORNES.emetteurs));
    const nom = R.ligneSure(brut.nom, 200);
    if (!nom) return non(400, t("Donnez le nom de l'entreprise."));
    const devise = R.ligneSure(brut.devise, 3).toUpperCase() || "EUR";
    if (R.decimales(devise) === null) return non(400, t("Devise inconnue : écrivez son code à trois lettres, par exemple EUR."));
    const taux = brut.tauxDefaut === undefined || brut.tauxDefaut === "" ? 2000 : R.lireNombre(brut.tauxDefaut, 2);
    if (taux === null || taux < 0 || taux > 10_000) return non(400, t("Le taux de TVA doit être entre 0 et 100 %."));
    const delai = Number(brut.delaiJours ?? 30);
    if (!Number.isInteger(delai) || delai < 0 || delai > 365) return non(400, t("Le délai de paiement doit être entre 0 et 365 jours."));
    const prefixe = R.ligneSure(brut.prefixe, 10) || "F";
    const prefixeDevis = R.ligneSure(brut.prefixeDevis, 10) || "D";
    if (![prefixe, prefixeDevis].every((p) => /^[A-Za-z0-9-]+$/.test(p))) return non(400, t("Un préfixe n'accepte que des lettres sans accent, des chiffres et des tirets."));
    if (prefixe.toUpperCase() === prefixeDevis.toUpperCase()) return non(400, t("Les devis et les factures doivent avoir des préfixes différents."));
    const premierNumero = brut.premierNumero === undefined || brut.premierNumero === "" ? 1 : Number(brut.premierNumero);
    if (!Number.isInteger(premierNumero) || premierNumero < 1 || premierNumero > 999_999) return non(400, t("Le premier numéro doit être un entier positif."));
    if (avant && ((emisParEntreprise(avant, "facture") && (prefixe !== avant.prefixe || premierNumero !== avant.premierNumero)) || (emisParEntreprise(avant, "devis") && prefixeDevis !== avant.prefixeDevis))) {
      return non(409, t("La numérotation ne change plus après la première émission : la suite des numéros aurait un trou."));
    }
    const identifiant = R.ligneSure(brut.identifiant, 40);
    // Deux fiches de la même entreprise avec le même préfixe donneraient deux factures du même numéro.
    const nu = (v: string) => v.replace(/[\s.]/g, "").slice(0, 9).toUpperCase();
    if (siens.some((e) => e.id !== idVoulu && e.prefixe.toUpperCase() === prefixe.toUpperCase() && (nu(identifiant) ? nu(e.identifiant) === nu(identifiant) : e.nom.toLowerCase() === nom.toLowerCase())))
      return non(409, t("Cette entreprise existe déjà avec le même préfixe : deux factures auraient le même numéro."));
    const quand = maintenant();
    const e: Emetteur = {
      id: avant?.id ?? id("em"),
      ownerId: qui.userId,
      nom,
      entrepreneurIndividuel: brut.entrepreneurIndividuel === true,
      formeJuridique: R.ligneSure(brut.formeJuridique, 100),
      capital: R.ligneSure(brut.capital, 100),
      adresse: R.texteSur(brut.adresse, 500),
      pays: paysSur(brut.pays, "FR"),
      identifiant,
      tvaIntra: R.ligneSure(brut.tvaIntra, 40),
      email: R.ligneSure(brut.email, 200),
      telephone: R.ligneSure(brut.telephone, 60),
      iban: R.ligneSure(brut.iban, 120),
      assurance: R.texteSur(brut.assurance, 500),
      devise,
      tauxDefaut: taux,
      delaiJours: delai,
      franchise: brut.franchise === true,
      mentionFranchise: R.ligneSure(brut.mentionFranchise, 300),
      tvaDebits: brut.tvaDebits === true,
      penalites: R.texteSur(brut.penalites, 500),
      escompte: R.texteSur(brut.escompte, 500),
      mentions: R.texteSur(brut.mentions, 2000),
      prefixe,
      prefixeDevis,
      premierNumero,
      compteurs: avant?.compteurs ?? {},
      ...(avant?.derniereEmission ? { derniereEmission: avant.derniereEmission } : {}),
      createdAt: avant?.createdAt ?? quand,
      updatedAt: quand,
    };
    await ecrire({ ...b, emetteurs: avant ? b.emetteurs.map((x) => (x.id === e.id ? e : x)) : [...b.emetteurs, e] });
    journaliser("facture.entreprise", qui.userId, { entreprise: e.id, nouvelle: !avant });
    return { ok: true, valeur: emetteurPourEcran(e, e) };
  });
}

function clientDepuis(brut: Record<string, unknown>, qui: Qui, avant?: Client): Client | null {
  const nom = R.ligneSure(brut.nom, 200);
  if (!nom) return null;
  const quand = maintenant();
  return {
    id: avant?.id ?? id("cl"),
    ownerId: qui.userId,
    nom,
    professionnel: brut.professionnel !== false,
    adresse: R.texteSur(brut.adresse, 500),
    pays: paysSur(brut.pays, "FR"),
    identifiant: R.ligneSure(brut.identifiant, 40),
    tvaIntra: R.ligneSure(brut.tvaIntra, 40),
    email: R.ligneSure(brut.email, 200),
    createdAt: avant?.createdAt ?? quand,
    updatedAt: quand,
  };
}

export function enregistrerClient(idVoulu: string | null, brut: Record<string, unknown>, qui: Qui): Promise<Resultat<ReturnType<typeof clientPourEcran>>> {
  return enFile(async () => {
    const b = await charger();
    const siens = b.clients.filter((k) => k.ownerId === qui.userId);
    const avant = idVoulu ? siens.find((k) => k.id === idVoulu) : undefined;
    if (idVoulu && !avant) return non(404, t("Client introuvable."));
    if (!avant && siens.length >= BORNES.clients) return non(409, tf("{0} clients au plus.", BORNES.clients));
    const k = clientDepuis(brut, qui, avant);
    if (!k) return non(400, t("Donnez le nom du client."));
    await ecrire({ ...b, clients: avant ? b.clients.map((x) => (x.id === k.id ? k : x)) : [...b.clients, k] });
    journaliser("facture.client", qui.userId, { client: k.id, nouveau: !avant });
    return { ok: true, valeur: clientPourEcran(k) };
  });
}

export function supprimerFiche(genre: "emetteurs" | "clients", idVoulu: string, qui: Qui): Promise<Resultat<null>> {
  return enFile(async () => {
    const b = await charger();
    if (!(b[genre] as { id: string; ownerId: string }[]).some((x) => x.id === idVoulu && x.ownerId === qui.userId)) return non(404, genre === "emetteurs" ? t("Entreprise introuvable.") : t("Client introuvable."));
    const lies = b.documents.filter((d) => d.ownerId === qui.userId && (genre === "emetteurs" ? d.emetteurId : d.clientId) === idVoulu);
    // L'entreprise porte les compteurs de ses factures : elle reste. Un client, lui, est recopié dans ce qui est émis.
    if (genre === "emetteurs" && lies.length > 0) return non(409, t("Cette entreprise a des documents : elle ne peut pas être supprimée."));
    if (lies.some((d) => d.etat === "brouillon")) return non(409, t("Ce client figure sur un brouillon : supprimez d'abord le brouillon."));
    await ecrire(genre === "emetteurs" ? { ...b, emetteurs: b.emetteurs.filter((x) => x.id !== idVoulu) } : { ...b, clients: b.clients.filter((x) => x.id !== idVoulu) });
    journaliser("facture.fiche_supprimee", qui.userId, { fiche: idVoulu });
    return { ok: true, valeur: null };
  });
}

/* ---- Ce qu'un document montre ------------------------------------------------------- */

const sommeTtc = (l: ParTaux[]) => l.reduce((a, x) => a + x.base + x.tva, 0);
const nul = (l: ParTaux[]) => l.every((x) => x.base === 0 && x.tva === 0);
const depasse = (l: ParTaux[]) => l.some((x) => x.base < 0 || x.tva < 0);

/** Les documents nés de chaque autre, relevés une fois par lecture : la liste d'un gros compte ne relit pas tout pour chaque ligne. */
const suites = new WeakMap<DocumentFacture[], Map<string, DocumentFacture[]>>();
function lies(b: Base, d: DocumentFacture, type: TypeDocument): DocumentFacture[] {
  let m = suites.get(b.documents);
  if (!m) {
    m = new Map();
    for (const x of b.documents) if (x.origine) m.set(x.origine.id, [...(m.get(x.origine.id) ?? []), x]);
    suites.set(b.documents, m);
  }
  return (m.get(d.id) ?? []).filter((x) => x.ownerId === d.ownerId && x.type === type);
}

/** Ce qu'une facture émise compte encore, une fois ses avoirs retirés. */
const resteDe = (b: Base, f: DocumentFacture): ParTaux[] =>
  R.moins(f.fige!.totaux.net.parTaux, lies(b, f, "avoir").filter((a) => a.fige).map((a) => a.fige!.totaux.parTaux));

const annulee = (b: Base, f: DocumentFacture) => Boolean(f.fige) && lies(b, f, "avoir").some((a) => a.fige) && nul(resteDe(b, f));

/** Les acomptes émis pour un devis, avoirs déduits. */
const acomptesDe = (b: Base, devis: DocumentFacture): Acompte[] =>
  lies(b, devis, "acompte")
    .filter((a) => a.fige)
    .map((a) => {
      const parTaux = resteDe(b, a);
      return { id: a.id, numero: a.numero!, date: a.emisLe!, ttc: sommeTtc(parTaux), parTaux };
    })
    .filter((a) => !nul(a.parTaux));

interface Contexte {
  emetteur: VueEmetteur;
  client: VueClient | null;
  acomptes: Acompte[];
  totaux: Totaux;
  plafond?: ParTaux[];
}

function contexte(b: Base, d: DocumentFacture): Contexte {
  if (d.fige) return d.fige;
  const e = b.emetteurs.find((x) => x.id === d.emetteurId && x.ownerId === d.ownerId);
  if (!e) throw new Error("brouillon sans entreprise");
  const k = b.clients.find((x) => x.id === d.clientId && x.ownerId === d.ownerId);
  const origine = d.origine ? b.documents.find((x) => x.id === d.origine!.id && x.ownerId === d.ownerId) : undefined;
  let emetteur = vueEmetteur(e);
  let plafond: ParTaux[] | undefined;
  let acomptes: Acompte[] = [];
  if (d.type === "avoir" && origine) {
    // Un avoir suit le régime de TVA et le client de la facture qu'il corrige, même si la fiche a changé depuis.
    emetteur = { ...emetteur, franchise: d.heritage!.franchise, mentionFranchise: d.heritage!.mentionFranchise };
    plafond = resteDe(b, origine);
  }
  if (d.type === "acompte" && origine) plafond = R.moins(origine.fige!.totaux.parTaux, acomptesDe(b, origine).map((a) => a.parTaux));
  if (d.type === "facture" && origine) acomptes = acomptesDe(b, origine);
  const client = d.type === "avoir" ? d.heritage!.client : k ? vueClient(k) : (d.heritage?.client ?? null);
  const totaux = R.calculer(d.contenu.lignes, d.contenu.remise, { franchise: emetteur.franchise, acomptes, ...(plafond ? { plafond } : {}) });
  return { emetteur, client, acomptes, totaux, ...(plafond ? { plafond } : {}) };
}

const empreinte = (d: DocumentFacture, c: Contexte) => createHash("sha256").update(JSON.stringify([d.type, d.contenu, c.emetteur, c.client, c.acomptes, c.totaux])).digest("hex");

function vue(b: Base, d: DocumentFacture) {
  const c = contexte(b, d);
  const facture = d.type === "facture" || d.type === "acompte";
  const suite = d.type === "devis" && d.fige ? lies(b, d, "facture").filter((f) => !annulee(b, f)) : [];
  return {
    id: d.id,
    type: d.type,
    etat: d.etat,
    emetteurId: d.emetteurId,
    clientId: d.clientId,
    entreprise: c.emetteur.nom,
    client: c.client?.nom ?? "",
    clientProfessionnel: c.client?.professionnel ?? false,
    francais: c.emetteur.pays === "FR",
    franchise: c.emetteur.franchise,
    contenu: d.contenu,
    totaux: c.totaux,
    acomptes: c.acomptes.map((a) => ({ numero: a.numero, date: a.date, ttc: a.ttc })),
    ...(d.origine ? { origine: d.origine } : {}),
    ...(d.numero ? { numero: d.numero, emisLe: d.emisLe } : {}),
    ...(d.reponse ? { reponse: d.reponse } : {}),
    ...(d.paye ? { paye: d.paye } : {}),
    ...(d.parChat ? { parChat: true } : {}),
    ...(d.etat === "brouillon" ? { manques: R.manques(d.type, d.contenu, c.emetteur, c.client, c.totaux, aujourdhui()), empreinte: empreinte(d, c) } : {}),
    // Ce que l'écran peut proposer ensuite ; chaque route le revérifie.
    ...(facture && d.fige ? { reste: sommeTtc(resteDe(b, d)), annulee: annulee(b, d) } : {}),
    ...(d.type === "devis" ? { facture: suite.length > 0 } : {}),
    updatedAt: d.updatedAt,
  };
}
export type VueDocument = ReturnType<typeof vue>;

export async function lister(qui: Qui) {
  const b = await charger();
  return {
    emetteurs: b.emetteurs.filter((e) => e.ownerId === qui.userId).map((e) => emetteurPourEcran(e, e)),
    clients: b.clients.filter((k) => k.ownerId === qui.userId).map(clientPourEcran),
    documents: b.documents
      .filter((d) => d.ownerId === qui.userId)
      .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
      .map((d) => vue(b, d)),
    mentionsFr: R.MENTIONS_FR,
    bornes: BORNES,
  };
}

/* ---- Brouillons ---------------------------------------------------------------------- */

const introuvable = () => non(404, t("Document introuvable."));
const fige = () => non(409, t("Ce document est émis : il ne se modifie plus et ne se supprime plus. Une facture se corrige par un avoir."));

/** Un document de cette personne, ou rien : celui d'une autre est introuvable, sans dire qu'il existe. */
const sien = (b: Base, idVoulu: string, qui: Qui) => b.documents.find((d) => d.id === idVoulu && d.ownerId === qui.userId);

const placePour = (b: Base, qui: Qui) => b.documents.filter((d) => d.ownerId === qui.userId).length < BORNES.documents;
const trop = () => non(409, tf("{0} documents au plus.", BORNES.documents));

const defautsDe = (e: Emetteur) => ({ devise: e.devise, taux: e.tauxDefaut, langue: e.pays === "FR" ? "fr" : langue() });

function nouveau(type: TypeDocument, e: Emetteur, clientId: string, contenu: Contenu, qui: Qui, plus: Partial<DocumentFacture> = {}): DocumentFacture {
  const jour = aujourdhui();
  const quand = maintenant();
  if (type === "devis" && !contenu.validite) contenu.validite = plusJours(jour, 30);
  if ((type === "facture" || type === "acompte") && !contenu.echeance) contenu.echeance = plusJours(jour, e.delaiJours);
  return { id: id("fa"), ownerId: qui.userId, type, etat: "brouillon", emetteurId: e.id, clientId, contenu, ...plus, createdAt: quand, updatedAt: quand };
}

async function ajouter(b: Base, d: DocumentFacture, qui: Qui): Promise<Resultat<VueDocument>> {
  const suite = { ...b, documents: [...b.documents, d] };
  await ecrire(suite);
  journaliser("facture.brouillon", qui.userId, { document: d.id, type: d.type, ...(d.parChat ? { chat: true } : {}) });
  return { ok: true, valeur: vue(suite, d) };
}

/** Le brouillon tel que l'écran le propose, sans l'écrire : sert à l'enregistrement et au calcul en direct. */
function appliquer(b: Base, d: DocumentFacture, brut: Record<string, unknown>, qui: Qui): Resultat<DocumentFacture> {
  const lie = Boolean(d.origine);
  const e = b.emetteurs.find((x) => x.ownerId === qui.userId && x.id === (lie || brut.emetteurId === undefined ? d.emetteurId : brut.emetteurId));
  if (!e) return non(404, t("Entreprise introuvable."));
  const clientId = lie || brut.clientId === undefined ? d.clientId : String(brut.clientId ?? "");
  if (!lie && clientId && !b.clients.some((k) => k.id === clientId && k.ownerId === qui.userId)) return non(404, t("Client introuvable."));
  // Un document lié garde la devise de son origine : sinon le reste à payer n'aurait pas de sens.
  const c = R.lireContenu(lie ? { ...brut, devise: d.contenu.devise } : brut, defautsDe(e));
  if (!c.ok) return non(400, c.message);
  return { ok: true, valeur: { ...d, emetteurId: e.id, clientId, contenu: c.valeur, updatedAt: maintenant() } };
}

export function creer(brut: Record<string, unknown>, qui: Qui): Promise<Resultat<VueDocument>> {
  return enFile(async () => {
    const b = await charger();
    // Acompte et avoir naissent d'un devis ou d'une facture, par leur propre route.
    if (brut.type !== "devis" && brut.type !== "facture") return non(400, t("Choisissez un devis ou une facture."));
    if (!placePour(b, qui)) return trop();
    const siens = b.emetteurs.filter((e) => e.ownerId === qui.userId);
    const e = brut.emetteurId === undefined ? siens[0] : siens.find((x) => x.id === brut.emetteurId);
    if (!e) return non(409, t("Remplissez d'abord la fiche de votre entreprise."));
    const lu = appliquer(b, nouveau(brut.type, e, "", { ...VIDE, lignes: [] }, qui), { ...brut, emetteurId: e.id }, qui);
    if (!lu.ok) return lu;
    return ajouter(b, nouveau(brut.type, e, lu.valeur.clientId, lu.valeur.contenu, qui), qui);
  });
}
const VIDE: Contenu = { langue: "fr", devise: "EUR", objet: "", lignes: [], remise: null, dateOperation: "", echeance: "", validite: "", nature: "", bonCommande: "", livraison: "", mentionTva: "", notes: "" };

export function modifier(idVoulu: string, brut: Record<string, unknown>, qui: Qui): Promise<Resultat<VueDocument>> {
  return enFile(async () => {
    const b = await charger();
    const d = sien(b, idVoulu, qui);
    if (!d) return introuvable();
    if (d.etat !== "brouillon") return fige();
    const n = appliquer(b, d, brut, qui);
    if (!n.ok) return n;
    const suite = { ...b, documents: b.documents.map((x) => (x.id === d.id ? n.valeur : x)) };
    await ecrire(suite);
    return { ok: true, valeur: vue(suite, n.valeur) };
  });
}

/** Totaux et mentions absentes du brouillon en cours de saisie ; rien n'est écrit. */
export async function apercevoir(idVoulu: string, brut: Record<string, unknown>, qui: Qui): Promise<Resultat<VueDocument>> {
  const b = await charger();
  const d = sien(b, idVoulu, qui);
  if (!d) return introuvable();
  if (d.etat !== "brouillon") return fige();
  const n = appliquer(b, d, brut, qui);
  return n.ok ? { ok: true, valeur: vue(b, n.valeur) } : n;
}

export function supprimer(idVoulu: string, qui: Qui): Promise<Resultat<null>> {
  return enFile(async () => {
    const b = await charger();
    const d = sien(b, idVoulu, qui);
    if (!d) return introuvable();
    if (d.etat !== "brouillon") return fige();
    await ecrire({ ...b, documents: b.documents.filter((x) => x.id !== d.id) });
    journaliser("facture.brouillon_supprime", qui.userId, { document: d.id, type: d.type });
    return { ok: true, valeur: null };
  });
}

export function dupliquer(idVoulu: string, qui: Qui): Promise<Resultat<VueDocument>> {
  return enFile(async () => {
    const b = await charger();
    const d = sien(b, idVoulu, qui);
    if (!d) return introuvable();
    if (d.type !== "devis" && d.type !== "facture") return non(400, t("Seuls un devis ou une facture se dupliquent."));
    if (!placePour(b, qui)) return trop();
    const e = b.emetteurs.find((x) => x.id === d.emetteurId && x.ownerId === qui.userId);
    if (!e) return non(404, t("Entreprise introuvable."));
    const clientId = b.clients.some((k) => k.id === d.clientId && k.ownerId === qui.userId) ? d.clientId : "";
    return ajouter(b, nouveau(d.type, e, clientId, { ...structuredClone(d.contenu), dateOperation: "", echeance: "", validite: "", bonCommande: "" }, qui), qui);
  });
}

/* ---- Valider --------------------------------------------------------------------------- */

const rangDe = (numero: string) => Number(/(\d+)$/.exec(numero)?.[1] ?? 0);

/**
 * Émet un document : contrôle, numéro et copie figée dans une seule écriture.
 * Le corps doit porter `confirme: true` et l'empreinte de ce qui était à
 * l'écran. Rejouée (réponse perdue, double clic), elle rend le document déjà
 * émis, sans second numéro.
 */
export function valider(idVoulu: string, brut: Record<string, unknown>, qui: Qui): Promise<Resultat<VueDocument>> {
  return enFile(async () => {
    const b = await charger();
    const d = sien(b, idVoulu, qui);
    if (!d) return introuvable();
    if (d.etat !== "brouillon") return { ok: true, valeur: vue(b, d) };
    if (brut.confirme !== true) return non(400, t("Un document n'est émis qu'après votre validation."));
    const e = b.emetteurs.find((x) => x.id === d.emetteurId && x.ownerId === qui.userId);
    if (!e) return non(404, t("Entreprise introuvable."));
    const c = contexte(b, d);
    if (brut.empreinte !== empreinte(d, c)) return non(409, t("Ce document a changé depuis que vous l'avez relu : relisez-le, puis validez."));
    if (!c.client) return non(400, t("Choisissez un client."));
    if (c.totaux.ttc <= 0) return non(400, t("Le total est nul : ajoutez au moins une ligne avec un prix."));

    const origine = d.origine ? sien(b, d.origine.id, qui) : undefined;
    if (d.origine && !origine?.fige) return introuvable();
    if (d.type === "avoir") {
      const r = avoirPossible(b, origine!);
      if (!r.ok) return r;
      if (depasse(R.moins(c.plafond!, [c.totaux.parTaux]))) return non(409, t("Cet avoir dépasse ce qui reste à corriger sur la facture, pour au moins un taux de TVA."));
    }
    if (d.type === "acompte") {
      if (lies(b, origine!, "facture").some((f) => f.fige && !annulee(b, f))) return non(409, t("Ce devis est déjà facturé."));
      if (depasse(R.moins(c.plafond!, [c.totaux.parTaux]))) return non(409, t("Les acomptes dépassent le montant du devis."));
    }
    if (d.type === "facture") {
      if (origine && lies(b, origine, "facture").some((f) => f.fige && !annulee(b, f))) return non(409, t("Ce devis est déjà facturé."));
      if (depasse(c.totaux.net.parTaux)) return non(409, t("Les acomptes déjà facturés dépassent ce document, pour au moins un taux de TVA."));
    }

    const jour = aujourdhui();
    // Une horloge en retard daterait cette facture d'avant la précédente : la suite ne serait plus chronologique.
    if (e.derniereEmission && jour < e.derniereEmission) return non(409, tf("La date de la machine ({0}) est antérieure à votre dernier document émis ({1}) : corrigez l'horloge.", jour, e.derniereEmission));
    const serie = d.type === "devis" ? "devis" : "facture";
    const annee = jour.slice(0, 4);
    const cle = `${serie}:${annee}`;
    const debut = `${serie === "devis" ? e.prefixeDevis : e.prefixe}-${annee}-`;
    // Le compteur fait foi ; les numéros présents le recoupent, pour ne jamais en donner un deux fois.
    const presents = b.documents.filter((x) => x.ownerId === qui.userId && x.emetteurId === e.id && x.numero?.startsWith(debut)).map((x) => rangDe(x.numero!));
    const depart = serie === "facture" && !emisParEntreprise(e, "facture") ? e.premierNumero - 1 : 0;
    const rang = Math.max(e.compteurs[cle] ?? depart, ...presents) + 1;

    const n: DocumentFacture = {
      ...d,
      etat: "valide",
      numero: `${debut}${String(rang).padStart(4, "0")}`,
      emisLe: jour,
      fige: structuredClone({ emetteur: c.emetteur, client: c.client, acomptes: c.acomptes, totaux: c.totaux }),
      updatedAt: maintenant(),
    };
    const suite: Base = {
      ...b,
      emetteurs: b.emetteurs.map((x) => (x.id === e.id ? { ...x, compteurs: { ...x.compteurs, [cle]: rang }, derniereEmission: jour } : x)),
      documents: b.documents.map((x) => (x.id === d.id ? n : x)),
    };
    await ecrire(suite);
    journaliser("facture.validee", qui.userId, { document: d.id, type: d.type, rang });
    return { ok: true, valeur: vue(suite, n) };
  });
}

/* ---- Suites : réponse, facture, acompte, avoir, encaissement ------------------------------ */

export function repondre(idVoulu: string, brut: Record<string, unknown>, qui: Qui): Promise<Resultat<VueDocument>> {
  return enFile(async () => {
    const b = await charger();
    const d = sien(b, idVoulu, qui);
    if (!d) return introuvable();
    if (d.type !== "devis" || !d.fige) return non(409, t("Seul un devis émis reçoit une réponse."));
    if (b.documents.some((x) => x.ownerId === qui.userId && x.origine?.id === d.id)) return non(409, t("Ce devis a déjà une facture ou un acompte."));
    if (brut.reponse !== "accepte" && brut.reponse !== "refuse") return non(400, t("Demande illisible."));
    d.reponse = { etat: brut.reponse, le: aujourdhui() };
    await ecrire(b);
    journaliser("facture.devis_reponse", qui.userId, { document: d.id, reponse: brut.reponse });
    return { ok: true, valeur: vue(b, d) };
  });
}

const origineDe = (d: DocumentFacture): Pick<DocumentFacture, "origine" | "heritage"> => ({
  origine: { id: d.id, numero: d.numero!, date: d.emisLe! },
  heritage: { client: structuredClone(d.fige!.client), franchise: d.fige!.emetteur.franchise, mentionFranchise: d.fige!.emetteur.mentionFranchise },
});
/** Un texte posé d'office s'écrit dans la langue du document, pas dans celle de l'écran. */
const dansSaLangue = <T>(d: DocumentFacture, f: () => T): T => dansLaLangue(d.contenu.langue as Langue, f);

const ligneDe = (designation: string, prix: number, taux: number): R.Ligne => ({ designation, quantite: 1000, unite: "", prix, remise: 0, taux });

/** Facture un devis accepté : en entier (acomptes déduits), ou un acompte en pourcentage. */
export function facturer(idVoulu: string, brut: Record<string, unknown>, qui: Qui): Promise<Resultat<VueDocument>> {
  return enFile(async () => {
    const b = await charger();
    const d = sien(b, idVoulu, qui);
    if (!d) return introuvable();
    if (d.type !== "devis" || d.reponse?.etat !== "accepte") return non(409, t("Marquez d'abord le devis comme accepté."));
    if (lies(b, d, "facture").some((f) => !annulee(b, f))) return non(409, t("Ce devis est déjà facturé, ou sa facture est en brouillon."));
    if (!placePour(b, qui)) return trop();
    const e = b.emetteurs.find((x) => x.id === d.emetteurId && x.ownerId === qui.userId);
    if (!e) return non(404, t("Entreprise introuvable."));
    const base: Contenu = { ...structuredClone(d.contenu), dateOperation: "", echeance: "", validite: "" };
    if (brut.acompte === undefined || brut.acompte === null) return ajouter(b, nouveau("facture", e, d.clientId, base, qui, origineDe(d)), qui);
    const pourcent = R.lireNombre(brut.acompte, 2);
    if (pourcent === null || pourcent <= 0 || pourcent > 10_000) return non(400, t("L'acompte doit être entre 0 et 100 %."));
    const nom = dansSaLangue(d, () => tf("Acompte de {0} sur le devis {1}", R.ecrireTaux(pourcent), d.numero!));
    const lignes = d.fige!.totaux.parTaux.filter((p) => p.base > 0).map((p) => ligneDe(nom, R.proportion(p.base, pourcent, 10_000), p.taux));
    return ajouter(b, nouveau("acompte", e, d.clientId, { ...base, lignes, remise: null }, qui, origineDe(d)), qui);
  });
}

/** Une facture se corrige tant qu'il en reste quelque chose, et qu'une autre ne s'appuie pas dessus. */
function avoirPossible(b: Base, f: DocumentFacture): Resultat<null> {
  if (nul(resteDe(b, f))) return non(409, t("Cette facture est déjà entièrement corrigée par des avoirs."));
  // L'acompte est déjà déduit de la facture finale : le corriger seul rendrait l'argent deux fois.
  if (f.type === "acompte" && b.documents.some((x) => x.ownerId === f.ownerId && x.type === "facture" && x.fige?.acomptes.some((a) => a.id === f.id) && !annulee(b, x)))
    return non(409, t("Cet acompte est déduit d'une facture émise : corrigez plutôt cette facture."));
  return { ok: true, valeur: null };
}

export function corriger(idVoulu: string, qui: Qui): Promise<Resultat<VueDocument>> {
  return enFile(async () => {
    const b = await charger();
    const d = sien(b, idVoulu, qui);
    if (!d) return introuvable();
    if ((d.type !== "facture" && d.type !== "acompte") || !d.fige) return non(409, t("Seule une facture émise se corrige par un avoir."));
    const possible = avoirPossible(b, d);
    if (!possible.ok) return possible;
    if (!placePour(b, qui)) return trop();
    const e = b.emetteurs.find((x) => x.id === d.emetteurId && x.ownerId === qui.userId);
    if (!e) return non(404, t("Entreprise introuvable."));
    const reste = resteDe(b, d);
    // Facture intacte : ses lignes. Déjà corrigée, ou réduite par des acomptes : une ligne par taux, pour ce qui reste.
    const intacte = d.fige.acomptes.length === 0 && JSON.stringify(reste) === JSON.stringify(R.moins(d.fige.totaux.parTaux, []));
    const nom = dansSaLangue(d, () => tf("Correction de la facture {0}", d.numero!));
    const contenu: Contenu = {
      ...structuredClone(d.contenu),
      echeance: "",
      validite: "",
      notes: "",
      ...(intacte ? {} : { lignes: reste.filter((p) => p.base > 0).map((p) => ligneDe(nom, p.base, p.taux)), remise: null }),
    };
    return ajouter(b, nouveau("avoir", e, d.clientId, contenu, qui, origineDe(d)), qui);
  });
}

export function encaisser(idVoulu: string, brut: Record<string, unknown>, qui: Qui): Promise<Resultat<VueDocument>> {
  return enFile(async () => {
    const b = await charger();
    const d = sien(b, idVoulu, qui);
    if (!d) return introuvable();
    if ((d.type !== "facture" && d.type !== "acompte") || !d.fige) return non(409, t("Seule une facture émise se marque comme payée."));
    if (brut.paye === false) delete d.paye;
    else {
      const le = brut.le === undefined ? aujourdhui() : R.dateSure(brut.le);
      if (!le) return non(400, t("La date de paiement est illisible."));
      d.paye = { le };
    }
    await ecrire(b);
    journaliser("facture.paiement", qui.userId, { document: d.id, payee: Boolean(d.paye) });
    return { ok: true, valeur: vue(b, d) };
  });
}

/* ---- Sorties : PDF, CSV, archive ------------------------------------------------------------- */

function imprimable(b: Base, d: DocumentFacture): Imprimable {
  const c = contexte(b, d);
  return { type: d.type, contenu: d.contenu, emetteur: c.emetteur, client: c.client, acomptes: c.acomptes, totaux: c.totaux, ...(d.numero ? { numero: d.numero, emisLe: d.emisLe! } : {}), ...(d.origine ? { origine: d.origine } : {}) };
}
const page = (b: Base, d: DocumentFacture) => dansSaLangue(d, () => R.enHtml(imprimable(b, d), d.contenu.langue));

/** Le PDF ; sans l'application pour le mettre en page, la même page en HTML, que l'écran imprime. */
export async function enPdf(idVoulu: string, qui: Qui): Promise<Resultat<{ pdf: Buffer | null; html: string; nom: string }>> {
  const b = await charger();
  const d = sien(b, idVoulu, qui);
  if (!d) return introuvable();
  const html = page(b, d);
  journaliser("facture.imprimee", qui.userId, { document: d.id });
  return { ok: true, valeur: { pdf: await pdfDepuisHtml(html), html, nom: d.numero ?? t("Brouillon") } };
}

/** Une ligne par document émis et par taux de TVA ; les avoirs en négatif, les acomptes déjà facturés déduits. */
function csv(b: Base, qui: Qui, annee?: string): string {
  const virgule = R.separateur() === "," ? "," : ".";
  const sep = virgule === "," ? ";" : ",";
  const lignes: string[][] = [
    [t("Numéro"), t("Type"), t("Date"), t("Entreprise"), t("Client"), t("Identifiant du client"), t("Devise"), t("Taux de TVA"), t("Total HT"), t("TVA"), t("Total TTC"), t("Échéance"), t("Payée le"), t("Document d'origine")],
  ];
  const emis = b.documents.filter((d) => d.ownerId === qui.userId && d.fige && d.type !== "devis" && (!annee || d.emisLe!.startsWith(annee)));
  for (const d of emis.sort((x, y) => x.emetteurId.localeCompare(y.emetteurId) || x.emisLe!.slice(0, 4).localeCompare(y.emisLe!.slice(0, 4)) || rangDe(x.numero!) - rangDe(y.numero!))) {
    const dec = R.decimales(d.contenu.devise) ?? 2;
    const signe = d.type === "avoir" ? -1 : 1;
    const n = (v: number) => R.nombreCsv(signe * v, dec, virgule);
    for (const p of d.fige!.totaux.net.parTaux) {
      lignes.push([d.numero!, R.nomDuType(d.type), d.emisLe!, d.fige!.emetteur.nom, d.fige!.client.nom, d.fige!.client.identifiant, d.contenu.devise, R.nombreCsv(p.taux, 2, virgule), n(p.base), n(p.tva), n(p.base + p.tva), d.contenu.echeance, d.paye?.le ?? "", d.origine?.numero ?? ""]);
    }
  }
  return `\ufeff${lignes.map((l) => l.map((v) => R.cellule(v, sep)).join(sep)).join("\r\n")}\r\n`;
}

export async function enCsv(qui: Qui, annee?: string): Promise<string> {
  const texte = csv(await charger(), qui, annee);
  journaliser("facture.exportees", qui.userId, { format: "csv" });
  return texte;
}

/**
 * Tout ce qui est émis, à garder hors de l'instance : chaque document en page
 * HTML (lisible et imprimable partout, sans dépendre de l'application), le
 * tableau CSV et les données. Proposée avant d'effacer un compte.
 */
export async function archive(qui: Qui): Promise<Buffer> {
  const b = await charger();
  const siens = b.documents.filter((d) => d.ownerId === qui.userId && d.fige);
  const noms = new Map(b.emetteurs.map((e, i) => [e.id, `${i + 1}-${e.nom.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40)}`]));
  const zip = zipper([
    ...siens.map((d) => ({ nom: `${noms.get(d.emetteurId) ?? "0"}/${d.numero}.html`, contenu: page(b, d) })),
    { nom: "factures.csv", contenu: csv(b, qui) },
    { nom: "factures.json", contenu: JSON.stringify(de(b, qui.userId), null, 2) },
  ]);
  journaliser("facture.exportees", qui.userId, { format: "archive", documents: siens.length });
  return zip;
}

/* ---- L'outil du Chat ----------------------------------------------------------------------------- */

/**
 * L'outil n'est proposé que si la personne parle de devis ou de facture : sa
 * description n'a rien à faire dans chaque question. Cherché dans ses derniers
 * messages, pour qu'un « oui, ajoute la pose » reste compris.
 */
const SUJET = /devis|factur|invoice|quotation|\bquote|estimate|presupuesto|angebot|rechnung|发票|發票|报价|報價|見積|請求書|فاتور|عرض سعر|сч[её]т|смет|коммерческое предложение|चालान|इनवॉइस|बीजक|कोटेशन/i;
export function sujetFacture(messages: unknown): boolean {
  if (!Array.isArray(messages)) return false;
  const textes = messages
    .filter((m) => (m as { role?: string })?.role === "user")
    .slice(-4)
    .map((m) => {
      const c = (m as { content?: unknown }).content;
      return typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => String((p as { text?: unknown })?.text ?? "")).join(" ") : "";
    });
  return textes.some((x) => SUJET.test(x));
}

export function toolsForModel() {
  return [
    {
      type: "function" as const,
      function: {
        name: "factures__preparer",
        description:
          "Prépare un brouillon de devis ou de facture dans l'écran « Devis et factures ». La personne le relit, le corrige et le valide elle-même : tu ne peux ni valider, ni émettre, ni envoyer, et tu ne dois pas dire que c'est fait. " +
          "Donne seulement les lignes et leurs prix unitaires hors taxes : le programme calcule la TVA et les totaux, ne les calcule pas. N'invente ni prix, ni adresse, ni identifiant : demande ce qui manque, ou laisse vide.",
        parameters: {
          type: "object",
          required: ["type", "client", "lignes"],
          properties: {
            type: { type: "string", enum: ["devis", "facture"] },
            client: { type: "string", description: "Nom du client." },
            client_adresse: { type: "string", description: "Seulement si la personne l'a donnée." },
            client_particulier: { type: "boolean", description: "Vrai si le client est un particulier." },
            entreprise: { type: "string", description: "Facultatif : l'entreprise qui émet, si la personne en a plusieurs." },
            objet: { type: "string" },
            lignes: {
              type: "array",
              items: {
                type: "object",
                required: ["designation", "prix_unitaire_ht"],
                properties: {
                  designation: { type: "string" },
                  quantite: { type: "string", description: "Par exemple 2 ou 1.5. Défaut : 1." },
                  unite: { type: "string", description: "heure, jour, m²…" },
                  prix_unitaire_ht: { type: "string", description: "Par exemple 450.00" },
                  taux_tva: { type: "string", description: "En pourcentage, seulement si la personne l'a précisé." },
                  remise: { type: "string", description: "En pourcentage, facultatif." },
                },
              },
            },
            remise: { type: "string", description: "Remise sur le total, en pourcentage, facultatif." },
            notes: { type: "string", description: "Conditions à écrire sur le document, facultatif." },
          },
        },
      },
    },
  ];
}

/** Même nom à la casse, aux accents et aux espaces près. */
const plat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Exécute l'outil pour une personne. Le texte rendu est destiné au modèle, en
 * français comme les autres outils. Un employé OpenClaw n'y a pas accès : il
 * n'est pas une personne.
 */
export async function callTool(nom: string, args: Record<string, unknown>, userId: string | undefined): Promise<{ ok: boolean; content: string }> {
  if (!userId || userId.startsWith("employe:")) return { ok: false, content: "Les devis et factures demandent une personne identifiée." };
  if (nom !== "factures__preparer") return { ok: false, content: `Outil inconnu : ${nom}. Valider, émettre ou envoyer un document revient à la personne, dans l'écran « Devis et factures ».` };
  const qui = { userId };
  const r = await enFile(async (): Promise<Resultat<VueDocument>> => {
    const b = await charger();
    if (args.type !== "devis" && args.type !== "facture") return non(400, "« type » vaut devis ou facture.");
    if (!placePour(b, qui)) return trop();
    const siens = b.emetteurs.filter((e) => e.ownerId === userId);
    if (siens.length === 0) return non(409, "La personne n'a pas encore rempli la fiche de son entreprise : dis-lui d'ouvrir Services, « Devis et factures », onglet « Mes entreprises », puis de redemander.");
    const voulue = R.ligneSure(args.entreprise, 200);
    const e = voulue ? siens.find((x) => plat(x.nom) === plat(voulue)) : siens.length === 1 ? siens[0] : undefined;
    if (!e) return non(409, `Demande à la personne quelle entreprise émet le document : ${siens.map((x) => `« ${x.nom} »`).join(", ")}.`);
    const nomClient = R.ligneSure(args.client, 200);
    if (!nomClient) return non(400, "Indique le nom du client dans « client ».");
    const lignes = Array.isArray(args.lignes) ? args.lignes : [];
    if (lignes.length === 0) return non(400, "Indique au moins une ligne, avec sa désignation et son prix unitaire hors taxes.");
    const sansPrix = lignes.findIndex((l) => (l as Record<string, unknown>)?.prix_unitaire_ht === undefined || (l as Record<string, unknown>).prix_unitaire_ht === "");
    if (sansPrix >= 0) return non(400, `La ligne ${sansPrix + 1} n'a pas de prix : demande-le à la personne, n'en invente pas.`);
    const contenu = R.lireContenu(
      {
        objet: args.objet,
        notes: args.notes,
        remise: args.remise === undefined || args.remise === "" ? null : { type: "pourcent", valeur: sansPourcent(args.remise) },
        lignes: lignes.map((l) => {
          const o = (l ?? {}) as Record<string, unknown>;
          return { designation: o.designation, quantite: o.quantite, unite: o.unite, prix: sansDevise(o.prix_unitaire_ht), taux: sansPourcent(o.taux_tva), remise: sansPourcent(o.remise) };
        }),
      },
      defautsDe(e),
    );
    if (!contenu.ok) return non(400, contenu.message);
    // Un client connu garde sa fiche : ce que dit le modèle ne la modifie jamais.
    let k = b.clients.find((x) => x.ownerId === userId && plat(x.nom) === plat(nomClient));
    if (!k) {
      if (b.clients.filter((x) => x.ownerId === userId).length >= BORNES.clients) return non(409, tf("{0} clients au plus.", BORNES.clients));
      k = clientDepuis({ nom: nomClient, adresse: args.client_adresse, professionnel: args.client_particulier !== true, pays: e.pays }, qui)!;
      b.clients.push(k);
    }
    return ajouter(b, nouveau(args.type, e, k.id, contenu.valeur, qui, { parChat: true }), qui);
  });
  if (!r.ok) return { ok: false, content: r.message };
  const v = r.valeur;
  return {
    ok: true,
    content:
      `Brouillon de ${v.type} préparé pour « ${v.client} », calculé par le programme : total HT ${R.ecrireMontant(v.totaux.ht, v.contenu.devise)}, TVA ${R.ecrireMontant(v.totaux.tva, v.contenu.devise)}, total TTC ${R.ecrireMontant(v.totaux.ttc, v.contenu.devise)}. ` +
      `Reprends ces montants tels quels. ${v.manques?.length ? `Il manque encore : ${v.manques.join(" ; ")}. ` : ""}` +
      `Ce n'est qu'un brouillon : rien n'est émis ni envoyé. La personne le relit et le valide dans Services, « Devis et factures ». C'est fait : ne le recrée pas.`,
  };
}
const sansPourcent = (v: unknown) => (typeof v === "string" ? v.replace(/%/g, "").trim() : v);
const sansDevise = (v: unknown) => (typeof v === "string" ? v.replace(/€|\bEUR\b|\bHT\b/gi, "").trim() : v);

/* ---- Export et effacement d'un compte ---------------------------------------------------------------- */

const de = (b: Base, userId: string) => ({
  entreprises: b.emetteurs.filter((e) => e.ownerId === userId),
  clients: b.clients.filter((k) => k.ownerId === userId),
  documents: b.documents.filter((d) => d.ownerId === userId),
});
export const facturesDe = async (userId: string) => de(await charger(), userId);

/** Factures, acomptes et avoirs émis : ceux que la loi demande de conserver. Dit avant l'effacement. */
export async function facturesEmisesDe(userId: string): Promise<number> {
  return (await charger()).documents.filter((d) => d.ownerId === userId && d.fige && d.type !== "devis").length;
}

export function oublierFacturesDe(userId: string): Promise<number> {
  return enFile(async () => {
    const b = await charger();
    const siens = de(b, userId);
    const n = siens.documents.length;
    if (n + siens.clients.length + siens.entreprises.length === 0) return 0;
    await ecrire({ emetteurs: b.emetteurs.filter((e) => e.ownerId !== userId), clients: b.clients.filter((k) => k.ownerId !== userId), documents: b.documents.filter((d) => d.ownerId !== userId) });
    return n;
  });
}
