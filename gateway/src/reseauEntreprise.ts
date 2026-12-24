import { X509Certificate } from "node:crypto";
import { lookup } from "node:dns/promises";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { rootCertificates } from "node:tls";
import { interne, rechercheFixee, type AdresseResolue } from "./sortieReseau.ts";
import { t, tf } from "./langue.ts";

/**
 * Joindre le fournisseur d'identité ou l'annuaire de l'entreprise (24/12/2026,
 * connexionEntreprise.ts).
 *
 * `sortieReseau.ts` refuse tout le réseau interne, parce que l'adresse y vient
 * de n'importe quelle séance. Ici, elle vient de l'administrateur, mot de passe
 * redemandé, et un Keycloak ou un Active Directory en 10.x est le cas normal.
 * Restent refusés, quoi qu'il ait écrit : les adresses de métadonnées des
 * hébergeurs (elles donnent les clés de la machine), les adresses qui ne
 * désignent personne, et les redirections. L'adresse est résolue une fois,
 * jugée, puis la connexion part vers elle seule (« DNS rebinding »).
 */

export class ErreurEntreprise extends Error {
  readonly statut: number;
  constructor(message: string, statut = 502) {
    super(message);
    this.name = "ErreurEntreprise";
    this.statut = statut;
  }
}

const INTERDITES = new BlockList();
// Une règle IPv4 vaut aussi pour la même adresse écrite en IPv6 « mappée ».
INTERDITES.addSubnet("169.254.0.0", 16);
INTERDITES.addSubnet("0.0.0.0", 8);
INTERDITES.addSubnet("224.0.0.0", 3);
INTERDITES.addAddress("100.100.100.200");
INTERDITES.addAddress("168.63.129.16");
INTERDITES.addAddress("::", "ipv6");
INTERDITES.addSubnet("fe80::", 10, "ipv6");
INTERDITES.addSubnet("ff00::", 8, "ipv6");
INTERDITES.addAddress("fd00:ec2::254", "ipv6");
// NAT64 : l'adresse IPv4 portée n'est pas jugée, donc la traduction entière est refusée.
INTERDITES.addSubnet("64:ff9b::", 96, "ipv6");
INTERDITES.addSubnet("64:ff9b:1::", 48, "ipv6");

export function adresseInterdite(ip: string): boolean {
  const nue = ip.replace(/%.*$/, "");
  const v = isIP(nue);
  return v === 0 || INTERDITES.check(nue, v === 6 ? "ipv6" : "ipv4");
}

/** De la plus proche à la plus lointaine : la machine, le réseau de l'entreprise, Internet. */
export type Portee = 0 | 1 | 2;
const porteeDe = (ip: string): Portee => (/^(?:::ffff:)?127\.|^::1$/i.test(ip) ? 0 : interne(ip) ? 1 : 2);

export interface Destination {
  hote: string;
  adresses: AdresseResolue[];
  /** La plus proche des adresses du nom. */
  portee: Portee;
}

/** Résout et juge un nom. `delaiMs` : un serveur de noms muet ne retient pas la connexion. */
export async function resoudre(hoteBrut: string, delaiMs = 5000): Promise<Destination> {
  const hote = hoteBrut.toLowerCase().replace(/^\[|\]$/g, "");
  let adresses: AdresseResolue[];
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  try {
    adresses = await Promise.race([
      lookup(hote, { all: true }),
      new Promise<never>((_, non) => { minuterie = setTimeout(() => non(new Error("délai")), delaiMs); }),
    ]);
  } catch {
    throw new ErreurEntreprise(tf("Nom introuvable : {0}.", hote));
  } finally {
    clearTimeout(minuterie);
  }
  if (adresses.length === 0) throw new ErreurEntreprise(tf("Nom introuvable : {0}.", hote));
  if (adresses.some((a) => adresseInterdite(a.address))) throw new ErreurEntreprise(tf("L'adresse {0} est réservée à l'hébergeur ou ne désigne aucune machine : refusée.", hote), 400);
  return { hote, adresses, portee: Math.min(...adresses.map((a) => porteeDe(a.address))) as Portee };
}

/** Le certificat de l'autorité interne, relu ; `null` si ce n'en est pas un. Plusieurs peuvent se suivre. */
export function autoriteLisible(brut: unknown): string | null {
  if (typeof brut !== "string" || brut.length > 100_000) return null;
  // Seulement les certificats : une clé privée collée avec eux n'est ni gardée ni utilisée.
  const blocs = brut.match(/-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----/g);
  if (!blocs || blocs.length > 10) return null;
  try {
    return blocs.map((b) => new X509Certificate(b).toString().trim()).join("\n") + "\n";
  } catch {
    return null;
  }
}

/** Les autorités admises : celles de Node, plus celle de l'entreprise. Rien ne coupe la vérification. */
export const autorites = (pem?: string): { ca?: string[] } => (pem ? { ca: [...rootCertificates, pem] } : {});

const CERTIFICAT = /certificat|certificate|self.signed|CERT_|DEPTH_ZERO|ERR_TLS|UNABLE_TO_VERIFY|altnames/i;

/** Une erreur de connexion, dite sans rien recopier de ce que le serveur a envoyé. */
export function erreurLisible(e: unknown, hote: string): ErreurEntreprise {
  if (e instanceof ErreurEntreprise) return e;
  const code = String((e as NodeJS.ErrnoException)?.code ?? "");
  if (CERTIFICAT.test(`${code} ${(e as Error)?.message ?? ""}`)) {
    return new ErreurEntreprise(tf("Le certificat de {0} n'est pas reconnu : connexion refusée. Si votre entreprise a sa propre autorité, collez son certificat dans le réglage.", hote));
  }
  if (code === "ECONNREFUSED") return new ErreurEntreprise(tf("{0} refuse la connexion : vérifiez l'adresse et le port.", hote));
  return new ErreurEntreprise(tf("{0} ne répond pas.", hote));
}

const DELAI_MS = 10_000;
const CORPS_MAX = 512 * 1024;

export interface ReponseJson {
  statut: number;
  json: Record<string, unknown>;
}

/**
 * Un échange JSON en https, sans redirection, borné en taille et en temps.
 * `plusProche` : la portée du fournisseur lui-même. Un document de découverte
 * lu sur Internet ne doit pas envoyer l'instance vers le réseau interne ; un
 * fournisseur interne, lui, peut désigner ses voisins.
 */
export async function echangerJson(
  brute: string,
  options: { methode?: "GET" | "POST"; entetes?: Record<string, string>; corps?: string; autorite?: string; plusProche?: Portee } = {},
): Promise<ReponseJson & { portee: Portee }> {
  let url: URL;
  try {
    url = new URL(brute);
  } catch {
    throw new ErreurEntreprise(t("Adresse invalide."), 400);
  }
  if (url.protocol !== "https:" || url.username || url.password) throw new ErreurEntreprise(t("Une adresse en https:// est attendue."), 400);
  const cible = await resoudre(url.hostname);
  if (options.plusProche !== undefined && cible.portee < options.plusProche) {
    throw new ErreurEntreprise(tf("Le fournisseur renvoie vers une machine du réseau interne ({0}) : refusé.", cible.hote), 400);
  }
  return new Promise((ok, ko) => {
    let fini = false;
    const conclure = (f: () => void) => {
      if (fini) return;
      fini = true;
      clearTimeout(minuterie);
      f();
      req.destroy();
    };
    const req = https.request(
      {
        host: cible.hote,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: options.methode ?? "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "helix",
          Connection: "close",
          ...options.entetes,
          ...(options.corps !== undefined ? { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": String(Buffer.byteLength(options.corps)) } : {}),
        },
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
        agent: false,
        lookup: rechercheFixee(cible.adresses),
        ...autorites(options.autorite),
      },
      (res) => {
        const statut = res.statusCode ?? 0;
        if (statut >= 300 && statut < 400) return conclure(() => ko(new ErreurEntreprise(tf("{0} renvoie vers une autre adresse : refusé. Donnez l'adresse définitive.", cible.hote))));
        const morceaux: Buffer[] = [];
        let taille = 0;
        res.on("data", (b: Buffer) => {
          taille += b.length;
          if (taille > CORPS_MAX) return conclure(() => ko(new ErreurEntreprise(tf("La réponse de {0} est trop longue.", cible.hote))));
          morceaux.push(b);
        });
        res.on("error", (e) => conclure(() => ko(erreurLisible(e, cible.hote))));
        res.on("end", () => conclure(() => {
          let json: unknown;
          try {
            json = JSON.parse(Buffer.concat(morceaux).toString("utf8"));
          } catch {
            json = null;
          }
          if (!res.complete || !json || typeof json !== "object" || Array.isArray(json)) return ko(new ErreurEntreprise(tf("La réponse de {0} est illisible.", cible.hote)));
          ok({ statut, json: json as Record<string, unknown>, portee: cible.portee });
        }));
      },
    );
    const minuterie = setTimeout(() => conclure(() => ko(new ErreurEntreprise(tf("{0} ne répond pas.", cible.hote)))), DELAI_MS);
    req.on("error", (e) => conclure(() => ko(erreurLisible(e, cible.hote))));
    req.end(options.corps);
  });
}
