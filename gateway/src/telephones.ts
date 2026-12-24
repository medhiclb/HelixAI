import { createHash, randomInt } from "node:crypto";

/**
 * Relier un téléphone à l'instance, par QR code (24/12/2026).
 *
 * L'application mobile n'a rien au départ : ni jeton d'instance, ni séance, ni
 * certificat auquel se fier. Le QR code affiché par le PC lui donne tout en une
 * fois : où joindre l'instance, **à quelle clé la reconnaître**, et un code.
 *
 * ── Ce que le code vaut ─────────────────────────────────────────────────────
 *
 * Une séance au nom de la personne, comme son mot de passe et son second
 * facteur. Il est donc plus court que celui d'une invitation : dix minutes,
 * une seule fois, un seul en attente par compte, et l'afficher redemande
 * l'identité (index.ts). Il ne vit qu'en mémoire : la passerelle qui redémarre
 * l'oublie, on en affiche un autre.
 *
 * ── Pourquoi l'empreinte est dans le QR code ────────────────────────────────
 *
 * Le certificat de l'instance est auto-signé : aucun téléphone ne le reconnaît,
 * et « accepter quand même » livrerait la séance à qui s'interpose sur le Wi-Fi.
 * L'empreinte voyage par l'écran, que personne d'autre ne tient : le téléphone
 * n'envoie rien, pas même le code, à un serveur qui ne montre pas cette clé.
 */

export const DUREE_CODE_MS = 10 * 60_000;
const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
/** Au-delà, le QR code devient trop dense pour un appareil photo ordinaire. */
const ADRESSES_MAX = 4;

interface EnAttente {
  accountId: string;
  expire: number;
}

/** Empreinte du code -> compte : le code lui-même n'est pas gardé. */
const codes = new Map<string, EnAttente>();
/** Espaces, tirets et minuscules acceptés : le code se tape aussi à la main. */
const empreinteDe = (code: string): string => createHash("sha256").update(code.toUpperCase().replace(/[^A-Z0-9]/g, "")).digest("hex");

/** Un code neuf pour ce compte ; celui d'avant ne vaut plus rien. */
export function creerCode(accountId: string, maintenant = Date.now()): { code: string; expire: number } {
  oublierCodesDe(accountId);
  for (const [cle, v] of codes) if (v.expire <= maintenant) codes.delete(cle);
  const lettres = Array.from({ length: 16 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  const code = (lettres.match(/.{4}/g) ?? []).join("-");
  const expire = maintenant + DUREE_CODE_MS;
  codes.set(empreinteDe(code), { accountId, expire });
  return { code, expire };
}

/** Consomme le code : le compte, une fois, ou `null`. Retiré avant toute attente, il ne sert jamais deux fois. */
export function consommerCode(brut: unknown, maintenant = Date.now()): string | null {
  if (typeof brut !== "string" || brut.length > 64) return null;
  const cle = empreinteDe(brut);
  const trouve = codes.get(cle);
  if (!trouve) return null;
  codes.delete(cle);
  return trouve.expire > maintenant ? trouve.accountId : null;
}

/** Compte effacé, mot de passe changé, séances fermées : son code en attente tombe avec. */
export function oublierCodesDe(accountId: string): void {
  for (const [cle, v] of codes) if (v.accountId === accountId) codes.delete(cle);
}

/** Le contenu du QR code. Tout est dans le fragment : il ne part jamais dans une requête ni dans un journal. */
export function lienTelephone(o: { code: string; machine: string; empreinte: string | null; adresses: string[] }): string {
  const p = new URLSearchParams();
  p.set("v", "1");
  p.set("c", o.code);
  p.set("n", o.machine.slice(0, 40));
  if (o.empreinte) p.set("e", o.empreinte);
  for (const a of o.adresses.slice(0, ADRESSES_MAX)) p.append("a", a);
  return `helixai://relier#${p.toString()}`;
}

/** Le nom que le téléphone se donne : une ligne courte, sans caractère de contrôle ni d'écriture inversée. */
export function nomTelephone(brut: unknown): string {
  // eslint-disable-next-line no-control-regex
  const net = typeof brut === "string" ? brut.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim() : "";
  return net.slice(0, 60) || "Téléphone";
}
