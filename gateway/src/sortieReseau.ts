import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { pipeline, Readable } from "node:stream";
import zlib from "node:zlib";
import type { BackendConfig } from "./types.ts";
import { t, tf } from "./langue.ts";

/**
 * Ce que l'instance accepte de joindre pour le compte d'une séance : pas le
 * réseau interne de l'entreprise, ni les métadonnées d'hébergeur.
 *
 * Tiré de fournisseurs.ts le 26/09/2026 (revue de sécurité) : le contrôle ne
 * valait qu'à l'ajout d'un fournisseur « compatible », sur son `/models`.
 * Ensuite, les vraies requêtes suivaient les redirections et résolvaient le
 * nom à nouveau : un serveur qui répondait bien à l'essai puis renvoyait
 * `302 → http://192.168.1.10/…` faisait lire le réseau interne par
 * l'instance, et rendait la page lue dans la réponse (reproduit). Chaque
 * requête vers un modèle ajouté par clé repasse donc ici, et ne suit aucune
 * redirection (`redirectionPour`).
 *
 * « DNS rebinding », fermé le 08/12/2026 : le nom était résolu ici, jugé,
 * puis `fetch` le résolvait à nouveau pour se connecter. Un serveur de noms
 * complice répondait une adresse publique au contrôle, puis 127.0.0.1 ou une
 * machine de l'entreprise à la connexion (reproduit :
 * scripts/essai-rebinding.mjs). Désormais le nom est résolu une fois, chaque
 * adresse jugée, et la connexion part vers ces adresses-là (`fetchFixe` :
 * `http.request` de Node et son option `lookup`, sans dépendance) ; le nom
 * reste celui de l'en-tête Host, du SNI et du certificat.
 */

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; statut: number; message: string };

/**
 * Une adresse IP appartient-elle au réseau interne de la machine ?
 *
 * Sert à refuser les cibles qu'une séance n'a rien à faire d'atteindre par
 * l'intermédiaire de l'instance : le réseau local de l'entreprise, les
 * métadonnées d'hébergeur (169.254.169.254), les adresses de service.
 */
export function interne(ip: string): boolean {
  /*
   * Une adresse IPv4 écrite en IPv6 « mappée », sous sa forme hexadécimale :
   * c'est ainsi que l'analyseur d'adresses (WHATWG, `new URL`) réécrit
   * `[::ffff:127.0.0.1]`, en `[::ffff:7f00:1]`. Elle échappait au contrôle
   * (tournée du 28/09/2026, SECURITE.md § 41) ; relue en IPv4.
   */
  const hexa = /^(?:(?:0{1,4}:){5}|::(?:0{1,4}:)?)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
  if (hexa) {
    const [h, l] = [parseInt(hexa[1]!, 16), parseInt(hexa[2]!, 16)];
    return interne(`${h >> 8}.${h & 255}.${l >> 8}.${l & 255}`);
  }
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.replace(/^::ffff:/i, ""));
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    // Multidiffusion (224/4), plage réservée (240/4) et diffusion : jamais un service web, et
    // le filtre d'Electron les refusait déjà (relevé du 08/12/2026, passerelle alignée).
    if (a >= 224) return true;
    return false;
  }
  // Un nom d'hôte n'est pas une adresse : il sera jugé une fois résolu (mcp.ts le passe tel quel).
  if (!ip.includes(":")) return false;
  const groupes = groupesIpv6(ip);
  if (!groupes) return true; // IPv6 illisible : refusée plutôt que devinée
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groupes as [number, number, number, number, number, number, number, number];
  const ipv4De = (h: number, l: number) => `${h >> 8}.${h & 255}.${l >> 8}.${l & 255}`;
  // IPv4 « compatible » (::a.b.c.d, déprécié mais encore accepté par certains systèmes) et
  // NAT64 (64:ff9b::/96, 64:ff9b:1::/48) : l'adresse IPv4 portée est jugée elle-même (08/12/2026).
  if (!g0 && !g1 && !g2 && !g3 && !g4 && !g5 && (g6 || g7 > 1)) return interne(ipv4De(g6, g7));
  if (g0 === 0x64 && g1 === 0xff9b && (!g2 || g2 === 1)) return interne(ipv4De(g6, g7));
  if (groupes.every((g) => !g)) return true; // ::
  if (!g0 && !g1 && !g2 && !g3 && !g4 && !g5 && !g6 && g7 === 1) return true; // ::1
  if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7, adresses privées
  if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true; // lien local, site local
  if ((g0 & 0xff00) === 0xff00) return true; // multidiffusion
  return false;
}

/** Les huit groupes d'une adresse IPv6 (forme abrégée et IPv4 finale comprises), ou null. */
function groupesIpv6(brute: string): number[] | null {
  let ip = brute.toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const v4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (v4) {
    const o = v4.slice(1).map(Number);
    if (o.some((n) => n > 255)) return null;
    ip = ip.slice(0, v4.index) + `${((o[0]! << 8) | o[1]!).toString(16)}:${((o[2]! << 8) | o[3]!).toString(16)}`;
  }
  const moities = ip.split("::");
  if (moities.length > 2) return null;
  const lire = (m: string) => (m ? m.split(":") : []);
  const debut = lire(moities[0]!), fin = moities.length === 2 ? lire(moities[1]!) : [];
  const manque = 8 - debut.length - fin.length;
  if (moities.length === 2 ? manque < 1 : manque !== 0) return null;
  const tous = [...debut, ...Array(moities.length === 2 ? manque : 0).fill("0"), ...fin];
  if (tous.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return tous.map((g) => parseInt(g, 16));
}

const boucleLocale = (hote: string): boolean =>
  hote === "localhost" || hote === "127.0.0.1" || hote === "::1" || hote === "[::1]";

/**
 * Vérifie qu'une adresse d'API n'est pas une porte vers le réseau interne.
 *
 * Avec le fournisseur « compatible », c'est la personne qui choisit l'hôte, et
 * c'est l'instance qui se connecte : sans ce contrôle, toute séance faisait
 * balayer le réseau de l'entreprise par le serveur, et lisait le résultat dans
 * la réponse. La boucle locale reste admise, et seulement elle : c'est le cas
 * d'un moteur de modèles installé sur la machine (LM Studio, Ollama), qui est
 * la raison d'être du fournisseur « compatible ».
 */
export async function adresseSortanteSure(
  brute: string,
  /** Le web des employés (webGarde.ts) : la boucle locale non plus, où tournent la passerelle, LM Studio, OpenClaw. */
  options: { boucleLocale?: boolean } = {},
): Promise<Resultat<AdresseResolue[] | null>> {
  let url: URL;
  try {
    url = new URL(brute);
  } catch {
    return { ok: false, statut: 400, message: t("Adresse invalide.") };
  }
  const hote = url.hostname.toLowerCase();
  if (boucleLocale(hote)) {
    return options.boucleLocale === false
      ? { ok: false, statut: 400, message: t("Adresse de cette machine : refusée.") }
      : { ok: true, valeur: null };
  }

  let adresses: AdresseResolue[] = [];
  try {
    adresses = await lookup(hote, { all: true });
  } catch {
    return { ok: false, statut: 400, message: tf("Nom introuvable : {0}.", hote) };
  }
  if (adresses.length === 0) return { ok: false, statut: 400, message: tf("Nom introuvable : {0}.", hote) };
  if (adresses.some((a) => interne(a.address))) {
    return {
      ok: false,
      statut: 400,
      message: t("Cette adresse désigne une machine du réseau interne. Donnez l'adresse publique du fournisseur, ou celle d'un moteur installé sur cette machine (localhost)."),
    };
  }
  return { ok: true, valeur: adresses };
}

/** Une adresse obtenue en résolvant un nom, déjà jugée. */
export type AdresseResolue = { address: string; family: number };

/**
 * La résolution que fait d'ordinaire la connexion, remplacée par les adresses
 * déjà jugées : aucune nouvelle question au serveur de noms entre le contrôle
 * et la connexion.
 */
export function rechercheFixee(adresses: AdresseResolue[]): LookupFunction {
  return (hote, options, rappel) => {
    const famille = options.family === 4 || options.family === 6 ? options.family : 0;
    const permises = famille ? adresses.filter((a) => a.family === famille) : adresses;
    if (permises.length === 0) {
      rappel(Object.assign(new Error(`getaddrinfo ENOTFOUND ${hote}`), { code: "ENOTFOUND" }), "", 0);
      return;
    }
    if (options.all) (rappel as (e: null, a: AdresseResolue[]) => void)(null, permises);
    else rappel(null, permises[0]!.address, permises[0]!.family);
  };
}

type Connexion = (entree: string | URL | Request, init: RequestInit | undefined, adresses: AdresseResolue[]) => Promise<Response>;
let connexionEssai: Connexion | null = null;

/**
 * Pour les essais seulement : ceux qui simulent le web remplacent
 * `globalThis.fetch` par un faux web ; `fetchFixe` ne passant plus par lui,
 * ils le lui désignent ici (le jugement des adresses reste fait avant). Aucune
 * route ne la connaît. `null` rétablit la vraie connexion.
 */
export function remplacerConnexionPourEssais(fn: Connexion | null): void {
  connexionEssai = fn;
}

/** Les statuts dont la réponse n'a jamais de corps (Fetch, « null body status »). */
const SANS_CORPS = new Set([101, 103, 204, 205, 304]);

/**
 * Un `fetch` qui se connecte aux adresses données, déjà jugées, et à elles
 * seules (08/12/2026, « DNS rebinding »).
 *
 * `http.request`/`https.request` de Node avec l'option `lookup` : le nom
 * reste celui de l'adresse pour l'en-tête Host, le SNI et la vérification du
 * certificat. Rend une `Response` comme `fetch` : statut, en-têtes, corps en
 * flux (décompressé : gzip, deflate, br), annulation par `signal`. Aucune
 * redirection suivie : `redirect: "error"` la refuse, sinon la réponse 3xx est
 * rendue telle quelle et l'appelant fait repasser l'adresse suivante par le
 * jugement. Pas de mise en commun des connexions (`agent: false`) : une
 * connexion ouverte sous un autre jugement (un MCP de l'intégrateur, qui admet
 * le réseau interne) ne doit pas resservir ici.
 */
export async function fetchFixe(entree: string | URL | Request, init: RequestInit | undefined, adresses: AdresseResolue[]): Promise<Response> {
  if (connexionEssai) return connexionEssai(entree, init, adresses);
  const demande = new Request(entree, init);
  const signal = init?.signal ?? (entree instanceof Request ? entree.signal : undefined);
  if (signal?.aborted) throw signal.reason;
  const url = new URL(demande.url);
  const module = url.protocol === "https:" ? https : url.protocol === "http:" ? http : null;
  if (!module) throw new TypeError("fetch failed", { cause: new Error(`protocole non pris en charge : ${url.protocol}`) });
  if (adresses.length === 0) throw new TypeError("fetch failed", { cause: new Error(`aucune adresse pour ${url.hostname}`) });
  const corps = demande.body ? Buffer.from(await demande.arrayBuffer()) : null;
  const entetes: Record<string, string> = {};
  demande.headers.forEach((valeur, nom) => {
    if (!["host", "connection", "content-length", "transfer-encoding", "keep-alive"].includes(nom)) entetes[nom] = valeur;
  });
  // Ce que `fetch` envoie de lui-même.
  entetes["accept"] ??= "*/*";
  entetes["accept-encoding"] ??= "gzip, deflate, br";
  entetes["user-agent"] ??= "node";
  if (corps) entetes["content-length"] = String(corps.length);
  const redirection = init?.redirect ?? (entree instanceof Request ? entree.redirect : "follow");

  return new Promise<Response>((ok, ko) => {
    let rendue = false;
    let recue: http.IncomingMessage | null = null;
    const echec = (e: unknown) => {
      if (rendue) return;
      rendue = true;
      signal?.removeEventListener("abort", annuler);
      ko(signal?.aborted ? signal.reason : new TypeError("fetch failed", { cause: e }));
    };
    function annuler() {
      const raison = signal?.reason instanceof Error ? signal.reason : new Error("annulé");
      recue?.destroy(raison);
      req.destroy(raison);
      echec(raison);
    }
    const req = module.request(url, { method: demande.method, headers: entetes, lookup: rechercheFixee(adresses), agent: false }, (res) => {
      recue = res;
      const statut = res.statusCode ?? 0;
      if (statut >= 300 && statut < 400 && res.headers.location && redirection === "error") {
        res.destroy();
        echec(new Error("redirection refusée"));
        return;
      }
      const recus = new Headers();
      for (let i = 0; i + 1 < res.rawHeaders.length; i += 2) {
        try {
          recus.append(res.rawHeaders[i]!, res.rawHeaders[i + 1]!);
        } catch {
          /* en-tête illisible : ignoré, comme fetch le refuserait */
        }
      }
      let corpsRecu: ReadableStream | null = null;
      if (demande.method === "HEAD" || SANS_CORPS.has(statut)) res.resume();
      else {
        const codage = String(res.headers["content-encoding"] ?? "").trim().toLowerCase();
        const decodeur =
          codage === "gzip" || codage === "x-gzip"
            ? zlib.createGunzip({ finishFlush: zlib.constants.Z_SYNC_FLUSH })
            : codage === "deflate"
              ? zlib.createInflate({ finishFlush: zlib.constants.Z_SYNC_FLUSH })
              : codage === "br"
                ? zlib.createBrotliDecompress({ finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH })
                : null;
        const flux = decodeur ? pipeline(res, decodeur, () => undefined) : res;
        corpsRecu = Readable.toWeb(flux) as unknown as ReadableStream;
      }
      let reponse: Response;
      try {
        reponse = new Response(corpsRecu, { status: statut, statusText: res.statusMessage ?? "", headers: recus });
      } catch (e) {
        res.destroy();
        echec(e);
        return;
      }
      Object.defineProperty(reponse, "url", { value: url.href });
      rendue = true;
      // L'annulation reste branchée tant que le corps arrive.
      res.once("close", () => signal?.removeEventListener("abort", annuler));
      ok(reponse);
    });
    signal?.addEventListener("abort", annuler, { once: true });
    req.on("error", echec);
    req.end(corps ?? undefined);
  });
}

/**
 * Résout, juge, puis se connecte aux adresses jugées : le `fetch` vers une
 * adresse que choisit une personne, un modèle ou une page lue. Un refus est
 * une erreur dont le message se dit à l'écran.
 */
export async function fetchSortantSur(
  entree: string | URL | Request,
  init: RequestInit | undefined,
  options: { boucleLocale?: boolean } = {},
): Promise<Response> {
  const sure = await adresseSortanteSure(entree instanceof Request ? entree.url : String(entree), options);
  if (!sure.ok) throw new Error(sure.message);
  // La boucle locale admise (un moteur de la machine) : écrite telle quelle, le nom ne quitte pas la machine.
  if (sure.valeur === null) return fetch(entree, init);
  return fetchFixe(entree, init, sure.valeur);
}

/** Un modèle ajouté par clé depuis l'interface (fournisseurs.ts) : lui seul désigne une adresse choisie par une personne. */
const choisieParUnePersonne = (b: BackendConfig) => b.origine === "cle";

/** Refus à dire, ou null : l'adresse du modèle est joignable sans risque. */
export async function refusSortie(b: BackendConfig): Promise<string | null> {
  if (!choisieParUnePersonne(b)) return null;
  const r = await adresseSortanteSure(b.baseUrl);
  return r.ok ? null : r.message;
}

/** Aucune redirection pour un modèle ajouté par clé ; les moteurs de l'instance gardent le comportement habituel. */
export const redirectionPour = (b: BackendConfig): "error" | "follow" => (choisieParUnePersonne(b) ? "error" : "follow");

/**
 * Le `fetch` vers un modèle : pour un modèle ajouté par clé, l'adresse résolue
 * et jugée à chaque appel, puis fixée à la connexion (08/12/2026, « DNS
 * rebinding ») ; les moteurs de l'instance gardent `fetch`.
 */
export const fetchPour = (b: BackendConfig): typeof fetch =>
  (choisieParUnePersonne(b) ? (entree, init) => fetchSortantSur(entree, init) : (entree, init) => fetch(entree, init)) as typeof fetch;
