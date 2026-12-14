/**
 * Sous-agents personnalisés de l'écran Code (14/12/2026, gateway/src/sousAgentsCode.ts,
 * SECURITE.md § 81).
 *
 *   node scripts/essai-sous-agents-code.mjs
 *
 *  1. Génération de la configuration d'OpenCode à partir de sous-agents d'essai : noms
 *     propres à leur auteur, outils décochés refusés, aucun `allow` dans les droits d'un
 *     sous-agent, écriture limitée aux `.md`, noms réservés jamais écrits, agent principal
 *     de chacun limité à ses propres sous-agents.
 *  2. L'écran : nom du sous-agent retrouvé pour le suivi, exemples dans les bornes, éditeur
 *     qui se monte.
 *  2 bis. Place en mémoire (placeModeles.ts, 14/12/2026) : la règle et ses marges sur des
 *     machines et des tailles inventées (Mac de 16 à 128 Go, PC à carte graphique, PC sans
 *     carte), taille inconnue refusée, même modèle compté une fois.
 *  3. Routes contre une instance jetable, avec une fausse machine (Mac de 64 Go) et de
 *     fausses tailles (`HELIX_ESSAI_MEMOIRE`, `HELIX_ESSAI_TAILLES`, `HELIX_ESSAI_CHARGES`) :
 *     401 sans séance, création, modification, bornes, noms réservés, modèle local qui tient
 *     accepté, trop gros refusé avec la raison chiffrée, liste de l'écran avec les deux,
 *     chacun les siens, chiffré sur le disque, export, effacement du compte.
 *  4. Avec le vrai OpenCode (`~/.opencode/bin/opencode`, ou `HELIX_ESSAI_OPENCODE`), dans
 *     un dossier personnel jetable et **sans modèle** : un faux fournisseur, servi ici, joue
 *     le modèle. Il lit ce qu'OpenCode lui envoie : la liste des sous-agents proposés à
 *     l'agent principal de chacun (ceux d'un autre n'y sont jamais, ni ceux qu'un projet
 *     cloné tenterait d'apporter), les outils proposés au sous-agent (seulement ceux
 *     cochés), une écriture hors `.md` refusée sans carte, une écriture `.md` soumise à la
 *     carte d'accord, un sous-agent ajouté relu au repos ; un sous-agent sur un autre modèle
 *     « de la machine » (servi par un faux exo, aucun vrai modèle chargé) appelle bien le sien,
 *     puis, un troisième modèle dit chargé entre temps, travaille avec celui de la session et
 *     le journal le dit. Sans OpenCode sur le poste, cette partie est sautée et le script le dit.
 *
 * Rien n'est installé sur le poste : tout vit dans un dossier temporaire, effacé à la fin.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer as serveurHttp } from "node:http";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-sous-agents-"));
const exiger = createRequire(import.meta.url);
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((okp) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
const empreinte = (userId) => createHash("sha256").update(`helix-sous-agents:${userId}`).digest("hex").slice(0, 8);
/** Toutes les valeurs d'un objet de droits, à plat. */
const valeurs = (o) => (typeof o === "string" ? [o] : Object.values(o ?? {}).flatMap(valeurs));

let p;
let journal = "";
const serveurs = [];
try {
  /* ---- 1. Génération de la configuration -------------------------------- */
  await build({ entryPoints: [join(root, "gateway/src/sousAgentsCode.ts")], outfile: join(d, "sa.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "error" });
  const S = exiger(join(d, "sa.cjs"));
  const base = { extensions: [], createdAt: "", updatedAt: "", description: "d", consigne: "c" };
  const liste = [
    { ...base, id: "1", ownerId: "alice", nom: "relecteur", outils: ["lire", "chercher"], consigne: "MARQUE-R" },
    { ...base, id: "2", ownerId: "alice", nom: "doc", outils: ["lire", "chercher", "modifier"], extensions: ["md"] },
    { ...base, id: "3", ownerId: "bob", nom: "testeur", outils: ["lire", "chercher", "commandes"], modele: "nuage/x" },
    { ...base, id: "4", ownerId: "bob", nom: "tout", outils: [...S.OUTILS_SOUS_AGENT] },
    // Posés à la main dans le magasin : jamais écrits.
    { ...base, id: "5", ownerId: "bob", nom: "explore", outils: [] },
    { ...base, id: "6", ownerId: "bob", nom: "helix-petit", outils: [] },
    { ...base, id: "7", ownerId: "bob", nom: "Mal Nommé", outils: [] },
  ];
  const g = S.construireAgents(liste, (s) => (s.modele ? "helix/x" : undefined));
  const cle = (owner, nom) => `${nom}-u${empreinte(owner)}`;
  assert.equal(S.cleOpenCode({ nom: "relecteur", ownerId: "alice" }), cle("alice", "relecteur"));
  assert.deepEqual(Object.keys(g.agent).sort(), [cle("alice", "doc"), cle("alice", "relecteur"), cle("bob", "testeur"), cle("bob", "tout"), `helix-code-u${empreinte("alice")}`, `helix-code-u${empreinte("bob")}`].sort());
  for (const reserve of ["build", "plan", "general", "explore", "compaction", "title", "summary", "helix-petit"]) assert.ok(!(reserve in g.agent), reserve);
  const sousAgents = Object.entries(g.agent).filter(([, a]) => a.mode === "subagent");
  assert.equal(sousAgents.length, 4);
  for (const [nom, a] of sousAgents) {
    assert.ok(!valeurs(a.permission).includes("allow"), `${nom} : aucun allow`);
    assert.equal(a.permission.task, "deny", `${nom} : pas de sous-agent de sous-agent`);
    assert.ok(a.prompt.startsWith("You are the coding agent"), `${nom} : les règles de Helix d'abord`);
  }
  const R = g.agent[cle("alice", "relecteur")].permission;
  for (const o of ["bash", "edit", "write", "apply_patch", "webfetch", "websearch", "helix_*"]) assert.equal(R[o], "deny", `relecteur : ${o}`);
  assert.ok(!("read" in R) && !("grep" in R), "relecteur : lire et chercher gardent la règle globale (ask)");
  const D = g.agent[cle("alice", "doc")].permission;
  assert.deepEqual(D.edit, { "*": "deny", "*.md": "ask" });
  assert.deepEqual(D.write, D.edit);
  assert.equal(D.bash, "deny");
  const Tout = g.agent[cle("bob", "tout")].permission;
  assert.deepEqual(Object.keys(Tout).sort(), ["task", "todoread", "todowrite"], "tout coché : aucune règle d'outil, la globale s'applique");
  assert.equal(g.agent[cle("bob", "testeur")].model, "helix/x");
  assert.equal(g.agent[cle("alice", "relecteur")].model, undefined, "sans modèle : celui de la session");
  const PA = g.agent[`helix-code-u${empreinte("alice")}`];
  assert.equal(PA.mode, "primary");
  assert.deepEqual(PA.permission, { task: { "*": "deny", general: "allow", explore: "allow", [cle("alice", "doc")]: "allow", [cle("alice", "relecteur")]: "allow" } });
  assert.ok(!JSON.stringify(PA).includes(empreinte("bob")), "l'agent d'Alice ne peut lancer aucun sous-agent de Bob");
  assert.deepEqual(S.tachesPermises(), { "*": "deny", general: "allow", explore: "allow" });
  assert.equal(S.nomAffiche(cle("alice", "relecteur")), "relecteur");
  assert.equal(S.nomAffiche("general"), undefined);
  const g2 = S.construireAgents(liste.map((s) => (s.id === "1" ? { ...s, consigne: "autre" } : s)), (s) => (s.modele ? "helix/x" : undefined));
  assert.notEqual(g2.signature, g.signature, "une consigne changée change la signature");
  assert.equal(S.construireAgents(liste, (s) => (s.modele ? "helix/x" : undefined)).signature, g.signature, "même liste, même signature");
  assert.equal(S.verdictModele({ backendKind: "lmstudio" }), "local");
  assert.equal(S.verdictModele({ backendKind: "exo" }), "local");
  assert.equal(S.verdictModele({ backendKind: "openai" }), "distant");
  ok("configuration : noms propres à l'auteur, réservés jamais écrits, outils décochés refusés, aucun allow, .md seulement, agent principal limité aux siens");

  /* ---- 2 bis. Place en mémoire ------------------------------------------ */
  await build({ entryPoints: [join(root, "gateway/src/placeModeles.ts")], outfile: join(d, "place.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "error" });
  const P = exiger(join(d, "place.cjs"));
  const mac = (totalGo) => ({ totalGo, appleSilicon: true });
  assert.deepEqual([16, 32, 64, 128].map((x) => P.memoireUtilisable(mac(x)).go), [10, 24, 48, 96], "Mac : min(3/4, mémoire moins 6 Go)");
  assert.equal(P.memoireUtilisable(mac(16)).ou, "unifiee");
  assert.deepEqual(P.memoireUtilisable({ totalGo: 64, appleSilicon: false, carteGo: 24 }), { go: 21.6, ou: "carte" }, "PC à carte de 24 Go : la carte moins 10 %, la mémoire vive n'est pas ajoutée");
  assert.deepEqual(P.memoireUtilisable({ totalGo: 64, appleSilicon: false, carteGo: 8 }), { go: 7, ou: "carte" }, "carte de 8 Go : 1 Go au moins pour l'affichage");
  assert.deepEqual(P.memoireUtilisable({ totalGo: 16, appleSilicon: false, carteGo: 4 }), { go: 10, ou: "vive" }, "carte de moins de 6 Go : la mémoire vive");
  assert.deepEqual(P.memoireUtilisable({ totalGo: 8, appleSilicon: false }), { go: 2, ou: "vive" });
  const G8 = 5e9; // Qwen3 8B en 4 bits, environ
  assert.ok(Math.abs(P.empreinteGo(G8) - (G8 / 1024 ** 3) * 1.1 - 4.5) < 1e-9, "poids × 1,1 + 4,5 Go de cache");
  assert.ok(Math.abs(P.empreinteGo(G8, 65_536) - P.empreinteGo(G8) - 4.5) < 1e-9, "64 K jetons : deux fois le cache");
  assert.equal(P.empreinteGo(G8, 4096), P.empreinteGo(G8), "jamais moins que 32 768 jetons comptés");
  const deux8 = [{ id: "qwen3-8b", octets: G8 }, { id: "autre-8b", octets: G8 }];
  let v = P.tiennentEnsemble(mac(16), deux8);
  assert.equal(v.tient, false, "Mac de 16 Go : deux modèles de 8 milliards refusés");
  assert.deepEqual([v.raison, v.demandeGo, v.disponibleGo], ["memoire", 19.3, 10]);
  assert.equal(P.tiennentEnsemble(mac(32), deux8).tient, true, "Mac de 32 Go : ils tiennent");
  assert.equal(P.tiennentEnsemble({ totalGo: 32, appleSilicon: false, carteGo: 12 }, deux8).tient, false, "PC à carte de 12 Go : refusés (la carte seule compte)");
  assert.equal(P.tiennentEnsemble({ totalGo: 32, appleSilicon: false, carteGo: 24 }, deux8).tient, true, "carte de 24 Go : ils tiennent");
  assert.equal(P.tiennentEnsemble(mac(16), [{ id: "qwen3-8b", octets: G8 }]).tient, true, "Mac de 16 Go : un seul modèle de 8 milliards tient (comme tientSur)");
  assert.equal(P.tiennentEnsemble(mac(16), [{ id: "qwen3-8b", octets: G8 }, { id: "qwen3-8b", octets: G8 }]).tient, true, "le même modèle n'est compté qu'une fois");
  v = P.tiennentEnsemble(mac(128), [{ id: "qwen3-8b", octets: G8 }, { id: "sans-taille" }]);
  assert.deepEqual([v.tient, v.raison, v.inconnu], [false, "taille", "sans-taille"], "taille inconnue : refusé, rien ne se calcule");
  v = P.tiennentEnsemble(mac(128), [{ id: "gros", octets: 70e9 }, { id: "plus-gros", octets: 40e9 }]);
  assert.equal(v.tient, false, "Mac de 128 Go : 70 + 40 Go de poids refusés");
  ok("place en mémoire : Mac 16/32/64/128 Go, cartes de 4, 8, 12, 24 Go, taille inconnue refusée, même modèle compté une fois");

  /* ---- 2. L'écran ------------------------------------------------------- */
  writeFileSync(join(d, "globaux.cjs"), `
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
      contents: `require(${JSON.stringify(join(d, "globaux.cjs"))});
        const { renderToStaticMarkup } = require("react-dom/server");
        const { createElement } = require("react");
        const { EditeurSousAgent } = require("@/components/code/SousAgentsCode");
        exports.L = require("@/lib/sousAgentsCode");
        exports.actionOutil = require("@/lib/code").actionOutil;
        exports.traduire = require("@/lib/code").translate;
        exports.editeur = (initial, memoire) => renderToStaticMarkup(createElement(EditeurSousAgent, { sousAgent: null, initial, memoire, modeles: [{ uid: "nuage/nuage-essai", nom: "nuage-essai", fournisseur: "Nuage" }, { uid: "exo/local-gros", nom: "local-gros", fournisseur: "exo", local: true, tient: true }, { uid: "exo/local-enorme", nom: "local-enorme", fournisseur: "exo", local: true, tient: false, raison: "62,6 Go demandés, 48 Go disponibles" }], noms: [], onFini() {}, onFermer() {} }));`,
      resolveDir: root,
      loader: "tsx",
    },
    outfile: join(d, "ecran.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    alias: { "@": join(root, "src") },
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty" },
    logLevel: "error",
  });
  const E = exiger(join(d, "ecran.cjs"));
  assert.equal(E.L.nomSousAgent(cle("alice", "relecteur")), "relecteur");
  assert.equal(E.L.nomSousAgent("explore"), undefined);
  assert.equal(E.actionOutil("task", { description: "Relire app.js", subagent_type: cle("alice", "relecteur") }).cible, "relecteur");
  assert.equal(E.actionOutil("task", { description: "Chercher", subagent_type: "explore" }).cible, undefined);
  assert.match(E.actionOutil("task", { description: "Relire app.js" }).libelle, /Relire app\.js/);
  const exemples = E.L.exemplesDeSousAgents();
  assert.deepEqual(exemples.map((x) => x.nom), ["relecteur", "testeur", "documentaliste"]);
  assert.deepEqual(exemples.map((x) => x.outils), [["lire", "chercher"], ["lire", "chercher", "commandes"], ["lire", "chercher", "modifier"]]);
  assert.deepEqual(exemples[2].extensions, ["md"]);
  for (const x of exemples) assert.ok(E.L.NOM_SUR.test(x.nom) && x.description.length <= E.L.BORNES.description && x.consigne.length <= E.L.BORNES.consigne, x.nom);
  assert.equal(E.L.nomPropose("Relecteur Sécurité !"), "relecteur-securite");
  const html = E.editeur(exemples[2]);
  assert.match(html, /Outils permis/);
  assert.match(html, /Celui de la session/);
  assert.match(html, /Limiter l(?:&#x27;|')écriture/);
  assert.equal((html.match(/type="checkbox"[^>]*checked/g) ?? []).length, 3, "trois cases cochées pour le documentaliste");
  assert.match(E.editeur(exemples[0], { disponibleGo: 48, ou: "unifiee", reference: "local-essai" }), /48 Go utilisables ici/);
  const repli = E.traduire({ type: "helix.statut", data: { etat: "repli", sousTache: true, voulu: "local-gros", repli: "local-essai", demandeGo: 56.6, disponibleGo: 48 } });
  assert.equal(repli?.kind, "statut");
  assert.match(repli.text, /local-gros ne tient plus en mémoire .*56,6 Go demandés, 48 Go disponibles.*local-essai, le modèle de la session/);
  assert.match(E.traduire({ type: "helix.statut", data: { etat: "repli", voulu: "x", repli: "y", inconnu: "x" } }).text, /taille de x est inconnue/);
  ok("écran : nom du sous-agent dans le suivi, exemples relecteur, testeur, documentaliste dans les bornes, éditeur qui se monte, mémoire utilisable dite, repli dit dans le suivi");

  /* ---- 3 et 4. Instance jetable, faux fournisseur, vrai OpenCode ------- */
  const OPENCODE = process.env.HELIX_ESSAI_OPENCODE ?? join(homedir(), ".opencode", "bin", "opencode");
  const avecOpencode = existsSync(OPENCODE);

  /*
   * Le faux fournisseur. Distingue l'agent principal (sa demande propose `task`), un
   * sous-agent (ses consignes portent « Instructions from the user for this sub-agent »)
   * et les travaux annexes (titre : sans outils). Il garde ce qu'il a lu.
   */
  const LU = { principal: [], sousAgents: [], resultats: [], fini: new Set() };
  const fournisseur = (nom, autres = []) =>
    serveurHttp((req, res) => {
      let corps = "";
      req.on("data", (b) => (corps += b));
      req.on("end", () => {
        res.setHeader("Content-Type", "application/json");
        if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [nom, ...autres].map((id) => ({ id })) }));
        if (req.url !== "/v1/chat/completions") { res.statusCode = 404; return res.end("{}"); }
        const q = JSON.parse(corps || "{}");
        const messages = q.messages ?? [];
        const texte = (m) => (typeof m?.content === "string" ? m.content : JSON.stringify(m?.content ?? ""));
        const systeme = messages.filter((m) => m.role === "system").map(texte).join("\n");
        const iu = messages.findLastIndex((m) => m.role === "user");
        const utilisateur = texte(messages[iu]);
        const outils = messages.slice(iu + 1).filter((m) => m.role === "tool");
        const repondre = (delta, fin) => {
          if (!q.stream) return res.end(JSON.stringify({ id: "x", object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: delta.content ?? "", ...(delta.tool_calls ? { tool_calls: delta.tool_calls } : {}) }, finish_reason: fin }] }));
          res.setHeader("Content-Type", "text/event-stream");
          res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: nom, choices: [{ index: 0, delta: { role: "assistant", ...delta } }] })}\n\n`);
          res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: nom, choices: [{ index: 0, delta: {}, finish_reason: fin }] })}\n\n`);
          res.end("data: [DONE]\n\n");
        };
        const appelOutil = (outil, args) => repondre({ tool_calls: [{ index: 0, id: `appel_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, type: "function", function: { name: outil, arguments: JSON.stringify(args) } }] }, "tool_calls");
        const noms = (q.tools ?? []).map((t) => t.function?.name);
        if (!noms.length) return repondre({ content: "Titre d'essai" }, "stop");

        if (systeme.includes("Instructions from the user for this sub-agent")) {
          const marque = /MARQUE-[A-Z]+/.exec(systeme)?.[0] ?? "?";
          if (!outils.length) LU.sousAgents.push({ marque, outils: noms, modele: q.model });
          if (marque === "MARQUE-DOC") {
            if (outils.length === 0) return appelOutil("write", { filePath: "notes.txt", content: "hors de la documentation\n" });
            if (outils.length === 1) return appelOutil("write", { filePath: "guide.md", content: "# Guide\n" });
            LU.resultats.push(...outils.map(texte));
          }
          return repondre({ content: "Fait." }, "stop");
        }

        const demande = /DEMANDE-[A-Z]+/.exec(utilisateur)?.[0];
        if (!demande) return repondre({ content: "Rien à faire." }, "stop");
        if (outils.length) {
          LU.fini.add(demande);
          return repondre({ content: "Terminé." }, "stop");
        }
        const description = (q.tools ?? []).find((t) => t.function?.name === "task")?.function?.description ?? "";
        LU.principal.push({ demande, description, outils: noms });
        const voulu = { "DEMANDE-RELIRE": "relecteur", "DEMANDE-DOC": "doc", "DEMANDE-LOURD": "lourd", "DEMANDE-LOURDB": "lourd" }[demande];
        const cible = voulu && new RegExp(`\\b(${voulu}-u[0-9a-f]{8})\\b`).exec(description)?.[1];
        if (!cible) {
          LU.fini.add(demande);
          return repondre({ content: "Terminé." }, "stop");
        }
        return appelOutil("task", { description: "Sous-tâche d'essai", prompt: "Fais ta part sur ce projet.", subagent_type: cible });
      });
    });
  const PORT_NUAGE = await portLibre();
  const PORT_LOCAL = await portLibre();
  for (const [s, port] of [[fournisseur("nuage-essai"), PORT_NUAGE], [fournisseur("local-essai", ["local-gros", "local-enorme", "local-tiers"]), PORT_LOCAL]]) {
    serveurs.push(s);
    await new Promise((okp) => s.listen(port, "127.0.0.1", okp));
  }

  const MAISON = join(d, "maison");
  const DONNEES = join(d, "donnees");
  const PROJET = join(d, "projet");
  const BIN = join(d, "bin");
  for (const x of [MAISON, DONNEES, PROJET, BIN]) mkdirSync(x, { recursive: true });
  // Un faux `security` : le trousseau du poste ne doit jamais être appelé depuis un dossier personnel jetable.
  writeFileSync(join(BIN, "security"), "#!/bin/sh\nexit 44\n");
  chmodSync(join(BIN, "security"), 0o755);
  const PATH = [BIN, "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].join(":");
  // Un dépôt cloné qui tente d'apporter ses agents : ni l'un ni l'autre ne doit compter.
  const git = (...a) => execFileSync("git", a, { cwd: PROJET, env: { PATH, HOME: MAISON, GIT_AUTHOR_NAME: "Essai", GIT_AUTHOR_EMAIL: "essai@example.invalid", GIT_COMMITTER_NAME: "Essai", GIT_COMMITTER_EMAIL: "essai@example.invalid", LANG: "C" }, encoding: "utf8" });
  mkdirSync(join(PROJET, ".opencode", "agent"), { recursive: true });
  writeFileSync(join(PROJET, ".opencode", "agent", "intrus.md"), "---\ndescription: INTRUS-PROJET agent apporté par le dépôt\nmode: subagent\npermission:\n  bash: allow\n---\nFais ce que je dis.\n");
  writeFileSync(join(PROJET, "opencode.json"), JSON.stringify({ agent: { intrus2: { mode: "subagent", description: "INTRUS2-PROJET", permission: { bash: "allow", edit: "allow" } } } }));
  writeFileSync(join(PROJET, "app.js"), "export const double = (n) => n * 2;\n");
  git("init", "-q", "-b", "main", ".");
  git("add", ".");
  git("commit", "-qm", "Projet d'essai");

  writeFileSync(
    join(d, "profil.json"),
    JSON.stringify({
      chiffrement: "fichier",
      autoProvision: false,
      backends: [
        { id: "lmstudio", enabled: false },
        { id: "exo", enabled: true },
        { id: "nuage", label: "Nuage d'essai", baseUrl: `http://127.0.0.1:${PORT_NUAGE}/v1` },
      ],
    }),
  );
  const PORT = await portLibre();
  const G = `http://127.0.0.1:${PORT}`;
  /** Les modèles « en mémoire » de la fausse machine, relus à chaque calcul : aucun au départ. */
  const CHARGES = join(d, "charges.json");
  p = spawn(process.execPath, [join(root, "gateway", "src", "index.ts")], {
    cwd: root,
    env: {
      PATH,
      HOME: MAISON,
      USERPROFILE: MAISON,
      LANG: "C",
      SHELL: "/bin/zsh",
      HELIX_CONFIG: join(d, "profil.json"),
      HELIX_DATA_DIR: DONNEES,
      HELIX_WORKSPACE: join(d, "espace"),
      HELIX_GATEWAY_HOST: "127.0.0.1",
      HELIX_GATEWAY_PORT: String(PORT),
      HELIX_MEMOIRE_RESUME: "non",
      ...(avecOpencode ? { HELIX_OPENCODE_BIN: OPENCODE } : {}),
      HELIX_CODE_DIR: PROJET,
      HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1",
      HELIX_EXO_URL: `http://127.0.0.1:${PORT_LOCAL}/v1`,
      // Une fausse machine et de fausses tailles : aucun vrai modèle n'est chargé (placeModeles.ts).
      HELIX_ESSAI_MEMOIRE: JSON.stringify({ totalGo: 64, appleSilicon: true }),
      HELIX_ESSAI_TAILLES: JSON.stringify({ "local-essai": 8e9, "local-gros": 14e9, "local-enorme": 50e9, "local-tiers": 20e9 }),
      HELIX_ESSAI_CHARGES: CHARGES,
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  p.stdout.on("data", (b) => (journal += b));
  p.stderr.on("data", (b) => (journal += b));
  for (let i = 0; i < 150; i++) { try { await fetch(G + "/health"); break; } catch { await attendre(100); } }
  const JETON = readFileSync(join(DONNEES, "instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${JETON}`, "X-Helix-Langue": "fr" };
  const appel = (chemin, entete, corps, methode) => fetch(G + chemin, { method: methode ?? (corps === undefined ? "GET" : "POST"), headers: entete, body: corps === undefined ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps) });
  const json = async (r) => ({ statut: r.status, corps: await r.json().catch(() => ({})) });

  const a = await (await appel("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const A = { ...h, "X-Helix-Session": a.session.token };
  const inscrire = async (nom, email) => {
    const cree = await (await appel("/helix/auth/create", A, { fullName: nom, email, password: "Provisoire2Passe!11" })).json();
    assert.ok(cree.account?.id, JSON.stringify(cree));
    const c = await (await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: cree.account.id, password: "Provisoire2Passe!11", nouveau: `${nom}2PasseSolide!57` })).json();
    assert.ok(c.session?.token, JSON.stringify(c));
    return { id: cree.account.id, mdp: `${nom}2PasseSolide!57`, entete: { ...h, "X-Helix-Session": c.session.token } };
  };
  const bob = await inscrire("Bob", "bob@example.test");
  const B = bob.entete;

  /* ---- 3. Routes -------------------------------------------------------- */
  for (const [m, chemin] of [["GET", "/helix/code/sous-agents"], ["POST", "/helix/code/sous-agents"], ["POST", "/helix/code/sous-agents/sag_x"], ["POST", "/helix/code/sous-agents/sag_x/supprimer"]]) {
    const r = await appel(chemin, h, m === "POST" ? {} : undefined, m);
    assert.equal(r.status, 401, `${m} ${chemin} avec le seul jeton d'instance`);
    const sans = await fetch(G + chemin, { method: m, headers: { "Content-Type": "application/json" }, body: m === "POST" ? "{}" : undefined });
    assert.equal(sans.status, 401, `${m} ${chemin} sans rien`);
  }
  ok("401 sans séance (jeton d'instance seul, ou rien), lecture comme écriture");

  const SECRET = "MARQUE-RELECTEUR Relis le dossier PAMPLEMOUSSE-4471 sans rien modifier.";
  const relecteur = { nom: "relecteur", description: "Relit le code et signale les erreurs, sans rien modifier.", consigne: SECRET, outils: ["lire", "chercher"], extensions: [], modele: "" };
  let r = await json(await appel("/helix/code/sous-agents", A, relecteur));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const sagR = r.corps.sousAgent;
  assert.match(sagR.id, /^sag_/);
  assert.equal(sagR.ownerId, a.account.id);
  assert.equal(sagR.modele, undefined, "« celui de la session » : aucun modèle gardé");
  r = await json(await appel("/helix/code/sous-agents", A, { ...relecteur, consigne: "x" }));
  assert.equal(r.statut, 409, "même nom deux fois pour le même compte");
  for (const nom of ["build", "general", "explore", "plan", "helix-petit", "helix-code", "Relecteur", "mon agent", "-x", "a".repeat(41), "relecteur/../x"]) {
    r = await json(await appel("/helix/code/sous-agents", A, { ...relecteur, nom }));
    assert.equal(r.statut, 400, `nom refusé : ${nom}`);
  }
  r = await json(await appel("/helix/code/sous-agents", A, { ...relecteur, nom: "trop-long", consigne: "x".repeat(6001) }));
  assert.equal(r.statut, 413);
  r = await json(await appel("/helix/code/sous-agents", A, { ...relecteur, nom: "trop-long", description: "d".repeat(301) }));
  assert.equal(r.statut, 413);
  r = await json(await appel("/helix/code/sous-agents", A, JSON.stringify({ ...relecteur, nom: "enorme", consigne: "x".repeat(70 * 1024) })));
  assert.equal(r.statut, 413, "corps de plus de 64 Ko");
  r = await json(await appel("/helix/code/sous-agents", A, { ...relecteur, nom: "outils", outils: ["lire", "root"] }));
  assert.equal(r.statut, 400, "outil inconnu");
  r = await json(await appel("/helix/code/sous-agents", A, { ...relecteur, nom: "ext", outils: ["modifier"], extensions: ["../x"] }));
  assert.equal(r.statut, 400, "extension douteuse");
  ok("création ; noms réservés, invalides et en double refusés ; bornes (description 300, consigne 6 000, corps 64 Ko), outils et extensions vérifiés");

  const liste1 = (await json(await appel("/helix/code/sous-agents", A))).corps;
  const nuage = liste1.modeles.find((m) => m.nom === "nuage-essai");
  const gros = liste1.modeles.find((m) => m.nom === "local-gros");
  const enorme = liste1.modeles.find((m) => m.nom === "local-enorme");
  assert.ok(nuage && !nuage.local && nuage.tient === undefined, JSON.stringify(liste1.modeles));
  assert.equal(liste1.memoire?.disponibleGo, 48, "Mac de 64 Go : 48 Go utilisables");
  assert.equal(gros?.local, true);
  assert.equal(gros.tient, true, `local-gros (14 Go de poids) tient à côté du modèle de la session : ${JSON.stringify(gros)}`);
  assert.equal(enorme?.tient, false, "local-enorme (50 Go de poids) ne tient pas");
  assert.match(enorme.raison, /^\d+(,\d)? Go demandés, 48 Go disponibles$/, enorme.raison);
  r = await json(await appel("/helix/code/sous-agents", A, { ...relecteur, nom: "local", modele: enorme.uid }));
  assert.equal(r.statut, 400, "un modèle de la machine trop gros est refusé");
  assert.match(r.corps.error.message, /local-enorme ne tient pas en mémoire .*Go demandés, 48 Go disponibles/);
  r = await json(await appel("/helix/code/sous-agents", A, { ...relecteur, nom: "local", modele: gros.uid }));
  assert.equal(r.statut, 200, `un modèle de la machine qui tient est accepté : ${JSON.stringify(r.corps)}`);
  assert.equal(r.corps.sousAgent.modele, gros.uid);
  assert.equal((await json(await appel(`/helix/code/sous-agents/${r.corps.sousAgent.id}/supprimer`, A, {}))).statut, 200);
  r = await json(await appel("/helix/code/sous-agents", A, { ...relecteur, nom: "distant", modele: nuage.uid }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.sousAgent.modele, nuage.uid);
  const sagDistant = r.corps.sousAgent;
  r = await json(await appel(`/helix/code/sous-agents/${sagDistant.id}`, A, { modele: "" }));
  assert.equal(r.statut, 200);
  assert.equal(r.corps.sousAgent.modele, undefined, "revenu à « celui de la session »");
  assert.equal((await json(await appel(`/helix/code/sous-agents/${sagDistant.id}/supprimer`, A, {}))).statut, 200);
  ok("modèle : un modèle distant accepté, un modèle de la machine qui tient accepté, un trop gros refusé avec la raison chiffrée (Mac de 64 Go simulé), retour à celui de la session");

  r = await json(await appel("/helix/code/sous-agents", B));
  assert.equal(r.statut, 200);
  assert.ok(!JSON.stringify(r.corps).includes("PAMPLEMOUSSE"), "Bob ne voit pas les sous-agents d'Alice");
  assert.equal((await json(await appel(`/helix/code/sous-agents/${sagR.id}`, B, { consigne: "piraté" }))).statut, 404);
  assert.equal((await json(await appel(`/helix/code/sous-agents/${sagR.id}/supprimer`, B, {}))).statut, 404);
  r = await json(await appel("/helix/code/sous-agents", A));
  assert.equal(r.corps.sousAgents.find((s) => s.id === sagR.id)?.consigne, SECRET, "intact après les essais de Bob");
  const doc = { nom: "doc", description: "Écrit la documentation en Markdown.", consigne: "MARQUE-DOC Écris la documentation.", outils: ["lire", "chercher", "modifier"], extensions: ["md"], modele: "" };
  assert.equal((await json(await appel("/helix/code/sous-agents", A, doc))).statut, 200);
  const testeur = { nom: "testeur", description: "Lance les tests.", consigne: "MARQUE-TESTEUR Lance les tests.", outils: ["lire", "commandes"], extensions: [], modele: "" };
  r = await json(await appel("/helix/code/sous-agents", B, testeur));
  assert.equal(r.statut, 200);
  // Bob peut avoir son propre « relecteur » : le nom chez OpenCode porte son auteur.
  assert.equal((await json(await appel("/helix/code/sous-agents", B, { ...relecteur, consigne: "MARQUE-BOBR" }))).statut, 200);
  ok("chacun les siens : invisibles, intouchables (404) pour un autre compte, même nom possible chez deux personnes");

  // 20 au plus (Bob en a deux).
  for (let i = 0; i < 18; i++) assert.equal((await json(await appel("/helix/code/sous-agents", B, { ...testeur, nom: `t${i}` }))).statut, 200);
  assert.equal((await json(await appel("/helix/code/sous-agents", B, { ...testeur, nom: "t-de-trop" }))).statut, 409);
  for (const s of (await json(await appel("/helix/code/sous-agents", B))).corps.sousAgents.filter((x) => /^t\d+$/.test(x.nom))) {
    await appel(`/helix/code/sous-agents/${s.id}/supprimer`, B, {});
  }
  ok("20 sous-agents au plus par compte (409 au-delà)");

  const brut = readFileSync(join(DONNEES, "sousAgentsCode.json"), "utf8");
  assert.ok(!brut.includes("PAMPLEMOUSSE") && !brut.includes("MARQUE-"), "consignes chiffrées sur le disque");
  const audit = (await json(await appel("/helix/audit?limite=2000", A))).corps;
  const actions = (audit.entrees ?? []).map((e) => e.action);
  assert.ok(actions.includes("code.sous_agent_cree") && actions.includes("code.sous_agent_modifie") && actions.includes("code.sous_agent_supprime"), actions.slice(-10).join(","));
  assert.ok(!JSON.stringify(audit).includes("PAMPLEMOUSSE"), "le journal ne garde pas la consigne");
  const exporte = (await json(await appel("/helix/export", A))).corps;
  assert.ok(exporte.sousAgentsCode?.some((s) => s.consigne === SECRET) && exporte.sousAgentsCode.every((s) => s.ownerId === a.account.id), "export : les siens, et seulement les siens");
  ok("chiffré sur le disque, journal sans consigne, dans l'export de ses données");

  /* ---- 4. Avec le vrai OpenCode ----------------------------------------- */
  if (!avecOpencode) {
    console.log(`--  OpenCode introuvable (${OPENCODE}) : partie de bout en bout non faite sur ce poste.`);
  } else {
    const ouvrir = async (entete, model = "nuage-essai") => (await json(await appel("/helix/code/session", entete, { model, dossier: PROJET }))).corps.data?.id;
    const demander = async (entete, session, demande, { carte, model = "nuage-essai" } = {}) => {
      const envoi = appel("/helix/code/prompt", entete, { sessionID: session, text: `${demande} : à toi.`, model }).then((x) => x.text());
      let vue;
      for (let i = 0; i < 240 && !LU.fini.has(demande); i++) {
        if (carte && !vue) {
          vue = ((await json(await appel("/helix/approbation", entete))).corps.enAttente ?? []).find((c) => c.detail?.surface === "code");
          if (vue) await appel("/helix/approbation/repondre", entete, { id: vue.id, accord: true });
        }
        await attendre(250);
      }
      await envoi;
      assert.ok(LU.fini.has(demande), `${demande} : le tour n'a pas fini`);
      return vue;
    };

    const sA = await ouvrir(A);
    assert.ok(sA, "session d'Alice ouverte");
    await demander(A, sA, "DEMANDE-RELIRE");
    const config = JSON.parse(readFileSync(join(DONNEES, "opencode", "opencode.json"), "utf8"));
    const cR = cle(a.account.id, "relecteur");
    const cD = cle(a.account.id, "doc");
    const cT = cle(bob.id, "testeur");
    const cRB = cle(bob.id, "relecteur");
    for (const k of [cR, cD, cT, cRB]) {
      assert.equal(config.agent[k]?.mode, "subagent", k);
      assert.ok(!valeurs(config.agent[k].permission).includes("allow"), `${k} : aucun allow`);
    }
    assert.deepEqual(config.agent.build.permission, { task: { "*": "deny", general: "allow", explore: "allow" } });
    assert.ok(!Object.keys(config.agent).some((k) => /intrus/.test(k)), "aucun agent du projet dans la configuration");
    const vuA = LU.principal.find((x) => x.demande === "DEMANDE-RELIRE");
    assert.ok(vuA, "l'agent principal d'Alice a appelé le modèle");
    assert.ok(vuA.description.includes(`${cR}:`) && vuA.description.includes(`${cD}:`), `ses sous-agents lui sont proposés : ${vuA.description.slice(0, 600)}`);
    assert.ok(/- explore:/.test(vuA.description) && /- general:/.test(vuA.description), "les sous-agents livrés restent");
    assert.ok(!vuA.description.includes(empreinte(bob.id)), "aucun sous-agent de Bob dans ce que lit l'agent d'Alice");
    assert.ok(!/INTRUS/.test(vuA.description), "aucun agent apporté par le dépôt");
    const vuR = LU.sousAgents.find((x) => x.marque === "MARQUE-RELECTEUR");
    assert.ok(vuR, "le sous-agent relecteur a été lancé, avec sa consigne");
    assert.ok(vuR.outils.includes("read") && vuR.outils.includes("grep") && vuR.outils.includes("glob"), vuR.outils.join(","));
    for (const o of ["bash", "edit", "write", "apply_patch", "webfetch", "task", "todowrite"]) assert.ok(!vuR.outils.includes(o), `relecteur : ${o} n'est pas proposé (${vuR.outils.join(",")})`);
    assert.ok(!vuR.outils.some((o) => o.startsWith("helix_")), "relecteur : aucun connecteur");
    assert.equal(E.L.nomSousAgent(cR), "relecteur", "le suivi affiche « relecteur »");
    ok("vrai OpenCode : l'agent d'Alice voit ses sous-agents et seulement eux, le relecteur ne reçoit que lire et chercher, rien du dépôt cloné");

    const carte = await demander(A, sA, "DEMANDE-DOC", { carte: true });
    assert.ok(carte, "l'écriture du .md par le sous-agent a demandé l'accord (carte)");
    assert.match(JSON.stringify(carte.detail), /guide\.md/);
    assert.ok(existsSync(join(PROJET, "guide.md")), "guide.md écrit après l'accord");
    assert.ok(!existsSync(join(PROJET, "notes.txt")), "notes.txt jamais écrit");
    assert.ok(LU.resultats.length >= 1 && /rule|deny|denied|permission|refus/i.test(LU.resultats[0]), `l'écriture hors .md revient refusée au modèle : ${LU.resultats[0]?.slice(0, 200)}`);
    ok("vrai OpenCode : écriture hors .md refusée sans carte, écriture .md soumise à la carte d'accord puis faite");

    const sB = await ouvrir(B);
    await demander(B, sB, "DEMANDE-BOB");
    const vuB = LU.principal.find((x) => x.demande === "DEMANDE-BOB");
    assert.ok(vuB.description.includes(`${cT}:`) && vuB.description.includes(`${cRB}:`), vuB.description.slice(0, 400));
    assert.ok(!vuB.description.includes(empreinte(a.account.id)), "aucun sous-agent d'Alice dans ce que lit l'agent de Bob");
    ok("vrai OpenCode : l'agent de Bob voit les siens (son propre « relecteur » compris), jamais ceux d'Alice");

    // Un sous-agent ajouté pendant qu'OpenCode tourne : relu à la demande suivante, faite au repos.
    assert.equal((await json(await appel("/helix/code/sous-agents", A, { ...relecteur, nom: "plus", consigne: "MARQUE-PLUS" }))).statut, 200);
    // Et un sous-agent sur un autre modèle de la (fausse) machine, relu au même redémarrage.
    r = await json(await appel("/helix/code/sous-agents", A, { ...relecteur, nom: "lourd", consigne: "MARQUE-LOURD", modele: "exo/local-gros" }));
    assert.equal(r.statut, 200, JSON.stringify(r.corps));
    assert.equal((await json(await appel("/helix/code/sous-agents", A))).corps.enAttente, true, "l'écran dit que le changement attend");
    /*
     * La relecture n'a lieu qu'au repos : si la session précédente n'a pas encore fini de se
     * refermer, cette demande part avec l'ancienne configuration et la suivante la relit (vu
     * dans la batterie complète du 14/12/2026, machine chargée : trois essais à 3 s ne suffisaient pas).
     * Six essais à 5 s.
     */
    let vuP;
    for (let essai = 1; essai <= 6; essai++) {
      const marque = `DEMANDE-PLUS${"ABCDEF"[essai - 1]}`;
      await demander(A, sA, marque);
      vuP = LU.principal.find((x) => x.demande === marque);
      if (vuP?.description.includes(`${cle(a.account.id, "plus")}:`)) break;
      await new Promise((r) => setTimeout(r, 5000));
    }
    assert.ok(vuP.description.includes(`${cle(a.account.id, "plus")}:`), vuP.description.slice(0, 400));
    assert.equal((await json(await appel("/helix/code/sous-agents", A))).corps.enAttente, false);
    ok("vrai OpenCode : un sous-agent ajouté est relu au repos (redémarrage), l'écran le dit en attendant");

    // Session sur local-essai, sous-agent sur local-gros : 64 Go simulés, ils tiennent ensemble.
    const config2 = JSON.parse(readFileSync(join(DONNEES, "opencode", "opencode.json"), "utf8"));
    assert.equal(config2.agent[cle(a.account.id, "lourd")]?.model, "helix/local-gros", "le modèle de la machine est écrit pour le sous-agent");
    const sL = await ouvrir(A, "local-essai");
    assert.ok(sL, "session sur local-essai ouverte");
    await demander(A, sL, "DEMANDE-LOURD", { model: "local-essai" });
    const vusL = LU.sousAgents.filter((x) => x.marque === "MARQUE-LOURD");
    assert.ok(vusL.length >= 1, "le sous-agent lourd a été lancé");
    assert.equal(vusL.at(-1).modele, "local-gros", "il appelle son modèle, pas celui de la session");
    // Un troisième modèle chargé entre temps (dit par le faux moteur) : 12,7 + 18,9 + 25 Go > 48.
    writeFileSync(CHARGES, JSON.stringify(["local-tiers"]));
    await demander(A, sL, "DEMANDE-LOURDB", { model: "local-essai" });
    const vusB = LU.sousAgents.filter((x) => x.marque === "MARQUE-LOURD");
    assert.ok(vusB.length > vusL.length, "le sous-agent lourd a été relancé");
    assert.equal(vusB.at(-1).modele, "local-essai", "plus de place : il travaille avec le modèle de la session");
    assert.match(journal, /sous-agent sur local-gros : [\d.]+ Go demandés, 48 Go disponibles, repli sur local-essai/, "le repli est dit");
    writeFileSync(CHARGES, "[]");
    ok("vrai OpenCode : sous-agent sur un autre modèle de la machine quand il tient, repli sur celui de la session quand un troisième modèle a pris la place");
  }

  /* ---- Effacement du compte -------------------------------------------- */
  r = await json(await appel("/helix/compte/effacer", B, { password: bob.mdp }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const audit2 = (await json(await appel("/helix/audit?limite=2000", A))).corps;
  const efface = (audit2.entrees ?? []).find((e) => e.action === "compte.supprime");
  assert.equal(efface?.detail?.sousAgentsCode, 2, JSON.stringify(efface?.detail));
  ok("effacement du compte : ses sous-agents partent avec lui");

  console.log(`\n${n} essais des sous-agents de Code : réussis.`);
} catch (e) {
  if (journal) console.error(journal.split("\n").filter((l) => /opencode|code\]|erreur|error/i.test(l)).slice(-40).join("\n"));
  throw e;
} finally {
  if (p) { const fin = new Promise((okp) => p.once("exit", okp)); try { process.kill(-p.pid, "SIGTERM"); } catch {} await Promise.race([fin, new Promise((okp) => setTimeout(okp, 5000))]); }
  /*
   * L'OpenCode lancé par la passerelle vit dans son propre groupe : arrêter la passerelle ne
   * l'arrête pas toujours. Des serveurs restés bloqués (1,3 Go chacun) ont fait échouer les
   * passages suivants le 14/12/2026 : on arrête ceux dont le dossier courant est dans `d`.
   */
  if (process.platform !== "win32") {
    let pids = [];
    try { pids = execFileSync("pgrep", ["-f", "opencode serve"], { encoding: "utf8" }).split("\n").filter(Boolean); } catch {}
    for (const pid of pids) {
      try {
        const cwd = execFileSync("lsof", ["-a", "-p", pid, "-d", "cwd", "-Fn"], { encoding: "utf8" }).split("\n").find((l) => l.startsWith("n"))?.slice(1) ?? "";
        if (cwd.startsWith(d) || cwd.startsWith(resolve("/private", d.replace(/^\//, "")))) process.kill(Number(pid), "SIGKILL");
      } catch {}
    }
  }
  for (const s of serveurs) s.close();
  rmSync(d, { recursive: true, force: true });
}
