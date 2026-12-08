/**
 * Correctifs de la revue du cœur de la passerelle (08/12/2026), sans modèle
 * ni OpenClaw installé, dans un dossier de données jetable.
 *  - Mise à jour d'OpenClaw : une sauvegarde interrompue n'est jamais remise
 *    à la place des vraies données ; une sauvegarde entière l'est.
 */
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const d = mkdtempSync(join(tmpdir(), "helix-correctifs-coeur-"));
const donnees = join(d, "donnees");
mkdirSync(donnees, { recursive: true });
process.env.HELIX_DATA_DIR = donnees;
process.env.HOME = d;
process.env.USERPROFILE = d;
const lier = async (source, sortie) => {
  await build({
    entryPoints: [resolve(source)],
    outfile: join(d, sortie),
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "error",
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  });
  return import(join(d, sortie));
};
try {
  const employes = await lier("gateway/src/employes.ts", "employes.mjs");
  const oc = join(donnees, "openclaw");
  const sauvegarde = `${oc}-avant-mise-a-jour`;
  mkdirSync(join(oc, "agents"), { recursive: true });
  writeFileSync(join(oc, "agents", "base.sqlite"), "vraies données");

  // Une sauvegarde laissée par une mise à jour plus ancienne n'est jamais remise.
  mkdirSync(sauvegarde, { recursive: true });
  writeFileSync(join(sauvegarde, ".sauvegarde-complete"), "ancienne");
  await employes.crochetsMiseAJour.retablir();
  assert.equal(readFileSync(join(oc, "agents", "base.sqlite"), "utf8"), "vraies données");
  rmSync(sauvegarde, { recursive: true, force: true });

  // Sauvegarde entière, puis la « nouvelle version » abîme les données : le retour les remet.
  await employes.crochetsMiseAJour.preparer();
  assert.ok(existsSync(join(sauvegarde, ".sauvegarde-complete")), "sauvegarde sans marque");
  assert.ok(!existsSync(`${sauvegarde}-en-cours`), "copie provisoire restée");
  writeFileSync(join(oc, "agents", "base.sqlite"), "migrée et cassée");
  await employes.crochetsMiseAJour.retablir();
  assert.equal(readFileSync(join(oc, "agents", "base.sqlite"), "utf8"), "vraies données");
  assert.ok(!existsSync(sauvegarde) && !existsSync(join(oc, ".sauvegarde-complete")) && !existsSync(`${oc}-ecartee`));

  // Copie interrompue (ici : un fichier illisible, comme un disque plein à mi-chemin) : rien n'est remis.
  if (process.platform !== "win32") {
    writeFileSync(join(oc, "agents", "verrou"), "x");
    chmodSync(join(oc, "agents", "verrou"), 0o000);
    await assert.rejects(employes.crochetsMiseAJour.preparer());
    assert.ok(!existsSync(`${sauvegarde}-en-cours`) && !existsSync(sauvegarde), "copie partielle restée");
    chmodSync(join(oc, "agents", "verrou"), 0o600);
    writeFileSync(join(oc, "agents", "base.sqlite"), "données du jour");
    await employes.crochetsMiseAJour.retablir();
    assert.equal(readFileSync(join(oc, "agents", "base.sqlite"), "utf8"), "données du jour");
  }

  // Cache des collections : copie rendue à chaque lecture, écriture d'un autre processus vue aussitôt.
  const passerelle = (await lier("gateway/src/db.ts", "db1.mjs")).db();
  const autreProcessus = (await lier("gateway/src/db.ts", "db2.mjs")).db();
  await passerelle.write("tasks", [{ id: "a", ownerId: "u1" }]);
  const lue = await passerelle.read("tasks");
  lue.push({ id: "abandonnee" });
  assert.deepEqual(await passerelle.read("tasks"), [{ id: "a", ownerId: "u1" }], "une modification non écrite est restée dans le cache");
  const r1 = await passerelle.revision("tasks");
  await new Promise((r) => setTimeout(r, 5));
  await autreProcessus.write("tasks", [{ id: "b", ownerId: "u2" }]);
  assert.deepEqual(await passerelle.read("tasks"), [{ id: "b", ownerId: "u2" }], "écriture d'un autre processus non vue");
  assert.ok((await passerelle.revision("tasks")) > r1);
  // Les files par collection : la seconde opération attend la première.
  const { enFileDeCollection } = await import(join(d, "db1.mjs"));
  const ordre = [];
  await Promise.all([
    enFileDeCollection("tasks", async () => { await new Promise((r) => setTimeout(r, 30)); ordre.push(1); }),
    enFileDeCollection("tasks", async () => { ordre.push(2); }),
  ]);
  assert.deepEqual(ordre, [1, 2]);

  // Les écritures des agents et de l'effacement passent par la file de leur collection.
  const srcEmployes = readFileSync(resolve("gateway/src/employes.ts"), "utf8");
  for (const f of ["deployer", "modifier", "supprimer", "brancherCanal", "retirerCanal"]) {
    assert.match(srcEmployes, new RegExp(`export const ${f} = \\([^)]*\\) => enFileEmployes\\(`), `${f} hors de la file`);
  }
  assert.match(srcEmployes, /async function retenirEchange[^]*?enFileDeCollection\(ECHANGES/);
  assert.match(srcEmployes, /async function retenirExecution[^]*?enFileDeCollection\(EXECUTIONS/);
  // Journal de la console d'OpenClaw : tourné par taille, relu depuis la position notée seulement.
  assert.match(srcEmployes, /const JOURNAL_CONSOLE_MAX = 10 \* 1024 \* 1024;/);
  assert.match(srcEmployes, /renameSync\(sortieConsole, `\$\{sortieConsole\}\.1`\)/);
  assert.doesNotMatch(srcEmployes, /readFileSync\(journal\)/);
  const srcEffacement =readFileSync(resolve("gateway/src/effacement.ts"), "utf8");
  assert.doesNotMatch(srcEffacement, /await db\(\)\.write\("(projects|sessions|tasks|agents|employes)"/);

  // Bibliothèque : recherche dans le texte sans lecture synchrone, dossier jamais rangé dans son descendant.
  const bib = await lier("gateway/src/bibliotheque.ts", "bibliotheque.mjs");
  const moi = { userId: "u1", groupes: [] };
  const a = await bib.creerDossier({ nom: "Alpha" }, moi);
  const b = await bib.creerDossier({ nom: "Bravo", parentId: a.valeur.id }, moi);
  const c = await bib.creerDossier({ nom: "Charlie", parentId: b.valeur.id }, moi);
  const cycle = await bib.modifierElement(a.valeur.id, { parentId: c.valeur.id }, moi);
  assert.equal(cycle.ok, false, "un dossier a été rangé dans son propre descendant");
  assert.equal((await bib.modifierElement(c.valeur.id, { parentId: null }, moi)).ok, true);
  const doc = await bib.importerDocument({ nom: "notes.txt", contenu: Buffer.from("x").toString("base64"), texte: "Le compte rendu du comité Écureuil." }, moi);
  assert.equal(doc.ok, true, JSON.stringify(doc));
  const trouve = await bib.lister(moi, { q: "ecureuil" });
  assert.deepEqual(trouve.ok && trouve.valeur.elements.map((e) => e.nom), ["notes.txt"]);
  const outil = await bib.callTool("bibliotheque__chercher", { texte: "comité" }, moi);
  assert.match(outil.content, /notes\.txt/);
  const srcBib = readFileSync(resolve("gateway/src/bibliotheque.ts"), "utf8");
  assert.doesNotMatch(srcBib.slice(srcBib.indexOf("export async function lister"), srcBib.indexOf("export function creerDossier")), /lireTexteBrut\(/);
  assert.doesNotMatch(srcBib.slice(srcBib.indexOf('nom === "bibliotheque__chercher"'), srcBib.indexOf('nom === "bibliotheque__lire"')), /lireTexteBrut\(/);

  // Invitations : en file, code consommé une seule fois, rendu si la création échoue.
  const inv = await lier("gateway/src/invitations.ts", "invitations.mjs");
  const [i1, i2] = await Promise.all([
    inv.inviter("une@example.test", "u1", "Essai", "http://127.0.0.1:1"),
    inv.inviter("deux@example.test", "u1", "Essai", "http://127.0.0.1:1"),
  ]);
  assert.ok(i1.ok && i2.ok && i1.valeur.code && i2.valeur.code);
  assert.equal((await inv.enAttente("u1", false)).length, 2, "une invitation simultanée a effacé l'autre");
  const [c1, c2] = await Promise.all([inv.consommer(i1.valeur.code), inv.consommer(i1.valeur.code)]);
  assert.equal([c1, c2].filter((r) => r.ok).length, 1, "un code a servi deux fois");
  await inv.rendre(i1.valeur.code);
  assert.equal((await inv.verifier(i1.valeur.code)).ok, true, "code non rendu après un échec");

  // Amorçage : deux premiers comptes envoyés ensemble, un seul passe.
  const comptes = await lier("gateway/src/accounts.ts", "accounts.mjs");
  const [p1, p2] = await Promise.all([
    comptes.createAccount({ fullName: "Premiere", email: "premiere@example.test", password: "Mot2PasseSolide!42", premier: true }),
    comptes.createAccount({ fullName: "Seconde", email: "seconde@example.test", password: "Mot2PasseSolide!42", premier: true }),
  ]);
  assert.equal([p1, p2].filter((r) => r.ok).length, 1, "deux comptes d'amorçage");
  assert.equal((await comptes.verifyAccount((p1.ok ? p1 : p2).account.id, "Mot2PasseSolide!42")).ok, true);

  // Journal d'audit : une journée passée se vérifie contre le départ de la suivante, pas contre l'ancre.
  const audit = await lier("gateway/src/audit.ts", "audit.mjs");
  // Un dossier à lui : chaque module lié plus haut a scellé ses lignes avec sa propre clé de processus.
  process.env.HELIX_DATA_DIR = join(d, "donnees-audit");
  const dossierAudit = join(d, "donnees-audit", "audit");
  const aujourdHui = new Date().toISOString().slice(0, 10);
  const hier = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
  audit.journaliser("compte.cree", "u1", { essai: 1 });
  audit.journaliser("compte.cree", "u1", { essai: 2 });
  renameSync(join(dossierAudit, `audit-${aujourdHui}.jsonl`), join(dossierAudit, `audit-${hier}.jsonl`));
  const chaine = JSON.parse(readFileSync(join(dossierAudit, "chaine.json"), "utf8"));
  chaine.debuts = { [hier]: chaine.debuts[aujourdHui] };
  writeFileSync(join(dossierAudit, "chaine.json"), JSON.stringify(chaine));
  // Le module garde la dernière empreinte en mémoire : la suite de la chaîne part bien d'hier.
  audit.journaliser("compte.cree", "u1", { essai: 3 });
  assert.deepEqual(audit.verifier(hier), { entrees: 2, intact: true }, "journée passée prise pour tronquée");
  assert.deepEqual(audit.verifier(aujourdHui), { entrees: 1, intact: true });
  const lignesHier = readFileSync(join(dossierAudit, `audit-${hier}.jsonl`), "utf8").split("\n").filter(Boolean);
  writeFileSync(join(dossierAudit, `audit-${hier}.jsonl`), `${lignesHier[0]}\n`);
  assert.equal(audit.verifier(hier).intact, false, "fin de journée retirée sans être vue");
  assert.ok(!readdirSync(dossierAudit).some((n) => n.endsWith(".tmp")), "ancre provisoire restée");

  // Actions qui touchent toute l'instance : l'administrateur (lu dans le code, les routes demandent un moteur et des modèles).
  const index = readFileSync(resolve("gateway/src/index.ts"), "utf8");
  const corpsDe = (nom) => {
    const debut = index.indexOf(`function ${nom}(`);
    return index.slice(debut, index.indexOf("\n}\n", debut));
  };
  assert.match(corpsDe("handleMcpToggle"), /estPersonnalise\(body\.id\)\)\s*&&\s*\(await reserveeALAdministration/);
  assert.match(corpsDe("handleMcpToggle"), /estMcpProjet\(body\.id\)\s*&&\s*\(await reserveeALAdministration/);
  assert.match(corpsDe("handleUsageTarif"), /reserveeALAdministration/);
  assert.match(corpsDe("handleImagesInstaller"), /action !== "installer" && \(await reserveeALAdministration/);
  assert.match(corpsDe("handleVideos"), /action === "desinstaller" \|\| action === "choisir"\) && \(await reserveeALAdministration/);
  assert.match(corpsDe("handleEntrainement"), /case "POST desinstaller":\s*\n\s*\/\/[^\n]*\n\s*if \(await reserveeALAdministration/);
  assert.match(corpsDe("handleMachineAction"), /action !== "demarrer" && \(await reserveeALAdministration/);
  assert.ok(corpsDe("handleProvisionStart").indexOf("autoProvisionEnabled()") < corpsDe("handleProvisionStart").indexOf("ensureLocalModel"));
  // État des canaux d'un agent : son propriétaire ou l'administrateur, et `channels status` partagé quelques secondes.
  assert.match(index, /action === "canaux" && !sous && req\.method === "GET"\) \{\s*\n\s*\/\/[^\n]*\n\s*if \(!\(await estAdministrateur\(qui\.userId\)\) && !\(await sienOuRefus\(\)\)\) return;/);
  assert.match(srcEmployes, /const s = await lireStatutCanaux\(\);/);
  // Liste des administrateurs en une passe ; échecs notés pour les comptes existants seulement.
  assert.match(corpsDe("handleReinitialiser"), /administrateursParmi\(await publicAccounts\(\)\)/);
  assert.match(readFileSync(resolve("gateway/src/accounts.ts"), "utf8"), /if \(compte\) noterEchec\(accountId\);/);

  console.log("Correctifs du cœur (08/12/2026) : sauvegarde d'OpenClaw remise seulement entière, cache des collections, files d'écriture, recherche de la bibliothèque, réglages de l'instance à l'administrateur.");
} finally {
  rmSync(d, { recursive: true, force: true });
}
