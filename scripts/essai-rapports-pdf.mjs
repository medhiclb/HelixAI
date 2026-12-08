/**
 * Rapports programmés en PDF (08/12/2026), sans Electron ni modèle :
 * `node scripts/essai-rapports-pdf.mjs`.
 *
 * Dans un dossier de données et un dossier de travail jetables, avec un faux
 * navigateur d'application (comme essai-pdf.mjs) et un faux Chat :
 *  - une tâche d'avant, sans rapport, se lit et s'exécute comme avant ;
 *  - une exécution planifiée écrit le PDF dans le dossier choisi, sous un nom
 *    daté (titre AAAA-MM-JJ.pdf), sans jamais écraser : suffixe « (2) »… ;
 *  - un dossier hors des emplacements ouverts, ou un lien qui en sort, est
 *    refusé ; sans application, l'option est refusée ;
 *  - l'envoi par mail n'est accepté qu'avec Outlook disponible, et passe le
 *    PDF écrit comme pièce jointe ; index.ts le fait passer par `verifierOutil`
 *    avant l'outil ; les routes nouvelles sont sous séance.
 */
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const d = realpathSync(mkdtempSync(join(tmpdir(), "helix-rapports-pdf-")));
const donnees = join(d, "donnees");
const travail = join(d, "travail");
const dehors = join(d, "dehors");
for (const x of [donnees, travail, dehors, join(travail, "Rapports")]) mkdirSync(x, { recursive: true });
process.env.HELIX_DATA_DIR = donnees;
process.env.HELIX_WORKSPACE = travail;
process.env.HOME = d;
process.env.USERPROFILE = d;
delete process.env.HELIX_RENDU_URL;
delete process.env.HELIX_RENDU_CLE;

// Un seul paquet : la tâche et la base partagent le même magasin.
const entree = join(d, "entree.ts");
writeFileSync(
  entree,
  [
    `export * as taches from ${JSON.stringify(resolve("gateway/src/tachesProgrammees.ts"))};`,
    `export * as rapports from ${JSON.stringify(resolve("gateway/src/rapportsPdf.ts"))};`,
    `export { db } from ${JSON.stringify(resolve("gateway/src/db.ts"))};`,
  ].join("\n"),
);
await build({
  entryPoints: [entree],
  outfile: join(d, "paquet.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  logLevel: "error",
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
const { taches, rapports, db } = await import(pathToFileURL(join(d, "paquet.mjs")).href);

const MOI = "u_essai";
const AUTRE = "u_autre";
const demain = new Date(Date.now() + 86_400_000).toISOString();

// 1. Une tâche d'avant le 08/12/2026, telle qu'elle est sur le disque : aucun champ « rapport ».
const ancienne = {
  id: "tp_ancienne",
  ownerId: MOI,
  titre: "Revue du lundi",
  consigne: "Résume mes mails.",
  rythme: { type: "semaine", jour: 1 },
  heure: "08:00",
  outils: true,
  active: true,
  creeLe: "2026-10-01T08:00:00.000Z",
  prochaine: demain,
  executions: [{ quand: "2026-11-30T07:00:00.000Z", ok: true, resultat: "Trois mails.", dureeMs: 1200 }],
};
await db().write("tachesProgrammees", [ancienne]);

let appels = 0;
taches.demarrer(async () => {
  appels++;
  return "# Compte rendu\n\n- Deux mails attendent une réponse.\n- Rendez-vous jeudi.";
});

{
  const [lue] = await taches.lister(MOI);
  assert.equal(lue.id, "tp_ancienne");
  assert.equal(lue.rapport, undefined, "une tâche d'avant n'a pas de rapport");
  assert.deepEqual(lue.executions[0], ancienne.executions[0], "son historique est intact");
  const r = await taches.lancerMaintenant("tp_ancienne", MOI);
  assert.equal(r.ok, true);
  assert.equal(r.valeur.ok, true);
  assert.equal(r.valeur.pdf, undefined, "aucun PDF sans rapport demandé");
  assert.equal(r.valeur.pdfErreur, undefined);
  const disque = (await db().read("tachesProgrammees")).find((x) => x.id === "tp_ancienne");
  assert.equal("rapport" in disque, false, "rien n'est ajouté à une tâche d'avant");
  assert.equal(disque.executions.length, 2);
  // Modifier autre chose ne lui ajoute rien non plus.
  const m = await taches.modifier("tp_ancienne", { heure: "09:00" }, MOI);
  assert.equal(m.ok, true);
  assert.equal("rapport" in m.valeur, false);
}

// 2. Sans application (pas de navigateur pour mettre en page) : l'option est refusée, rien n'est créé.
{
  assert.deepEqual(taches.possibilitesRapport(), { pdf: false, mail: false });
  const r = await taches.creer({ titre: "x", consigne: "y", rythme: { type: "jour" }, heure: "08:00", rapport: { dossier: travail } }, MOI);
  assert.equal(r.ok, false);
  assert.equal(r.statut, 400);
  assert.equal((await taches.lister(MOI)).length, 1);
}

// 3. Avec un faux navigateur d'application.
const CLE = "cle-de-l-essai";
const faux = createServer((req, res) => {
  let corps = "";
  req.on("data", (c) => (corps += c));
  req.on("end", () => {
    if (req.headers["x-helix-cle"] !== CLE) {
      res.writeHead(403);
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "application/pdf" });
    res.end(Buffer.from(`%PDF-1.4\n%${corps.length}\n`));
  });
});
await new Promise((r) => faux.listen(0, "127.0.0.1", r));
process.env.HELIX_RENDU_URL = `http://127.0.0.1:${faux.address().port}`;
process.env.HELIX_RENDU_CLE = CLE;

try {
  assert.equal(taches.possibilitesRapport().pdf, true);
  const base = { titre: "Point: hebdo / ventes", consigne: "Fais le point.", rythme: { type: "jour" }, heure: "08:00", outils: false };

  // Hors des emplacements ouverts : refusé.
  const horsEspace = await taches.creer({ ...base, rapport: { dossier: dehors } }, MOI);
  assert.equal(horsEspace.ok, false, "un dossier hors du dossier de travail est refusé");
  // Un lien posé dans l'espace et pointant dehors : refusé aussi.
  symlinkSync(dehors, join(travail, "raccourci"));
  const parLien = await taches.creer({ ...base, rapport: { dossier: join(travail, "raccourci") } }, MOI);
  assert.equal(parLien.ok, false, "un lien qui sort de l'espace est refusé");
  const parPoints = await taches.creer({ ...base, rapport: { dossier: join(travail, "..", "dehors") } }, MOI);
  assert.equal(parPoints.ok, false, "« .. » ne fait pas sortir de l'espace");
  const absent = await taches.creer({ ...base, rapport: { dossier: join(travail, "nexistepas") } }, MOI);
  assert.equal(absent.ok, false, "un dossier absent est refusé");
  // Envoi par mail sans Outlook : refusé.
  const sansOutlook = await taches.creer({ ...base, rapport: { dossier: join(travail, "Rapports"), envoyerA: "a@exemple.fr" } }, MOI);
  assert.equal(sansOutlook.ok, false, "l'envoi demande Outlook");

  // Un dossier relatif est compté depuis le dossier de travail, et gardé par son chemin réel.
  const cree = await taches.creer({ ...base, rapport: { dossier: "Rapports" } }, MOI);
  assert.equal(cree.ok, true, JSON.stringify(cree));
  const dossier = join(travail, "Rapports");
  assert.deepEqual(cree.valeur.rapport, { dossier });

  // Une exécution planifiée : la tâche est due, le tour du planificateur la prend.
  const tous = taches;
  const due = (await tous.lister(MOI)).find((x) => x.id === cree.valeur.id);
  due.prochaine = new Date(Date.now() - 60_000).toISOString();
  const avant = appels;
  taches.demarrer(async () => {
    appels++;
    return "# Compte rendu\n\nTout va bien.";
  });
  for (let i = 0; i < 100 && (await tous.lister(MOI)).find((x) => x.id === cree.valeur.id).executions.length === 0; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(appels, avant + 1, "le planificateur a exécuté la tâche due");
  const apres = (await tous.lister(MOI)).find((x) => x.id === cree.valeur.id);
  const e1 = apres.executions[0];
  assert.equal(e1.ok, true);
  const jour = rapports.dateDuJour(new Date(e1.quand));
  const attendu = join(dossier, `Point hebdo ventes ${jour}.pdf`);
  assert.equal(e1.pdf, attendu, "nom daté, caractères interdits retirés, au bon endroit");
  assert.equal(readFileSync(attendu).subarray(0, 5).toString("latin1"), "%PDF-");

  // Pas d'écrasement : un second rapport du jour prend « (2) », le premier reste tel quel.
  const premier = readFileSync(attendu);
  const e2 = await taches.lancerMaintenant(cree.valeur.id, MOI);
  assert.equal(e2.ok, true);
  assert.equal(e2.valeur.pdf, join(dossier, `Point hebdo ventes ${jour} (2).pdf`));
  assert.deepEqual(readFileSync(attendu), premier, "le premier rapport n'a pas été écrasé");
  // Un fichier de la personne déjà au nom suivant est gardé : on passe à « (4) ».
  writeFileSync(join(dossier, `Point hebdo ventes ${jour} (3).pdf`), "à moi");
  const e3 = await taches.lancerMaintenant(cree.valeur.id, MOI);
  assert.equal(e3.valeur.pdf, join(dossier, `Point hebdo ventes ${jour} (4).pdf`));
  assert.equal(readFileSync(join(dossier, `Point hebdo ventes ${jour} (3).pdf`), "utf8"), "à moi");
  // Un lien posé au nom suivant n'est pas suivi : rien n'est écrit au bout.
  const cibleLien = join(dehors, "cible.pdf");
  symlinkSync(cibleLien, join(dossier, `Point hebdo ventes ${jour} (5).pdf`));
  const e4 = await taches.lancerMaintenant(cree.valeur.id, MOI);
  assert.equal(e4.valeur.pdf, join(dossier, `Point hebdo ventes ${jour} (6).pdf`));
  assert.equal(existsSync(cibleLien), false, "le lien n'a pas été suivi");

  // Le PDF d'une exécution : relu pour sa propriétaire seulement, jamais par un chemin reçu.
  assert.equal(await taches.pdfDe(cree.valeur.id, e1.quand, MOI), attendu);
  assert.equal(await taches.pdfDe(cree.valeur.id, e1.quand, AUTRE), null, "une autre personne n'obtient rien");
  assert.equal(await taches.pdfDe(cree.valeur.id, "2020-01-01T00:00:00.000Z", MOI), null);
  assert.ok(await rapports.lireRapport(attendu));
  writeFileSync(join(dehors, "secret.pdf"), "%PDF-dehors");
  assert.equal(await rapports.lireRapport(join(dehors, "secret.pdf")), null, "un PDF hors de l'espace n'est pas relu");
  assert.equal(await rapports.lireRapport(join(travail, "raccourci", "secret.pdf")), null, "ni par un lien");

  // Le dossier est revérifié à l'exécution : remplacé par un lien vers dehors, plus rien n'y est écrit.
  rmSync(dossier, { recursive: true });
  symlinkSync(dehors, dossier);
  const e5 = await taches.lancerMaintenant(cree.valeur.id, MOI);
  assert.equal(e5.valeur.ok, true, "l'exécution elle-même réussit");
  assert.equal(e5.valeur.pdf, undefined);
  assert.ok(e5.valeur.pdfErreur, "la raison est dite");
  assert.deepEqual(readdirSync(dehors).filter((f) => f.startsWith("Point")), [], "rien n'a été écrit dehors");
  rmSync(dossier);
  mkdirSync(dossier);

  // Retirer le rapport : `rapport: null`.
  const retire = await taches.modifier(cree.valeur.id, { rapport: null }, MOI);
  assert.equal(retire.ok, true);
  assert.equal("rapport" in retire.valeur, false);

  // 4. Envoi par mail : seulement avec Outlook disponible, et c'est le PDF écrit qui part.
  const envois = [];
  taches.definirEnvoiMail({
    disponible: () => true,
    envoyer: async (ownerId, args, titre) => {
      envois.push({ ownerId, args, titre });
      return { ok: false, content: "Le mail n'est pas parti : l'envoi n'a pas été accepté sur la carte d'accord (refusé, ou sans réponse dans les deux minutes)." };
    },
  });
  const mauvaise = await taches.modifier(cree.valeur.id, { rapport: { dossier, envoyerA: "pas une adresse" } }, MOI);
  assert.equal(mauvaise.ok, false);
  const avecMail = await taches.modifier(cree.valeur.id, { rapport: { dossier, envoyerA: "a@exemple.fr, b@exemple.fr" } }, MOI);
  assert.equal(avecMail.ok, true, JSON.stringify(avecMail));
  assert.deepEqual(avecMail.valeur.rapport.envoyerA, ["a@exemple.fr", "b@exemple.fr"]);
  const e6 = await taches.lancerMaintenant(cree.valeur.id, MOI);
  assert.equal(envois.length, 1);
  assert.equal(envois[0].ownerId, MOI);
  assert.deepEqual(envois[0].args.a, ["a@exemple.fr", "b@exemple.fr"]);
  assert.deepEqual(envois[0].args.pieces, [e6.valeur.pdf], "la pièce jointe est le PDF écrit");
  assert.equal(e6.valeur.mail.ok, false, "un envoi non accepté est dit comme tel");
  assert.match(e6.valeur.mail.message, /carte d'accord/);

  // 5. Le câblage : la barrière d'approbation avant l'outil, les routes sous séance.
  const index = readFileSync("gateway/src/index.ts", "utf8");
  assert.match(index, /approbation\.verifierOutil\(portee, "outlook__envoyer", args, ownerId/);
  assert.match(index, /if \(!verdict\.autorise\) return \{ ok: false/);
  assert.match(index, /path === "\/helix\/taches-programmees\/rapports"\) return avecSeance\(/);
  assert.match(index, /\\\/pdf\$\/\.test\(path\)\) return avecSeance\(/);
  const approbation = readFileSync("gateway/src/approbation.ts", "utf8");
  assert.match(approbation, /TOUJOURS_CONFIRMER = new Set\(\[[^\]]*\.\.\.ECRITURES_NATIVES\]/, "outlook__envoyer demande une carte à chaque fois");
  const securite = readFileSync("scripts/securite.mjs", "utf8");
  assert.match(securite, /\["GET", "\/helix\/taches-programmees\/rapports"\]/);
} finally {
  faux.close();
  rmSync(d, { recursive: true, force: true });
}

console.log("Rapports PDF : tâche d'avant intacte, PDF daté écrit au bon endroit sans écraser, chemins hors de l'espace refusés, envoi sous la barrière d'approbation.");
process.exit(0);
