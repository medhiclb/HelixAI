/**
 * Outils métier (14/12/2026), sans modèle ni application :
 *  - les règles (gateway/src/modelesMetierRegles.ts) : chaque fichier de
 *    `catalogue/modeles/` passe, et un outil invalide est refusé (clé
 *    inconnue, adresse, bloc de code, commande, tiret cadratin, langue
 *    manquante, texte trop long, connecteur inconnu, nom de fichier
 *    différent, rien à installer, profession inconnue) ; les outils par
 *    profession (15/12/2026) sont rangés sous une profession connue, et ceux
 *    des médecins et des avocats portent leur avertissement partout ;
 *  - face à une instance jetable (gateway/src/modelesMetier.ts) : 401 sans
 *    séance ; la liste dans la langue demandée, avec repli sur l'anglais ;
 *    installer pour soi pose un agent, des compétences et des consignes
 *    ordinaires ; réinstaller ne duplique rien et ne repose que ce qui a été
 *    supprimé ; désinstaller retire ce qui est intact et laisse ce que la
 *    personne a modifié ; pour toute l'instance, un non-administrateur est
 *    refusé (403) à l'installation comme au retrait ; un outil de profession
 *    (médecin) s'installe et se retire comme les autres ; journal sans texte.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-outils-metier-"));
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
let p;
let journal = "";
try {
  /* ---- Les règles ---------------------------------------------------------- */
  await build({ entryPoints: [join(root, "gateway/src/modelesMetierRegles.ts")], outfile: join(d, "regles.mjs"), bundle: true, platform: "node", format: "esm", logLevel: "error" });
  const R = await import(join(d, "regles.mjs"));
  const dossier = join(root, "catalogue", "modeles");
  const fichiers = readdirSync(dossier).filter((f) => f.endsWith(".json"));
  assert.ok(fichiers.length >= 5, "au moins cinq outils métier");
  const modeles = {};
  for (const f of fichiers) {
    const brut = JSON.parse(readFileSync(join(dossier, f), "utf8"));
    assert.equal(R.problemeModele(brut, f.replace(/\.json$/, "")), null, f);
    modeles[brut.id] = brut;
  }
  const base = modeles["devis-factures"];
  assert.ok(base, "l'outil devis-factures existe");
  const copie = () => structuredClone(base);
  const refuse = (nom, changer, idAttendu = "devis-factures") => {
    const m = copie();
    changer(m);
    assert.notEqual(R.problemeModele(m, idAttendu), null, nom);
  };
  refuse("clé inconnue", (m) => (m.commande = "x"));
  refuse("clé inconnue dans une consigne", (m) => (m.consignes[0].execute = true));
  refuse("adresse", (m) => (m.consignes[0].texte.fr += " Voir https://exemple.test"));
  refuse("adresse sans protocole", (m) => (m.description.en = "See www.exemple.test"));
  refuse("mailto", (m) => (m.agent.instructions.fr += " mailto:a@b.test"));
  refuse("bloc de code", (m) => (m.competences[0].instructions.fr += "\n```\nx\n```"));
  refuse("balise", (m) => (m.titre.fr = "<script>x</script>"));
  refuse("commande", (m) => (m.competences[0].instructions.en += " Then run curl to fetch it."));
  refuse("tiret cadratin", (m) => (m.titre.fr = "Devis — factures"));
  refuse("caractère de contrôle", (m) => (m.description.fr += "\u0007"));
  refuse("anglais manquant", (m) => {
    m.langues = ["fr"];
  });
  refuse("langue déclarée sans texte", (m) => (m.langues = ["fr", "en", "de"]));
  refuse("texte trop long", (m) => (m.consignes[0].texte.fr = "x".repeat(2001)));
  refuse("titre trop long", (m) => (m.titre.en = "y".repeat(61)));
  refuse("connecteur inconnu", (m) => (m.connecteurs = ["courrier", "ssh"]));
  refuse("icône inconnue", (m) => (m.icone = "fusee"));
  refuse("clé en double", (m) => m.consignes.push(structuredClone(m.consignes[0])));
  refuse("trop de compétences", (m) => (m.competences = [0, 1, 2, 3].map((i) => ({ ...structuredClone(m.competences[0]), cle: `c${i}` }))));
  refuse("nom de fichier différent", () => {}, "autre-outil");
  refuse("profession inconnue", (m) => (m.profession = "astronaute"));
  refuse("profession qui n'est pas un texte", (m) => (m.profession = ["medecin"]));
  refuse("rien à installer", (m) => {
    delete m.agent;
    m.competences = [];
    m.consignes = [];
  });
  assert.notEqual(R.problemeModele(null), null);
  assert.notEqual(R.problemeModele([]), null);
  assert.equal(R.langueDuModele(["fr", "en"], "de"), "en", "repli sur l'anglais");
  assert.equal(R.langueDuModele(["fr", "en"], "fr"), "fr");
  assert.equal(R.langueDuModele(["fr", "en"], undefined), "en");
  ok(`règles : les ${fichiers.length} outils du dépôt passent, 22 sortes d'outils invalides refusées, repli de langue`);

  /* ---- Par profession (15/12/2026) ---------------------------------------- */
  const parProfession = {};
  for (const m of Object.values(modeles)) (parProfession[m.profession ?? "toute entreprise"] ??= []).push(m.id);
  assert.deepEqual(Object.keys(parProfession).sort(), ["architecte", "avocat", "expert-comptable", "immobilier", "medecin", "toute entreprise", "artisan"].sort());
  assert.equal(parProfession["toute entreprise"].length, 8, "les huit outils génériques restent sans profession");
  const AVERTISSEMENTS = {
    medecin: {
      fr: "Aide à la rédaction pour le médecin : ne pose pas de diagnostic, ne remplace pas son jugement, tout est relu par lui.",
      en: "Drafting aid for the physician: does not make a diagnosis, does not replace their judgement, everything is reviewed by them.",
    },
    avocat: {
      fr: "Brouillon à relire par l'avocat : vérifier la jurisprudence et les textes, le modèle peut inventer des références, ne jamais citer une décision sans la vérifier.",
      en: "Draft to be reviewed by the lawyer: check case law and statutes, the model may invent references, never cite a decision without checking it.",
    },
  };
  for (const [prof, phrase] of Object.entries(AVERTISSEMENTS)) {
    assert.ok(parProfession[prof].length >= 3, prof);
    for (const id of parProfession[prof]) {
      const m = modeles[id];
      const textes = [m.agent.instructions, ...m.competences.map((c) => c.instructions), ...m.consignes.map((c) => c.texte)];
      for (const t of textes) for (const l of ["fr", "en"]) assert.ok(t[l].includes(phrase[l]), `${id} (${l}) : avertissement absent`);
    }
  }
  for (const id of parProfession.medecin) {
    const m = modeles[id];
    assert.deepEqual(m.connecteurs, [], `${id} : aucun connecteur suggéré`);
    assert.ok(!/conform|complian|certifi|\bHDS\b|RGPD|GDPR|homolog/i.test(JSON.stringify(m)), `${id} : aucune promesse réglementaire`);
    assert.ok(m.agent.instructions.fr.includes("l'instance doit rester sur une machine maîtrisée par le cabinet"), id);
  }
  ok(`par profession : ${Object.entries(parProfession).map(([k, v]) => `${k} ${v.length}`).join(", ")} ; avertissements des médecins et des avocats dans l'agent, la compétence et chaque consigne ; aucune promesse réglementaire côté médecins`);

  /* ---- L'écran se monte : carte dans Services, page des outils ------------ */
  writeFileSync(join(d, "globaux-rendu.cjs"), `
const magasin = new Map();
globalThis.localStorage = { getItem: (k) => (magasin.has(k) ? magasin.get(k) : null), setItem: (k, v) => void magasin.set(k, String(v)), removeItem: (k) => void magasin.delete(k), key: () => null, get length() { return 0; }, clear() {} };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.dispatchEvent = () => true;
globalThis.location = { protocol: "http:", search: "", href: "http://127.0.0.1/", hostname: "127.0.0.1" };
Object.defineProperty(globalThis, "navigator", { value: { language: "fr" }, configurable: true, writable: true });
const erreur = console.error;
console.error = (...a) => { if (!String(a[0]).includes("useLayoutEffect does nothing on the server")) erreur(...a); };
`);
  await build({
    stdin: {
      contents: `require(${JSON.stringify(join(d, "globaux-rendu.cjs"))});
        const { renderToStaticMarkup } = require("react-dom/server");
        const { createElement } = require("react");
        const { MemoryRouter } = require("react-router-dom");
        const { ServicesPage } = require("@/pages/ServicesPage");
        const { OutilsMetierPage } = require("@/pages/OutilsMetierPage");
        const dans = (e) => renderToStaticMarkup(createElement(MemoryRouter, null, e));
        exports.services = () => dans(createElement(ServicesPage));
        exports.outils = () => dans(createElement(OutilsMetierPage));`,
      resolveDir: root,
      loader: "tsx",
    },
    outfile: join(d, "rendu.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    alias: { "@": join(root, "src") },
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty" },
    logLevel: "error",
  });
  const E = createRequire(import.meta.url)(join(d, "rendu.cjs"));
  assert.match(E.services(), /href="\/services\/outils-metier"/);
  const page = E.outils();
  assert.match(page, /Outils métier/);
  assert.match(page, /Chargement des outils métier/);
  ok("l'écran se monte : carte « Outils métier » dans Services, page des outils");

  /* ---- Instance jetable --------------------------------------------------- */
  const port = await new Promise((okp) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
  mkdirSync(join(d, "home"));
  writeFileSync(join(d, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  p = spawn(process.execPath, [join(d, "gateway.cjs")], { cwd: root, env: { ...process.env, HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: join(d, "data"), HELIX_WORKSPACE: join(d, "espace"), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(port), HELIX_MEMOIRE_RESUME: "non" }, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  p.stdout.on("data", (b) => (journal += b));
  p.stderr.on("data", (b) => (journal += b));
  const adresse = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(adresse + "/health"); break; } catch { await new Promise((okp) => setTimeout(okp, 100)); } }
  const token = readFileSync(join(d, "data/instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const appel = (chemin, entete, corps) => fetch(adresse + chemin, { method: corps === undefined ? "GET" : "POST", headers: entete, body: corps === undefined ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps) });
  const json = async (r) => ({ statut: r.status, corps: await r.json().catch(() => ({})) });

  // Alice : le premier compte, donc l'administratrice. Bruno : inscrit par elle.
  const a = await (await appel("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const A = { ...h, "X-Helix-Session": a.session.token };
  const cree = await (await appel("/helix/auth/create", A, { fullName: "Bruno", email: "bruno@example.test", password: "Provisoire2Passe!11" })).json();
  const cb = await (await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: cree.account.id, password: "Provisoire2Passe!11", nouveau: "Bruno2PasseSolide!57" })).json();
  assert.ok(cb.session?.token, JSON.stringify(cb));
  const bruno = cree.account.id;
  const B = { ...h, "X-Helix-Session": cb.session.token };

  /* ---- 401 sans séance ---------------------------------------------------- */
  for (const [chemin, corps] of [["/helix/modeles-metier", undefined], ["/helix/modeles-metier/installer", { id: "devis-factures", portee: "moi" }], ["/helix/modeles-metier/desinstaller", { id: "devis-factures", portee: "moi" }]]) {
    assert.equal((await appel(chemin, h, corps)).status, 401, `${chemin} avec le seul jeton d'instance`);
    const sans = await fetch(adresse + chemin, { method: corps ? "POST" : "GET", headers: { "Content-Type": "application/json" }, body: corps ? JSON.stringify(corps) : undefined });
    assert.equal(sans.status, 401, `${chemin} sans rien`);
  }
  ok("401 sans séance (jeton d'instance seul, ou rien), lecture comme écriture");

  /* ---- La liste ------------------------------------------------------------ */
  let r = await json(await appel("/helix/modeles-metier?langue=fr", B));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.admin, false);
  assert.equal(r.corps.modeles.length, fichiers.length, "chaque fichier du dépôt est proposé");
  const fiche = r.corps.modeles.find((m) => m.id === "devis-factures");
  assert.equal(fiche.langue, "fr");
  assert.equal(fiche.titre, base.titre.fr);
  assert.equal(fiche.consignes.length, base.consignes.length);
  assert.equal(fiche.installe.moi, null);
  r = await json(await appel("/helix/modeles-metier?langue=de", B));
  assert.equal(r.corps.modeles.find((m) => m.id === "devis-factures").titre, base.titre.en, "allemand absent : repli sur l'anglais");
  assert.equal(fiche.profession, null, "outil générique : sans profession");
  assert.equal(r.corps.modeles.find((m) => m.id === "medecin-courrier-confrere")?.profession, "medecin");
  assert.equal((await json(await appel("/helix/modeles-metier", A))).corps.admin, true);
  ok("liste : tous les outils du dépôt, dans la langue demandée avec repli sur l'anglais ; administratrice signalée");

  /* ---- Installer pour soi ------------------------------------------------- */
  const total = (base.agent ? 1 : 0) + base.competences.length + base.consignes.length;
  r = await json(await appel("/helix/modeles-metier/installer", B, { id: "devis-factures", portee: "moi", langue: "fr" }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.deepEqual([r.corps.crees, r.corps.deja, r.corps.gardes], [total, 0, 0]);
  assert.ok(typeof r.corps.message === "string" && r.corps.message.length > 0);
  const lireDonnees = async (entete, collection) => (await (await appel(`/helix/data/${collection}`, entete)).json()).value ?? [];
  const consignesDe = async (entete) => (await json(await appel("/helix/consignes", entete))).corps.consignes;
  const competencesB = (await lireDonnees(B, "competences")).filter((c) => c.modeleMetier?.id === "devis-factures");
  assert.equal(competencesB.length, base.competences.length);
  assert.ok(competencesB.every((c) => c.ownerId === bruno && c.visibilite === "personnel" && c.active === true && c.origine === "modele"));
  assert.deepEqual(competencesB.map((c) => c.nom).sort(), base.competences.map((c) => c.nom.fr).sort());
  const agentsB = (await lireDonnees(B, "agents")).filter((x) => x.modeleMetier?.id === "devis-factures");
  assert.equal(agentsB.length, 1);
  assert.equal(agentsB[0].visibility, "personnel");
  assert.equal(agentsB[0].name, base.agent.nom.fr);
  let cs = (await consignesDe(B)).filter((c) => base.consignes.some((x) => x.titre.fr === c.titre));
  assert.equal(cs.length, base.consignes.length);
  assert.ok(cs.every((c) => c.visibilite === "prive" && c.estAuteur));
  // Alice ne voit rien de ce que Bruno a posé pour lui.
  assert.equal((await lireDonnees(A, "competences")).filter((c) => c.modeleMetier).length, 0);
  assert.equal((await consignesDe(A)).length, 0);
  ok("installer pour soi : un agent, des compétences allumées et des consignes privées, à son nom, invisibles des autres");

  /* ---- Réinstaller : aucun doublon ---------------------------------------- */
  r = await json(await appel("/helix/modeles-metier/installer", B, { id: "devis-factures", portee: "moi", langue: "en" }));
  assert.equal(r.statut, 200);
  assert.deepEqual([r.corps.crees, r.corps.deja, r.corps.gardes], [0, total, 0]);
  assert.equal((await lireDonnees(B, "competences")).filter((c) => c.modeleMetier?.id === "devis-factures").length, base.competences.length);
  assert.equal((await lireDonnees(B, "agents")).filter((x) => x.modeleMetier?.id === "devis-factures").length, 1);
  assert.equal((await consignesDe(B)).length, base.consignes.length, "toujours le même nombre de consignes");
  assert.equal((await consignesDe(B))[0].titre.length > 0, true);
  // Une consigne supprimée à la main est reposée, et elle seule.
  cs = await consignesDe(B);
  assert.equal((await json(await appel(`/helix/consignes/${cs[0].id}/supprimer`, B, {}))).statut, 200);
  r = await json(await appel("/helix/modeles-metier/installer", B, { id: "devis-factures", portee: "moi" }));
  assert.deepEqual([r.corps.crees, r.corps.deja], [1, total - 1]);
  assert.equal((await consignesDe(B)).length, base.consignes.length);
  r = await json(await appel("/helix/modeles-metier?langue=fr", B));
  assert.equal(r.corps.modeles.find((m) => m.id === "devis-factures").installe.moi.elements, total);
  ok("réinstaller : rien de dupliqué (langue d'origine gardée), seule la consigne supprimée à la main est reposée");

  /* ---- Désinstaller : ce qui a été modifié reste -------------------------- */
  cs = await consignesDe(B);
  const modifiee = cs[0];
  r = await json(await appel(`/helix/consignes/${modifiee.id}`, B, { titre: "Mon devis à moi", texte: modifiee.texte + "\nAjout de Bruno." }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  r = await json(await appel("/helix/modeles-metier/desinstaller", B, { id: "devis-factures", portee: "moi" }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.retires, total - 1);
  assert.deepEqual(r.corps.gardes, [{ genre: "consigne", nom: "Mon devis à moi" }]);
  const reste = await consignesDe(B);
  assert.deepEqual(reste.map((c) => c.id), [modifiee.id], "seule la consigne modifiée reste");
  assert.equal((await lireDonnees(B, "competences")).filter((c) => c.modeleMetier).length, 0, "compétences retirées");
  assert.equal((await lireDonnees(B, "agents")).filter((x) => x.modeleMetier).length, 0, "agent retiré");
  r = await json(await appel("/helix/modeles-metier/desinstaller", B, { id: "devis-factures", portee: "moi" }));
  assert.equal(r.statut, 404, "désinstaller deux fois : n'est plus installé");
  r = await json(await appel("/helix/modeles-metier?langue=fr", B));
  assert.equal(r.corps.modeles.find((m) => m.id === "devis-factures").installe.moi, null);
  ok("désinstaller : retire ce qui est intact, laisse la consigne modifiée et la nomme ; deuxième retrait : 404");

  /* ---- Pour toute l'instance : administrateur seulement ------------------- */
  r = await json(await appel("/helix/modeles-metier/installer", B, { id: "support-client", portee: "instance" }));
  assert.equal(r.statut, 403, "Bruno n'installe pas pour toute l'instance");
  assert.equal((await lireDonnees(B, "competences")).filter((c) => c.modeleMetier).length, 0, "et rien n'a été posé");
  const sc = modeles["support-client"];
  const totalSc = (sc.agent ? 1 : 0) + sc.competences.length + sc.consignes.length;
  r = await json(await appel("/helix/modeles-metier/installer", A, { id: "support-client", portee: "instance", langue: "fr" }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.crees, totalSc);
  const vuesParB = (await lireDonnees(B, "competences")).filter((c) => c.modeleMetier?.id === "support-client");
  assert.equal(vuesParB.length, sc.competences.length, "Bruno voit les compétences partagées");
  assert.ok(vuesParB.every((c) => c.visibilite === "organisation" && c.ownerId === a.account.id));
  assert.equal((await lireDonnees(B, "agents")).filter((x) => x.modeleMetier?.id === "support-client" && x.visibility === "organisation").length, 1);
  const partagees = (await consignesDe(B)).filter((c) => c.visibilite === "organisation");
  assert.equal(partagees.length, sc.consignes.length, "Bruno voit les consignes partagées");
  assert.ok(partagees.every((c) => !c.modifiable), "sans pouvoir les modifier");
  r = await json(await appel("/helix/modeles-metier?langue=fr", B));
  assert.ok(r.corps.modeles.find((m) => m.id === "support-client").installe.instance, "l'état de l'instance est visible de Bruno");
  r = await json(await appel("/helix/modeles-metier/desinstaller", B, { id: "support-client", portee: "instance" }));
  assert.equal(r.statut, 403, "Bruno ne retire pas pour toute l'instance");
  assert.equal((await consignesDe(B)).filter((c) => c.visibilite === "organisation").length, sc.consignes.length, "rien n'a été retiré");
  r = await json(await appel("/helix/modeles-metier/installer", A, { id: "support-client", portee: "instance" }));
  assert.deepEqual([r.corps.crees, r.corps.deja], [0, totalSc], "réinstallé par l'administratrice : rien de dupliqué");
  r = await json(await appel("/helix/modeles-metier/desinstaller", A, { id: "support-client", portee: "instance" }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.retires, totalSc);
  assert.equal((await consignesDe(B)).filter((c) => c.visibilite === "organisation").length, 0);
  assert.equal((await lireDonnees(B, "competences")).filter((c) => c.modeleMetier).length, 0);
  ok("pour toute l'instance : 403 pour un non-administrateur (installer et retirer), partagé à l'équipe au nom de l'administratrice, retiré proprement");

  /* ---- Un outil de profession (15/12/2026) -------------------------------- */
  const med = modeles["medecin-courrier-confrere"];
  const totalMed = (med.agent ? 1 : 0) + med.competences.length + med.consignes.length;
  r = await json(await appel("/helix/modeles-metier/installer", B, { id: med.id, portee: "moi", langue: "fr" }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.crees, totalMed);
  const agentMed = (await lireDonnees(B, "agents")).filter((x) => x.modeleMetier?.id === med.id);
  assert.equal(agentMed.length, 1);
  assert.equal(agentMed[0].visibility, "personnel");
  assert.ok(agentMed[0].instructions.includes(AVERTISSEMENTS.medecin.fr), "l'avertissement arrive dans l'agent posé");
  const consMed = (await consignesDe(B)).filter((c) => med.consignes.some((x) => x.titre.fr === c.titre));
  assert.equal(consMed.length, med.consignes.length);
  assert.ok(consMed.every((c) => c.visibilite === "prive" && c.texte.includes(AVERTISSEMENTS.medecin.fr)), "et dans chaque consigne posée");
  r = await json(await appel("/helix/modeles-metier/desinstaller", B, { id: med.id, portee: "moi" }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.retires, totalMed);
  assert.equal((await lireDonnees(B, "agents")).filter((x) => x.modeleMetier?.id === med.id).length, 0);
  ok("outil de profession (médecin) : installé pour soi avec ses avertissements dans l'agent et les consignes, puis retiré entièrement");

  /* ---- Demandes invalides ------------------------------------------------- */
  r = await json(await appel("/helix/modeles-metier/installer", B, { id: "outil-inexistant", portee: "moi" }));
  assert.equal(r.statut, 404);
  r = await json(await appel("/helix/modeles-metier/installer", B, { id: "../etc/passwd", portee: "moi" }));
  assert.equal(r.statut, 400);
  r = await json(await appel("/helix/modeles-metier/installer", B, { id: "veille", portee: "tout-le-monde" }));
  assert.equal(r.statut, 400);
  r = await json(await appel("/helix/modeles-metier/installer", B, "pas du JSON"));
  assert.equal(r.statut, 400);
  r = await json(await appel("/helix/modeles-metier/installer", B, JSON.stringify({ id: "veille", portee: "moi", bourrage: "x".repeat(8 * 1024) })));
  assert.equal(r.statut, 400, "corps de plus de 4 Ko refusé");
  assert.equal((await json(await appel("/helix/modeles-metier?langue=fr", B))).corps.modeles.find((m) => m.id === "veille").installe.moi, null);
  ok("demandes invalides : outil inconnu (404), identifiant hors forme, portée inconnue, corps illisible ou trop gros (400), rien de posé");

  /* ---- Journal ------------------------------------------------------------- */
  const audit = (await json(await appel("/helix/audit?limite=1000", A))).corps;
  const entrees = (audit.entrees ?? []).filter((e) => String(e.action).startsWith("modele_metier."));
  assert.ok(entrees.some((e) => e.action === "modele_metier.installe" && e.detail?.portee === "instance" && e.qui === a.account.id), JSON.stringify(entrees.slice(-3)));
  assert.ok(entrees.some((e) => e.action === "modele_metier.desinstalle" && e.detail?.gardes === 1 && e.qui === bruno));
  assert.ok(!JSON.stringify(entrees).includes(base.consignes[0].texte.fr.slice(0, 30)), "le journal ne garde pas le texte");
  ok("journal : installation et retrait inscrits (outil, portée, nombres), sans texte");

  console.log(`\n${n} essais des outils métier : réussis.`);
} catch (e) {
  if (journal) console.error(journal.slice(-2000));
  throw e;
} finally {
  if (p) { const fin = new Promise((okp) => p.once("exit", okp)); try { process.kill(-p.pid, "SIGTERM"); } catch {} await Promise.race([fin, new Promise((okp) => setTimeout(okp, 4000))]); }
  rmSync(d, { recursive: true, force: true });
}
