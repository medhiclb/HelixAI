/*
 * Masquage avant l'envoi à un modèle distant (15/12/2026), de bout en bout.
 *
 *   node scripts/essai-anonymisation.mjs      (lancé aussi par npm run securite, section 55)
 *
 * Demande de Medhi du 15/12/2026 : quand une personne utilise un modèle en
 * ligne, remplacer noms et coordonnées par des marqueurs avant l'envoi, et
 * remettre les vraies valeurs dans la réponse affichée.
 *
 * 1. Les règles seules (gateway/src/anonymisationRegles.ts) : chaque format
 *    reconnu, les clés vérifiées (un IBAN, un NIR ou une carte à la clé
 *    fausse ne sont pas pris), les faux positifs écartés (montant, date
 *    ordinaire, neuf chiffres sans « SIREN »), les marqueurs coupés en flux
 *    à toutes les tailles de morceau, le relais SSE, les arguments d'outils.
 * 2. Une instance jetable, un faux fournisseur distant (modèle « du
 *    prestataire », `origine: "agence"`) qui ENREGISTRE tout ce qu'il reçoit,
 *    et un faux moteur de l'instance (`HELIX_MOTEUR_URL`, `origine: "local"`)
 *    qui enregistre aussi, sert des embeddings et relève des noms :
 *     - interrupteur allumé : aucune valeur sensible n'arrive chez le
 *       distant (question, historique, document joint, passage d'une base
 *       de connaissances, liste « toujours masquer », comptes de l'instance),
 *       la réponse affichée contient les vraies valeurs, aucun marqueur ;
 *       réflexion restaurée ; l'écran reçoit le nombre d'éléments masqués ;
 *     - interrupteur éteint : le distant reçoit le texte tel quel (contrôle :
 *       l'essai n'est pas vide) ;
 *     - un modèle de l'instance n'est jamais concerné ;
 *     - imposé par l'administrateur (403 pour une autre personne) : masqué
 *       sans interrupteur, pour l'écran comme pour un client de l'API
 *       (relais SSE réécrit) ;
 *     - noms relevés par le modèle de l'instance, jamais par le distant ;
 *     - routes : 401 sans séance, bornes, aperçu ; liste chiffrée sur le
 *       disque, journal sans les noms, export de la liste.
 *
 * Aucun vrai modèle, aucune sortie réseau : tout est sur 127.0.0.1.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer as serveurHttp } from "node:http";
import { createServer as serveurTcp } from "node:net";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const d = mkdtempSync(join(tmpdir(), "helix-anonymisation-"));
let n = 0;
const ok = (nom) => {
  n++;
  console.log("ok  " + nom);
};
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () =>
  new Promise((okp) => {
    const s = serveurTcp();
    s.listen(0, "127.0.0.1", () => {
      const x = s.address().port;
      s.close(() => okp(x));
    });
  });

let p;
let journal = "";
const serveurs = [];
try {
  /* ====================================================================== */
  /* 1. Les règles                                                           */
  /* ====================================================================== */
  const R = await import(join(root, "gateway", "src", "anonymisationRegles.ts"));
  const cats = (texte, noms) => R.detecter(texte, noms).map((t) => `${t.categorie}:${t.valeur}`);

  // Formats structurés, clés vérifiées.
  assert.deepEqual(cats("Écrire à claire.martin@exemple.fr demain."), ["EMAIL:claire.martin@exemple.fr"]);
  assert.deepEqual(cats("Tél. 06 12 34 56 78, ou +33 6 12 34 56 78, ou 01.23.45.67.89"), ["TEL:06 12 34 56 78", "TEL:+33 6 12 34 56 78", "TEL:01.23.45.67.89"]);
  assert.deepEqual(cats("Appelez le +44 20 7946 0958."), ["TEL:+44 20 7946 0958"]);
  assert.deepEqual(cats("IBAN FR76 3000 6000 0112 3456 7890 189 merci"), ["IBAN:FR76 3000 6000 0112 3456 7890 189"]);
  assert.deepEqual(cats("IBAN FR76 3000 6000 0112 3456 7890 188 merci"), [], "IBAN à la clé fausse : pas pris");
  assert.deepEqual(cats("NIR 1 84 12 75 108 042 31."), ["NIR:1 84 12 75 108 042 31"]);
  assert.deepEqual(cats("NIR 1 84 12 75 108 042 32."), [], "NIR à la clé fausse : pas pris");
  assert.ok(R.nirValide("2690299341732" + String(97n - (2690299341732n % 97n)).padStart(2, "0")));
  assert.ok(R.nirValide("185022A12345" + "6" + String(97n - (1850219123456n % 97n)).padStart(2, "0")), "Corse : 2A compté 19");
  assert.deepEqual(cats("SIRET 732 829 320 00074"), ["SIRET:732 829 320 00074"]);
  assert.deepEqual(cats("SIRET 732 829 320 00075"), [], "SIRET hors Luhn : pas pris");
  assert.deepEqual(cats("RCS Paris 732 829 320"), ["SIREN:732 829 320"]);
  assert.deepEqual(cats("Commande 732 829 320 reçue"), [], "neuf chiffres sans « SIREN » ni « RCS » : pas pris");
  assert.deepEqual(cats("Carte 4970 1012 3456 7893."), ["CARTE:4970 1012 3456 7893"]);
  assert.deepEqual(cats("Carte 4970 1012 3456 7890."), [], "carte hors Luhn : pas prise");
  assert.deepEqual(cats("Née le 12/03/1981 à Lyon. Rendez-vous le 15/01/2027."), ["DATE_NAISSANCE:12/03/1981"], "seule la date de naissance");
  assert.deepEqual(cats("date de naissance : 3 avril 1950"), ["DATE_NAISSANCE:3 avril 1950"]);
  assert.deepEqual(cats("Dossier n° 2024-00123, réf. ABC12345, dossier de presse"), ["DOSSIER:2024-00123", "DOSSIER:ABC12345"]);
  assert.deepEqual(cats("Il habite 12 bis rue de la Paix, 75002 Paris depuis mai."), ["ADRESSE:12 bis rue de la Paix, 75002 Paris"]);
  assert.deepEqual(cats("Livraison au 3 avenue Victor Hugo et la suite"), ["ADRESSE:3 avenue Victor Hugo"]);
  assert.deepEqual(cats("Mme Claire Martin et le Dr Durand"), ["PERSONNE:Claire Martin", "PERSONNE:Durand"]);
  assert.deepEqual(cats("Le montant est de 1 500 euros, 12 500,00 € et 3,14."), [], "montants : rien");
  assert.deepEqual(cats("Paul Durand a vu paul durand, et Durand seul.", ["Paul Durand"]), ["PERSONNE:Paul Durand", "PERSONNE:paul durand", "PERSONNE:Durand"]);
  assert.deepEqual(cats("la pierre et Pierre Martin", ["Pierre Martin"]), ["PERSONNE:Pierre Martin"], "une partie de nom seule, sans majuscule : pas prise");
  ok("règles : e-mail, téléphones, IBAN, NIR (Corse comprise), SIRET, SIREN, carte, date de naissance, dossier, adresse, civilité, listes ; clés fausses et faux positifs écartés");

  // Le tableau : stable, restauration exacte, marqueurs tapés par la personne réservés.
  const TEXTE = "Mme Claire Martin (claire.martin@exemple.fr, 06 12 34 56 78) ; Martin a l'IBAN FR76 3000 6000 0112 3456 7890 189. Rappel : claire.martin@exemple.fr. J'ai tapé [EMAIL_1] moi-même.";
  const m = new R.Masque();
  m.apprendre([TEXTE]);
  const masque = m.masquer(TEXTE);
  assert.ok(!/Claire|claire\.martin|06 12|FR76|Martin/.test(masque), masque);
  assert.equal((masque.match(/\[EMAIL_2\]/g) ?? []).length, 2, "même valeur, même marqueur");
  assert.ok(masque.includes("[EMAIL_1] moi-même"), "le marqueur tapé reste, et n'est pas réutilisé");
  assert.equal(m.restaurer(masque), TEXTE);
  for (let taille = 1; taille <= 7; taille++) {
    const f = m.flux();
    let sortie = "";
    for (let i = 0; i < masque.length; i += taille) sortie += f.ajouter(masque.slice(i, i + taille));
    sortie += f.finir();
    assert.equal(sortie, TEXTE, `morceaux de ${taille}`);
  }
  // Un début de marqueur qui n'en est pas un ne reste pas bloqué ; un marqueur inconnu reste tel quel.
  const f2 = m.flux();
  assert.equal(f2.ajouter("Liste [a") + f2.ajouter("] et [PERSONNE_99]") + f2.finir(), "Liste [a] et [PERSONNE_99]");
  // Arguments d'outil : la valeur écrite dans une chaîne JSON reste du JSON.
  const mq = new R.Masque(['Jean "Jo" Dupont']);
  const argMasque = mq.masquer(JSON.stringify({ a: 'pour Jean "Jo" Dupont' }));
  assert.ok(!argMasque.includes("Dupont"));
  assert.deepEqual(JSON.parse(mq.restaurer(argMasque, true)), { a: 'pour Jean "Jo" Dupont' });
  ok("tableau : un marqueur par valeur, restauration exacte morceau par morceau (1 à 7 caractères), marqueur tapé réservé, JSON des outils intact");

  // Relais SSE : texte, réflexion et arguments d'outils, coupés au caractère.
  {
    const evts = [
      { choices: [{ index: 0, delta: { role: "assistant", content: "Bonjour " + m.masquer("Mme Claire Martin") } }] },
      { choices: [{ index: 0, delta: { reasoning_content: "pense à " + m.masquer("claire.martin@exemple.fr") } }] },
      { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "envoyer", arguments: m.masquer('{"a":"claire.martin@exemple.fr"}') } }] } }] },
      { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
    ];
    const flux = evts.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
    const s = new R.RestaurationSSE(m);
    let sortie = "";
    for (const ch of flux) sortie += s.pousser(ch);
    sortie += s.finir();
    let texte = "", reflexion = "", args = "";
    for (const l of sortie.split("\n")) {
      if (!l.startsWith("data:") || l.includes("[DONE]")) continue;
      const j = JSON.parse(l.slice(5));
      const dl = j.choices?.[0]?.delta ?? {};
      texte += dl.content ?? "";
      reflexion += dl.reasoning_content ?? "";
      args += dl.tool_calls?.[0]?.function?.arguments ?? "";
    }
    assert.ok(texte.endsWith("Claire Martin") && !texte.includes("["), texte);
    assert.equal(reflexion, "pense à claire.martin@exemple.fr");
    assert.deepEqual(JSON.parse(args), { a: "claire.martin@exemple.fr" });
    assert.ok(sortie.indexOf("[DONE]") > sortie.lastIndexOf("claire"), "rien après [DONE]");
    const entier = R.restaurerReponse(m, { choices: [{ message: { content: "À " + m.masquer("claire.martin@exemple.fr"), tool_calls: [{ function: { arguments: m.masquer('{"x":"06 12 34 56 78"}') } }] } }] });
    assert.equal(entier.choices[0].message.content, "À claire.martin@exemple.fr");
    assert.equal(JSON.parse(entier.choices[0].message.tool_calls[0].function.arguments).x, "06 12 34 56 78");
  }
  ok("relais SSE réécrit caractère par caractère (texte, réflexion, arguments) et réponse entière restaurée");

  /* ====================================================================== */
  /* 2. L'instance, un faux fournisseur distant, un faux moteur local        */
  /* ====================================================================== */
  const recuDistant = [];
  const recuLocal = [];
  const lireCorps = async (req) => {
    const morceaux = [];
    for await (const c of req) morceaux.push(c);
    return Buffer.concat(morceaux).toString("utf8");
  };
  const marqueursDe = (texte) => [...new Set(String(texte).match(/\[[A-Z_]+_\d+\]/g) ?? [])];
  const envoyerFlux = async (res, corps, texte, reflexion) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const m = (o) => res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: corps.model, ...o })}\n\n`);
    // Morceaux de deux caractères : les marqueurs arrivent coupés.
    for (let i = 0; i < reflexion.length; i += 2) m({ choices: [{ index: 0, delta: { reasoning_content: reflexion.slice(i, i + 2) } }] });
    for (let i = 0; i < texte.length; i += 2) m({ choices: [{ index: 0, delta: { ...(i === 0 ? { role: "assistant" } : {}), content: texte.slice(i, i + 2) } }] });
    m({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
    res.end("data: [DONE]\n\n");
  };
  // Le fournisseur distant : il répète, dans sa réponse, chaque marqueur qu'il a reçu, et le texte brut s'il n'en a reçu aucun.
  const distant = serveurHttp(async (req, res) => {
    const brut = await lireCorps(req);
    if (req.url.endsWith("/models")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ object: "list", data: [{ id: "essai-distant", object: "model" }] }));
    }
    recuDistant.push(brut);
    const corps = JSON.parse(brut || "{}");
    if (corps.stream === false) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ choices: [{ index: 0, message: { role: "assistant", content: '{"etapes": []}' }, finish_reason: "stop" }] }));
    }
    const marqueurs = marqueursDe(JSON.stringify(corps.messages));
    await envoyerFlux(res, corps, `Réponse : ${marqueurs.join(" ; ")} FIN`, marqueurs.length ? `Je pense à ${marqueurs[0]}.` : "");
  });
  // Le moteur de l'instance : il relève « Gaston Lagaffe » quand on le lui demande, sert des embeddings, et répond simplement.
  const vecteur = (texte) => {
    const v = new Array(32).fill(0.01);
    for (const mot of String(texte).toLowerCase().split(/[^a-zà-ÿ0-9]+/)) {
      if (mot.length < 3) continue;
      let h = 0;
      for (const c of mot) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      v[h % 32] += 1;
    }
    return v;
  };
  const local = serveurHttp(async (req, res) => {
    const brut = await lireCorps(req);
    res.setHeader("Content-Type", "application/json");
    if (req.url.endsWith("/models")) return res.end(JSON.stringify({ object: "list", data: [{ id: "essai-local", object: "model" }, { id: "text-embedding-essai-embed", object: "model" }] }));
    const corps = JSON.parse(brut || "{}");
    if (req.url.endsWith("/embeddings")) {
      const entrees = Array.isArray(corps.input) ? corps.input : [corps.input];
      return res.end(JSON.stringify({ data: entrees.map((t, index) => ({ index, embedding: vecteur(t) })) }));
    }
    recuLocal.push(brut);
    const systeme = String(corps.messages?.[0]?.content ?? "");
    if (corps.stream === false && /relèves les noms de personnes/.test(systeme)) {
      const noms = /Gaston Lagaffe/.test(brut) ? '["Gaston Lagaffe", "Personne Inventée"]' : "[]";
      return res.end(JSON.stringify({ choices: [{ index: 0, message: { role: "assistant", content: noms }, finish_reason: "stop" }] }));
    }
    if (corps.stream === false) return res.end(JSON.stringify({ choices: [{ index: 0, message: { role: "assistant", content: '{"etapes": []}' }, finish_reason: "stop" }] }));
    await envoyerFlux(res, corps, "Réponse locale.", "");
  });
  const ecouter = async (s) => {
    const port = await portLibre();
    await new Promise((okp) => s.listen(port, "127.0.0.1", okp));
    serveurs.push(s);
    return port;
  };
  const portDistant = await ecouter(distant);
  const portLocal = await ecouter(local);

  const port = await portLibre();
  mkdirSync(join(d, "home"));
  writeFileSync(
    join(d, "profil.json"),
    JSON.stringify({
      chiffrement: "fichier",
      autoProvision: false,
      backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }, { id: "distant", label: "Distant", baseUrl: `http://127.0.0.1:${portDistant}/v1`, pays: "FR" }],
    }),
  );
  await build({ entryPoints: [join(root, "gateway/src/index.ts")], outfile: join(d, "gateway.cjs"), bundle: true, platform: "node", format: "cjs", external: ["pg-native"], logLevel: "silent" });
  p = spawn(process.execPath, [join(d, "gateway.cjs")], {
    cwd: root,
    env: {
      ...process.env,
      HOME: join(d, "home"),
      USERPROFILE: join(d, "home"),
      HELIX_CONFIG: join(d, "profil.json"),
      HELIX_DATA_DIR: join(d, "data"),
      HELIX_WORKSPACE: join(d, "espace"),
      HELIX_GATEWAY_HOST: "127.0.0.1",
      HELIX_GATEWAY_PORT: String(port),
      HELIX_MEMOIRE_RESUME: "non",
      HELIX_MOTEUR_URL: `http://127.0.0.1:${portLocal}/v1`,
      HELIX_MOTEUR_NOM: "Moteur d'essai",
      HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1",
      HELIX_EXO_URL: "http://127.0.0.1:9/v1",
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  p.stdout.on("data", (b) => (journal += b));
  p.stderr.on("data", (b) => (journal += b));
  const adresse = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(adresse + "/health");
      break;
    } catch {
      await attendre(100);
    }
  }
  const token = readFileSync(join(d, "data/instance-token"), "utf8").trim();
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Helix-Langue": "fr" };
  const appel = (chemin, entete, corps, methode) =>
    fetch(adresse + chemin, { method: methode ?? (corps === undefined ? "GET" : "POST"), headers: entete, body: corps === undefined ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps) });
  const json = async (r) => ({ statut: r.status, corps: await r.json().catch(() => ({})) });

  // Alice (administratrice) et Bruno Vermicelle, collègue : son nom est un compte de l'instance.
  const a = await (await appel("/helix/auth/create", h, { fullName: "Alice Essai", email: "alice@example.test", password: "Mot-de-passe-essai-2026!" })).json();
  assert.ok(a.session?.token, JSON.stringify(a));
  const A = { ...h, "X-Helix-Session": a.session.token };
  const creeB = await (await appel("/helix/auth/create", A, { fullName: "Bruno Vermicelle", email: "bruno@example.test", password: "Provisoire2Passe!11" })).json();
  const cB = await (await appel("/helix/auth/mot-de-passe-provisoire", h, { accountId: creeB.account.id, password: "Provisoire2Passe!11", nouveau: "Bruno2PasseSolide!57" })).json();
  assert.ok(cB.session?.token, JSON.stringify(cB));
  const B = { ...h, "X-Helix-Session": cB.session.token };

  // Les modèles : un de l'instance, un du prestataire.
  let modeles = [];
  for (let i = 0; i < 40; i++) {
    modeles = ((await json(await appel("/v1/models", A))).corps.data ?? []).map((x) => ({ uid: x.id, nom: x.helix?.name ?? x.id, origine: x.helix?.origine }));
    if (modeles.some((x) => x.nom === "essai-distant") && modeles.some((x) => x.nom === "essai-local")) break;
    await attendre(250);
  }
  const DISTANT = modeles.find((x) => x.nom === "essai-distant");
  const LOCAL = modeles.find((x) => x.nom === "essai-local");
  assert.ok(DISTANT && LOCAL, JSON.stringify(modeles).slice(0, 300));
  assert.equal(DISTANT.origine, "agence");
  assert.notEqual(LOCAL.origine, "agence");

  /* ---- Routes : séance, bornes ----------------------------------------- */
  for (const [meth, chemin] of [["GET", "/helix/anonymisation"], ["POST", "/helix/anonymisation/noms"], ["POST", "/helix/anonymisation/instance"], ["POST", "/helix/anonymisation/apercu"]]) {
    assert.equal((await appel(chemin, h, meth === "POST" ? {} : undefined, meth)).status, 401, `${meth} ${chemin} au seul jeton d'instance`);
  }
  let r = await json(await appel("/helix/anonymisation/noms", A, { noms: ["  Philomène   Zanzibar ", "philomène zanzibar", "", "Ernestine Bergamote"] }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.deepEqual(r.corps.noms, ["Philomène Zanzibar", "Ernestine Bergamote"], "nettoyée, doublons retirés");
  assert.equal((await appel("/helix/anonymisation/noms", A, { noms: ["x".repeat(121)] })).status, 413);
  assert.equal((await appel("/helix/anonymisation/noms", A, { noms: Array.from({ length: 301 }, (_, i) => `Nom ${i}`) })).status, 413);
  assert.equal((await appel("/helix/anonymisation/noms", A, { noms: "pas une liste" })).status, 400);
  assert.equal((await appel("/helix/anonymisation/instance", B, { impose: true })).status, 403, "Bruno n'est pas administrateur");
  r = await json(await appel("/helix/anonymisation", B));
  assert.equal(r.corps.impose, false);
  assert.deepEqual(r.corps.noms, [], "la liste d'Alice n'est pas celle de Bruno");
  r = await json(await appel("/helix/anonymisation/apercu", A, { texte: "Voir Philomène Zanzibar et bruno vermicelle, IBAN FR76 3000 6000 0112 3456 7890 189." }));
  assert.deepEqual(r.corps.elements.map((e) => `${e.categorie}:${e.valeur}:${e.marqueur}`), ["PERSONNE:Philomène Zanzibar:[PERSONNE_1]", "PERSONNE:bruno vermicelle:[PERSONNE_2]", "IBAN:FR76 3000 6000 0112 3456 7890 189:[IBAN_1]"]);
  ok("routes : 401 sans séance, liste nettoyée et bornée (120 caractères, 300 noms), 403 au réglage de l'instance hors administrateur, aperçu par les règles et les listes");

  /* ---- Une base de connaissances, pour le passage qui partira -------------- */
  const PASSAGE = "Fiche du patient : M. Octave Pétrin, NIR 1 84 12 75 108 042 31, suivi pour la cardiologie.";
  const doc = await (await appel("/helix/bibliotheque/documents", A, { nom: "fiche.txt", contenu: Buffer.from(PASSAGE).toString("base64"), texte: PASSAGE, visibilite: "prive" })).json();
  const base = (await (await appel("/helix/connaissances", A, { nom: "Base-essai-masquage", visibilite: "prive" })).json()).base;
  assert.ok(doc.element?.id && base?.id, JSON.stringify({ doc, base }).slice(0, 300));
  await appel(`/helix/connaissances/${base.id}/documents`, A, { documents: [doc.element.id] });
  let vue = "";
  for (let i = 0; i < 80; i++) {
    vue = JSON.stringify((await (await appel(`/helix/connaissances/${base.id}`, A)).json()).base ?? {});
    if (/"etat":"(pret|erreur|sans_texte)"/.test(vue)) break;
    await attendre(250);
  }
  assert.match(vue, /"etat":"pret"/, vue.slice(0, 400));

  /* ---- Le Chat, comme l'écran le demande -------------------------------- */
  const chat = async (entete, corps) => {
    const rep = await appel("/v1/chat/completions", entete, { stream: true, effort: "moyen", web: false, ...corps });
    const texte = await rep.text();
    let contenu = "", reflexion = "";
    const evenements = [];
    for (const ligne of texte.split("\n")) {
      if (!ligne.startsWith("data:")) continue;
      const brut = ligne.slice(5).trim();
      if (brut === "[DONE]") continue;
      try {
        const j = JSON.parse(brut);
        if (j.helix) evenements.push(j.helix);
        contenu += j.choices?.[0]?.delta?.content ?? "";
        reflexion += j.choices?.[0]?.delta?.reasoning_content ?? "";
      } catch {}
    }
    return { statut: rep.status, contenu, reflexion, evenements, brut: texte };
  };
  const DOC = "Contrat de Mme Lucienne Farandole, 8 rue des Lilas, 69003 Lyon. IBAN FR76 3000 6000 0112 3456 7890 189. SIRET 732 829 320 00074.";
  const docJoint = `<document nom="contrat.txt" caracteres="${DOC.length}">\n${DOC}\n</document>`;
  const SENSIBLES = [
    "Philomène Zanzibar", "Zanzibar", "Ernestine", "Bruno Vermicelle", "Vermicelle", "claire.martin@exemple.fr", "06 12 34 56 78", "12/03/1981",
    "Lucienne Farandole", "Farandole", "rue des Lilas", "FR76 3000 6000 0112 3456 7890 189", "732 829 320 00074", "Octave Pétrin", "1 84 12 75 108 042 31",
    "2024-00123",
  ];
  const fuites = (corps) => SENSIBLES.filter((s) => corps.toLowerCase().includes(s.toLowerCase()));
  const messages = [
    { role: "system", content: "Tu es l'assistant du cabinet. La personne s'appelle Alice Essai." },
    { role: "user", content: "Prépare une relance pour Philomène Zanzibar (claire.martin@exemple.fr, 06 12 34 56 78), née le 12/03/1981, dossier n° 2024-00123." },
    { role: "assistant", content: "Voici la relance pour Philomène Zanzibar, à envoyer à claire.martin@exemple.fr." },
    { role: "user", content: `${docJoint}\nAjoute le contrat joint, mets Bruno Vermicelle en copie et Ernestine Bergamote, et vérifie la fiche de M. Octave Pétrin dans la base.` },
  ];
  let avant = recuDistant.length;
  const masquee = await chat(A, { model: DISTANT.uid, tools: false, masquer: true, connaissances: [base.id], messages });
  assert.equal(masquee.statut, 200, masquee.brut.slice(0, 400));
  const envoyes = recuDistant.slice(avant).join("\n");
  assert.ok(envoyes.length > 0, "le distant a reçu la demande");
  assert.deepEqual(fuites(envoyes), [], "aucune valeur sensible chez le distant");
  for (const c of ["PERSONNE", "EMAIL", "TEL", "DATE_NAISSANCE", "DOSSIER", "ADRESSE", "IBAN", "SIRET", "NIR"]) assert.ok(envoyes.includes(`[${c}_`), `marqueur ${c} envoyé`);
  assert.ok(!envoyes.includes('"masquer"'), "le champ `masquer` ne part pas chez le fournisseur");
  assert.ok(masquee.evenements.some((e) => e.type === "sources" && e.sources?.length > 0), "le passage de la base a bien été donné au modèle");
  assert.match(masquee.contenu, /^Réponse : .* FIN$/);
  for (const v of ["Philomène Zanzibar", "claire.martin@exemple.fr", "06 12 34 56 78", "12/03/1981", "2024-00123", "Lucienne Farandole", "FR76 3000 6000 0112 3456 7890 189", "732 829 320 00074", "Octave Pétrin", "1 84 12 75 108 042 31", "Bruno Vermicelle", "Ernestine Bergamote"]) {
    assert.ok(masquee.contenu.includes(v), `la réponse affichée contient ${v} : ${masquee.contenu.slice(0, 300)}`);
  }
  assert.ok(!/\[[A-Z_]+_\d+\]/.test(masquee.contenu), "aucun marqueur dans la réponse affichée");
  assert.ok(/^Je pense à [^[]+\.$/.test(masquee.reflexion), `réflexion restaurée : ${masquee.reflexion}`);
  const evtMasquage = masquee.evenements.filter((e) => e.type === "masquage").at(-1);
  assert.ok(evtMasquage && evtMasquage.nombre >= 12 && !evtMasquage.impose, JSON.stringify(evtMasquage));
  assert.ok(!JSON.stringify(masquee.evenements.filter((e) => e.type === "masquage")).includes("Zanzibar"), "l'événement porte des nombres, pas les valeurs");
  ok("interrupteur allumé : question, historique, document joint, passage de la base, liste « toujours masquer » et comptes de l'instance masqués chez le distant ; réponse et réflexion affichées avec les vraies valeurs, marqueurs coupés en flux compris");

  // Contrôle : interrupteur éteint, le distant reçoit le texte tel quel.
  avant = recuDistant.length;
  const claire = await chat(A, { model: DISTANT.uid, tools: false, messages: [{ role: "user", content: "Écris à Philomène Zanzibar, IBAN FR76 3000 6000 0112 3456 7890 189." }] });
  assert.equal(claire.statut, 200);
  assert.ok(recuDistant.slice(avant).join("").includes("Philomène Zanzibar"), "sans l'interrupteur, rien n'est masqué (l'essai n'est pas vide)");
  assert.ok(!claire.evenements.some((e) => e.type === "masquage"));
  // Un modèle de l'instance n'est jamais concerné.
  avant = recuLocal.length;
  const locale = await chat(A, { model: LOCAL.uid, tools: false, masquer: true, messages: [{ role: "user", content: "Écris à Philomène Zanzibar, IBAN FR76 3000 6000 0112 3456 7890 189." }] });
  assert.equal(locale.statut, 200);
  assert.equal(locale.contenu, "Réponse locale.");
  assert.ok(recuLocal.slice(avant).join("").includes("FR76 3000 6000 0112 3456 7890 189"), "le modèle de l'instance reçoit le texte tel quel");
  assert.ok(!locale.evenements.some((e) => e.type === "masquage"));
  ok("contrôles : interrupteur éteint, le distant reçoit le texte ; un modèle de l'instance n'est jamais concerné");

  /* ---- Imposé par l'administratrice ------------------------------------- */
  r = await json(await appel("/helix/anonymisation/instance", A, { impose: true }));
  assert.equal(r.statut, 200);
  assert.equal(r.corps.impose, true);
  avant = recuDistant.length;
  const parBruno = await chat(B, { model: DISTANT.uid, tools: false, messages: [{ role: "user", content: "Rappelle Philomène au 06 12 34 56 78 ou claire.martin@exemple.fr, et salue Alice Essai." }] });
  assert.equal(parBruno.statut, 200);
  const recusB = recuDistant.slice(avant).join("");
  assert.ok(!recusB.includes("06 12 34 56 78") && !recusB.includes("claire.martin@exemple.fr") && !recusB.includes("Alice Essai"), recusB.slice(0, 300));
  assert.ok(recusB.includes("Philomène"), "la liste d'Alice ne vaut que pour Alice");
  assert.ok(parBruno.contenu.includes("06 12 34 56 78") && parBruno.contenu.includes("Alice Essai"), parBruno.contenu);
  assert.equal(parBruno.evenements.filter((e) => e.type === "masquage").at(-1)?.impose, true);
  // Un client de l'API (pas l'écran) : le relais est réécrit, le client reçoit les vraies valeurs.
  avant = recuDistant.length;
  const relais = await appel("/v1/chat/completions", B, { stream: true, model: DISTANT.uid, messages: [{ role: "user", content: "Contact : claire.martin@exemple.fr, IBAN FR76 3000 6000 0112 3456 7890 189." }] });
  const brutRelais = await relais.text();
  assert.equal(relais.status, 200, brutRelais.slice(0, 300));
  const recusRelais = recuDistant.slice(avant).join("");
  assert.ok(recusRelais.includes("[EMAIL_") && !recusRelais.includes("claire.martin@exemple.fr") && !recusRelais.includes("FR76"), recusRelais.slice(0, 300));
  let texteRelais = "";
  for (const l of brutRelais.split("\n")) {
    if (!l.startsWith("data:") || l.includes("[DONE]")) continue;
    try { texteRelais += JSON.parse(l.slice(5)).choices?.[0]?.delta?.content ?? ""; } catch {}
  }
  assert.ok(texteRelais.includes("claire.martin@exemple.fr") && texteRelais.includes("FR76 3000 6000 0112 3456 7890 189") && !/\[[A-Z_]+_\d+\]/.test(texteRelais), texteRelais);
  assert.ok(brutRelais.trim().endsWith("data: [DONE]"), "le flux se termine normalement");
  ok("imposé par l'administratrice : masqué sans interrupteur pour Bruno, à l'écran comme par l'API (relais réécrit) ; sa liste à elle ne vaut que pour elle ; 403 pour un autre");

  /* ---- Noms relevés par le modèle de l'instance -------------------------- */
  r = await json(await appel("/helix/anonymisation/instance", A, { detectionLocale: true }));
  assert.equal(r.corps.detectionLocale, true);
  avant = recuDistant.length;
  const avantLocal = recuLocal.length;
  const gaston = await chat(A, { model: DISTANT.uid, tools: false, messages: [{ role: "user", content: "Gaston Lagaffe a encore égaré le contrat." }] });
  assert.equal(gaston.statut, 200);
  const recusG = recuDistant.slice(avant).join("");
  assert.ok(!recusG.includes("Gaston") && !recusG.includes("Lagaffe"), recusG.slice(0, 300));
  assert.ok(!recusG.includes("relèves les noms"), "la détection ne part jamais chez le distant");
  assert.ok(recuLocal.slice(avantLocal).some((b) => b.includes("relèves les noms") && b.includes("Gaston Lagaffe")), "la détection est faite par le modèle de l'instance");
  assert.ok(gaston.contenu.includes("Gaston Lagaffe"), gaston.contenu);
  assert.ok(/modèle de l'instance : \d+ nom\(s\) relevé\(s\)/.test(journal) && !/Gaston/.test(journal), "le journal dit un nombre, jamais les noms");
  ok("noms relevés par le modèle de l'instance (« Personne Inventée », absente du texte, écartée), jamais par le distant ; restaurés dans la réponse");

  /* ---- Disque, journal, export -------------------------------------------- */
  const fichiers = readdirSync(join(d, "data"), { recursive: true }).map(String).filter((f) => {
    try { return statSync(join(d, "data", f)).isFile(); } catch { return false; }
  });
  for (const f of fichiers) {
    const contenu = readFileSync(join(d, "data", f), "utf8");
    assert.ok(!contenu.includes("Zanzibar") && !contenu.includes("Bergamote") && !contenu.includes("[PERSONNE_"), `${f} : ni la liste en clair, ni un tableau de correspondance`);
  }
  assert.ok(!/Zanzibar|Bergamote|Farandole|claire\.martin|FR76 3000/.test(journal), "le journal de la passerelle ne cite aucune valeur");
  const audit = JSON.stringify((await json(await appel("/helix/audit?limite=1000", A))).corps);
  assert.ok(audit.includes("anonymisation.noms_modifies") && audit.includes("anonymisation.reglage_instance") && !audit.includes("Zanzibar"), "journal d'audit : les actions, pas les noms");
  const exporte = (await json(await appel("/helix/export", A))).corps;
  assert.deepEqual(exporte.masquageNoms, ["Philomène Zanzibar", "Ernestine Bergamote"], "l'export contient la liste d'Alice");
  ok("disque : liste chiffrée, aucun tableau de correspondance ; journaux sans valeur ; export de la liste");

  console.log(`\n${n} essais du masquage avant l'envoi : réussis.`);
} catch (e) {
  if (journal) console.error(journal.slice(-3000));
  throw e;
} finally {
  if (p) {
    const fin = new Promise((okp) => p.once("exit", okp));
    try { process.kill(-p.pid, "SIGTERM"); } catch {}
    await Promise.race([fin, new Promise((okp) => setTimeout(okp, 4000))]);
  }
  for (const s of serveurs) s.close();
  rmSync(d, { recursive: true, force: true });
}
