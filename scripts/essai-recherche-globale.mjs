/**
 * Recherche unique (28/12/2026, gateway/src/rechercheGlobale.ts) :
 *  - chacun ne trouve que ce qu'il voit : ni le texte, ni le titre, ni le nom
 *    d'un dossier privé d'un collègue ;
 *  - accents et majuscules ne comptent pas, l'extrait vient du texte d'origine ;
 *  - le temps est borné et l'écran le sait ; une recherche abandonnée s'arrête ;
 *  - le raccourci ne prend pas Ctrl+K sur Mac, où il coupe la fin de la ligne.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-recherche-"));
process.env.HELIX_DATA_DIR = d;
process.env.HELIX_CONFIG = join(d, "profil.json");
const charger = createRequire(import.meta.url);
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
try {
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [] }));
  const commun = { bundle: true, platform: "node", format: "cjs", logLevel: "error" };
  await Promise.all([
    build({ ...commun, stdin: { contents: 'export * as R from "./rechercheGlobale.ts"; export * as B from "./bibliotheque.ts"; export * as F from "./factures.ts"; export { db } from "./db.ts"; export { chiffrerOctets } from "./secret.ts";', resolveDir: join(root, "gateway/src"), loader: "ts" }, outfile: join(d, "g.cjs") }),
    build({ ...commun, entryPoints: [join(root, "src/lib/rechercheGlobale.ts")], outfile: join(d, "ecran.cjs"), alias: { "@": join(root, "src") }, define: { "import.meta.env": "{}", __HELIX_VERSION__: '"0"' }, loader: { ".svg": "text", ".png": "text" } }),
  ]);
  const { R, B, F, db, chiffrerOctets } = charger(join(d, "g.cjs"));
  const alice = { userId: "u_alice", groupes: [] };
  const bruno = { userId: "u_bruno", groupes: ["g1"] };

  const secret = await B.creerDossier({ nom: "Rachat confidentiel", visibilite: "prive" }, alice);
  assert.ok(secret.ok, JSON.stringify(secret));
  const doc = async (nom, texte, visibilite, parentId = null) => {
    const r = await B.importerDocument({ nom, texte, contenu: Buffer.from(texte).toString("base64"), visibilite, parentId }, alice);
    assert.ok(r.ok, JSON.stringify(r));
    return r.valeur.id;
  };
  const prive = await doc("notes.txt", "Le montant du marché de l'ÉCOLE est de 12 000 euros.", "prive");
  const partage = await doc("planning.txt", "Travaux de l'école en mars.", "organisation", secret.valeur.id);
  const seance = (id, titre, visibilite, texte) => {
    mkdirSync(join(d, "reunions"), { recursive: true });
    writeFileSync(join(d, "reunions", `${id}.transcription`), chiffrerOctets(Buffer.from(JSON.stringify([{ debut: 0, fin: 1, texte }])), `reunions:${id}:transcription`));
    return { id, titre, ownerId: "u_alice", source: "micro", statut: "prete", langue: "fr", createdAt: "2026-12-28T10:00:00Z", updatedAt: "2026-12-28T10:00:00Z", audio: { morceaux: 0, octets: 0, conserve: false }, aTranscription: true, visibilite, groupes: visibilite === "groupes" ? ["g1"] : [] };
  };
  await db().write("reunions", [seance("reu_1", "Point chantier", "prive", "on parle de l'école demain"), seance("reu_2", "École, suivi", "groupes", "rien")]);

  const a = await R.rechercher("  Ecole ", alice);
  assert.deepEqual(a.fichiers.map((x) => x.id).sort(), [prive, partage].sort());
  assert.deepEqual(a.reunions.map((x) => x.id).sort(), ["reu_1", "reu_2"]);
  assert.match(a.fichiers.find((x) => x.id === prive).extrait, /marché de l'ÉCOLE est/);
  assert.equal(a.fichiers.find((x) => x.id === partage).ou, "Rachat confidentiel");
  assert.equal(a.partiel, false);
  ok("noms, textes et transcriptions, sans accents ni majuscules");

  const em = await F.enregistrerEmetteur(null, { nom: "Atelier Alice" }, alice);
  const cl = await F.enregistrerClient(null, { nom: "Mairie de Lyon" }, alice);
  assert.ok(em.ok && cl.ok, JSON.stringify([em, cl]));
  const devis = await F.creer({ type: "devis", clientId: cl.valeur.id, objet: "Peinture", lignes: [{ designation: "Murs de l'école", prix: "100" }] }, alice);
  assert.ok(devis.ok, JSON.stringify(devis));
  assert.deepEqual((await R.rechercher("ecole", alice)).factures.map((x) => x.id), [devis.valeur.id]);
  assert.deepEqual((await R.rechercher("mairie", alice)).factures.map((x) => x.id), [devis.valeur.id]);
  assert.deepEqual((await R.rechercher("mairie", bruno)).factures, []);
  ok("devis et factures de la personne, jamais ceux d'un collègue");

  const b = await R.rechercher("école", bruno);
  assert.deepEqual(b.fichiers.map((x) => x.id), [partage]);
  assert.deepEqual(b.reunions.map((x) => x.id), ["reu_2"]);
  assert.ok(!JSON.stringify(b).includes("confidentiel"), "le dossier privé d'un collègue ne se devine pas");
  assert.deepEqual((await R.rechercher("rachat", bruno)).fichiers, []);
  ok("chacun ne trouve que ce qu'il voit");

  for (const x of ["", "a", "   ", null, 3, { $gt: "" }, ["école"]]) assert.deepEqual(await R.rechercher(x, alice), { fichiers: [], reunions: [], factures: [], partiel: false });
  assert.deepEqual((await R.rechercher("x".repeat(100_000), alice)).fichiers, []);
  assert.deepEqual((await R.rechercher(".*", alice)).fichiers, [], "le terme n'est pas une expression");
  assert.equal((await R.rechercher("introuvable", alice, undefined, -1)).partiel, true);
  const coupe = new AbortController();
  coupe.abort();
  assert.equal((await R.rechercher("introuvable", alice, coupe.signal, -1)).partiel, false);
  ok("terme mal formé, temps écoulé, recherche abandonnée");

  const E = charger(join(d, "ecran.cjs"));
  const t = (o) => ({ key: "k", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...o });
  assert.ok(E.estLeRaccourci(t({ metaKey: true }), true) && E.estLeRaccourci(t({ key: "K", ctrlKey: true }), false));
  assert.ok(!E.estLeRaccourci(t({ ctrlKey: true }), true) && !E.estLeRaccourci(t({ ctrlKey: true, altKey: true }), false) && !E.estLeRaccourci(t({}), false));
  ok("raccourci");
  console.log(`${n} groupes ok`);
} finally {
  rmSync(d, { recursive: true, force: true, maxRetries: 5 });
}
