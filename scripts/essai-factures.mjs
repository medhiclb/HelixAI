/**
 * Devis et factures (28/12/2026), sans vrai modèle ni application :
 *  - le calcul : arrondis, TVA mêlées, remises réparties, devises sans
 *    décimale, lecture des montants, comparé à un calcul refait autrement ;
 *  - la page à imprimer (aucun balisage venu d'un nom de client) et le CSV ;
 *  - face à une instance jetable : 401 partout ; chacun chez soi ; un document
 *    émis ne se modifie ni ne se supprime par aucune route ; numéros sans trou
 *    ni doublon sous des validations simultanées et après des coupures nettes ;
 *    acomptes, avoirs, paiement ; données illisibles jamais recouvertes ;
 *    export ; effacement du compte ;
 *  - le Chat : le modèle ne prépare qu'un brouillon, après accord ;
 *  - l'écran, dessiné sans navigateur : ce qu'il propose pour chaque état ;
 *  - la numérotation au passage de l'année et sous une horloge en retard.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer as serveurNet } from "node:net";
import { createServer as serveurHttp } from "node:http";
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { mock } from "node:test";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-factures-"));
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((okp) => { const s = serveurNet(); s.listen(0, "127.0.0.1", () => { const x = s.address().port; s.close(() => okp(x)); }); });
const PROFIL = JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] });
const serveurs = [];
let p;
let journal = "";

try {
  /* ---- Règles, seules ---------------------------------------------------------------- */
  mkdirSync(join(d, "home"));
  mkdirSync(join(d, "seul"));
  writeFileSync(join(d, "seul.json"), PROFIL);
  Object.assign(process.env, { HOME: join(d, "home"), USERPROFILE: join(d, "home"), HELIX_CONFIG: join(d, "seul.json"), HELIX_DATA_DIR: join(d, "seul") });
  writeFileSync(join(d, "entree.ts"), ["facturesRegles", "factures", "langue"].map((m) => `export * as ${m} from ${JSON.stringify(join(root, "gateway/src", m + ".ts"))};`).join("\n"));
  await build({ entryPoints: [join(d, "entree.ts")], outfile: join(d, "modules.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  const { facturesRegles: R, factures: F, langue: L } = (await import(pathToFileURL(join(d, "modules.cjs")).href)).default;

  for (const [brut, dec, v] of [
    ["1 234,50", 2, 123450], ["1\u202f234,5", 2, 123450], ["1,234.50", 2, 123450], ["1.234,50", 2, 123450], ["0,1", 2, 10], ["1.10", 2, 110], ["-3", 2, -300],
    [0.1, 2, 10], [1e21, 2, null], ["1,234", 2, null], ["1.005", 2, null], ["12abc", 2, null], ["", 2, null], ["1e3", 2, null], ["1.500", 0, null], ["1500", 0, 1500],
    ["1,5", 3, 1500], ["1,234", 3, 1234], ["1.234", 3, null], ["0.125", 3, 125], ["=1+1", 2, null], ["1.2.3", 2, null], [NaN, 2, null], [null, 2, null],
  ]) assert.equal(L.dansLaLangue("fr", () => R.lireNombre(brut, dec)), v, `${brut} à ${dec} décimales`);
  assert.equal(L.dansLaLangue("en", () => R.lireNombre("1,234", 3)), null, "la même saisie se lit autrement en anglais : refusée");
  assert.equal(R.decimales("JPY"), 0);
  assert.equal(R.decimales("KWD"), 3);
  assert.equal(R.decimales("ZZZ"), null);
  ok("montants lus sans deviner : ambigus, trop précis ou illisibles refusés");

  const l = (prix, taux, quantite = 1000, remise = 0) => ({ designation: "x", unite: "", prix, taux, quantite, remise });
  // Demi-centime vers l'extérieur, ligne par ligne.
  assert.deepEqual(R.calculer([l(1, 2000, 500)], null).lignes, [1]);
  assert.equal(R.calculer([l(333, 2000, 3000), l(333, 550, 1000)], null).ttc, 999 + 200 + 333 + 18);
  // La TVA se compte sur la somme d'un taux, pas ligne à ligne : 3 × 0,03 € à 20 % font 0,02 €, pas 0,03 €.
  assert.equal(R.calculer([l(3, 2000), l(3, 2000), l(3, 2000)], null).tva, 2);
  // 100 € de remise sur trois taux : pas un centime perdu.
  const r3 = R.calculer([l(10000, 2000), l(10000, 1000), l(10000, 550)], { type: "montant", valeur: 10000 });
  assert.equal(r3.ht, 20000);
  assert.deepEqual(r3.parTaux.map((x) => x.base), [6666, 6667, 6667]);
  assert.equal(R.calculer([l(5000, 2000)], { type: "montant", valeur: 9999 }).ttc, 0, "une remise ne rend jamais un total négatif");
  const fr0 = R.calculer([l(10000, 2000), l(5000, 550)], null, { franchise: true });
  assert.deepEqual([fr0.ht, fr0.tva, fr0.ttc], [15000, 0, 15000]);
  // Au-delà de 2^53 en cours de calcul : exact quand même.
  assert.equal(R.calculer([l(99_999_999_999, 2000, 9_007_199)], null).lignes[0], Number((99_999_999_999n * 9_007_199n * 2n + 1000n) / 2000n));

  // Le même calcul refait en fractions exactes, sur 3000 documents tirés au sort (graine fixe).
  let graine = 20261228;
  const alea = (max) => { graine = (graine * 1103515245 + 12345) % 2147483648; return Math.floor((graine / 2147483648) * max); };
  const arrondi = (a, b) => { const q = a / b; return Number(a % b >= b - (a % b) ? q + 1n : q); };
  for (let k = 0; k < 3000; k++) {
    const lignes = Array.from({ length: 1 + alea(6) }, () => l(alea(500000), [0, 210, 550, 1000, 2000][alea(5)], alea(20000), alea(3) ? 0 : alea(10001)));
    const remise = [null, { type: "pourcent", valeur: alea(10001) }, { type: "montant", valeur: alea(100000) }][alea(3)];
    const x = R.calculer(lignes, remise);
    lignes.forEach((y, i) => { const brut = arrondi(BigInt(y.prix) * BigInt(y.quantite), 1000n); assert.equal(x.lignes[i], brut - arrondi(BigInt(brut) * BigInt(y.remise), 10000n)); });
    assert.equal(x.brut, x.lignes.reduce((a, b) => a + b, 0));
    assert.equal(x.ht, x.brut - x.remise);
    assert.equal(x.parTaux.reduce((a, b) => a + b.base, 0), x.ht);
    for (const t of x.parTaux) { assert.ok(t.base >= 0); assert.equal(t.tva, arrondi(BigInt(t.base) * BigInt(t.taux), 10000n)); }
    assert.equal(x.ttc, x.ht + x.tva);
    assert.ok([x.ht, x.tva, x.ttc].every(Number.isSafeInteger));
  }
  ok("arrondis, TVA mêlées et remises : 3000 documents recalculés en fractions exactes");

  /* ---- Page et CSV, seuls -------------------------------------------------------------- */
  for (const [v, attendu] of [["=2+3", "'=2+3"], [" @SUM(A1)", "' @SUM(A1)"], ["+33 6", "'+33 6"], ["-12,50", "-12,50"], ["-12-3", "'-12-3"], ["＝1", "'＝1"], ['a;"b"', '"a;""b"""'], ["=A;B", `"'=A;B"`]]) assert.equal(R.cellule(v, ";"), attendu);
  assert.equal(R.nombreCsv(-5, 2, ","), "-0,05");
  assert.equal(R.sirenPlausible("732 829 320"), true);
  assert.equal(R.sirenPlausible("732829321"), false);
  ok("CSV sans formule, SIREN contrôlé");

  /* ---- Horloge et année : le module, date simulée ------------------------------------------ */
  const moi = { userId: "u_seul" };
  const bien = (r) => { assert.ok(r.ok, JSON.stringify(r)); return r.valeur; };
  const auJour = async (jour, f) => { mock.timers.enable({ apis: ["Date"], now: new Date(`${jour}T12:00:00`) }); try { return await f(); } finally { mock.timers.reset(); } };
  const eSeul = bien(await F.enregistrerEmetteur(null, { nom: "Seule", premierNumero: 42 }, moi));
  const kSeul = bien(await F.enregistrerClient(null, { nom: "Client" }, moi));
  const emettre = async (jour) => auJour(jour, async () => {
    const b = bien(await F.creer({ type: "facture", emetteurId: eSeul.id, clientId: kSeul.id, lignes: [{ designation: "x", prix: "10" }] }, moi));
    return F.valider(b.id, { confirme: true, empreinte: b.empreinte }, moi);
  });
  assert.equal(bien(await emettre("2026-12-30")).numero, "F-2026-0042");
  assert.equal(bien(await emettre("2026-12-31")).numero, "F-2026-0043");
  assert.equal(bien(await emettre("2027-01-01")).numero, "F-2027-0001");
  const recul = await emettre("2026-12-31");
  assert.equal(recul.statut, 409, "une horloge en retard ne date pas avant la facture précédente");
  assert.equal(bien(await emettre("2027-01-01")).numero, "F-2027-0002");
  assert.equal((await F.enregistrerEmetteur(eSeul.id, { nom: "Seule", prefixe: "Z", premierNumero: 42 }, moi)).statut, 409, "la suite est figée après la première émission");
  assert.equal((await F.enregistrerEmetteur(null, { nom: "seule", prefixe: "f" }, moi)).statut, 409, "même entreprise, même préfixe");
  ok("premier numéro choisi, nouvelle suite à l'année, horloge en retard refusée");

  /* ---- Faux modèle et faux rendu ------------------------------------------------------------- */
  const vus = [];
  let reponse = () => ({ texte: "Bonjour." });
  const portMoteur = await portLibre();
  const moteur = serveurHttp(async (req, res) => {
    const m = [];
    for await (const x of req) m.push(x);
    if (req.url?.endsWith("/models")) { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ object: "list", data: [{ id: "essai-chat", object: "model" }] })); }
    if (!req.url?.endsWith("/chat/completions")) { res.writeHead(404); return res.end("{}"); }
    const corps = JSON.parse(Buffer.concat(m).toString("utf8"));
    vus.push(corps);
    const r = reponse(corps);
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const e = (delta, fin = null) => res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: corps.model, choices: [{ index: 0, delta, finish_reason: fin }] })}\n\n`);
    if (r.appel) e({ role: "assistant", tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: r.appel[0], arguments: JSON.stringify(r.appel[1]) } }] });
    else e({ role: "assistant", content: r.texte });
    e({}, r.appel ? "tool_calls" : "stop");
    res.end("data: [DONE]\n\n");
  });
  await new Promise((r) => moteur.listen(portMoteur, "127.0.0.1", r));
  serveurs.push(moteur);
  const pages = [];
  const portRendu = await portLibre();
  const rendu = serveurHttp(async (req, res) => {
    const m = [];
    for await (const x of req) m.push(x);
    assert.equal(req.headers["x-helix-cle"], "cle-essai");
    pages.push(Buffer.concat(m).toString("utf8"));
    res.writeHead(200, { "Content-Type": "application/pdf" });
    res.end("%PDF-1.7 essai");
  });
  await new Promise((r) => rendu.listen(portRendu, "127.0.0.1", r));
  serveurs.push(rendu);

  /* ---- Instance jetable ------------------------------------------------------------------------ */
  const port = await portLibre();
  const donnees = join(d, "data");
  writeFileSync(join(d, "profil.json"), PROFIL);
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  const adresse = `http://127.0.0.1:${port}`;
  const allumer = async (rendre = true) => {
    p = spawn(process.execPath, [join(d, "gateway.cjs")], {
      cwd: root,
      env: { ...process.env, HELIX_CONFIG: join(d, "profil.json"), HELIX_DATA_DIR: donnees, HELIX_WORKSPACE: join(d, "espace"), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_GATEWAY_PORT: String(port), HELIX_MEMOIRE_RESUME: "non", HELIX_MOTEUR_URL: `http://127.0.0.1:${portMoteur}/v1`, HELIX_MOTEUR_NOM: "Moteur d'essai", HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1", HELIX_EXO_URL: "http://127.0.0.1:9/v1", HELIX_RENDU_URL: rendre ? `http://127.0.0.1:${portRendu}` : "", HELIX_RENDU_CLE: rendre ? "cle-essai" : "" },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    p.stdout.on("data", (b) => (journal += b));
    p.stderr.on("data", (b) => (journal += b));
    for (let i = 0; i < 150; i++) { try { await fetch(adresse + "/health"); break; } catch { await attendre(50); } }
  };
  const couper = async () => { const fin = new Promise((r) => p.once("exit", r)); process.kill(-p.pid, "SIGKILL"); await fin; };
  await allumer();
  const token = readFileSync(join(donnees, "instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const appel = (chemin, entete, corps, methode) => fetch(adresse + chemin, { method: methode ?? (corps === undefined ? "GET" : "POST"), headers: entete, body: corps === undefined ? undefined : JSON.stringify(corps) });
  const json = async (r) => ({ statut: r.status, corps: await r.json().catch(() => ({})) });
  const fac = (qui, chemin, corps) => appel(`/helix/factures${chemin ? "/" + chemin : ""}`, qui, corps).then(json);
  const doc = async (qui, chemin, corps = {}) => { const r = await fac(qui, chemin, corps); assert.equal(r.statut, 200, `${chemin} ${JSON.stringify(r.corps)}`); return r.corps.document; };
  const MDP_A = "Mot-de-passe-essai-2026!";
  const MDP_B = "Bruno2PasseSolide!57";
  const a = await (await appel("/helix/auth/create", h, { fullName: "Alice", email: "alice@example.test", password: MDP_A })).json();
  const Al = { ...h, "X-Helix-Session": a.session.token };
  const creeB = await (await appel("/helix/auth/create", Al, { fullName: "Bruno", email: "bruno@example.test", password: "Provisoire2Passe!11" })).json();
  const cB = await (await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: creeB.account.id, password: "Provisoire2Passe!11", nouveau: MDP_B })).json();
  const Br = { ...h, "X-Helix-Session": cB.session.token };

  const ROUTES = ["", "csv", "archive", "documents/fa_x/pdf"];
  const ECRITURES = ["entreprises", "entreprises/x", "entreprises/x/supprimer", "clients", "clients/x", "clients/x/supprimer", "documents", ...["", "/calculer", "/valider", "/supprimer", "/dupliquer", "/reponse", "/facturer", "/avoir", "/paiement"].map((x) => `documents/fa_x${x}`)];
  for (const r of ROUTES) assert.equal((await fac(h, r)).statut, 401, `GET ${r}`);
  for (const r of ECRITURES) assert.equal((await fac(h, r, {})).statut, 401, `POST ${r}`);
  ok("401 sans séance, partout");

  /* ---- Un devis, de bout en bout ------------------------------------------------------------------ */
  assert.equal((await fac(Br, "documents", { type: "devis" })).statut, 409, "pas de document sans entreprise");
  const PIEGE = `<img src=x onerror=alert(1)><script>alert("x")</script>'"&`;
  const ent = (await fac(Br, "entreprises", { nom: "Atelier Bruno", adresse: "1 rue des Essais\n69000 Lyon", pays: "FR", identifiant: "732 829 320 00074", formeJuridique: "SARL", capital: "1 000 €", tvaIntra: "FR44732829320", penalites: "Trois fois le taux légal", escompte: "Néant" })).corps.entreprise;
  const cli = (await fac(Br, "clients", { nom: PIEGE, adresse: "</div><style>*{display:none}</style>", professionnel: true })).corps.client;
  assert.equal(cli.ownerId, undefined);
  let dv = await doc(Br, "documents", { type: "devis", emetteurId: ent.id, clientId: cli.id, objet: "<b>Objet</b>", lignes: [{ designation: "Pose <iframe>", quantite: "3", prix: "333,33", taux: "20" }, { designation: "Fourniture", quantite: "1,5", prix: "19,99", taux: "10", remise: "5" }, { designation: "Livre", prix: "10", taux: "5,5" }], remise: { type: "pourcent", valeur: "2,5" }, totaux: { ttc: 1 } });
  // 999,99 + (29,99 - 1,50) + 10 = 1038,48 ; remise 25,96.
  assert.deepEqual([dv.totaux.brut, dv.totaux.remise, dv.totaux.ht], [103848, 2596, 101252], "les totaux envoyés par l'écran sont ignorés");
  assert.equal(dv.totaux.ttc, dv.totaux.ht + dv.totaux.parTaux.reduce((s, x) => s + x.tva, 0));
  const essaiCalcul = await doc(Br, `documents/${dv.id}/calculer`, { ...dv.contenu, lignes: [{ designation: "x", prix: "1" }], remise: null });
  assert.equal(essaiCalcul.totaux.ttc, 120);
  assert.equal((await fac(Br, "")).corps.documents[0].totaux.brut, 103848, "« calculer » n'écrit rien");

  assert.equal((await appel(`/helix/factures/documents/${dv.id}/pdf`, Br)).headers.get("content-type"), "application/pdf");
  const page = pages.at(-1);
  assert.ok(!/<img|<script|<iframe|<b>|onerror=alert\(1\)>/i.test(page), "aucune balise venue d'un champ");
  assert.equal((page.match(/<style>/g) ?? []).length, 1);
  assert.ok(page.includes("&lt;img src=x onerror=alert(1)&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&#39;&quot;&amp;"), "le nom s'affiche tel qu'écrit");
  assert.match(page, /default-src 'none'/);
  assert.match(page, /Brouillon, sans valeur/);
  ok("injection HTML dans un nom, une adresse, un objet, une ligne : du texte sur le PDF");

  assert.equal((await fac(Br, `documents/${dv.id}/valider`, { empreinte: dv.empreinte })).statut, 400, "sans « confirme »");
  assert.equal((await fac(Br, `documents/${dv.id}/valider`, { confirme: true })).statut, 409, "sans l'empreinte de ce qui a été lu");
  assert.equal((await fac(Br, `clients/${cli.id}`, { ...cli, adresse: "2 rue du Client" })).statut, 200);
  assert.equal((await fac(Br, `documents/${dv.id}/valider`, { confirme: true, empreinte: dv.empreinte })).statut, 409, "le client a changé depuis la relecture");
  dv = (await fac(Br, "")).corps.documents[0];
  dv = await doc(Br, `documents/${dv.id}/valider`, { confirme: true, empreinte: dv.empreinte });
  const an = String(new Date().getFullYear());
  assert.equal(dv.numero, `D-${an}-0001`);
  assert.equal((await doc(Br, `documents/${dv.id}/valider`, { confirme: true, empreinte: "autre" })).numero, dv.numero, "rejouée : même numéro");
  assert.equal((await fac(Br, `documents/${dv.id}/facturer`, {})).statut, 409, "pas encore accepté");
  await doc(Br, `documents/${dv.id}/reponse`, { reponse: "accepte" });

  const valider = async (qui, x) => doc(qui, `documents/${x.id}/valider`, { confirme: true, empreinte: x.empreinte });
  const ac = await valider(Br, await doc(Br, `documents/${dv.id}/facturer`, { acompte: "30" }));
  assert.equal(ac.type, "acompte");
  assert.equal(ac.numero, `F-${an}-0001`);
  assert.equal((await fac(Br, `documents/${dv.id}/reponse`, { reponse: "refuse" })).statut, 409, "un devis déjà facturé ne se refuse plus");
  const fin = await valider(Br, await doc(Br, `documents/${dv.id}/facturer`, {}));
  assert.equal(fin.numero, `F-${an}-0002`);
  assert.equal(fin.totaux.ttc, dv.totaux.ttc);
  assert.equal(fin.totaux.net.ttc + ac.totaux.ttc, dv.totaux.ttc, "acompte et solde font le devis, au centime");
  assert.equal((await fac(Br, `documents/${dv.id}/facturer`, {})).statut, 409, "un devis ne se facture pas deux fois");
  assert.equal((await fac(Br, `documents/${dv.id}/facturer`, { acompte: "10" })).statut, 409);
  assert.equal((await fac(Br, `documents/${ac.id}/avoir`, {})).statut, 409, "un acompte déduit ne se corrige pas seul");
  await doc(Br, `documents/${fin.id}/paiement`, { paye: true, le: "2026-12-28" });
  ok("devis relu, validé, accepté ; acompte puis solde au centime ; jamais deux fois");

  /* ---- Immuable par toutes les routes ----------------------------------------------------------------- */
  const pdfDe = async (qui, x) => { await appel(`/helix/factures/documents/${x.id}/pdf`, qui); return pages.at(-1); };
  const avant = await pdfDe(Br, fin);
  assert.equal((await fac(Br, `documents/${fin.id}`, { ...fin.contenu, objet: "changé", lignes: [] })).statut, 409);
  assert.equal((await fac(Br, `documents/${fin.id}/supprimer`, {})).statut, 409);
  assert.equal((await fac(Br, `documents/${fin.id}/calculer`, { lignes: [] })).statut, 409);
  for (const m of ["PUT", "PATCH", "DELETE"]) assert.ok((await appel(`/helix/factures/documents/${fin.id}`, Br, {}, m)).status >= 400, m);
  assert.equal((await fac(Br, `entreprises/${ent.id}/supprimer`, {})).statut, 409);
  // Les fiches changent ou partent : ce qui est émis ne bouge pas.
  const ficheDe = { ...ent, tauxDefaut: "20" };
  assert.equal((await fac(Br, `entreprises/${ent.id}`, { ...ficheDe, nom: "Autre nom", franchise: true })).statut, 200);
  assert.equal((await fac(Br, `clients/${cli.id}`, { ...cli, nom: "Client renommé" })).statut, 200);
  assert.equal(await pdfDe(Br, fin), avant);
  assert.equal((await fac(Br, `clients/${cli.id}/supprimer`, {})).statut, 200);
  assert.equal(await pdfDe(Br, fin), avant, "le client supprimé reste sur la facture émise");
  // Aucune collection interne n'est lisible par la porte générale.
  assert.ok((await appel("/helix/db/factures", Br)).status >= 400);
  assert.ok((await appel("/helix/db/factures", Al, [], "PUT")).status >= 400);
  ok("une facture émise ne se modifie ni ne se supprime, même si ses fiches changent");

  /* ---- Avoirs --------------------------------------------------------------------------------------------- */
  let av = await doc(Br, `documents/${fin.id}/avoir`);
  assert.equal(av.franchise, false, "l'avoir garde le régime de TVA de la facture");
  assert.equal(av.totaux.ttc, fin.totaux.net.ttc, "proposé pour ce qui reste");
  const trop = await doc(Br, `documents/${av.id}`, { ...av.contenu, lignes: [{ designation: "trop", prix: "5000", taux: "20" }], remise: null });
  assert.equal((await fac(Br, `documents/${av.id}/valider`, { confirme: true, empreinte: trop.empreinte })).statut, 409, "un avoir ne dépasse pas la facture");
  const autreTaux = await doc(Br, `documents/${av.id}`, { ...av.contenu, lignes: [{ designation: "autre taux", prix: "1", taux: "2,1" }], remise: null });
  assert.equal((await fac(Br, `documents/${av.id}/valider`, { confirme: true, empreinte: autreTaux.empreinte })).statut, 409, "ni un taux absent de la facture");
  // Trois avoirs partiels, dont le dernier solde : la somme fait la facture, au centime de TVA près.
  av = await valider(Br, await doc(Br, `documents/${av.id}`, { ...av.contenu, lignes: [{ designation: "geste", prix: "33,33", taux: "20" }], remise: null }));
  assert.equal(av.numero, `F-${an}-0003`, "même suite que les factures");
  const av2 = await doc(Br, `documents/${fin.id}/avoir`);
  const av2v = await valider(Br, await doc(Br, `documents/${av2.id}`, { ...av2.contenu, lignes: [{ designation: "geste", prix: "0,03", taux: "20" }], remise: null }));
  const av3 = await valider(Br, await doc(Br, `documents/${fin.id}/avoir`));
  assert.equal(av.totaux.ttc + av2v.totaux.ttc + av3.totaux.ttc, fin.totaux.net.ttc);
  const etat = (await fac(Br, "")).corps.documents;
  assert.equal(etat.find((x) => x.id === fin.id).annulee, true);
  assert.equal((await fac(Br, `documents/${fin.id}/avoir`, {})).statut, 409, "plus rien à corriger");
  assert.match(await pdfDe(Br, av3), new RegExp(`Corrige la facture.*${fin.numero}`, "s"));
  // Facture annulée : le devis se refacture.
  const refaite = await doc(Br, `documents/${dv.id}/facturer`, {});
  assert.equal((await fac(Br, `documents/${refaite.id}/supprimer`, {})).statut, 200);
  ok("avoirs partiels puis soldant : jamais plus que la facture, taux par taux");

  /* ---- Cloisonnement ------------------------------------------------------------------------------------------ */
  const vide = (await fac(Al, "")).corps;
  assert.deepEqual([vide.emetteurs, vide.clients, vide.documents], [[], [], []], "l'administratrice ne voit rien");
  assert.equal((await fac(Al, `documents/${fin.id}/pdf`)).statut, 404);
  for (const x of ["", "/calculer", "/valider", "/supprimer", "/dupliquer", "/reponse", "/facturer", "/avoir", "/paiement"]) assert.equal((await fac(Al, `documents/${fin.id}${x}`, { confirme: true })).statut, 404, x);
  assert.equal((await fac(Al, `entreprises/${ent.id}`, { nom: "volée" })).statut, 404);
  assert.equal((await fac(Al, `entreprises/${ent.id}/supprimer`, {})).statut, 404);
  const entA = (await fac(Al, "entreprises", { nom: "Alice SAS" })).corps.entreprise;
  assert.equal((await fac(Al, "documents", { type: "devis", emetteurId: ent.id })).statut, 409, "ni émettre au nom de l'entreprise d'un autre");
  const kB = (await fac(Br, "clients", { nom: '=HYPERLINK("http://x")', adresse: "3 rue" })).corps.client;
  assert.equal((await fac(Al, "documents", { type: "devis", emetteurId: entA.id, clientId: kB.id })).statut, 404);
  assert.ok(!(await (await appel("/helix/factures/csv", Al)).text()).includes("Atelier Bruno"));
  ok("chacun chez soi : 404 sur ce qui est à un autre, administratrice comprise");

  /* ---- Validations simultanées et coupures ----------------------------------------------------------------------- */
  const entN = (await fac(Br, "entreprises", { nom: "Numéros", prefixe: "N", identifiant: "356000000" })).corps.entreprise;
  const lot = async (combien) => { const l2 = []; for (let i = 0; i < combien; i++) l2.push(await doc(Br, "documents", { type: "facture", emetteurId: entN.id, clientId: kB.id, lignes: [{ designation: `n° ${i}`, prix: "10" }] })); return l2; };
  const suiteN = async () => (await fac(Br, "")).corps.documents.filter((x) => x.emetteurId === entN.id && x.numero).map((x) => x.numero).sort();
  const continue_ = (l2) => assert.deepEqual(l2, l2.map((_, i) => `N-${an}-${String(i + 1).padStart(4, "0")}`));
  const lot1 = await lot(25);
  const rendus = await Promise.all([...lot1, ...lot1].map((x) => valider(Br, x)));
  assert.equal(new Set(rendus.map((x) => x.numero)).size, 25, "50 demandes pour 25 factures : 25 numéros");
  for (const x of lot1) assert.equal(new Set(rendus.filter((y) => y.id === x.id).map((y) => y.numero)).size, 1);
  continue_(await suiteN());
  ok("validations simultanées et rejouées : ni trou, ni doublon");

  const promis = new Map();
  let coupees = 0;
  let passees = 0;
  for (let tour = 0; tour < 6; tour++) {
    const l2 = await lot(12);
    const envois = l2.map((x) => valider(Br, x).then((y) => { passees++; promis.set(y.id, y.numero); }, () => { coupees++; }));
    // On coupe après un nombre d'accords différent à chaque tour : au milieu du lot, quelle que soit la machine.
    const seuil = passees + tour;
    for (let i = 0; i < 400 && passees < seuil; i++) await attendre(1);
    await couper();
    await Promise.all(envois);
    // Un reste d'écriture interrompue ne gêne pas la reprise.
    if (tour === 0) writeFileSync(join(donnees, "factures.json.essai.tmp"), "{ tronqué");
    await allumer();
    const s = await suiteN();
    continue_(s);
    const apres = (await fac(Br, "")).corps.documents;
    for (const [id, numero] of promis) assert.equal(apres.find((x) => x.id === id)?.numero, numero, "un numéro annoncé avant la coupure est toujours là");
    // Ce qui n'était pas passé se valide ensuite, à la suite.
    for (const x of apres.filter((y) => y.emetteurId === entN.id && y.etat === "brouillon")) promis.set(x.id, (await valider(Br, x)).numero);
    continue_(await suiteN());
  }
  assert.ok(coupees > 0 && passees > 0, `des validations coupées (${coupees}) et d'autres abouties (${passees})`);
  ok(`instance coupée net pendant des validations (${coupees} coupées, ${passees} abouties) : suite continue, rien de perdu`);

  /* ---- Exports ------------------------------------------------------------------------------------------------------ */
  const octets = Buffer.from(await (await appel("/helix/factures/csv", Br)).arrayBuffer());
  assert.equal(octets.subarray(0, 3).toString("hex"), "efbbbf", "marque UTF-8, pour les tableurs");
  const csv = octets.subarray(3).toString("utf8");
  assert.ok(csv.includes(`"'=HYPERLINK(""http://x"")"`) && !/(^|;)"?=/m.test(csv), "aucune cellule n'est une formule");
  const rangs = csv.trim().split("\r\n").slice(1).filter((x) => x.startsWith(`F-${an}`)).map((x) => x.split(";"));
  const cent = (v) => Math.round(Number(v.replace(",", ".")) * 100);
  assert.equal(rangs.reduce((s, x) => s + cent(x.at(-4)), 0), ac.totaux.ttc, "acompte + solde - avoirs = l'acompte");
  const zip = Buffer.from(await (await appel("/helix/factures/archive", Br)).arrayBuffer());
  assert.equal(zip.subarray(0, 2).toString(), "PK");
  for (const nom of [`${fin.numero}.html`, "factures.csv", "factures.json"]) assert.ok(zip.includes(Buffer.from(nom)), nom);
  ok("CSV juste et sans formule, archive complète");

  const brut = readFileSync(join(donnees, readdirSync(donnees).find((x) => /^factures\.json$/.test(x))));
  assert.ok(!brut.includes("Atelier Bruno") && !brut.includes("HYPERLINK"), "chiffré sur le disque");

  /* ---- L'écran, dessiné sans navigateur ---------------------------------------------------------------------------------- */
  writeFileSync(join(d, "globaux.cjs"), `const m=new Map();const l={getItem:(k)=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:(k)=>m.delete(k),key:()=>null,length:0};
    const e={matches:false,addEventListener(){},removeEventListener(){}};
    globalThis.window=globalThis.window??{localStorage:l,sessionStorage:l,location:{hash:"",href:"http://x/",origin:"http://x",protocol:"http:",search:""},matchMedia:()=>e,addEventListener(){},removeEventListener(){},navigator:{language:"fr"}};
    globalThis.localStorage=l;globalThis.sessionStorage=l;globalThis.location=window.location;
    globalThis.document=globalThis.document??{documentElement:{dataset:{},classList:{add(){},remove(){},toggle(){}},style:{setProperty(){}},setAttribute(){}},addEventListener(){},removeEventListener(){},querySelector:()=>null};
    window.localStorage.setItem("helix:langue","fr");
    const erreur=console.error;console.error=(...a)=>{if(!String(a[0]).includes("useLayoutEffect does nothing"))erreur(...a)};`);
  await build({
    stdin: {
      contents: `require(${JSON.stringify(join(d, "globaux.cjs"))});
        const { renderToStaticMarkup } = require("react-dom/server");
        const { createElement } = require("react");
        const { MemoryRouter } = require("react-router-dom");
        const P = require("@/pages/FacturesPage");
        const { ServicesPage } = require("@/pages/ServicesPage");
        const rien = () => {};
        const dans = (c, props) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(c, props)));
        exports.services = () => dans(ServicesPage);
        exports.page = () => dans(P.FacturesPage);
        exports.editeur = (doc, f) => dans(P.Editeur, { doc, f, onClose: rien, onChange: rien, onNouveauClient: rien });
        exports.emis = (doc) => dans(P.Emis, { doc, onClose: rien, onChange: rien, onOuvrir: rien });
        exports.fiche = (genre, depart, mentionsFr) => dans(P.Fiche, { genre, depart, mentionsFr, onClose: rien, onGarde: rien });`,
      resolveDir: root,
      loader: "tsx",
    },
    outfile: join(d, "rendu.cjs"), bundle: true, platform: "node", format: "cjs", jsx: "automatic", alias: { "@": join(root, "src") },
    define: { "import.meta.env": "{}", __HELIX_VERSION__: '"essai"' }, loader: { ".png": "empty", ".svg": "empty", ".css": "empty" }, logLevel: "error",
  });
  const E = createRequire(import.meta.url)(join(d, "rendu.cjs"));
  assert.match(E.services(), /href="\/services\/factures"/);
  assert.match(E.page(), /pas une plateforme agréée/);
  const tout = (await fac(Br, "")).corps;
  const voir = (x) => E.emis(tout.documents.find((y) => y.id === x.id));
  assert.ok(/Transformer en facture/.test(voir(dv)) && /Facturer un acompte/.test(voir(dv)), "devis dont la facture est annulée : refacturable");
  assert.ok(!/Corriger par un avoir|Supprimer|Enregistrer</.test(voir(fin)), "facture annulée : plus rien à corriger, ni à supprimer");
  assert.match(voir(ac), /Corriger par un avoir/);
  assert.ok(!/Corriger par un avoir|Marquer pay/.test(voir(av)), "un avoir ne s'encaisse pas");
  const br = await doc(Br, "documents", { type: "facture", emetteurId: ent.id, clientId: kB.id, lignes: [{ designation: PIEGE, quantite: "1,5", prix: "1234,5" }] });
  const ed = E.editeur(br, tout);
  assert.ok(ed.includes(`value="1234,50"`), (ed.match(/value="[^"]*"/g) ?? []).join(" "));
  assert.match(ed, /Il semble manquer/);
  assert.ok(!/<img|<script/.test(ed));
  assert.match(E.fiche("entreprises", tout.emetteurs.find((x) => x.id === entN.id), tout.mentionsFr).match(/<input[^>]*value="N"[^>]*>/)[0], /disabled/, "préfixe figé");
  assert.match(E.fiche("entreprises", undefined, tout.mentionsFr), /293 B du CGI|Franchise de TVA/);
  assert.equal((await fac(Br, `documents/${br.id}/supprimer`, {})).statut, 200);
  ok("l'écran : chaque état ne propose que les suites permises");

  /* ---- Le Chat --------------------------------------------------------------------------------------------------------- */
  const modele = await (async () => { for (let i = 0; i < 40; i++) { const m = ((await json(await appel("/v1/models", Br))).corps.data ?? []).find((x) => /essai-chat/.test(x.id)); if (m) return m.id; await attendre(150); } })();
  const chat = async (qui, texte, repondre) => {
    vus.length = 0;
    const r = appel("/v1/chat/completions", qui, { model: modele, stream: true, tools: true, messages: [{ role: "user", content: texte }] }).then((x) => x.text());
    let carte;
    if (repondre !== undefined) {
      for (let i = 0; i < 100 && !carte; i++) { carte = (await json(await appel("/helix/approbation", qui))).corps.enAttente?.[0]; if (!carte) await attendre(50); }
      if (carte) await appel("/helix/approbation/repondre", qui, { id: carte.id, accord: repondre });
    }
    return { carte, flux: await r };
  };
  const outils = () => (vus.find((x) => x.tools)?.tools ?? []).map((x) => x.function.name).filter((x) => x.startsWith("factures__"));
  await chat(Br, "Quelle heure est-il ?");
  assert.deepEqual(outils(), [], "l'outil n'encombre pas les autres questions");
  const demande = { type: "devis", client: "Dupont & Fils", entreprise: "atelier bruno", lignes: [{ designation: "Peinture", quantite: "2.5", unite: "jour", prix_unitaire_ht: "450.00 €", taux_tva: "10%" }], total_ttc: "1", valider: true, etat: "valide", numero: "D-1" };
  assert.equal((await fac(Br, `entreprises/${ent.id}`, ficheDe)).statut, 200);
  const combien = async () => (await fac(Br, "")).corps.documents.length;
  const c0 = await combien();
  reponse = (c) => (c.messages.some((m) => m.role === "tool") ? { texte: "Brouillon prêt." } : { appel: ["factures__preparer", demande] });
  const refuse = await chat(Br, "Fais un devis pour Dupont", false);
  assert.ok(refuse.carte, "une carte d'accord s'affiche");
  assert.match(refuse.carte.resume ?? "", /brouillon de devis pour « Dupont & Fils »/);
  assert.equal(await combien(), c0, "refusé : rien n'est créé");
  await chat(Br, "Fais un devis pour Dupont", true);
  assert.deepEqual(outils(), ["factures__preparer"]);
  const cree = (await fac(Br, "")).corps.documents[0];
  assert.equal(cree.etat, "brouillon");
  assert.equal(cree.parChat, true);
  assert.equal(cree.numero, undefined);
  assert.equal(cree.client, "Dupont & Fils");
  assert.deepEqual([cree.totaux.ht, cree.totaux.ttc], [112500, 123750], "calculé par le programme");
  const rendu1 = vus.flatMap((x) => x.messages).find((m) => m.role === "tool")?.content ?? "";
  assert.match(rendu1, /1\s125,00/);
  assert.match(rendu1, /rien n'est émis/);
  for (const nom of ["factures__valider", "factures__emettre"]) {
    reponse = (c) => (c.messages.some((m) => m.role === "tool") ? { texte: "Fini." } : { appel: [nom, { id: cree.id, confirme: true }] });
    await chat(Br, "Valide le devis", true);
    assert.equal((await fac(Br, "")).corps.documents.find((x) => x.id === cree.id).etat, "brouillon", nom);
  }
  reponse = (c) => (c.messages.some((m) => m.role === "tool") ? { texte: "Fini." } : { appel: ["factures__preparer", { type: "facture", client: "X", entreprise: "Atelier Bruno", lignes: [{ designation: "sans prix" }] }] });
  const c1 = await combien();
  await chat(Br, "Une facture pour X", true);
  assert.equal(await combien(), c1, "sans prix, rien n'est inventé");
  ok("dans un Chat : un brouillon après accord, calculé par le programme ; ni validation, ni émission");

  /* ---- Données illisibles ------------------------------------------------------------------------------------------------- */
  const fichier = join(donnees, "factures.json");
  const bon = readFileSync(fichier);
  await couper();
  const abime = Buffer.from(bon);
  abime.fill(0x41, 40, 80);
  writeFileSync(fichier, abime);
  await allumer(false);
  assert.ok((await fac(Br, "")).statut >= 500, "illisible n'est pas vide");
  assert.ok((await fac(Br, "entreprises", { nom: "Neuve" })).statut >= 500);
  assert.deepEqual(readFileSync(fichier), abime, "rien n'est écrit par-dessus");
  await couper();
  writeFileSync(fichier, bon);
  await allumer(false);
  const sansRendu = await fac(Br, `documents/${fin.id}/pdf`);
  assert.equal(sansRendu.statut, 200);
  assert.match(sansRendu.corps.html, /^<!DOCTYPE html>/, "sans l'application : la page, à imprimer");
  ok("fichier abîmé : erreur, jamais recouvert ; sans l'application, la page s'imprime");

  /* ---- Export et effacement du compte ------------------------------------------------------------------------------------------ */
  const exporte = (await json(await appel("/helix/export", Br))).corps.factures;
  assert.ok(exporte.documents.some((x) => x.numero === fin.numero && x.fige) && exporte.entreprises.length === 2);
  const apercu = (await json(await appel("/helix/compte/effacement", Br))).corps;
  const emises = exporte.documents.filter((x) => x.fige && x.type !== "devis").length;
  assert.equal((apercu.apercu ?? apercu).facturesEmises, emises, JSON.stringify(apercu));
  const sans = await json(await appel("/helix/compte/effacer", Br, { password: MDP_B }));
  assert.equal(sans.statut, 409, "effacer des factures émises se confirme");
  assert.match(sans.corps.error.message, /conserver/);
  assert.equal((await fac(Br, "")).corps.documents.length, exporte.documents.length, "et rien n'est parti");
  assert.equal((await appel("/helix/compte/effacer", Br, { password: MDP_B, facturesComprises: true })).status, 200, "confirmé, l'effacement n'est pas bloqué");
  assert.equal((await fac(Al, "")).corps.emetteurs.length, 1, "celles d'Alice restent");
  assert.ok(!/Dupont|Atelier Bruno|HYPERLINK/.test(journal), "aucun nom dans la sortie de l'instance");
  ok("export complet ; effacement annoncé, confirmé, jamais bloqué");
  console.log(`devis et factures : ${n} groupes d'essais réussis`);
} catch (e) {
  console.error(journal.slice(-1500));
  throw e;
} finally {
  if (p) try { process.kill(-p.pid, "SIGKILL"); } catch {}
  for (const s of serveurs) { s.closeAllConnections?.(); s.close(); }
  await attendre(100);
  rmSync(d, { recursive: true, force: true });
}
