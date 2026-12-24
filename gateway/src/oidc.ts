import { createPublicKey, verify, type JsonWebKey, type KeyObject } from "node:crypto";
import { memeEtat } from "./retourOauth.ts";
import { echangerJson, ErreurEntreprise, type Portee } from "./reseauEntreprise.ts";
import { t } from "./langue.ts";

/**
 * OpenID Connect, côté client (24/12/2026) : le protocole seul. Qui a le droit
 * d'entrer, avec quel compte, se décide dans connexionEntreprise.ts.
 *
 * Le jeton d'identité est vérifié en entier bien qu'il arrive par une liaison
 * directe et chiffrée (la norme en dispenserait) : une erreur de réglage ou un
 * intermédiaire qui déchiffre le trafic ne doit pas suffire à entrer.
 */

/** Un fournisseur, tel que l'administrateur l'a réglé. */
export interface Fournisseur {
  emetteur: string;
  clientId: string;
  clientSecret?: string;
  autorite?: string;
}

export interface Decouverte {
  emetteur: string;
  autorisation: string;
  jetons: string;
  cles: string;
  methodes: string[];
  portee: Portee;
}

/** L'émetteur saisi, débarrassé de ce que l'on colle souvent avec. La barre finale compte pour certains (Authentik). */
export function emetteurNet(brut: unknown): string | null {
  if (typeof brut !== "string" || brut.length > 500) return null;
  const texte = brut.trim().replace(/\.well-known\/openid-configuration\/?$/, "");
  try {
    const u = new URL(texte);
    if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) return null;
    return u.pathname === "/" ? u.origin : u.href;
  } catch {
    return null;
  }
}

const sansBarre = (s: string) => s.replace(/\/+$/, "");

const enCache = new Map<string, { le: number; d: Decouverte }>();
const FRAICHEUR_MS = 60 * 60_000;
const cleCache = (f: Fournisseur) => `${f.emetteur}\n${f.autorite ?? ""}`;

export async function decouvrir(f: Fournisseur, fraiche = false): Promise<Decouverte> {
  const garde = enCache.get(cleCache(f));
  if (!fraiche && garde && Date.now() - garde.le < FRAICHEUR_MS) return garde.d;
  const r = await echangerJson(`${sansBarre(f.emetteur)}/.well-known/openid-configuration`, { autorite: f.autorite });
  if (r.statut !== 200) throw new ErreurEntreprise(t("Aucun fournisseur d'identité à cette adresse."));
  const texte = (c: string) => (typeof r.json[c] === "string" ? (r.json[c] as string) : "");
  /*
   * L'émetteur annoncé doit être celui qu'on a demandé, sinon un autre
   * fournisseur signerait à sa place. Microsoft « common » annonce
   * `{tenantid}` : il échoue ici, et c'est voulu.
   */
  if (sansBarre(texte("issuer")) !== sansBarre(f.emetteur)) throw new ErreurEntreprise(t("Ce fournisseur se présente sous une autre adresse que celle du réglage."));
  const d: Decouverte = {
    emetteur: texte("issuer"),
    autorisation: texte("authorization_endpoint"),
    jetons: texte("token_endpoint"),
    cles: texte("jwks_uri"),
    methodes: Array.isArray(r.json.token_endpoint_auth_methods_supported) ? r.json.token_endpoint_auth_methods_supported.filter((m): m is string => typeof m === "string") : [],
    portee: r.portee,
  };
  for (const adresse of [d.autorisation, d.jetons, d.cles]) {
    if (!/^https:\/\/[^\s@]+$/.test(adresse)) throw new ErreurEntreprise(t("Ce fournisseur n'annonce pas toutes ses adresses en https."));
  }
  if (enCache.size > 20) enCache.clear();
  enCache.set(cleCache(f), { le: Date.now(), d });
  return d;
}

/* ---------------------------------- clés ----------------------------------- */

type Jwk = JsonWebKey & { kid?: string; use?: string; alg?: string };
const clesEnCache = new Map<string, { le: number; cles: Jwk[] }>();

export async function clesDe(f: Fournisseur, d: Decouverte, fraiches = false): Promise<Jwk[]> {
  const cache = `${cleCache(f)}\n${d.cles}`;
  const garde = clesEnCache.get(cache);
  if (!fraiches && garde && Date.now() - garde.le < FRAICHEUR_MS) return garde.cles;
  const r = await echangerJson(d.cles, { autorite: f.autorite, plusProche: d.portee });
  const cles = Array.isArray(r.json.keys) ? (r.json.keys.slice(0, 50).filter((k) => k && typeof k === "object") as Jwk[]) : [];
  if (r.statut !== 200 || cles.length === 0) throw new ErreurEntreprise(t("Les clés de signature du fournisseur sont illisibles."));
  if (clesEnCache.size > 20) clesEnCache.clear();
  clesEnCache.set(cache, { le: Date.now(), cles });
  return cles;
}

/* ----------------------------- jeton d'identité ----------------------------- */

export type Revendications = Record<string, unknown> & { iss: string; sub: string };
export type Verdict = { ok: true; revendications: Revendications } | { ok: false; raison: string };

/*
 * Les deux seules signatures admises, et la clé que chacune exige. La table
 * part de l'algorithme annoncé et impose le type de clé : `none` et `HS256`
 * n'y sont pas, et une clé publique RSA ne peut donc jamais servir de secret
 * partagé (confusion HS/RS).
 */
const ALGORITHMES = {
  RS256: { kty: "RSA", options: (cle: KeyObject) => ({ key: cle }) },
  ES256: { kty: "EC", options: (cle: KeyObject) => ({ key: cle, dsaEncoding: "ieee-p1363" as const }) },
} as const;

const TOLERANCE_S = 60;
const AGE_MAX_S = 10 * 60;
const JETON_MAX = 100_000;

function objet(b64: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function clePour(jwk: Jwk, alg: keyof typeof ALGORITHMES): KeyObject | null {
  if (jwk.kty !== ALGORITHMES[alg].kty || jwk.use === "enc" || (jwk.alg !== undefined && jwk.alg !== alg)) return null;
  if (alg === "ES256" && jwk.crv !== "P-256") return null;
  try {
    // Les champs publics seulement : rien d'autre de ce document ne nous regarde.
    const cle = createPublicKey({ format: "jwk", key: alg === "RS256" ? { kty: "RSA", n: jwk.n, e: jwk.e } : { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y } });
    if (alg === "RS256" && (cle.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) return null;
    return cle;
  } catch {
    return null;
  }
}

/**
 * Vérifie un jeton d'identité. La raison d'un refus est un mot technique, pour
 * le journal ; `cle-inconnue` dit à l'appelant de relire les clés une fois (le
 * fournisseur les a peut-être renouvelées).
 */
export function verifierJeton(
  jeton: unknown,
  cles: Jwk[],
  attendu: { emetteurs: string[]; clientId: string; nonce: string; maintenant?: number },
): Verdict {
  const non = (raison: string): Verdict => ({ ok: false, raison });
  if (typeof jeton !== "string" || jeton.length > JETON_MAX || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(jeton)) return non("forme");
  const [tete, corps, signature] = jeton.split(".") as [string, string, string];
  const entete = objet(tete);
  if (!entete || entete.crit !== undefined) return non("forme");
  if (typeof entete.alg !== "string" || !Object.hasOwn(ALGORITHMES, entete.alg)) return non("algorithme");
  const alg = entete.alg as keyof typeof ALGORITHMES;

  const kid = entete.kid;
  // Ni `jwk`, ni `jku`, ni `x5u` de l'en-tête : une clé ne vient que du fournisseur.
  const candidates = cles.filter((k) => (kid === undefined ? true : k.kid === kid)).map((k) => clePour(k, alg)).filter((k): k is KeyObject => k !== null);
  if (candidates.length === 0) return non("cle-inconnue");
  if (kid === undefined && candidates.length > 1) return non("cle-ambigue");
  const signe = Buffer.from(`${tete}.${corps}`, "ascii");
  const octets = Buffer.from(signature, "base64url");
  const juste = candidates.some((cle) => {
    try {
      return verify("sha256", signe, ALGORITHMES[alg].options(cle), octets);
    } catch {
      return false;
    }
  });
  if (!juste) return non("signature");

  const r = objet(corps);
  if (!r) return non("forme");
  if (typeof r.iss !== "string" || !attendu.emetteurs.includes(r.iss)) return non("iss");
  const destinataires = Array.isArray(r.aud) ? r.aud : [r.aud];
  if (!destinataires.includes(attendu.clientId)) return non("aud");
  if ((destinataires.length > 1 || r.azp !== undefined) && r.azp !== attendu.clientId) return non("azp");
  const ici = (attendu.maintenant ?? Date.now()) / 1000;
  const nombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (!nombre(r.exp) || r.exp <= ici - TOLERANCE_S) return non("exp");
  if (!nombre(r.iat) || r.iat > ici + TOLERANCE_S || r.iat < ici - AGE_MAX_S) return non("iat");
  if (r.nbf !== undefined && (!nombre(r.nbf) || r.nbf > ici + TOLERANCE_S)) return non("nbf");
  if (typeof r.nonce !== "string" || !memeEtat(r.nonce, attendu.nonce)) return non("nonce");
  if (typeof r.sub !== "string" || !r.sub || r.sub.length > 255) return non("sub");
  return { ok: true, revendications: r as Revendications };
}

/* --------------------------------- échange --------------------------------- */

const formEncode = (s: string) => new URLSearchParams({ x: s }).toString().slice(2);

/** Échange le code contre le jeton d'identité, vérifié. Le jeton d'accès n'est ni lu ni gardé. */
export async function echangerCode(
  f: Fournisseur,
  p: { code: string; verificateur: string; redirection: string; nonce: string; emetteurs: string[] },
): Promise<Revendications> {
  const d = await decouvrir(f);
  const corps = new URLSearchParams({ grant_type: "authorization_code", code: p.code, redirect_uri: p.redirection, code_verifier: p.verificateur });
  const entetes: Record<string, string> = {};
  if (!f.clientSecret) corps.set("client_id", f.clientId);
  else if (d.methodes.includes("client_secret_post")) {
    corps.set("client_id", f.clientId);
    corps.set("client_secret", f.clientSecret);
  } else entetes.Authorization = `Basic ${Buffer.from(`${formEncode(f.clientId)}:${formEncode(f.clientSecret)}`).toString("base64")}`;

  const r = await echangerJson(d.jetons, { methode: "POST", entetes, corps: corps.toString(), autorite: f.autorite, plusProche: d.portee });
  if (r.statut !== 200) {
    const code = r.json.error;
    if (code === "invalid_client" || code === "unauthorized_client") throw new ErreurEntreprise(t("Le fournisseur ne reconnaît pas l'identifiant ou le secret de l'application."));
    if (code === "invalid_grant") throw new ErreurEntreprise(t("Le code de connexion a expiré ou a déjà servi. Recommencez."));
    throw new ErreurEntreprise(t("Le fournisseur a refusé la connexion."));
  }
  const attendu = { emetteurs: p.emetteurs, clientId: f.clientId, nonce: p.nonce };
  let verdict = verifierJeton(r.json.id_token, await clesDe(f, d), attendu);
  // Clés renouvelées depuis la dernière lecture : relues une fois, pas plus.
  if (!verdict.ok && verdict.raison === "cle-inconnue") verdict = verifierJeton(r.json.id_token, await clesDe(f, d, true), attendu);
  if (!verdict.ok) {
    console.error(`[entreprise] jeton d'identité refusé : ${verdict.raison}`);
    throw new ErreurEntreprise(verdict.raison === "iat" || verdict.raison === "exp" || verdict.raison === "nbf"
      ? t("La réponse du fournisseur est périmée. Vérifiez que l'heure de cette machine est juste.")
      : t("La réponse du fournisseur n'a pas pu être vérifiée : connexion refusée."));
  }
  return verdict.revendications;
}
