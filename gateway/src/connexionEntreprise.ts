import { createHash, randomBytes, randomInt } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  brancherEntreprise, compteEntreprise, comptesRelies, confirmerIdentite, connexionParEntreprise, creerCompteEntreprise, creerPreuve,
  delierEntreprise, lienDe, noterVerification, reglerAcces, relierEntreprise, type LienEntreprise, type verifyAccount,
} from "./accounts.ts";
import { journaliser } from "./audit.ts";
import { PORT } from "./config.ts";
import { listerGroupes, suivreAnnuaire } from "./groupes.ts";
import { dansLaLangue, langue, t, tf, type Langue } from "./langue.ts";
import { echapperDn, echapperFiltre, encoderFiltre, LiaisonLdap, MOT_DE_PASSE_MAX, octetsFiltre, type EntreeLdap } from "./ldap.ts";
import { nomProduit } from "./marque.ts";
import { clesDe, decouvrir, echangerCode, emetteurNet, type Revendications } from "./oidc.ts";
import { autoriteLisible, ErreurEntreprise } from "./reseauEntreprise.ts";
import { memeEtat } from "./retourOauth.ts";
import { estAdministrateur } from "./roles.ts";
import { chiffrementActif, chiffrer, dechiffrer } from "./secret.ts";
import { brancherPlafond } from "./usersession.ts";

/**
 * Se connecter avec le compte de l'entreprise (24/12/2026) : OpenID Connect
 * (Microsoft, Google, Keycloak, Authentik) ou annuaire LDAP / Active Directory.
 * Le protocole est dans oidc.ts et ldap.ts ; ici, qui entre et avec quel compte.
 *
 * ── Ce qui ne se négocie pas ────────────────────────────────────────────────
 *
 *  - Éteint tant que l'administrateur ne l'a pas réglé, essayé, puis allumé.
 *    Rien ne change pour les comptes existants, et l'administrateur garde son
 *    mot de passe local : une panne du fournisseur n'enferme personne dehors.
 *  - Une identité se reconnaît à son identifiant stable, jamais à son adresse.
 *    Un compte local ne se rattache que si la personne prouve les deux, ou si
 *    l'administrateur le décide.
 *  - Microsoft et Google servent des millions d'organisations avec la même
 *    signature : sans organisation nommée ici et vérifiée dans le jeton (`tid`,
 *    `hd`), le réglage est refusé.
 *
 * ── Le retour du navigateur ─────────────────────────────────────────────────
 *
 * La fenêtre qui demande garde un secret, et c'est elle seule qui reçoit la
 * séance. Reste un piège : quelqu'un lance la connexion chez lui et envoie le
 * lien à une victime, dont le navigateur termine à sa place. Il faut donc
 * savoir que le navigateur qui revient est bien celui de la fenêtre :
 *
 *  - retour sur la boucle locale : la machine est la même, par construction ;
 *  - même navigateur que la fenêtre : un témoin (cookie) l'atteste ;
 *  - sinon (application de bureau reliée à une instance distante) : la page de
 *    retour montre un code, que la personne recopie dans sa fenêtre.
 */

type Mode = LienEntreprise["mode"];
type Resultat = Awaited<ReturnType<typeof verifyAccount>>;

interface Commun {
  active: boolean;
  /** Ce que lit la personne sur le bouton. */
  nom: string;
  /** Première connexion : à accepter par l'administrateur, ou compte ouvert tout de suite. */
  entree: "demande" | "auto";
  /** Seules les personnes de ce groupe entrent. */
  groupeRequis?: string;
  correspondances: { distant: string; groupe: string }[];
  autorite?: string;
  /** Empreinte du réglage qui a réussi son essai. Un réglage changé est à essayer de nouveau. */
  eprouve?: string;
}
interface ReglageOidc extends Commun {
  genre: "microsoft" | "google" | "autre";
  emetteur: string;
  clientId: string;
  clientSecret?: string;
  tenant?: string;
  domaines: string[];
  revendicationGroupes: string;
  /** Adresse publique de l'instance, quand elle est derrière un serveur frontal. */
  adresse?: string;
}
interface ReglageAnnuaire extends Commun {
  genre: "ad" | "ldap";
  hote: string;
  port: number;
  securite: "ldaps" | "starttls";
  compteDn: string;
  compteMotDePasse: string;
  base: string;
  filtre: string;
}
interface Demande {
  id: string;
  mode: Mode;
  emetteur: string;
  sujet: string;
  nom: string;
  email: string;
  adresseVerifiee: boolean;
  le: string;
}
interface Etat {
  oidc?: ReglageOidc;
  annuaire?: ReglageAnnuaire;
  /** Durée des séances des comptes ouverts par l'entreprise, en heures. */
  duree: number;
  demandes: Demande[];
}

const refuser = (message: string, statut = 400): never => {
  throw new ErreurEntreprise(message, statut);
};

/* --------------------------------- réglage ---------------------------------- */

const PLACE = "connexion-entreprise.json";
const chemin = () => join(process.env.HELIX_DATA_DIR ?? join(homedir(), ".helix", "data"), PLACE);
let cache: Etat | null = null;

async function lire(): Promise<Etat> {
  if (cache) return cache;
  let texte: string;
  try {
    texte = await readFile(chemin(), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    return (cache = { duree: 12, demandes: [] });
  }
  // Illisible : l'erreur remonte, et rien n'est jamais écrit par-dessus.
  return (cache = dechiffrer(JSON.parse(texte), PLACE) as Etat);
}

let file: Promise<unknown> = Promise.resolve();
function modifier<T>(travail: (e: Etat) => T | Promise<T>): Promise<T> {
  const suite = file.then(async () => {
    const copie = structuredClone(await lire());
    const rendu = await travail(copie);
    if (!chiffrementActif()) refuser(t("Le chiffrement des données n'est pas actif sur cette machine : l'accès ne sera pas enregistré en clair."), 409);
    const temp = `${chemin()}.${randomBytes(4).toString("hex")}.tmp`;
    await mkdir(join(chemin(), ".."), { recursive: true });
    await writeFile(temp, JSON.stringify(chiffrer(copie, PLACE)), { mode: 0o600 });
    await rename(temp, chemin());
    cache = copie;
    return rendu;
  });
  file = suite.catch(() => undefined);
  return suite;
}

const empreinte = (v: string) => createHash("sha256").update(v).digest("hex");
/** Ce qui change la liaison elle-même. Le nom affiché ou les groupes n'obligent pas à refaire l'essai. */
const empreinteReglage = (r: ReglageOidc | ReglageAnnuaire): string =>
  empreinte(JSON.stringify("clientId" in r
    ? [r.genre, r.emetteur, r.clientId, r.clientSecret, r.autorite]
    : [r.genre, r.hote, r.port, r.securite, r.compteDn, r.compteMotDePasse, r.base, r.filtre, r.autorite]));

// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/;
const ligne = (v: unknown, max: number): string => {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string" || v.length > max || INVISIBLE.test(v.trim())) return refuser(t("Une des valeurs est trop longue ou contient des caractères invisibles."));
  return v.trim();
};
const parmi = <T extends string>(v: unknown, choix: readonly T[]): T => (choix.includes(v as T) ? (v as T) : refuser(t("Choix inconnu.")));

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Le « locataire » commun de tous les comptes Microsoft personnels : n'importe qui. */
const MICROSOFT_PERSONNELS = "9188040d-6c67-4c5b-b112-36a304b66dad";
const GOOGLE = "https://accounts.google.com";
const HOTES_MICROSOFT = /(^|\.)(microsoftonline\.(com|us|cn|de)|windows\.net|login\.live\.com|microsoft\.com)$/;
const HOTES_GOOGLE = /(^|\.)(google|googleapis)\.com$/;
/** Domaines où chacun ouvre une adresse : les autoriser, c'est autoriser tout le monde. */
const DOMAINES_PUBLICS = new Set(["gmail.com", "googlemail.com", "outlook.com", "outlook.fr", "hotmail.com", "hotmail.fr", "live.com", "live.fr", "msn.com", "yahoo.com", "yahoo.fr", "icloud.com", "me.com", "orange.fr", "wanadoo.fr", "free.fr", "sfr.fr", "laposte.net", "proton.me", "protonmail.com", "gmx.com", "gmx.de", "web.de", "mail.ru", "yandex.ru", "qq.com", "163.com", "aol.com"]);

function domaines(v: unknown): string[] {
  const liste = (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\s,;]+/) : []).filter((d): d is string => typeof d === "string").map((d) => d.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);
  for (const d of liste) {
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(d)) refuser(tf("« {0} » n'est pas un domaine.", d.slice(0, 60)));
    if (DOMAINES_PUBLICS.has(d)) refuser(tf("Tout le monde peut avoir une adresse en {0} : indiquez le domaine de votre organisation.", d));
  }
  return [...new Set(liste)].slice(0, 50);
}

async function commun(b: Record<string, unknown>, avant: Commun | undefined): Promise<Commun> {
  const groupes = new Set((await listerGroupes()).map((g) => g.id));
  const correspondances = (Array.isArray(b.correspondances) ? b.correspondances : [])
    .slice(0, 200)
    .map((c) => ({ distant: ligne((c as { distant?: unknown })?.distant, 500), groupe: ligne((c as { groupe?: unknown })?.groupe, 100) }))
    .filter((c) => c.distant && groupes.has(c.groupe));
  let autorite = avant?.autorite;
  if (b.autorite === null || b.autorite === "") autorite = undefined;
  else if (b.autorite !== undefined) autorite = autoriteLisible(b.autorite) ?? refuser(t("Ce certificat est illisible : collez le texte entier, de BEGIN CERTIFICATE à END CERTIFICATE."));
  const groupeRequis = ligne(b.groupeRequis, 500);
  return {
    active: avant?.active ?? false,
    nom: ligne(b.nom, 40) || refuser(t("Donnez un nom à cette connexion : c'est ce que vos collègues verront.")),
    entree: parmi(b.entree, ["demande", "auto"]),
    ...(groupeRequis ? { groupeRequis } : {}),
    correspondances,
    ...(autorite ? { autorite } : {}),
    ...(avant?.eprouve ? { eprouve: avant.eprouve } : {}),
  };
}

/** Un secret laissé vide est gardé, sauf si l'adresse change : il partirait chez quelqu'un d'autre. */
function secretGarde(saisi: unknown, avant: string | undefined, memeAdresse: boolean): string | undefined {
  if (saisi !== undefined && saisi !== null && saisi !== "") return typeof saisi === "string" && saisi.length <= 1000 && !INVISIBLE.test(saisi) ? saisi : refuser(t("Une des valeurs est trop longue ou contient des caractères invisibles."));
  if (avant && !memeAdresse) return refuser(t("L'adresse a changé : saisissez de nouveau le secret."));
  return avant;
}

async function lireOidc(b: Record<string, unknown>, avant: ReglageOidc | undefined): Promise<ReglageOidc> {
  const genre = parmi(b.genre, ["microsoft", "google", "autre"]);
  const base = await commun(b, avant);
  const r: ReglageOidc = { ...base, genre, emetteur: "", clientId: ligne(b.clientId, 300) || refuser(t("L'identifiant de l'application est requis.")), domaines: [], revendicationGroupes: ligne(b.revendicationGroupes, 200) || "groups" };
  if (genre === "microsoft") {
    const tenant = ligne(b.tenant, 60).toLowerCase();
    // « common », « organizations », « consumers » : toutes les organisations du monde.
    if (!UUID.test(tenant) || tenant === MICROSOFT_PERSONNELS) refuser(t("L'ID de l'annuaire (locataire) est requis : sans lui, n'importe quel compte Microsoft pourrait entrer."));
    r.tenant = tenant;
    r.emetteur = `https://login.microsoftonline.com/${tenant}/v2.0`;
  } else if (genre === "google") {
    r.emetteur = GOOGLE;
    r.domaines = domaines(b.domaines);
    if (r.domaines.length === 0) refuser(t("Le domaine de votre organisation est requis : sans lui, n'importe quel compte Google pourrait entrer."));
  } else {
    r.emetteur = emetteurNet(b.emetteur) ?? refuser(t("L'adresse du fournisseur commence par https://."));
    const hote = new URL(r.emetteur).hostname;
    if (HOTES_MICROSOFT.test(hote)) refuser(t("Pour Microsoft, choisissez « Microsoft » : votre organisation y sera vérifiée."));
    if (HOTES_GOOGLE.test(hote)) refuser(t("Pour Google, choisissez « Google » : votre organisation y sera vérifiée."));
    r.domaines = domaines(b.domaines);
    if (r.entree === "auto" && r.domaines.length === 0 && !r.groupeRequis) refuser(t("Pour ouvrir les comptes tout de suite, indiquez au moins un domaine ou un groupe autorisé."));
  }
  if (genre !== "autre") delete r.autorite;
  r.clientSecret = secretGarde(b.clientSecret, avant?.clientSecret, avant?.emetteur === r.emetteur);
  const adresse = ligne(b.adresse, 300).replace(/\/+$/, "");
  if (adresse) {
    if (!URL.canParse(adresse) || new URL(adresse).origin !== adresse || !adresse.startsWith("https://")) refuser(t("L'adresse de l'instance s'écrit https://nom, sans rien après."));
    r.adresse = adresse;
  }
  return r;
}

const FILTRES = {
  // Le bit 2 de userAccountControl : compte désactivé.
  ad: "(&(objectCategory=person)(objectClass=user)(!(userAccountControl:1.2.840.113556.1.4.803:=2))(|(sAMAccountName={identifiant})(userPrincipalName={identifiant})))",
  ldap: "(&(objectClass=person)(uid={identifiant}))",
} as const;

async function lireAnnuaire(b: Record<string, unknown>, avant: ReglageAnnuaire | undefined): Promise<ReglageAnnuaire> {
  const genre = parmi(b.genre, ["ad", "ldap"]);
  const securite = parmi(b.securite, ["ldaps", "starttls"]);
  const hote = ligne(b.hote, 253).toLowerCase();
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(hote) && !/^[0-9a-f:]+$/.test(hote)) refuser(t("Le serveur s'écrit sans ldap:// ni port : annuaire.mon-entreprise.fr"));
  const port = b.port === undefined || b.port === "" || b.port === null ? (securite === "ldaps" ? 636 : 389) : Number(b.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) refuser(t("Port invalide."));
  const filtre = ligne(b.filtre, 2000) || FILTRES[genre];
  // Toujours une valeur entière : l'annuaire se relit en remplaçant la personne par « * ».
  if (!filtre.includes("={identifiant})") || filtre.replaceAll("={identifiant})", "").includes("{identifiant}")) refuser(t("Le filtre de recherche doit contenir ={identifiant} à la place du nom de la personne."));
  encoderFiltre(filtre.replaceAll("{identifiant}", "x"));
  return {
    ...(await commun(b, avant)),
    genre, hote, port, securite, filtre,
    base: ligne(b.base, 500) || refuser(t("La base de recherche est requise.")),
    compteDn: ligne(b.compteDn, 500) || refuser(t("Le compte de lecture et son mot de passe sont requis.")),
    compteMotDePasse: secretGarde(b.compteMotDePasse, avant?.compteMotDePasse, avant?.hote === hote && avant.port === port) || refuser(t("Le compte de lecture et son mot de passe sont requis.")),
  };
}

/* --------------------------------- identité --------------------------------- */

interface Identite {
  mode: Mode;
  emetteur: string;
  sujet: string;
  nom: string;
  email: string;
  adresseVerifiee: boolean;
  /** `null` : l'entreprise n'a rien dit des groupes. Ce n'est pas « aucun groupe ». */
  groupes: string[] | null;
  /** Invité d'une autre organisation : jamais de compte ouvert sans qu'on le regarde. */
  invite: boolean;
  /** Raison de le refuser, si le réglage l'exclut. */
  exclu: string | null;
}

const courte = (v: unknown, max = 200): string => (typeof v === "string" ? v.replace(new RegExp(INVISIBLE, "g"), " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const FORME_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function exclusionParGroupe(r: Commun, groupes: string[] | null, meme: (a: string, b: string) => boolean): string | null {
  if (!r.groupeRequis) return null;
  if (groupes === null) return t("Votre entreprise n'a pas transmis vos groupes : l'accès ne peut pas être vérifié. Voyez avec l'administrateur.");
  return groupes.some((g) => meme(g, r.groupeRequis!)) ? null : t("Votre compte n'est pas dans le groupe autorisé à se connecter ici.");
}

export function identiteOidc(r: ReglageOidc, v: Revendications): Identite {
  let exclu: string | null = null;
  const autreOrganisation = () => t("Ce compte n'appartient pas à l'organisation autorisée à se connecter ici.");
  let email = courte(v.email, 254).toLowerCase();
  let adresseVerifiee = v.email_verified === true || v.email_verified === "true";
  let invite = false;
  if (r.genre === "microsoft") {
    if (v.tid !== r.tenant) exclu = autreOrganisation();
    // Microsoft n'atteste pas `email` : un administrateur d'un autre annuaire peut y écrire ce qu'il veut.
    adresseVerifiee = v.xms_edov === true || v.xms_edov === 1 || v.xms_edov === "1";
    invite = v.acct === 1 || (typeof v.idp === "string" && v.idp !== v.iss);
  } else if (r.genre === "google") {
    if (typeof v.hd !== "string" || !r.domaines.includes(v.hd.toLowerCase())) exclu = autreOrganisation();
  }
  if (!FORME_EMAIL.test(email)) {
    const repli = courte(v.preferred_username, 254).toLowerCase();
    email = FORME_EMAIL.test(repli) ? repli : "";
    adresseVerifiee = false;
  }
  if (r.genre === "autre" && r.domaines.length > 0) {
    if (!adresseVerifiee) exclu = t("Votre entreprise n'atteste pas votre adresse email : l'accès ne peut pas être vérifié. Voyez avec l'administrateur.");
    else if (!r.domaines.includes(email.split("@").at(-1)!)) exclu = autreOrganisation();
  }
  const bruts = v[r.revendicationGroupes];
  const groupes = Array.isArray(bruts) ? bruts.filter((g): g is string => typeof g === "string").slice(0, 5000) : null;
  return {
    mode: "oidc",
    // Sans barre finale : la corriger dans le réglage ne doit pas délier tout le monde.
    emetteur: r.emetteur.replace(/\/+$/, ""),
    sujet: v.sub,
    nom: courte(v.name) || courte(`${courte(v.given_name)} ${courte(v.family_name)}`) || courte(v.preferred_username) || email,
    email, adresseVerifiee, groupes, invite,
    exclu: exclu ?? exclusionParGroupe(r, groupes, (a, b) => a === b),
  };
}

const dnNormal = (dn: string) => dn.trim().toLowerCase().replace(/\s*([,=+])\s*/g, "$1");

/** Une entreprise n'a qu'un annuaire ici : ses identifiants (GUID, UUID) sont uniques au monde. */
const EMETTEUR_ANNUAIRE = "annuaire";
const ATTRIBUTS = ["objectGUID", "entryUUID", "cn", "displayName", "givenName", "sn", "mail", "userPrincipalName", "memberOf", "userAccountControl"];

const premier = (e: EntreeLdap, nom: string): string => courte(e.attributs.get(nom)?.[0]?.toString("utf8"), 254);

async function identiteAnnuaire(l: LiaisonLdap, r: ReglageAnnuaire, e: EntreeLdap): Promise<Identite> {
  const guid = e.attributs.get("objectguid")?.[0];
  const uuid = premier(e, "entryuuid").toLowerCase();
  let groupes = (e.attributs.get("memberof") ?? []).map((g) => g.toString("utf8"));
  if (groupes.length === 0 && r.genre === "ldap" && (r.groupeRequis || r.correspondances.length > 0)) {
    // Tous les annuaires LDAP ne tiennent pas `memberOf` : on demande alors aux groupes eux-mêmes.
    const dn = echapperFiltre(e.dn);
    groupes = (await l.chercher(r.base, `(|(member=${dn})(uniqueMember=${dn}))`, ["cn"], 1000)).map((g) => g.dn);
  }
  const email = [premier(e, "mail"), premier(e, "userprincipalname")].map((x) => x.toLowerCase()).find((x) => FORME_EMAIL.test(x)) ?? "";
  return {
    mode: "annuaire",
    emetteur: EMETTEUR_ANNUAIRE,
    sujet: guid?.length === 16 ? `guid:${guid.toString("hex")}` : UUID.test(uuid) ? `uuid:${uuid}` : `dn:${dnNormal(e.dn)}`,
    nom: premier(e, "displayname") || courte(`${premier(e, "givenname")} ${premier(e, "sn")}`) || premier(e, "cn") || email,
    email,
    // Dans bien des annuaires, chacun modifie son propre `mail` : il ne vaut pas preuve.
    adresseVerifiee: false,
    groupes,
    invite: false,
    exclu: exclusionParGroupe(r, groupes, (a, b) => dnNormal(a) === dnNormal(b)),
  };
}

/* --------------------------------- annuaire --------------------------------- */

const LIAISONS_MAX = 8;
let liaisons = 0;

async function avecAnnuaire<T>(r: ReglageAnnuaire, travail: (l: LiaisonLdap) => Promise<T>): Promise<T> {
  if (liaisons >= LIAISONS_MAX) return refuser(t("Trop de connexions à la fois. Réessayez dans quelques secondes."), 503);
  liaisons++;
  let l: LiaisonLdap | null = null;
  try {
    l = await LiaisonLdap.ouvrir(r);
    const service = await l.sePresenter(r.compteDn, r.compteMotDePasse);
    if (!service.ok) refuser(t("L'annuaire refuse le compte de lecture : vérifiez son nom et son mot de passe."), 502);
    return await travail(l);
  } finally {
    l?.fermer();
    liaisons--;
  }
}

const desactive = (e: EntreeLdap) => (Number(premier(e, "useraccountcontrol")) & 2) !== 0;

/** La personne derrière cet identifiant et ce mot de passe, ou la raison du refus. */
async function identifier(r: ReglageAnnuaire, identifiant: string, motDePasse: string): Promise<Identite | { refus: string }> {
  // Avant tout appel : pour un annuaire, « pas de mot de passe » veut dire « visiteur anonyme », et il dit oui.
  const refus = { refus: t("Identifiant ou mot de passe incorrect.") };
  if (!identifiant || !motDePasse || Buffer.byteLength(motDePasse) > MOT_DE_PASSE_MAX) return refus;
  return avecAnnuaire(r, async (l) => {
    const trouves = await l.chercher(r.base, r.filtre.replaceAll("{identifiant}", echapperFiltre(identifiant)), ATTRIBUTS, 2);
    const e = trouves.length === 1 && trouves[0]!.dn && !desactive(trouves[0]!) ? trouves[0]! : null;
    if (!e) {
      // Le même échange qu'avec une vraie personne : la durée ne dit pas qui existe.
      await l.sePresenter(`cn=${echapperDn(identifiant)},${r.base}`, motDePasse);
      return refus;
    }
    // Les groupes se lisent avec le compte de lecture, avant de se présenter au nom de la personne.
    const identite = await identiteAnnuaire(l, r, e);
    const p = await l.sePresenter(e.dn, motDePasse);
    if (p.ok) return identite;
    // Active Directory ne donne ces deux motifs que si le mot de passe est juste.
    if (/data (532|773)\b/.test(p.detail)) return { refus: t("Votre mot de passe d'entreprise a expiré : changez-le sur votre poste ou auprès de votre service informatique, puis réessayez.") };
    return refus;
  });
}

/** Retrouve une personne déjà reliée. `null` : l'annuaire a répondu, et ne la connaît plus (ou l'a désactivée). */
async function retrouver(l: LiaisonLdap, r: ReglageAnnuaire, sujet: string): Promise<EntreeLdap | null> {
  const [sorte, valeur] = [sujet.slice(0, sujet.indexOf(":")), sujet.slice(sujet.indexOf(":") + 1)];
  const tous = r.filtre.replaceAll("{identifiant}", "*");
  try {
    const lus = sorte === "dn"
      ? (await l.chercher(valeur, tous, ATTRIBUTS, 2)).filter((e) => dnNormal(e.dn) === valeur)
      : await l.chercher(r.base, `(&${tous}(${sorte === "guid" ? `objectGUID=${octetsFiltre(Buffer.from(valeur, "hex"))}` : `entryUUID=${echapperFiltre(valeur)}`}))`, ATTRIBUTS, 2);
    return lus.length === 1 && !desactive(lus[0]!) ? lus[0]! : null;
  } catch (err) {
    if (sorte === "dn" && err instanceof ErreurEntreprise && err.statut === 404) return null;
    throw err;
  }
}

/*
 * Quatre essais faux, puis une attente qui double. Compté ici en plus de
 * l'annuaire : beaucoup verrouillent le compte au cinquième, et personne ne
 * doit pouvoir bloquer un collègue sur tout le réseau depuis cet écran.
 */
const echecs = new Map<string, { n: number; jusqua: number }>();
const attenteDe = (cle: string): number => Math.max(0, Math.ceil(((echecs.get(cle)?.jusqua ?? 0) - Date.now()) / 1000));
function compterEchec(cle: string): void {
  const s = echecs.get(cle) ?? { n: 0, jusqua: 0 };
  s.n++;
  if (s.n >= 4) s.jusqua = Date.now() + Math.min(60_000 * 2 ** (s.n - 4), 15 * 60_000);
  echecs.delete(cle);
  echecs.set(cle, s);
  if (echecs.size > 5000) echecs.delete(echecs.keys().next().value!);
}

async function parMotDePasse(r: ReglageAnnuaire, identifiantBrut: unknown, motDePasse: unknown): Promise<Identite> {
  let identifiant = typeof identifiantBrut === "string" && identifiantBrut.length <= 256 && !INVISIBLE.test(identifiantBrut) ? identifiantBrut.trim() : "";
  // « ENTREPRISE\jean », l'écriture de Windows.
  if (r.genre === "ad") identifiant = identifiant.replace(/^[^\\]*\\/, "");
  if (!identifiant || typeof motDePasse !== "string" || !motDePasse) return refuser(t("Identifiant et mot de passe requis."));
  const cle = empreinte(identifiant.toLowerCase());
  const attente = attenteDe(cle);
  if (attente > 0) return refuser(tf("Trop de tentatives. Réessayez dans {0} secondes.", attente), 429);
  // Compté d'avance : dix essais lancés ensemble ne passent pas avant le premier refus.
  compterEchec(cle);
  let identite: Awaited<ReturnType<typeof identifier>>;
  try {
    identite = await identifier(r, identifiant, motDePasse);
  } catch (err) {
    // L'annuaire en panne n'est pas une faute de frappe.
    const s = echecs.get(cle);
    if (s && --s.n < 4) s.jusqua = 0;
    throw err;
  }
  if ("refus" in identite) {
    journaliser("entreprise.refusee", "anonyme", { mode: "annuaire", motif: "identifiant ou mot de passe" });
    return refuser(identite.refus, 403);
  }
  echecs.delete(cle);
  return identite;
}

/* ---------------------------------- entrée ---------------------------------- */

const DEMANDES_MAX = 200;
const DEMANDE_JOURS = 30;

/** L'identité est prouvée : quel compte ouvrir ? */
async function admettre(r: ReglageOidc | ReglageAnnuaire, i: Identite): Promise<Resultat | { demande: string }> {
  const lien = { mode: i.mode, emetteur: i.emetteur, sujet: i.sujet };
  if (i.exclu) {
    journaliser("entreprise.refusee", (await compteEntreprise(lien)) ?? "anonyme", { mode: i.mode, motif: "organisation, domaine ou groupe" });
    return refuser(i.exclu, 403);
  }
  let id = await compteEntreprise(lien);
  if (!id && r.entree === "auto" && !i.invite && i.email) {
    const cree = await creerCompteEntreprise({ fullName: i.nom, email: i.email, adresseVerifiee: i.adresseVerifiee, lien });
    if (cree.ok) id = cree.account.id;
    // Adresse déjà prise : elle ne prouve pas que c'est la même personne. La demande part à l'administrateur.
    else if (!cree.adressePrise) return refuser(cree.reason, 403);
  }
  if (!id) {
    await modifier((e) => {
      const limite = Date.now() - DEMANDE_JOURS * 24 * 3600_000;
      const autres = e.demandes.filter((d) => Date.parse(d.le) > limite && !(d.mode === i.mode && d.emetteur === i.emetteur && d.sujet === i.sujet));
      if (autres.length >= DEMANDES_MAX) refuser(t("Trop de demandes attendent déjà. Voyez avec l'administrateur de l'instance."), 409);
      e.demandes = [...autres, { id: randomBytes(9).toString("base64url"), ...lien, nom: i.nom, email: i.email, adresseVerifiee: i.adresseVerifiee, le: new Date().toISOString() }];
    });
    journaliser("entreprise.demande", "anonyme", { mode: i.mode, email: i.email });
    return { demande: t("Votre demande est partie à l'administrateur de l'instance. Une fois acceptée, reconnectez-vous de la même façon. Si vous avez déjà un compte ici, connectez-vous avec son mot de passe, puis reliez-le dans Réglages, Sécurité.") };
  }
  await noterVerification(id);
  // L'annuaire la reconnaît de nouveau : une fermeture automatique tombe, celle d'un administrateur reste.
  if ((await comptesRelies()).find((c) => c.id === id)?.accesFerme === "annuaire") await reglerAcces(id, null, { par: "annuaire" });
  await alignerGroupes(id, r, i.groupes);
  return connexionParEntreprise(id);
}

async function alignerGroupes(accountId: string, r: ReglageOidc | ReglageAnnuaire, groupes: string[] | null): Promise<void> {
  if (groupes === null || r.correspondances.length === 0) return;
  const forme = "clientId" in r ? (g: string) => g : dnNormal;
  const siens = new Set(groupes.map(forme));
  await suivreAnnuaire(accountId, new Set(r.correspondances.map((c) => c.groupe)), new Set(r.correspondances.filter((c) => siens.has(forme(c.distant))).map((c) => c.groupe)));
}

/* ---------------------------- le tour du navigateur ---------------------------- */

const DUREE_MS = 10 * 60_000;
const ENCOURS_MAX = 2000;
const ESSAIS_CODE = 5;
/** Au-delà, le fournisseur n'a pas redemandé le mot de passe : la confirmation ne prouve rien. */
const CONFIRMATION_S = 5 * 60;

type But = "connexion" | "relier" | "essai" | "confirmer";
interface EnCours {
  etat: string;
  nonce: string;
  verificateur: string;
  redirection: string;
  but: But;
  accountId: string | null;
  reglage: ReglageOidc;
  /** Retour sur la boucle locale : la machine est forcément la même. */
  boucle: boolean;
  temoin: string;
  expire: number;
  statut: "attente" | "echange" | "code" | "pret" | "echec";
  code: string;
  essais: number;
  identite?: Identite;
  message?: string;
  langue: Langue;
}
/** Empreinte du secret de la fenêtre → sa demande. */
const enCours = new Map<string, EnCours>();
export const NOM_TEMOIN = "helix_entreprise";

async function commencer(r: ReglageOidc, but: But, accountId: string | null, c: Contexte): Promise<Reponse> {
  const maintenant = Date.now();
  for (const [cle, d] of enCours) if (d.expire <= maintenant) enCours.delete(cle);
  if (enCours.size >= ENCOURS_MAX) return refuser(t("Trop de connexions à la fois. Réessayez dans quelques secondes."), 503);
  const racine = c.boucle ? c.boucle : (r.adresse ?? c.adresse);
  if (!racine?.startsWith("https://") && !c.boucle) return refuser(t("L'administrateur doit d'abord indiquer l'adresse https de l'instance dans ce réglage."), 409);
  const d = await decouvrir(r);
  const [secret, etat, nonce, verificateur, temoin] = Array.from({ length: 5 }, () => randomBytes(32).toString("base64url")) as [string, string, string, string, string];
  const redirection = `${racine}/helix/entreprise/retour`;
  enCours.set(empreinte(secret), {
    etat, nonce, verificateur, redirection, but, accountId, reglage: r, boucle: Boolean(c.boucle), temoin: empreinte(temoin),
    expire: maintenant + DUREE_MS, statut: "attente", code: String(randomInt(1_000_000)).padStart(6, "0"), essais: 0, langue: langue(),
  });
  const url = new URL(d.autorisation);
  const p: Record<string, string> = {
    response_type: "code", client_id: r.clientId, redirect_uri: redirection, scope: "openid email profile", state: etat, nonce,
    code_challenge: createHash("sha256").update(verificateur).digest("base64url"), code_challenge_method: "S256",
  };
  if (r.genre === "google" && r.domaines.length === 1) p.hd = r.domaines[0]!;
  // Google ne connaît pas `login` : il propose au moins de choisir le compte.
  if (but === "confirmer") Object.assign(p, r.genre === "google" ? { prompt: "select_account" } : r.genre === "microsoft" ? { prompt: "login" } : { prompt: "login", max_age: "0" });
  for (const [k, v] of Object.entries(p)) url.searchParams.set(k, v);
  return {
    statut: 200,
    corps: { demande: secret, url: url.href },
    ...(c.boucle ? {} : { cookie: `${NOM_TEMOIN}=${temoin}; Path=/helix/entreprise; Max-Age=${DUREE_MS / 1000}; HttpOnly; Secure; SameSite=Lax` }),
  };
}

/** Le navigateur revient du fournisseur. Rend une page à lire, et rien d'autre : la séance ira à la fenêtre qui attend. */
export async function retour(params: URLSearchParams, temoin: string | null): Promise<{ ok: boolean; titre: string; message: string }> {
  const interrompue = (message: string) => ({ ok: false, titre: "", message });
  const recu = params.get("state") ?? "";
  const d = [...enCours.values()].find((x) => memeEtat(recu, x.etat));
  if (!d || d.expire <= Date.now()) return interrompue(t("Cette réponse ne correspond à aucune demande de connexion en cours : elle est ignorée."));
  return dansLaLangue(d.langue, async () => {
    if (d.statut !== "attente") return interrompue(t("Cette réponse a déjà servi : elle est ignorée."));
    // Avant tout `await` : un second retour, même simultané, ne trouve plus rien à faire.
    d.statut = "echange";
    try {
      if (params.has("error")) refuser(params.get("error") === "access_denied" ? t("La connexion a été refusée ou annulée chez le fournisseur.") : t("Le fournisseur a refusé la connexion."));
      const code = params.get("code") ?? "";
      if (!code || code.length > 8192) refuser(t("La réponse du fournisseur est incomplète."));
      // Quand le fournisseur signe sa réponse de son nom (RFC 9207), ce doit être le bon.
      const emetteurs = d.reglage.genre === "google" ? [GOOGLE, "accounts.google.com"] : [(await decouvrir(d.reglage)).emetteur];
      const iss = params.get("iss");
      if (iss !== null && !emetteurs.includes(iss)) refuser(t("Le fournisseur a refusé la connexion."));
      const v = await echangerCode(d.reglage, { code, verificateur: d.verificateur, redirection: d.redirection, nonce: d.nonce, emetteurs });
      if (d.but === "confirmer") {
        const recent = typeof v.auth_time === "number" ? v.auth_time > Date.now() / 1000 - CONFIRMATION_S : d.reglage.genre !== "autre";
        if (!recent) refuser(t("Le fournisseur n'a pas redemandé votre mot de passe : l'identité n'est pas confirmée."));
      }
      d.identite = identiteOidc(d.reglage, v);
      const memeNavigateur = d.boucle || (temoin !== null && memeEtat(empreinte(temoin), d.temoin));
      d.statut = memeNavigateur ? "pret" : "code";
      if (memeNavigateur) return { ok: true, titre: t("C'est fait"), message: tf("Vous pouvez fermer cette fenêtre et revenir à {0}.", nomProduit()) };
      return {
        ok: true,
        titre: tf("Votre code : {0}", `${d.code.slice(0, 3)} ${d.code.slice(3)}`),
        message: tf("Recopiez-le dans la fenêtre de {0} où vous venez de cliquer. Si vous n'avez rien demandé, ou si quelqu'un vous réclame ce code, fermez cette page : il ouvrirait votre compte.", nomProduit()),
      };
    } catch (err) {
      if (!(err instanceof ErreurEntreprise)) console.error("[entreprise] retour", err);
      d.statut = "echec";
      d.message = err instanceof ErreurEntreprise ? err.message : t("La connexion a échoué.");
      journaliser("entreprise.refusee", d.accountId ?? "anonyme", { mode: "oidc", motif: "retour du fournisseur" });
      return interrompue(d.message);
    }
  });
}

async function suivre(b: Record<string, unknown>, c: Contexte): Promise<Reponse> {
  const cle = typeof b.demande === "string" ? empreinte(b.demande) : "";
  const d = enCours.get(cle);
  if (!d || d.expire <= Date.now()) return refuser(t("Cette demande a expiré. Recommencez."), 410);
  // Relier, essayer, confirmer : la réponse va à la séance qui l'a demandé, pas seulement à qui tient le secret.
  if (d.but !== "connexion" && d.accountId !== c.accountId) return refuser(t("Cette demande a expiré. Recommencez."), 410);
  if (d.statut === "attente" || d.statut === "echange") return { statut: 200, corps: { etat: "attente" } };
  if (d.statut === "echec") {
    enCours.delete(cle);
    return refuser(d.message ?? t("La connexion a échoué."), 403);
  }
  if (d.statut === "code") {
    if (b.code === undefined || b.code === "") return { statut: 200, corps: { etat: "code" } };
    if (typeof b.code !== "string" || !memeEtat(b.code.replace(/\s/g, ""), d.code)) {
      if (++d.essais < ESSAIS_CODE) return { statut: 200, corps: { etat: "code", faux: true } };
      enCours.delete(cle);
      return refuser(t("Trop de codes erronés. Recommencez la connexion."), 403);
    }
  }
  // Retirée avant toute attente : la réponse ne sert qu'une fois.
  enCours.delete(cle);
  const i = d.identite!;
  if (d.but === "essai") {
    await noterEssai("oidc", d.reglage, d.accountId!);
    return { statut: 200, corps: { etat: "essai", ...bilanEssai(i) } };
  }
  if (d.but === "connexion") {
    // Éteinte ou changée pendant que la personne se connectait.
    const r = (await lire()).oidc;
    if (!r?.active || empreinteReglage(r) !== empreinteReglage(d.reglage)) return refuser(t("Cette demande a expiré. Recommencez."), 410);
    return finir(await admettre(r, i));
  }
  const lien = { mode: i.mode, emetteur: i.emetteur, sujet: i.sujet };
  if (d.but === "confirmer") {
    const sien = await lienDe(d.accountId!);
    if (!sien || sien.emetteur !== lien.emetteur || sien.sujet !== lien.sujet || sien.mode !== lien.mode) return refuser(t("Ce n'est pas le compte d'entreprise relié à votre compte."), 403);
    return { statut: 200, corps: { etat: "confirme", ...creerPreuve(d.accountId!) } };
  }
  return relier(d.accountId!, i);
}

const finir = (r: Resultat | { demande: string }): Reponse => ("demande" in r ? { statut: 200, corps: { etat: "demande", message: r.demande } } : { connexion: r });

async function relier(accountId: string, i: Identite): Promise<Reponse> {
  if (i.exclu) return refuser(i.exclu, 403);
  const r = await relierEntreprise(accountId, { mode: i.mode, emetteur: i.emetteur, sujet: i.sujet }, "titulaire");
  if (!r.ok) return refuser(r.reason, r.statut);
  // Une demande restée en attente pour cette même personne n'a plus lieu d'être.
  await modifier((e) => { e.demandes = e.demandes.filter((x) => !(x.mode === i.mode && x.sujet === i.sujet && x.emetteur === i.emetteur)); });
  return { statut: 200, corps: { etat: "relie" } };
}

/* ----------------------------------- essai ----------------------------------- */

const bilanEssai = (i: Identite) => ({
  identite: { nom: i.nom, email: i.email, adresseVerifiee: i.adresseVerifiee, groupes: i.groupes?.slice(0, 100) ?? null },
  ...(i.exclu ? { exclu: i.exclu } : {}),
});

async function noterEssai(mode: Mode, r: ReglageOidc | ReglageAnnuaire, qui: string): Promise<void> {
  await modifier((e) => {
    const actuel = e[mode];
    if (actuel && empreinteReglage(actuel) === empreinteReglage(r)) actuel.eprouve = empreinteReglage(r);
  });
  journaliser("entreprise.essayee", qui, { mode });
}

/* ---------------------------------- routes ----------------------------------- */

export interface Contexte {
  /** La requête porte-t-elle le jeton d'instance ? */
  jeton: boolean;
  /** L'instance sert-elle l'interface à un navigateur qui n'a encore rien ? */
  interfaceServie: boolean;
  accountId: string | null;
  /** Adresse de boucle locale, si la fenêtre est sur la machine de l'instance. */
  boucle: string | null;
  /** Adresse par laquelle les autres postes joignent l'instance. */
  adresse: string | null;
}
export type Reponse = { statut: number; corps: Record<string, unknown>; cookie?: string } | { connexion: Resultat };

const actif = <M extends Mode>(e: Etat, mode: M): NonNullable<Etat[M]> => {
  const r = e[mode];
  return r?.active ? r : refuser(t("Cette connexion n'est pas ouverte sur cette instance."), 409);
};

async function exigerMotDePasse(qui: string, b: Record<string, unknown>): Promise<void> {
  const refus = await confirmerIdentite(qui, b.motDePasse, b.code);
  if (refus) refuser(refus.reason, refus.statut);
}

const adressesDeRetour = (c: Contexte, r?: ReglageOidc): string[] => {
  const partagee = r?.adresse ?? c.adresse;
  // Celle de cette machine d'abord ; sur un serveur, l'administrateur n'est jamais dessus et n'a que l'autre.
  return [c.boucle ?? (partagee ? null : `http://localhost:${PORT}`), partagee].filter((a): a is string => Boolean(a)).map((a) => `${a}/helix/entreprise/retour`);
};

async function reglages(c: Contexte): Promise<Reponse> {
  const e = await lire();
  const vue = (r: ReglageOidc | ReglageAnnuaire | undefined) => {
    if (!r) return null;
    const { eprouve, ...reste } = r;
    const { clientSecret, compteMotDePasse, ...visible } = reste as Record<string, unknown>;
    return { ...visible, secretPose: Boolean(clientSecret || compteMotDePasse), essaye: eprouve === empreinteReglage(r) };
  };
  const comptes = await comptesRelies();
  return {
    statut: 200,
    corps: {
      oidc: vue(e.oidc),
      annuaire: vue(e.annuaire),
      duree: e.duree,
      filtres: FILTRES,
      retours: adressesDeRetour(c, e.oidc),
      groupes: (await listerGroupes()).map((g) => ({ id: g.id, nom: g.nom })),
      demandes: e.demandes.map(({ id, mode, nom, email, le }) => ({ id, mode, nom, email, le })),
      comptes: comptes.map((x) => ({ id: x.id, nom: x.fullName, email: x.email, mode: x.lien.mode, seule: x.lien.seule === true, verifieLe: x.lien.verifieLe, ferme: x.accesFerme ?? null })),
      chiffrement: chiffrementActif(),
    },
  };
}

async function administrer(action: string, b: Record<string, unknown>, qui: string, c: Contexte): Promise<Reponse> {
  const mode: Mode = b.mode === "annuaire" ? "annuaire" : "oidc";
  if (action === "regler") {
    await exigerMotDePasse(qui, b);
    await modifier(async (e) => {
      const neuf = mode === "oidc" ? (e.oidc = await lireOidc(b, e.oidc)) : (e.annuaire = await lireAnnuaire(b, e.annuaire));
      // Un réglage qui n'a pas réussi son essai ne sert à personne : la porte se ferme en attendant.
      if (neuf.eprouve !== empreinteReglage(neuf)) neuf.active = false;
      if (b.duree !== undefined) e.duree = [12, 24, 168].includes(Number(b.duree)) ? Number(b.duree) : refuser(t("Choix inconnu."));
    });
    journaliser("entreprise.reglee", qui, { mode });
    return reglages(c);
  }
  if (action === "activer") {
    await exigerMotDePasse(qui, b);
    await modifier((e) => {
      const r = e[mode] ?? refuser(t("Enregistrez d'abord ce réglage."), 409);
      if (b.active === true && r.eprouve !== empreinteReglage(r)) refuser(t("Essayez d'abord ce réglage : il s'allume une fois l'essai réussi."), 409);
      r.active = b.active === true;
    });
    journaliser(b.active === true ? "entreprise.activee" : "entreprise.eteinte", qui, { mode });
    return reglages(c);
  }
  if (action === "essayer") {
    const e = await lire();
    if (mode === "oidc") {
      const r = e.oidc ?? refuser(t("Enregistrez d'abord ce réglage."), 409);
      // Avant d'ouvrir le navigateur : l'adresse et les clés répondent-elles ?
      await clesDe(r, await decouvrir(r, true), true);
      return commencer(r, "essai", qui, c);
    }
    const r = e.annuaire ?? refuser(t("Enregistrez d'abord ce réglage."), 409);
    const i = await parMotDePasse(r, b.identifiant, b.motDePasseEntreprise);
    await noterEssai("annuaire", r, qui);
    return { statut: 200, corps: { etat: "essai", ...bilanEssai(i) } };
  }
  if (action === "demandes") {
    const d = (await lire()).demandes.find((x) => x.id === b.id) ?? refuser(t("Cette demande n'existe plus."), 404);
    const lien = { mode: d.mode, emetteur: d.emetteur, sujet: d.sujet };
    if (b.accepter === true && typeof b.compte === "string" && b.compte) {
      // Donner la clé du compte de quelqu'un : même exigence que réinitialiser son mot de passe (roles.ts), et jamais vers un administrateur.
      await exigerMotDePasse(qui, b);
      if (await estAdministrateur(b.compte)) refuser(t("Un compte qui administre l'instance se relie lui-même, dans Réglages, Sécurité."), 403);
      const r = await relierEntreprise(b.compte, lien, `administrateur ${qui}`);
      if (!r.ok) refuser(r.reason, r.statut);
    } else if (b.accepter === true) {
      const r = await creerCompteEntreprise({ fullName: d.nom, email: d.email, adresseVerifiee: d.adresseVerifiee, lien });
      if (!r.ok) refuser(r.adressePrise ? t("Un compte existe déjà avec cette adresse : reliez la demande à ce compte, si c'est bien la même personne.") : r.reason, 409);
    } else journaliser("entreprise.demande_refusee", qui, { mode: d.mode, email: d.email });
    await modifier((e) => { e.demandes = e.demandes.filter((x) => x.id !== d.id); });
    return reglages(c);
  }
  if (action === "acces") {
    const compte = (await comptesRelies()).find((x) => x.id === b.compte) ?? refuser(t("Compte introuvable."), 404);
    if (await estAdministrateur(compte.id)) refuser(t("L'accès d'un administrateur ne se ferme pas d'ici."), 403);
    await reglerAcces(compte.id, b.ferme === true ? "administrateur" : null, { administrateur: qui });
    return reglages(c);
  }
  return refuser(t("Adresse inconnue."), 404);
}

/** Toutes les routes `/helix/entreprise…`, sauf le retour du navigateur. */
export async function route(methode: string, sous: string, b: Record<string, unknown>, c: Contexte): Promise<Reponse> {
  try {
    const publique = ["", "commencer", "suivre", "annuaire"].includes(sous);
    if (publique && !c.jeton && !c.interfaceServie) return refuser(t("Jeton d'instance manquant ou invalide. L'administrateur le fournit avec l'adresse de l'instance."), 401);

    if (methode === "GET" && sous === "") {
      const e = await lire();
      const vue = (r: Commun | undefined) => (r?.active ? { nom: r.nom } : null);
      return { statut: 200, corps: { oidc: vue(e.oidc), annuaire: vue(e.annuaire) } };
    }
    if (methode === "POST" && sous === "suivre") return await suivre(b, c);
    if (methode === "POST" && sous === "commencer") return await commencer(actif(await lire(), "oidc"), "connexion", null, c);
    if (methode === "POST" && sous === "annuaire") {
      const r = actif(await lire(), "annuaire");
      let i: Identite;
      try {
        i = await parMotDePasse(r, b.identifiant, b.motDePasse);
      } catch (err) {
        if (!(err instanceof ErreurEntreprise) || err.statut < 500 || err.statut === 503) throw err;
        // Avant toute connexion, le détail (nom du serveur, compte de lecture) ne regarde que l'administrateur.
        console.error("[entreprise] annuaire :", err.message);
        return refuser(t("L'annuaire de l'entreprise ne répond pas. Réessayez dans un moment, ou voyez avec l'administrateur."), 502);
      }
      return finir(await admettre(r, i));
    }

    const qui = c.accountId;
    if (!qui) return refuser(t("Séance expirée ou absente. Reconnectez-vous pour accéder à vos données."), 401);
    if (methode === "GET" && sous === "moi") {
      const [e, lien] = [await lire(), await lienDe(qui)];
      return { statut: 200, corps: { lien: lien ? { mode: lien.mode, relieLe: lien.relieLe, seule: lien.seule === true, nom: e[lien.mode]?.nom ?? "" } : null, oidc: e.oidc?.active ? { nom: e.oidc.nom } : null, annuaire: e.annuaire?.active ? { nom: e.annuaire.nom } : null, duree: e.duree } };
    }
    if (methode === "POST" && sous === "relier") {
      const e = await lire();
      const r = b.mode === "annuaire" ? actif(e, "annuaire") : actif(e, "oidc");
      await exigerMotDePasse(qui, b);
      return "clientId" in r ? await commencer(r, "relier", qui, c) : await relier(qui, await parMotDePasse(r, b.identifiant, b.motDePasseEntreprise));
    }
    if (methode === "POST" && sous === "delier") {
      await exigerMotDePasse(qui, b);
      const r = await delierEntreprise(qui);
      return r.ok ? { statut: 200, corps: { ok: true } } : refuser(r.reason, r.statut);
    }
    if (methode === "POST" && sous === "confirmer") {
      if ((await lienDe(qui))?.mode !== "oidc") refuser(t("Ce compte n'est relié à aucun compte d'entreprise."), 409);
      return await commencer(actif(await lire(), "oidc"), "confirmer", qui, c);
    }
    if (!(await estAdministrateur(qui))) {
      journaliser("reglage.refuse", qui, { reglage: "connexion d'entreprise" });
      return refuser(t("Seul l'administrateur de l'instance règle la connexion avec le compte de l'entreprise."), 403);
    }
    if (methode === "GET" && sous === "reglages") return await reglages(c);
    return methode === "POST" ? await administrer(sous, b, qui, c) : refuser(t("Adresse inconnue."), 404);
  } catch (err) {
    if (!(err instanceof ErreurEntreprise)) {
      console.error("[entreprise]", err);
      return { statut: 500, corps: { error: { message: t("La connexion d'entreprise a rencontré une erreur. Le détail est dans les journaux de l'instance.") } } };
    }
    return { statut: err.statut, corps: { error: { message: err.message } } };
  }
}

/* --------------------------- les comptes déjà ouverts --------------------------- */

const RELECTURE_MS = Number(process.env.HELIX_ESSAI_RELECTURE_ANNUAIRE_MS) || 15 * 60_000;
/** Une clé d'API d'un compte de l'entreprise dort au-delà : elle se réveille à la connexion suivante. */
const CLE_API_JOURS = 7;

/** L'entreprise a-t-elle confirmé cette personne récemment ? Toujours vrai pour un compte qui a son propre mot de passe. */
export async function cleAdmise(accountId: string): Promise<boolean> {
  const lien = await lienDe(accountId);
  return !lien?.seule || Date.now() - Date.parse(lien.verifieLe) < CLE_API_JOURS * 24 * 3600_000;
}

/**
 * Relit l'annuaire : qui n'y est plus, y est désactivé ou a quitté le groupe exigé, perd ses séances et
 * ses clés. Un annuaire muet ne ferme rien (les séances finissent d'elles-mêmes).
 * Et si trois comptes ou plus disparaissent d'un coup, au moins la moitié de
 * tous, c'est le réglage ou le compte de lecture qu'il faut soupçonner.
 */
async function relireAnnuaire(): Promise<void> {
  const r = (await lire()).annuaire;
  if (!r?.active) return;
  const siens = (await comptesRelies()).filter((c) => c.lien.mode === "annuaire" && c.lien.seule && !c.accesFerme);
  if (siens.length === 0) return;
  const absents: string[] = [];
  // Par paquets : une liaison ne vit que quelques secondes.
  for (let n = 0; n < siens.length; n += 50) {
    await avecAnnuaire(r, async (l) => {
      for (const c of siens.slice(n, n + 50)) {
        const e = await retrouver(l, r, c.lien.sujet);
        // Toujours dans l'annuaire, mais sortie du groupe exigé : c'est un départ aussi.
        if (e && !(r.groupeRequis && (await identiteAnnuaire(l, r, e)).exclu)) await noterVerification(c.id);
        else absents.push(c.id);
      }
    });
  }
  if (absents.length >= 3 && absents.length * 2 >= siens.length) {
    console.error(`[entreprise] ${absents.length} comptes sur ${siens.length} absents de l'annuaire : rien n'est fermé, vérifiez le compte de lecture et la base de recherche.`);
    return;
  }
  for (const id of absents) await reglerAcces(id, "annuaire");
}

export async function demarrer(): Promise<void> {
  // Réglage pas encore lu, ou illisible : dans le doute, un compte de l'entreprise n'a que cette porte.
  brancherEntreprise({
    porteOuverte: (mode) => cache === null || cache[mode]?.active === true,
    verifier: async (lien, motDePasse) => {
      const r = (await lire().catch(() => null))?.annuaire;
      if (lien.mode !== "annuaire" || !r?.active || !motDePasse) return false;
      return avecAnnuaire(r, async (l) => {
        const e = await retrouver(l, r, lien.sujet);
        return e !== null && (await l.sePresenter(e.dn, motDePasse)).ok;
      }).catch((err: unknown) => {
        console.error("[entreprise] annuaire :", err instanceof Error ? err.message : err);
        return false;
      });
    },
  });
  brancherPlafond(async (accountId) => ((await lienDe(accountId))?.seule ? ((await lire().catch(() => null))?.duree ?? 12) * 3600_000 : null));
  await lire().catch((err: unknown) => console.error("[entreprise] réglage illisible, laissé en place :", err instanceof Error ? err.message : err));
  let occupe = false;
  setInterval(() => {
    if (occupe) return;
    occupe = true;
    void relireAnnuaire()
      .catch((err: unknown) => console.error("[entreprise] relecture de l'annuaire :", err instanceof Error ? err.message : err))
      .finally(() => { occupe = false; });
  }, RELECTURE_MS).unref();
}
