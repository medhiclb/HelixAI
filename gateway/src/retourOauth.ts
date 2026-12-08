import { timingSafeEqual } from "node:crypto";
import { t } from "./langue.ts";

/*
 * Ce que partagent les retours d'autorisation OAuth des connecteurs natifs
 * (drive.ts, agendaGoogle.ts, oauthNatif.ts, courrierOauth.ts,
 * natifs/commerce.ts). Réuni le 08/12/2026 (revue des connecteurs) : la
 * comparaison du `state` existait en cinq copies, et le contrôle d'ordre
 * (un échange en cours n'est interrompu par rien) avait été corrigé dans
 * oauthNatif.ts le 28/09/2026 mais pas dans drive.ts ni agendaGoogle.ts, où
 * un second retour `error=…` fermait encore la demande pendant l'échange.
 */

/** Comparaison à durée constante de deux `state`. */
export function memeEtat(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Un échange de code déjà en cours pour cette demande : le refus à rendre, ou
 * `null`. À tester AVANT de lire `error=` ou l'absence de code : un second
 * retour (même `state`) ne doit rien conclure pendant l'échange, qui
 * enregistre le compte ensuite.
 */
export function echangeDejaEnCours(f: { echangeEnCours: boolean }): { ok: false; message: string } | null {
  return f.echangeEnCours ? { ok: false, message: t("La connexion est déjà en train d'aboutir.") } : null;
}
