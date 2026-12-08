/**
 * Vérification en deux étapes, de bout en bout dans le module des comptes
 * (08/12/2026), sans passerelle ni réseau. Les codes de secours sont calculés
 * de façon asynchrone depuis ce jour : un appel oublié sans `await` rendrait
 * une promesse, toujours « vraie », et n'importe quel code passerait. Cet essai
 * le garde : un mauvais code est refusé partout, un code de secours ne sert
 * qu'une fois.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dossier = mkdtempSync(join(tmpdir(), "helix-deux-facteurs-"));
writeFileSync(join(dossier, "config.json"), JSON.stringify({ chiffrement: "fichier" }));
Object.assign(process.env, { HELIX_DATA_DIR: join(dossier, "data"), HELIX_CONFIG: join(dossier, "config.json"), HELIX_WORKSPACE: dossier });
try {
  const comptes = await import("../gateway/src/accounts.ts");
  const totp = await import("../gateway/src/totp.ts");
  const mdp = "Essai-2FA-tres-long-0812!";
  const cree = await comptes.createAccount({ fullName: "Alice Essai", email: "alice@exemple.test", password: mdp, premier: true });
  assert.equal(cree.ok, true, JSON.stringify(cree));
  const id = cree.account.id;

  const prepa = await comptes.preparerDeuxFacteurs(id, mdp);
  assert.equal(prepa.ok, true);
  assert.equal((await comptes.activerDeuxFacteurs(id, "000000")).ok, false, "activation avec un mauvais code");
  const code = totp.hotp(totp.depuisBase32(prepa.secret), totp.pasCourant());
  const active = await comptes.activerDeuxFacteurs(id, code);
  assert.equal(active.ok, true);
  const secours = active.codesDeSecours;
  assert.equal(secours.length, 10);

  // Connexion : le mot de passe donne un défi, le second facteur le conclut.
  const defi = async () => {
    const v = await comptes.verifyAccount(id, mdp);
    assert.equal(v.ok, false);
    assert.ok(v.defi, JSON.stringify(v));
    return v.defi;
  };
  for (const faux of ["000000", "zzzzz-zzzzz"]) {
    assert.equal((await comptes.validerSecondFacteur(await defi(), faux)).ok, false, `code refusé : ${faux}`);
  }
  assert.equal((await comptes.validerSecondFacteur(await defi(), secours[0])).ok, true, "code de secours accepté");
  assert.equal((await comptes.validerSecondFacteur(await defi(), secours[0])).ok, false, "code de secours déjà servi");
  // Écrit autrement (majuscules, sans tiret) : toujours reconnu.
  assert.equal((await comptes.validerSecondFacteur(await defi(), secours[1].toUpperCase().replace("-", ""))).ok, true);

  // Nouveaux codes : un mauvais code les refuse, un bon les remplace.
  assert.equal((await comptes.regenererCodesDeSecours(id, mdp, "000000")).ok, false);
  const nouveaux = await comptes.regenererCodesDeSecours(id, mdp, secours[2]);
  assert.equal(nouveaux.ok, true);
  assert.equal((await comptes.validerSecondFacteur(await defi(), secours[3])).ok, false, "ancien code de secours, remplacé");
  assert.equal((await comptes.validerSecondFacteur(await defi(), nouveaux.codesDeSecours[0])).ok, true);

  // Retrait par la personne : un mauvais code ne suffit pas.
  assert.equal((await comptes.desactiverDeuxFacteurs(id, mdp, "000000")).ok, false);
  console.log("Deux étapes : mauvais codes refusés partout, code de secours à usage unique, codes remplacés.");
} finally {
  rmSync(dossier, { recursive: true, force: true });
}
