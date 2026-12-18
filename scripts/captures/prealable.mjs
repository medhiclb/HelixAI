/*
 * Module chargé avant la passerelle d'essai des captures (`node --import`),
 * 28/09/2026. Il garde la passerelle sur la machine :
 *
 *  - api.mistral.ai est servi par le faux modèle de la scène (faux-modele.mjs,
 *    sous `/mistral`) : la clé branchée dans la scène est factice, et le
 *    « Mistral AI » de l'écran d'usage est ce faux serveur. L'adresse reste
 *    celle de Mistral pour la passerelle : c'est à elle qu'elle reconnaît le
 *    fournisseur et ses prix publiés (prixPublies.ts) ;
 *  - toute autre adresse hors de la boucle locale est refusée et notée dans
 *    le fichier `HELIX_CAPTURES_SORTIES` (le capteur dit à la fin ce qui a
 *    voulu sortir) ;
 *  - le nom api.mistral.ai se résout sans DNS (une adresse de documentation,
 *    RFC 5737), pour que le contrôle des adresses sortantes (sortieReseau.ts)
 *    passe sans réseau ;
 *  - la démonstration de Gaspard (15/12/2026, `HELIX_CAPTURES_IMAP`) : le
 *    serveur IMAP de la scène se résout en une adresse publique (celle que
 *    la passerelle juge, comme une vraie boîte), et la connexion TLS vers
 *    elle est conduite au faux serveur IMAP local (faux-imap.mjs), avec son
 *    certificat.
 */
import { appendFileSync } from "node:fs";
import dns from "node:dns/promises";
import tls from "node:tls";
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";

const IMAP = process.env.HELIX_CAPTURES_IMAP ? JSON.parse(process.env.HELIX_CAPTURES_IMAP) : null;

const FAUX = process.env.HELIX_CAPTURES_FAUX ?? "";
const SORTIES = process.env.HELIX_CAPTURES_SORTIES ?? "";
const LOCAUX = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

const lookupOrigine = dns.lookup;
dns.lookup = async (nom, options) => {
  if (nom === "api.mistral.ai") {
    const r = { address: "203.0.113.10", family: 4 };
    return (typeof options === "object" && options?.all) ? [r] : r;
  }
  if (IMAP && String(nom).toLowerCase() === IMAP.hote) {
    const r = { address: IMAP.ip, family: 4 };
    return (typeof options === "object" && options?.all) ? [r] : r;
  }
  return lookupOrigine(nom, options);
};
if (IMAP) {
  const tlsOrigine = tls.connect;
  tls.connect = (...a) => {
    const o = a[0];
    if (o && typeof o === "object" && !o.socket && (o.host === IMAP.ip || o.host === IMAP.hote)) a[0] = { ...o, host: "127.0.0.1", port: IMAP.port, ca: IMAP.ca };
    return tlsOrigine(...a);
  };
}
syncBuiltinESMExports();

/*
 * La connexion fixée de la passerelle (sortieReseau.ts, `fetchFixe`, 08/12/2026) :
 * un fournisseur ajouté par clé est joint par `https.request` sur l'adresse jugée,
 * pas par `fetch`. Sans ce renvoi, le Mistral factice partait vers l'adresse de
 * documentation et l'ajout échouait à 10 s (18/12/2026, captures russes).
 */
if (FAUX) {
  const requeteOrigine = https.request;
  https.request = (cible, ...reste) => {
    const u = cible instanceof URL ? cible : typeof cible === "string" ? new URL(cible) : null;
    if (u?.hostname !== "api.mistral.ai") return requeteOrigine(cible, ...reste);
    const options = typeof reste[0] === "function" ? {} : { ...(reste[0] ?? {}) };
    const rappel = typeof reste[0] === "function" ? reste[0] : reste[1];
    delete options.lookup;
    return http.request(new URL(`${FAUX}/mistral${u.pathname}${u.search}`), options, rappel);
  };
  syncBuiltinESMExports();
}

const fetchOrigine = globalThis.fetch;
globalThis.fetch = async (entree, options) => {
  const brute = typeof entree === "string" || entree instanceof URL ? String(entree) : entree.url;
  const a = new URL(brute);
  if (LOCAUX.has(a.hostname)) return fetchOrigine(entree, options);
  if (a.hostname === "api.mistral.ai" && FAUX) {
    const vers = `${FAUX}/mistral${a.pathname}${a.search}`;
    return fetchOrigine(vers, typeof entree === "string" || entree instanceof URL ? options : { ...options, method: entree.method, headers: entree.headers, body: entree.body });
  }
  if (SORTIES) appendFileSync(SORTIES, `${a.origin}${a.pathname}\n`);
  throw new TypeError(`fetch failed (captures : aucune sortie vers ${a.hostname})`);
};
