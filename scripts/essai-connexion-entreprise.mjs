/**
 * Se connecter avec le compte de l'entreprise (24/12/2026),
 * gateway/src/connexionEntreprise.ts, oidc.ts, ldap.ts, reseauEntreprise.ts.
 *
 * Une vraie passerelle jetable, un faux fournisseur OpenID Connect et un faux
 * annuaire LDAP, tous deux en TLS avec une autorité interne. Aucun vrai compte.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, createHmac, createPublicKey, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import https from "node:https";
import net, { createServer } from "node:net";
import tls from "node:tls";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const RACINE = resolve(import.meta.dirname, "..");
const TMP = realpathSync(mkdtempSync(join(tmpdir(), "helix-entreprise-")));
process.env.HELIX_DATA_DIR = join(TMP, "vide");
mkdirSync(process.env.HELIX_DATA_DIR);
const { fabriquerAutoSigne } = await import("../gateway/src/certificat.ts");
const { verifierJeton } = await import("../gateway/src/oidc.ts");
const { identiteOidc } = await import("../gateway/src/connexionEntreprise.ts");
const { echapperDn, echapperFiltre, encoderFiltre, LiaisonLdap } = await import("../gateway/src/ldap.ts");
const { adresseInterdite, echangerJson } = await import("../gateway/src/reseauEntreprise.ts");
const { depuisBase32, hotp, pasCourant } = await import("../gateway/src/totp.ts");

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const ecouter = (s, port = 0) => new Promise((ok) => s.listen(port, "127.0.0.1", () => ok(s.address().port)));
let n = 0;
const ok = (nom) => { n++; console.log("ok  " + nom); };
const aFermer = [];
const b64 = (v) => Buffer.from(typeof v === "string" || Buffer.isBuffer(v) ? v : JSON.stringify(v)).toString("base64url");
const certificat = fabriquerAutoSigne("Autorite Essai", ["localhost"], ["127.0.0.1"]);
const AUTORITE = certificat.cert ?? certificat.certificat;
const TLS = { cert: AUTORITE, key: certificat.key ?? certificat.cle };

/* ------------------------- le faux fournisseur OpenID ------------------------- */

const rsa = (kid) => { const p = generateKeyPairSync("rsa", { modulusLength: 2048 }); return { kid, prive: p.privateKey, jwk: { ...p.publicKey.export({ format: "jwk" }), kid, use: "sig", alg: "RS256" } }; };
const ec = (() => { const p = generateKeyPairSync("ec", { namedCurve: "P-256" }); return { kid: "ec", prive: p.privateKey, jwk: { ...p.publicKey.export({ format: "jwk" }), kid: "ec", use: "sig" } }; })();
const intruse = rsa("k1");
const F = { cles: [rsa("k1"), ec], codes: new Map(), secret: randomBytes(18).toString("base64url"), decouverte: {}, redirige: false, enorme: false, echanges: 0 };
function jetonDe(revendications, { alg = "RS256", cle = F.cles[0], entete = {} } = {}) {
  const t = `${b64({ alg, kid: cle.kid, typ: "JWT", ...entete })}.${b64(revendications)}`;
  if (alg === "none") return `${t}.`;
  if (alg === "HS256") return `${t}.${createHmac("sha256", createPublicKey({ format: "jwk", key: cle.jwk }).export({ type: "spki", format: "pem" })).update(t).digest("base64url")}`;
  return `${t}.${sign("sha256", Buffer.from(t), alg === "ES256" ? { key: cle.prive, dsaEncoding: "ieee-p1363" } : cle.prive).toString("base64url")}`;
}
const fournisseur = https.createServer(TLS, (req, res) => {
  const rendre = (v, statut = 200) => { res.writeHead(statut, { "Content-Type": "application/json" }); res.end(JSON.stringify(v)); };
  if (F.redirige) { res.writeHead(302, { Location: "https://169.254.169.254/latest/meta-data" }); return res.end(); }
  if (F.enorme) { res.writeHead(200); return res.end("x".repeat(2_000_000)); }
  if (req.url === "/.well-known/openid-configuration") return rendre({ issuer: F.emetteur, authorization_endpoint: `${F.emetteur}/autoriser`, token_endpoint: `${F.emetteur}/jeton`, jwks_uri: `${F.emetteur}/cles`, ...F.decouverte });
  if (req.url === "/cles") return rendre({ keys: F.cles.map((c) => c.jwk) });
  if (req.url === "/jeton" && req.method === "POST") {
    let corps = "";
    req.on("data", (d) => { corps += d; });
    req.on("end", () => {
      F.echanges++;
      const p = new URLSearchParams(corps);
      if (req.headers.authorization !== `Basic ${Buffer.from(`helix-essai:${encodeURIComponent(F.secret)}`).toString("base64")}`) return rendre({ error: "invalid_client" }, 401);
      const c = F.codes.get(p.get("code"));
      F.codes.delete(p.get("code"));
      if (!c || createHash("sha256").update(p.get("code_verifier") ?? "").digest("base64url") !== c.defi || p.get("redirect_uri") !== c.redirection) return rendre({ error: "invalid_grant" }, 400);
      rendre({ access_token: "inutile", token_type: "Bearer", id_token: c.jeton });
    });
    return;
  }
  rendre({}, 404);
});
F.emetteur = `https://localhost:${await ecouter(fournisseur)}`;
aFermer.push(fournisseur);

/** La personne se connecte chez le fournisseur : rend l'adresse où son navigateur est renvoyé. */
function seConnecter(url, revendications = {}, signature = {}, forger = (x) => x) {
  const u = new URL(url).searchParams;
  assert.equal(u.get("code_challenge_method"), "S256");
  const ici = Math.floor(Date.now() / 1000);
  const code = randomBytes(16).toString("base64url");
  const jeton = jetonDe({ iss: F.emetteur, aud: "helix-essai", sub: "sujet-lea", iat: ici, exp: ici + 300, nonce: u.get("nonce"), name: "Léa Entreprise", email: "lea@entreprise.test", email_verified: true, ...revendications }, signature);
  F.codes.set(code, { defi: u.get("code_challenge"), redirection: u.get("redirect_uri"), jeton: forger(jeton) });
  return `${u.get("redirect_uri")}?${new URLSearchParams({ code, state: u.get("state") })}`;
}

/* ----------------------------- le faux annuaire ------------------------------ */

const tlv = (e, ...c) => { const b = Buffer.concat(c); const l = b.length; return Buffer.concat([Buffer.from(l < 128 ? [e, l] : [e, 0x82, l >> 8, l & 255]), b]); };
const chaine = (v, e = 4) => tlv(e, Buffer.from(v));
function elements(b) {
  const r = [];
  for (let i = 0; i < b.length; ) {
    let l = b[i + 1], d = i + 2;
    if (l & 128) { const k = l & 127; l = b.readUIntBE(d, k); d += k; }
    r.push({ e: b[i], v: b.subarray(d, d + l) });
    i = d + l;
  }
  return r;
}
const LECTURE = "cn=lecture,dc=entreprise,dc=test";
const guid = (x) => createHash("md5").update(x).digest();
const personne = (uid, nom, mdp, plus = {}) => ({ dn: `cn=${nom},ou=gens,dc=entreprise,dc=test`, mdp, a: { objectClass: ["person"], uid: [uid], cn: [nom], displayName: [nom], mail: [`${uid}@entreprise.test`], objectGUID: [guid(uid)], ...plus } });
const EQUIPE = "cn=Equipe Helix,ou=groupes,dc=entreprise,dc=test";
const A = { mode: "normal", vides: 0, demandes: 0, clair: [], lectureMdp: randomBytes(15).toString("base64url"), gens: [] };
const mdpJean = `Jean-${randomBytes(9).toString("base64url")}`;
A.gens = [personne("jean", "Jean Dupont", mdpJean, { memberOf: [EQUIPE] }), personne("nour", "Nour Petit", `${mdpJean}n`), personne("parti", "Paul Parti", `${mdpJean}p`, { memberOf: [EQUIPE], userAccountControl: ["514"] })];
function convient(f, p) {
  const val = (nom) => p.a[Object.keys(p.a).find((k) => k.toLowerCase() === nom.toString().toLowerCase())] ?? [];
  if (f.e === 0xa0) return elements(f.v).every((x) => convient(x, p));
  if (f.e === 0xa1) return elements(f.v).some((x) => convient(x, p));
  if (f.e === 0xa2) return !convient(elements(f.v)[0], p);
  if (f.e === 0x87) return val(f.v).length > 0;
  if (f.e === 0xa3) { const [a, v] = elements(f.v); return val(a.v).some((x) => (Buffer.isBuffer(x) ? x.equals(v.v) : x.toLowerCase() === v.v.toString().toLowerCase())); }
  return false;
}
const HOSTILES = [
  Buffer.from([0x30, 0x84, 0xff, 0xff, 0xff, 0xff]), // 4 Go annoncés
  Buffer.from([0x30, 0x80, 0, 0]), // longueur indéfinie
  Buffer.from([0x30, 0x88, 1, 1, 1, 1, 1, 1, 1, 1]),
  Buffer.from([0x30, 0x05, 0x02, 0x01, 0x01, 0x61, 0x7f]), // un élément qui sort du message
  Buffer.concat([Buffer.from([0x30, 0x82, 0x0f, 0xa0]), Buffer.alloc(4000, 0x30)]), // poupées russes
  tlv(0x30, Buffer.from([2, 1, 99]), tlv(0x61, Buffer.from([0x0a, 1, 0, 4, 0, 4, 0]))), // le « oui » d'une autre demande
  Buffer.from("HTTP/1.1 200 OK\r\n\r\n"),
];
function servir(s, chiffre) {
  let tampon = Buffer.alloc(0);
  let lie = false;
  s.on("error", () => {});
  s.on("data", (d) => {
    if (!chiffre) A.clair.push(d);
    tampon = Buffer.concat([tampon, d]);
    while (tampon.length > 2) {
      let l = tampon[1], q = 2;
      if (l & 128) { const k = l & 127; l = tampon.readUIntBE(2, k); q += k; }
      if (tampon.length < q + l) return;
      const [id, op] = elements(tampon.subarray(q, q + l));
      tampon = tampon.subarray(q + l);
      A.demandes++;
      if (A.mode === "muet") return;
      if (typeof A.mode === "number") return void s.write(HOSTILES[A.mode]);
      const rendre = (e, code, detail = "") => s.write(tlv(0x30, tlv(2, id.v), tlv(e, tlv(0x0a, Buffer.from([code])), chaine(""), chaine(detail))));
      if (op.e === 0x77) {
        if (A.mode === "sans-tls") { rendre(0x78, 2); continue; }
        s.removeAllListeners("data");
        rendre(0x78, 0);
        servir(new tls.TLSSocket(s, { isServer: true, ...TLS }), true);
        return;
      }
      if (op.e === 0x60) {
        const [, dn, mdp] = elements(op.v);
        // Comme un vrai annuaire : sans mot de passe, c'est un visiteur anonyme, et c'est « oui ».
        if (mdp.v.length === 0) { A.vides++; rendre(0x61, 0); continue; }
        const p = A.gens.find((x) => x.dn === dn.v.toString());
        lie = (dn.v.toString() === LECTURE && mdp.v.toString() === A.lectureMdp) || (p !== undefined && p.mdp === mdp.v.toString());
        rendre(0x61, lie ? 0 : 49, lie ? "" : p?.expire ? "AcceptSecurityContext error, data 532, v4563" : "data 52e");
        continue;
      }
      if (op.e === 0x63) {
        const c = elements(op.v);
        if (!lie) { rendre(0x65, 50); continue; }
        const trouves = A.gens.filter((p) => convient(c[6], p));
        for (const p of trouves) s.write(tlv(0x30, tlv(2, id.v), tlv(0x64, chaine(p.dn), tlv(0x30, ...Object.entries(p.a).map(([k, v]) => tlv(0x30, chaine(k), tlv(0x31, ...v.map((x) => chaine(x)))))))));
        rendre(0x65, 0);
      }
    }
  });
}
const ldaps = tls.createServer(TLS, (s) => servir(s, true));
ldaps.on("tlsClientError", () => {});
const ldapClair = net.createServer((s) => servir(s, false));
const [portLdaps, portLdap] = [await ecouter(ldaps), await ecouter(ldapClair)];
aFermer.push(ldaps, ldapClair);

/* ------------------------------- la passerelle -------------------------------- */

const donnees = join(TMP, "donnees");
for (const x of ["donnees", "maison", "espace", "interface"]) mkdirSync(join(TMP, x));
writeFileSync(join(TMP, "interface/index.html"), "<!doctype html><title>essai</title>");
writeFileSync(join(TMP, "profil.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false, backends: [{ id: "exo", enabled: false }, { id: "lmstudio", enabled: false }] }));
const port = await portLibre();
const G = `http://127.0.0.1:${port}`;
let p, sortie = "";
async function lancer(env = {}) {
  p = spawn(process.execPath, [process.env.HELIX_ESSAI_PASSERELLE ?? join(RACINE, "gateway/src/index.ts")], {
    cwd: RACINE,
    env: { ...process.env, HOME: join(TMP, "maison"), USERPROFILE: join(TMP, "maison"), HELIX_DATA_DIR: donnees, HELIX_CONFIG: join(TMP, "profil.json"), HELIX_WORKSPACE: join(TMP, "espace"), HELIX_GATEWAY_PORT: String(port), HELIX_GATEWAY_HOST: "127.0.0.1", HELIX_LMSTUDIO_URL: "http://127.0.0.1:9/v1", HELIX_EXO_URL: "http://127.0.0.1:9/v1", HELIX_SANS_MISE_A_JOUR: "1", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { sortie += d; if (process.env.HELIX_ESSAI_JOURNAL) process.stderr.write(d); });
  p.finie = new Promise((r) => p.once("exit", r));
  for (let i = 0; i < 200; i++) { try { await fetch(`${G}/health`); return; } catch { await attendre(50); } }
  throw new Error("la passerelle ne démarre pas");
}
const arreter = async () => { p.kill(); await p.finie; };
const jeton = () => readFileSync(join(donnees, "instance-token"), "utf8").trim();
async function appel(chemin, corps, seance, entetes = {}) {
  const r = await fetch(`${G}/helix/${chemin}`, {
    method: corps ? "POST" : "GET", redirect: "manual",
    headers: { Authorization: `Bearer ${jeton()}`, "Content-Type": "application/json", "X-Helix-Langue": "fr", ...(seance ? { "X-Helix-Session": seance } : {}), ...entetes },
    ...(corps ? { body: JSON.stringify(corps) } : {}),
  });
  const texte = await r.text();
  let json = {};
  try { json = JSON.parse(texte); } catch { /* une page */ }
  return { statut: r.status, corps: json, texte, cookie: r.headers.get("set-cookie") };
}
const comme = (attendu, r, quoi = "") => { assert.equal(r.statut, attendu, `${quoi} ${r.texte.slice(0, 400)}`); return r; };
const E = (sous, corps, seance, entetes) => appel(`entreprise${sous ? `/${sous}` : ""}`, corps, seance, entetes);
/** Le navigateur revient sur l'instance. */
async function revenir(adresse, cookie) {
  const u = new URL(adresse);
  const r = await fetch(`${G}${u.pathname}${u.search}`, { headers: cookie ? { cookie } : {} });
  return { statut: r.status, texte: await r.text() };
}
/** Tout le tour, depuis une fenêtre sur la machine de l'instance. */
async function tour(revendications, signature, forger) {
  const c = comme(200, await E("commencer", {}));
  await revenir(seConnecter(c.corps.url, revendications, signature, forger));
  return E("suivre", { demande: c.corps.demande, poste: "Essai" });
}

const debutEssai = Date.now();
try {
  /* ---- Les règles seules ------------------------------------------------------ */
  const ici = Math.floor(Date.now() / 1000);
  const base = { iss: "https://f.test", aud: "c", sub: "s", iat: ici, exp: ici + 300, nonce: "N" };
  const cles = F.cles.map((c) => c.jwk);
  const v = (plus = {}, s = {}, forger = (x) => x) => { const r = verifierJeton(forger(jetonDe({ ...base, ...plus }, s)), cles, { emetteurs: ["https://f.test"], clientId: "c", nonce: "N" }); return r.ok ? "ok" : r.raison; };
  assert.equal(v(), "ok");
  assert.equal(v({}, { alg: "ES256", cle: ec }), "ok");
  assert.equal(v({ aud: ["c", "d"], azp: "c" }), "ok");
  for (const [quoi, raison, ...args] of [
    ["signature d'une autre clé", "signature", {}, { cle: intruse }],
    ["alg none", "forme", {}, { alg: "none" }],
    ["alg none avec signature", "algorithme", {}, { alg: "none" }, (x) => `${x}AAAA`],
    ["clé publique comme secret HS256", "algorithme", {}, { alg: "HS256" }],
    ["clé RSA annoncée ES256", "cle-inconnue", {}, { entete: { alg: "ES256" } }],
    ["clé jointe au jeton", "signature", {}, { cle: intruse, entete: { jwk: intruse.jwk } }],
    ["extension critique inconnue", "forme", {}, { entete: { crit: ["x"] } }],
    ["autre émetteur", "iss", { iss: "https://autre.test" }],
    ["autre application", "aud", { aud: "d" }],
    ["plusieurs applications sans azp", "azp", { aud: ["c", "d"] }],
    ["azp d'une autre", "azp", { azp: "d" }],
    ["expiré", "exp", { exp: ici - 120 }],
    ["sans exp", "exp", { exp: undefined }],
    ["venu du futur", "iat", { iat: ici + 600, exp: ici + 900 }],
    ["trop vieux", "iat", { iat: ici - 3600 }],
    ["autre nonce", "nonce", { nonce: "M" }],
    ["sans nonce", "nonce", { nonce: undefined }],
    ["sans sujet", "sub", { sub: "" }],
    ["corps changé après signature", "signature", {}, {}, (x) => { const [a, , c] = x.split("."); return `${a}.${b64({ ...base, sub: "admin" })}.${c}`; }],
  ]) assert.equal(v(...args), raison, quoi);
  ok("jeton d'identité : signature, alg none, HS256 avec la clé publique, iss, aud, azp, exp, iat, nonce");

  const TENANT = "11111111-2222-3333-4444-555555555555";
  const commun = { active: true, nom: "x", entree: "auto", correspondances: [], domaines: [], revendicationGroupes: "groups", clientId: "c" };
  const ms = (plus, r = {}) => identiteOidc({ ...commun, genre: "microsoft", emetteur: `https://login.microsoftonline.com/${TENANT}/v2.0`, tenant: TENANT, ...r }, { iss: "i", sub: "s", tid: TENANT, name: "A", ...plus });
  assert.equal(ms({}).exclu, null);
  assert.ok(ms({ tid: "99999999-2222-3333-4444-555555555555" }).exclu, "tenant étranger");
  assert.ok(ms({ tid: undefined }).exclu, "sans tenant");
  assert.equal(ms({ email: "chef@entreprise.test" }).adresseVerifiee, false, "Microsoft n'atteste pas email");
  assert.equal(ms({ email: "chef@entreprise.test", xms_edov: true }).adresseVerifiee, true);
  assert.ok(ms({ acct: 1 }).invite && ms({ idp: "live.com" }).invite);
  assert.ok(ms({}, { groupeRequis: "g" }).exclu, "groupes absents : refus");
  assert.ok(ms({ groups: ["h"] }, { groupeRequis: "g" }).exclu);
  assert.equal(ms({ groups: ["g"] }, { groupeRequis: "g" }).exclu, null);
  const go = (plus) => identiteOidc({ ...commun, genre: "google", emetteur: "https://accounts.google.com", domaines: ["entreprise.test"] }, { iss: "i", sub: "s", email: "a@entreprise.test", email_verified: true, ...plus }).exclu;
  assert.equal(go({ hd: "entreprise.test" }), null);
  assert.ok(go({}), "compte Google personnel, même adresse");
  assert.ok(go({ hd: "autre.test" }));
  ok("Microsoft : organisation (tid) ; Google : organisation (hd) ; adresse Microsoft jamais crue ; invités à part");

  for (const ip of ["169.254.169.254", "::ffff:169.254.169.254", "0.0.0.0", "100.100.100.200", "fd00:ec2::254", "fe80::1", "64:ff9b::a9fe:a9fe", "224.0.0.1"]) assert.ok(adresseInterdite(ip), ip);
  for (const ip of ["10.0.0.5", "192.168.1.2", "127.0.0.1", "8.8.8.8", "fd12::1"]) assert.ok(!adresseInterdite(ip), ip);
  await assert.rejects(echangerJson("https://169.254.169.254/latest/meta-data"), /réserv|reserved/i);
  await assert.rejects(echangerJson("http://localhost/"), { statut: 400 });
  await assert.rejects(echangerJson(`${F.emetteur}/cles`, { autorite: AUTORITE, plusProche: 2 }), { statut: 400 }, "un fournisseur d'Internet n'envoie pas vers l'interne");
  await assert.rejects(echangerJson(`${F.emetteur}/cles`), /certificat/i);
  F.redirige = true;
  await assert.rejects(echangerJson(`${F.emetteur}/cles`, { autorite: AUTORITE }));
  F.redirige = false; F.enorme = true;
  await assert.rejects(echangerJson(`${F.emetteur}/cles`, { autorite: AUTORITE }));
  F.enorme = false;
  ok("métadonnées, http, redirection, corps démesuré, certificat inconnu : refusés ; réseau privé admis");

  assert.equal(echapperFiltre("*)(uid=*\\\0"), "\\2a\\29\\28uid=\\2a\\5c\\00");
  assert.equal(echapperDn(' a,b="#+ '), "\\20a\\2cb\\3d\\22\\23\\2b\\20");
  for (const f of ["", "(", "uid=x", "(uid=x", "(uid=x))", "(&)", "(!(a=1)(b=2))", "(uid=\\zz)", `${"(!".repeat(12)}(a=1)${")".repeat(12)}`]) assert.throws(() => encoderFiltre(f), f);
  encoderFiltre("(&(objectClass=*)(cn=a*b*c)(x>=1)(userAccountControl:1.2.840.113556.1.4.803:=2))");
  const serveur = { hote: "localhost", port: portLdaps, securite: "ldaps", autorite: AUTORITE };
  for (let i = 0; i < HOSTILES.length; i++) {
    A.mode = i;
    const l = await LiaisonLdap.ouvrir(serveur);
    const t0 = Date.now();
    await assert.rejects(l.sePresenter("cn=x", "y"), undefined, `BER hostile ${i}`);
    assert.ok(Date.now() - t0 < 2000, `BER hostile ${i} : refusé tout de suite`);
    l.fermer();
  }
  A.mode = "muet";
  const t0 = Date.now();
  await assert.rejects((async () => { const l = await LiaisonLdap.ouvrir(serveur); await l.sePresenter("cn=x", "y"); })());
  assert.ok(Date.now() - t0 < 9500);
  A.mode = "normal";
  await assert.rejects(LiaisonLdap.ouvrir({ ...serveur, autorite: undefined }), /certificat/i);
  await assert.rejects(LiaisonLdap.ouvrir({ ...serveur, port: 9 }));
  A.mode = "sans-tls";
  await assert.rejects(LiaisonLdap.ouvrir({ ...serveur, port: portLdap, securite: "starttls" }), /StartTLS/);
  A.mode = "normal";
  A.clair = [];
  const st = await LiaisonLdap.ouvrir({ ...serveur, port: portLdap, securite: "starttls" });
  assert.equal((await st.sePresenter(LECTURE, A.lectureMdp)).ok, true);
  assert.equal((await st.sePresenter(LECTURE, "")).ok, false);
  st.fermer();
  assert.ok(!Buffer.concat(A.clair).includes(A.lectureMdp), "rien en clair avant StartTLS");
  assert.equal(A.vides, 0);
  ok("annuaire : échappements, BER hostile, serveur muet, certificat inconnu, StartTLS sans repli, rien en clair");

  /* ---- Réglage ------------------------------------------------------------------ */
  await lancer({ HELIX_ESSAI_RELECTURE_ANNUAIRE_MS: "700" });
  const mdp = `Essai-${randomBytes(12).toString("base64url")}-9a`;
  const creer = async (fullName, email, par) => comme(200, await appel("auth/create", { fullName, email, password: mdp }, par)).corps;
  let admin = (await creer("Camille Admin", "camille@entreprise.test")).session.token;
  const invite = await creer("Alix Locale", "alix@entreprise.test", admin);
  const alix = comme(200, await appel("auth/mot-de-passe-provisoire", { accountId: invite.account.id, password: mdp, nouveau: `${mdp}n` })).corps.session.token;
  const eteint = comme(200, await E(""));
  assert.deepEqual(eteint.corps, { oidc: null, annuaire: null }, "éteint par défaut");
  comme(409, await E("commencer", {}));
  comme(409, await E("annuaire", { identifiant: "jean", motDePasse: mdpJean }));
  comme(401, await E("reglages"));
  comme(403, await E("reglages", undefined, alix));
  comme(403, await E("regler", { mode: "oidc" }, alix));
  const oidc = { mode: "oidc", genre: "autre", nom: "Entreprise Essai", emetteur: F.emetteur, clientId: "helix-essai", clientSecret: F.secret, entree: "demande", domaines: ["entreprise.test"], autorite: AUTORITE, motDePasse: mdp };
  comme(403, await E("regler", { ...oidc, motDePasse: "faux" }, admin), "mot de passe redemandé");
  for (const x of [
    { genre: "microsoft", tenant: "common" }, { genre: "microsoft", tenant: "organizations" }, { genre: "microsoft", tenant: "9188040d-6c67-4c5b-b112-36a304b66dad" }, { genre: "microsoft" },
    { genre: "google", domaines: [] }, { genre: "google", domaines: ["gmail.com"] },
    { emetteur: "https://login.microsoftonline.com/common/v2.0" }, { emetteur: "https://accounts.google.com" }, { emetteur: "http://localhost" },
    { entree: "auto", domaines: [] }, { autorite: "pas un certificat" }, { adresse: "http://helix.test" },
  ]) comme(400, await E("regler", { ...oidc, ...x }, admin), JSON.stringify(x));
  const regle = comme(200, await E("regler", oidc, admin));
  assert.ok(!regle.texte.includes(F.secret) && regle.corps.oidc.secretPose === true && regle.corps.oidc.active === false);
  assert.deepEqual(regle.corps.retours, [`http://localhost:${port}/helix/entreprise/retour`]);
  const fichier = readFileSync(join(donnees, "connexion-entreprise.json"), "utf8");
  assert.ok(!fichier.includes(F.secret) && !fichier.includes("helix-essai"), "réglage chiffré sur le disque");
  comme(400, await E("regler", { ...oidc, emetteur: "https://autre.test", clientSecret: "" }, admin), "secret jamais envoyé à une autre adresse");
  comme(409, await E("activer", { mode: "oidc", active: true, motDePasse: mdp }, admin), "pas d'allumage sans essai");
  F.decouverte = { issuer: "https://autre.test" };
  comme(502, await E("essayer", { mode: "oidc" }, admin), "émetteur qui n'est pas celui du réglage");
  F.decouverte = {};
  const essai = comme(200, await E("essayer", { mode: "oidc" }, admin)).corps;
  await revenir(seConnecter(essai.url));
  comme(410, await E("suivre", { demande: essai.demande }, alix), "le résultat de l'essai n'est que pour qui l'a lancé");
  const bilan = comme(200, await E("suivre", { demande: essai.demande }, admin)).corps;
  assert.ok(bilan.etat === "essai" && bilan.identite.nom === "Léa Entreprise" && !bilan.session);
  comme(200, await E("activer", { mode: "oidc", active: true, motDePasse: mdp }, admin));
  assert.deepEqual((await E("")).corps.oidc, { nom: "Entreprise Essai" });
  ok("réglage : administrateur et mot de passe, réglages ouverts à tous refusés, secret chiffré et jamais rendu, essai avant d'allumer");

  /* ---- OpenID Connect : première connexion ------------------------------------------ */
  let r = comme(200, await tour());
  assert.ok(r.corps.etat === "demande" && !r.corps.session, "première connexion : demande");
  r = comme(200, await tour({ sub: "usurpateur", email: "camille@entreprise.test", name: "Camille Admin" }));
  assert.ok(r.corps.etat === "demande", "l'adresse de l'administrateur n'ouvre pas son compte");
  let demandes = (await E("reglages", undefined, admin)).corps.demandes;
  assert.equal(demandes.length, 2);
  const [dLea, dFaux] = ["lea@entreprise.test", "camille@entreprise.test"].map((m) => demandes.find((d) => d.email === m).id);
  comme(409, await E("demandes", { id: dFaux, accepter: true }, admin), "adresse déjà prise");
  const idAdmin = (await appel("data/accounts", undefined, admin)).corps.value.find((c) => c.email === "camille@entreprise.test").id;
  comme(403, await E("demandes", { id: dFaux, accepter: true, compte: idAdmin, motDePasse: mdp }, admin), "jamais vers un administrateur");
  comme(400, await E("demandes", { id: dFaux, accepter: true, compte: invite.account.id }, admin), "rattacher redemande le mot de passe");
  comme(200, await E("demandes", { id: dFaux, accepter: false }, admin));
  comme(200, await E("demandes", { id: dLea, accepter: true }, admin));
  r = comme(200, await tour());
  const lea = r.corps.session.token;
  const idLea = r.corps.account.id;
  assert.ok(r.corps.account.entrepriseSeule === true && !("entreprise" in r.corps.account) && !r.corps.jeton);
  assert.ok(new Date(r.corps.session.expiresAt).getTime() < Date.now() + 12.1 * 3600_000, "séance de douze heures au plus");
  assert.equal((await tour()).corps.account.id, idLea, "la même personne, le même compte");
  assert.equal((await tour({ email: "nouvelle@entreprise.test" })).corps.account.id, idLea, "l'adresse change, pas le compte");
  ok("première connexion par demande ; le compte tient à l'identifiant, jamais à l'adresse");

  const refuse = async (quoi, ...args) => { const x = await tour(...args); assert.ok(x.statut === 403 && !x.corps.session, `${quoi} ${x.texte}`); };
  await refuse("signature fausse", {}, { cle: intruse });
  await refuse("alg none", {}, { alg: "none" });
  await refuse("HS256 avec la clé publique", {}, { alg: "HS256" });
  await refuse("aud", { aud: "autre" });
  await refuse("iss", { iss: "https://autre.test" });
  await refuse("nonce", { nonce: "autre" });
  await refuse("mail non vérifié", { sub: "x1", email_verified: false });
  await refuse("autre domaine", { sub: "x2", email: "x@ailleurs.test" });
  F.cles = [rsa("k2"), ec];
  comme(200, await tour(), "clés renouvelées par le fournisseur");
  ok("contre l'instance : signature, alg, aud, iss, nonce, mail non vérifié, domaine étranger ; rotation des clés");

  /* ---- OpenID Connect : le retour ------------------------------------------------------ */
  let c = comme(200, await E("commencer", {})).corps;
  let adresse = seConnecter(c.url);
  const avant = F.echanges;
  assert.equal((await revenir(adresse.replace(/state=[^&]*/, "state=faux"))).statut, 400);
  assert.equal(F.echanges, avant, "state inconnu : aucun échange");
  assert.equal((await revenir(`${adresse}&iss=https%3A%2F%2Fautre.test`)).statut, 400, "réponse signée d'un autre nom");
  comme(403, await E("suivre", { demande: c.demande }));
  c = comme(200, await E("commencer", {})).corps;
  adresse = seConnecter(c.url);
  assert.equal((await E("suivre", { demande: c.demande })).corps.etat, "attente");
  const doubles = await Promise.all([revenir(adresse), revenir(adresse), revenir(adresse)]);
  assert.equal(doubles.filter((x) => x.statut === 200).length, 1, "un seul retour accepté, même simultanés");
  assert.ok(!doubles.some((x) => /session|token/i.test(x.texte)), "rien à lire dans la page");
  comme(410, await E("suivre", { demande: "autre-poste" }), "un autre poste ne reçoit rien");
  comme(410, await E("suivre", { demande: new URL(c.url).searchParams.get("state") }), "le lien ne donne pas la séance");
  comme(200, await E("suivre", { demande: c.demande }));
  comme(410, await E("suivre", { demande: c.demande }), "une seule séance");
  assert.equal((await revenir(adresse)).statut, 400, "code rejoué");
  comme(403, await E("commencer", {}, undefined, { Origin: "https://pirate.test" }), "page d'un autre site");
  comme(401, await E("commencer", {}, undefined, { Authorization: "Bearer faux" }));
  ok("retour : state, code rejoué, autre poste, page étrangère ; aucune séance dans une adresse");

  // Une fenêtre qui n'est pas sur la machine de l'instance.
  const loin = { Origin: "helix://app", "X-Forwarded-For": "203.0.113.9" };
  comme(409, await E("commencer", {}, undefined, loin), "sans adresse https");
  comme(200, await E("regler", { ...oidc, clientSecret: "", adresse: "https://helix.entreprise.test" }, admin));
  assert.ok((await E("")).corps.oidc, "une adresse de retour ne redemande pas l'essai");
  c = comme(200, await E("commencer", {}, undefined, loin));
  assert.match(c.cookie, /HttpOnly; Secure; SameSite=Lax/);
  adresse = seConnecter(c.corps.url);
  assert.ok(adresse.startsWith("https://helix.entreprise.test/helix/entreprise/retour?"));
  let page = await revenir(adresse);
  const code = /(\d{3}) (\d{3})/.exec(page.texte);
  assert.ok(code, "un navigateur inconnu lit un code");
  assert.equal((await E("suivre", { demande: c.corps.demande }, undefined, loin)).corps.etat, "code", "le lien envoyé à une victime ne suffit pas");
  assert.equal((await E("suivre", { demande: c.corps.demande, code: "abcdef" }, undefined, loin)).corps.faux, true);
  assert.ok(comme(200, await E("suivre", { demande: c.corps.demande, code: `${code[1]} ${code[2]}` }, undefined, loin)).corps.session);
  c = comme(200, await E("commencer", {}, undefined, loin));
  await revenir(seConnecter(c.corps.url));
  for (let i = 0; i < 4; i++) await E("suivre", { demande: c.corps.demande, code: "abcdef" });
  comme(403, await E("suivre", { demande: c.corps.demande, code: "abcdef" }), "cinq codes faux : terminé");
  comme(410, await E("suivre", { demande: c.corps.demande }));
  c = comme(200, await E("commencer", {}, undefined, loin));
  page = await revenir(seConnecter(c.corps.url), c.cookie.split(";")[0]);
  assert.ok(!/\d{3} \d{3}/.test(page.texte));
  assert.ok(comme(200, await E("suivre", { demande: c.corps.demande })).corps.session, "le même navigateur : pas de code");
  ok("poste distant : témoin du navigateur, ou code à recopier (cinq essais) ; un lien envoyé à quelqu'un ne vole rien");

  /* ---- Un compte de l'entreprise n'a pas d'autre porte ------------------------------------ */
  comme(409, await appel("auth/premier-mot-de-passe", { accountId: idLea, password: `${mdp}x` }));
  r = comme(409, await appel("auth/verify", { accountId: idLea, password: mdp }));
  assert.equal(r.corps.error.code, "compte-entreprise");
  comme(409, await appel("auth/reinitialiser", { accountId: idLea, motDePasse: mdp, password: mdp }, admin));
  comme(403, await appel("auth/profil", { email: "autre@entreprise.test" }, lea));
  comme(403, await E("reglages", undefined, lea), "jamais administrateur");
  comme(403, await E("delier", { motDePasse: "x" }, lea));
  c = comme(200, await E("confirmer", {}, lea)).corps;
  assert.equal(new URL(c.url).searchParams.get("prompt"), "login");
  await revenir(seConnecter(c.url, { auth_time: ici - 7200 }));
  comme(403, await E("suivre", { demande: c.demande }, lea), "connexion ancienne : ne confirme rien");
  c = comme(200, await E("confirmer", {}, lea)).corps;
  await revenir(seConnecter(c.url, { sub: "quelqu-un", auth_time: ici }));
  comme(403, await E("suivre", { demande: c.demande }, lea), "un autre compte ne confirme pas");
  c = comme(200, await E("confirmer", {}, lea)).corps;
  await revenir(seConnecter(c.url, { auth_time: Math.floor(Date.now() / 1000) }));
  const preuve = comme(200, await E("suivre", { demande: c.demande }, lea)).corps.code;
  comme(409, await E("delier", { motDePasse: preuve }, lea), "code admis à la place du mot de passe, mais compte sans autre porte");
  comme(403, await E("delier", { motDePasse: preuve }, lea), "code à usage unique");
  ok("compte de l'entreprise : ni premier mot de passe, ni réinitialisation, ni administration ; code de confirmation à usage unique");

  /* ---- Relier un compte existant ------------------------------------------------------------ */
  comme(403, await E("relier", { mode: "oidc", motDePasse: "faux" }, alix));
  c = comme(200, await E("relier", { mode: "oidc", motDePasse: `${mdp}n` }, alix)).corps;
  await revenir(seConnecter(c.url));
  comme(409, await E("suivre", { demande: c.demande }, alix), "déjà le compte de Léa");
  c = comme(200, await E("relier", { mode: "oidc", motDePasse: `${mdp}n` }, alix)).corps;
  await revenir(seConnecter(c.url, { sub: "sujet-alix", email: "alix@entreprise.test" }));
  comme(410, await E("suivre", { demande: c.demande }, lea));
  assert.equal(comme(200, await E("suivre", { demande: c.demande }, alix)).corps.etat, "relie");
  assert.equal((await tour({ sub: "sujet-alix" })).corps.account.id, invite.account.id);
  comme(200, await appel("auth/verify", { accountId: invite.account.id, password: `${mdp}n` }), "le mot de passe local reste");

  // Double authentification : elle reste demandée.
  const prep = comme(200, await appel("auth/deux-facteurs/preparer", { password: `${mdp}n`, motDePasse: `${mdp}n` }, alix)).corps;
  const totp = () => hotp(depuisBase32(prep.secret), pasCourant());
  const { codesDeSecours } = comme(200, await appel("auth/deux-facteurs/activer", { code: totp(), password: `${mdp}n`, motDePasse: `${mdp}n` }, alix)).corps;
  r = await tour({ sub: "sujet-alix" });
  assert.ok(r.corps.error?.code === "deux-facteurs-requis" && r.corps.defi && !r.corps.session, r.texte);
  comme(200, await E("delier", { motDePasse: `${mdp}n`, code: hotp(depuisBase32(prep.secret), pasCourant() + 1) }, alix));
  assert.equal((await tour({ sub: "sujet-alix" })).corps.etat, "demande", "délié : plus d'accès par là");
  ok("relier : les deux identités prouvées, un compte d'entreprise pour un seul compte ; double authentification toujours demandée");

  /* ---- Annuaire ------------------------------------------------------------------------------- */
  // Une séance neuve : la limite de débit se compte par séance.
  admin = comme(200, await appel("auth/verify", { accountId: idAdmin, password: mdp })).corps.session.token;
  const groupe = comme(200, await appel("groupes", { nom: "Équipe" }, admin)).corps.groupe.id;
  const annuaire = { mode: "annuaire", genre: "ldap", nom: "Annuaire Essai", hote: "localhost", port: portLdaps, securite: "ldaps", autorite: AUTORITE, compteDn: LECTURE, compteMotDePasse: A.lectureMdp, base: "dc=entreprise,dc=test", entree: "auto", correspondances: [{ distant: EQUIPE.toUpperCase(), groupe }], motDePasse: mdp };
  for (const x of [{ securite: "aucune" }, { hote: "ldap://x" }, { compteMotDePasse: "" }, { filtre: "(uid=jean)" }, { filtre: "(uid=*{identifiant}*)" }, { filtre: "(uid={identifiant}" }]) comme(400, await E("regler", { ...annuaire, ...x }, admin), JSON.stringify(x));
  const ra = comme(200, await E("regler", annuaire, admin));
  assert.ok(!ra.texte.includes(A.lectureMdp));
  comme(400, await E("regler", { ...annuaire, compteMotDePasse: "", hote: "autre.test" }, admin));
  const vues = A.demandes;
  comme(400, await E("essayer", { mode: "annuaire", identifiant: "jean", motDePasseEntreprise: "" }, admin));
  assert.equal(A.demandes, vues, "mot de passe vide : l'annuaire n'est pas appelé");
  r = comme(200, await E("essayer", { mode: "annuaire", identifiant: "jean", motDePasseEntreprise: mdpJean }, admin));
  assert.deepEqual(r.corps.identite.groupes, [EQUIPE]);
  comme(200, await E("activer", { mode: "annuaire", active: true, motDePasse: mdp }, admin));

  const entrer = (identifiant, motDePasse) => E("annuaire", { identifiant, motDePasse, poste: "Essai" });
  comme(400, await entrer("jean", ""));
  assert.equal(A.vides, 0);
  comme(403, await entrer("jean", "faux"));
  comme(403, await entrer("inconnue", mdpJean));
  comme(403, await entrer("parti", `${mdpJean}p`), "compte désactivé");
  for (const x of ["*", "j*", "jean)(objectClass=*", "*)(uid=*))(|(uid=*", "jean\\", "jean,ou=gens"]) comme(403, await entrer(x, mdpJean), `injection ${x}`);
  comme(400, await entrer("jean\0", mdpJean));
  comme(400, await entrer("j".repeat(300), mdpJean));
  A.gens[1].expire = true;
  assert.match((await entrer("nour", "ancien")).corps.error.message, /expiré/);
  r = comme(200, await entrer("jean", mdpJean));
  const jean = r.corps.session.token, idJean = r.corps.account.id;
  const membres = async () => (await appel("groupes", undefined, admin)).corps.groupes[0].membres.map((m) => m.id);
  assert.ok((await membres()).includes(idJean), "placé dans son groupe");
  A.gens[0].a.memberOf = [];
  comme(200, await entrer("jean", mdpJean));
  assert.ok(!(await membres()).includes(idJean), "sorti du groupe de l'annuaire, sorti du groupe ici");
  for (let i = 0; i < 4; i++) await entrer("cible", "faux");
  comme(429, await entrer("cible", "faux"), "blocage avant celui de l'annuaire");
  comme(200, await entrer("jean", mdpJean), "les autres ne sont pas bloqués");
  comme(409, await E("delier", { motDePasse: mdpJean }, jean), "le mot de passe d'annuaire confirme l'identité");
  comme(403, await E("delier", { motDePasse: "faux" }, jean));
  ok("annuaire : vide, faux, injections, désactivé, expiré, blocage ; compte ouvert et groupes suivis");

  /* ---- Partie de l'entreprise, annuaire en panne -------------------------------------------------- */
  const cle = comme(200, await appel("cles-api", { nom: "essai", jours: 30, motDePasse: mdpJean, password: mdpJean }, jean)).corps.secret;
  const parCle = async () => (await fetch(`${G}/v1/models`, { headers: { Authorization: `Bearer ${cle}` } })).status;
  assert.notEqual(await parCle(), 401);
  ldaps.close();
  const gardees = async () => (await appel("groupes", undefined, jean)).statut;
  assert.equal(await gardees(), 200);
  await attendre(1000);
  assert.equal(await gardees(), 200, "annuaire qui ne répond plus : personne n'est mis dehors");
  comme(502, await entrer("jean", mdpJean));
  comme(200, await appel("auth/verify", { accountId: idAdmin, password: mdp }), "l'administrateur entre avec son mot de passe");
  await ecouter(ldaps, portLdaps);
  const partie = A.gens.shift();
  for (let i = 0; i < 40 && (await gardees()) === 200; i++) await attendre(100);
  assert.equal(await gardees(), 401, "retirée de l'annuaire : séance fermée");
  assert.equal(await parCle(), 401, "et clé d'API révoquée");
  comme(403, await entrer("jean", mdpJean));
  A.gens.unshift(partie);
  const retourJean = comme(200, await entrer("jean", mdpJean), "revenue dans l'annuaire").corps;
  assert.equal(retourJean.account.id, idJean);
  comme(200, await E("acces", { compte: idJean, ferme: true }, admin));
  assert.equal((await appel("groupes", undefined, retourJean.session.token)).statut, 401);
  assert.equal((await entrer("jean", mdpJean)).corps.session, undefined, "fermé par l'administrateur : l'annuaire ne rouvre pas");
  comme(404, await E("acces", { compte: idAdmin, ferme: true }, admin), "un compte local ne se ferme pas d'ici");
  comme(200, await E("acces", { compte: idJean, ferme: false }, admin));
  comme(200, await entrer("jean", mdpJean));
  // Un groupe exigé : le quitter vaut un départ, même si la personne reste dans l'annuaire.
  A.gens[0].a.memberOf = [EQUIPE];
  comme(200, await E("regler", { ...annuaire, groupeRequis: EQUIPE }, admin));
  comme(200, await E("essayer", { mode: "annuaire", identifiant: "jean", motDePasseEntreprise: mdpJean }, admin));
  comme(200, await E("activer", { mode: "annuaire", active: true, motDePasse: mdp }, admin));
  const duGroupe = comme(200, await entrer("jean", mdpJean)).corps.session.token;
  const ouverte = async () => (await appel("groupes", undefined, duGroupe)).statut === 200;
  await attendre(1000);
  assert.ok(await ouverte(), "dans le groupe exigé : la séance tient");
  A.gens[0].a.memberOf = [];
  for (let i = 0; i < 40 && (await ouverte()); i++) await attendre(100);
  assert.ok(!(await ouverte()), "sortie du groupe exigé : séance fermée");
  A.gens[0].a.memberOf = [EQUIPE];
  ok("partie de l'annuaire : séances et clés coupées ; annuaire en panne : rien ne ferme, l'administrateur entre");

  comme(200, await E("activer", { mode: "oidc", active: false, motDePasse: mdp }, admin));
  comme(409, await E("commencer", {}));
  comme(200, await appel("compte/effacer", { password: `${mdp}n`, code: codesDeSecours[0] }, alix));
  comme(409, await appel("compte/effacer", { password: mdp }, admin), "le seul administrateur ne laisse pas des comptes d'entreprise sans personne");

  /* ---- Navigateur neuf, réglage abîmé ---------------------------------------------------------------- */
  await arreter();
  await lancer({ HELIX_INTERFACE_DIR: join(TMP, "interface") });
  const neuf = { Authorization: "" };
  assert.deepEqual(comme(200, await E("", undefined, undefined, neuf)).corps.annuaire, { nom: "Annuaire Essai" }, "réglage relu au démarrage");
  r = comme(200, await E("annuaire", { identifiant: "jean", motDePasse: mdpJean }, undefined, neuf));
  assert.ok(r.corps.jeton === jeton() && r.corps.session, "navigateur neuf : le jeton d'instance avec la séance");
  assert.ok(!(await E("annuaire", { identifiant: "jean", motDePasse: "faux" }, undefined, neuf)).texte.includes(jeton()));
  comme(401, await E("reglages", undefined, admin, neuf));
  await arreter();
  const chemin = join(donnees, "connexion-entreprise.json");
  const abime = readFileSync(chemin, "utf8").slice(0, -40);
  writeFileSync(chemin, abime);
  await lancer();
  assert.ok((await E("")).statut >= 500);
  assert.ok((await E("regler", annuaire, admin)).statut >= 500);
  assert.equal(readFileSync(chemin, "utf8"), abime, "illisible : jamais réécrit");
  comme(200, await appel("auth/verify", { accountId: idAdmin, password: mdp }));
  await arreter();
  ok("navigateur neuf rattaché ; réglage illisible laissé en place, l'administrateur entre toujours");

  const journaux = readdirSync(donnees, { recursive: true }).filter((f) => /\.(jsonl|json|log)$/.test(String(f)) && !/^(instance|connexion)/.test(String(f))).map((f) => readFileSync(join(donnees, String(f)), "utf8")).join("\n") + sortie;
  for (const s of [F.secret, A.lectureMdp, mdpJean, preuve]) assert.ok(!journaux.includes(s), "aucun secret dans les journaux ni les fichiers");
  assert.equal(A.vides, 0, "aucune demande anonyme à l'annuaire, de tout l'essai");
  ok("aucun secret dans les journaux");
  console.log(`\n${n} essais réussis en ${Math.round((Date.now() - debutEssai) / 1000)} s.`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  p?.kill();
  for (const s of aFermer) { s.closeAllConnections?.(); s.close(); }
  await p?.finie;
  rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
process.exit(process.exitCode ?? 0);
