/*
 * La fluidité de l'interface, mesurée dans un vrai Chrome (23/12/2026).
 *
 *   npx vite build && node scripts/essai-fluidite.mjs [--interface dist] [--langue fr] [--lenteur 6] [--profil x.cpuprofile]
 *
 * Trois mesures, sur l'interface construite et servie par une passerelle jetable :
 *  - l'ouverture : poids du code lu, mémoire et délai avant le premier affichage ;
 *  - une longue réponse qui s'écrit (un morceau toutes les 4 ms) : temps de calcul
 *    de la page et blocages de plus de 50 ms, ceux qui se sentent à la souris ;
 *  - l'exactitude : le texte affiché à la fin est complet, tableau et code compris,
 *    puis code en couleurs, schéma et formules dessinés (24/12/2026), sans que rien
 *    de lourd n'ait été lu avant d'en avoir besoin.
 * `--lenteur 6` : le processeur ralenti six fois par Chrome, comme un PC modeste.
 * Un faux modèle répond ; rien ne touche au LM Studio ni aux données du poste.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createServer as serveurNet } from "node:net";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { lancerChrome } from "./captures/cdp.mjs";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i > 0 ? process.argv[i + 1] : defaut;
};
const INTERFACE = resolve(arg("interface", join(RACINE, "dist")));
const LANGUE = arg("langue", "fr");
const CAPTURE = arg("capture", "");
const PROFIL = arg("profil", "");
const LENTEUR = Number(arg("lenteur", "1"));
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const portLibre = () => new Promise((ok) => { const s = serveurNet().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
if (!existsSync(join(INTERFACE, "index.html"))) throw new Error(`Pas d'interface construite dans ${INTERFACE} : lancez « npx vite build ».`);

let echecs = 0;
const verifier = (nom, ok, obtenu) => {
  console.log(`${ok ? "  ✓" : "  ✗"} ${nom}${ok ? "" : `  (obtenu : ${String(obtenu).slice(0, 400)})`}`);
  if (!ok) echecs++;
};

/* Une réponse longue et variée : titres, listes, tableau, code, gras. */
const PARTIE = (n) => `## Partie ${n}\n\nVoici un paragraphe **important** qui explique la partie ${n} avec assez de mots pour passer à la ligne, et \`du code\` au milieu.\n\n- premier point de la partie ${n}\n- deuxième point, avec *une nuance*\n- troisième point\n\n\`\`\`js\nconst partie = ${n};\nconsole.log(partie);\n\`\`\`\n\n`;
const TABLEAU = "| Mois | Ventes |\n|---|---:|\n| Janvier | 120 |\n| Février | 98 |\n\n";
/* Au milieu et à la fin : un schéma attend la fin de la réponse où qu'il soit, une formule seulement celle de son bloc. */
const RICHE = "Une formule $E = mc^2$, et un prix de $5 and $10.\n\n$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$\n\n```mermaid\nflowchart LR\n  A[Demande] --> B{Validée ?}\n  B -->|oui| C[Facture]\n  B -->|non| D[Relance]\n```\n\n";
const PARTIES = Array.from({ length: 60 }, (_, i) => PARTIE(i + 1));
const REPONSE = PARTIES.slice(0, 30).join("") + RICHE + PARTIES.slice(30).join("") + TABLEAU + RICHE + "Fin de la réponse d'essai.";

const moteur = createServer((req, res) => {
  let corps = "";
  req.on("data", (b) => (corps += b));
  req.on("end", async () => {
    if (req.url.startsWith("/v1/models")) return res.setHeader("Content-Type", "application/json"), res.end(JSON.stringify({ object: "list", data: [{ id: "essai-fluide", object: "model", context_length: 65536 }] }));
    if (!req.url.startsWith("/v1/chat/completions")) return (res.statusCode = 404), res.end("{}");
    const demande = JSON.parse(corps || "{}");
    if (!demande.stream) return res.setHeader("Content-Type", "application/json"), res.end(JSON.stringify({ choices: [{ index: 0, message: { role: "assistant", content: "Essai" }, finish_reason: "stop" }] }));
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const morceau = (delta, fin = null) => `data: ${JSON.stringify({ id: "e", object: "chat.completion.chunk", model: "essai-fluide", choices: [{ index: 0, delta, finish_reason: fin }] })}\n\n`;
    for (let i = 0; i < REPONSE.length && !res.destroyed; i += 6) {
      res.write(morceau({ content: REPONSE.slice(i, i + 6) }));
      await attendre(4);
    }
    res.write(morceau({}, "stop"));
    res.end("data: [DONE]\n\n");
  });
});
await new Promise((ok) => moteur.listen(0, "127.0.0.1", ok));

const TMP = mkdtempSync(join(tmpdir(), "helix-fluidite-"));
const PORT = await portLibre();
const G = `http://127.0.0.1:${PORT}`;
for (const d of ["donnees", "maison", "espace"]) mkdirSync(join(TMP, d));
writeFileSync(join(TMP, "helix.config.json"), JSON.stringify({ chiffrement: "fichier", autoProvision: false }));
let journal = "";
const passerelle = spawn(process.execPath, [join(RACINE, "gateway", "src", "index.ts")], {
  cwd: RACINE,
  env: { ...process.env, HOME: join(TMP, "maison"), HELIX_DATA_DIR: join(TMP, "donnees"), HELIX_CONFIG: join(TMP, "helix.config.json"), HELIX_WORKSPACE: join(TMP, "espace"), HELIX_GATEWAY_PORT: String(PORT), HELIX_INTERFACE_DIR: INTERFACE, HELIX_LMSTUDIO_URL: `http://127.0.0.1:${moteur.address().port}/v1`, HELIX_EXO_URL: "http://127.0.0.1:9/v1", HELIX_SANS_MISE_A_JOUR: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
passerelle.stdout.on("data", (b) => (journal += b));
passerelle.stderr.on("data", (b) => (journal += b));

let chrome;
try {
  for (let i = 0; i < 80; i++) {
    if (await fetch(`${G}/health`).then((r) => r.ok, () => false)) break;
    await attendre(250);
  }
  const jeton = readFileSync(join(TMP, "donnees", "instance-token"), "utf8").trim();
  const email = "essai@fluidite.test";
  const motDePasse = `Essai-${randomBytes(12).toString("base64url")}-9a`;
  const compte = await (await fetch(`${G}/helix/auth/create`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${jeton}` }, body: JSON.stringify({ fullName: "Camille Essai", email, password: motDePasse }) })).json();
  if (!compte.session?.token) throw new Error(`compte refusé : ${JSON.stringify(compte)}`);

  chrome = await lancerChrome({ langue: LANGUE, densite: 1 });
  await chrome.envoyer("Performance.enable");
  await chrome.avantChaquePage(`try {
    localStorage.setItem("helix:langue", ${JSON.stringify(LANGUE)});
    if (!localStorage.getItem("helix:instance")) localStorage.setItem("helix:instance", ${JSON.stringify(JSON.stringify({ url: G, remote: false, token: jeton }))});
    window.__longues = [];
    window.__ouvriers = [];
    window.Worker = class extends Worker { constructor(u, o) { super(u, o); window.__ouvriers.push({ quoi: String(u).split("/").pop(), fini: document.body.innerText.includes("Fin de la réponse d'essai.") }); } };
    new MutationObserver((_, o) => { if (document.getElementById("root")?.childElementCount) { window.__pret = performance.now(); o.disconnect(); } }).observe(document, { childList: true, subtree: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__longues.push(e.duration); }).observe({ type: "longtask", buffered: true });
  } catch {}`);
  await chrome.envoyer("Emulation.setCPUThrottlingRate", { rate: LENTEUR });
  const mesures = async () => Object.fromEntries((await chrome.envoyer("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));

  await chrome.aller(`${G}/?token=${jeton}`);
  await chrome.attendreTexte(email);

  /* 1. L'ouverture, trois fois ; la médiane. */
  const ouvertures = [];
  for (let i = 0; i < 3; i++) {
    await chrome.aller(`${G}/?token=${jeton}`);
    await chrome.attendreTexte(email);
    const page = await chrome.eval(`({ affiche: window.__pret, code: performance.getEntriesByType("resource").filter((r) => /\\.js(\\?|$)/.test(r.name)).reduce((n, r) => n + r.decodedBodySize, 0), memoire: performance.memory?.usedJSHeapSize ?? 0, lourds: [...performance.getEntriesByType("resource").map((r) => r.name).filter((n) => /katex|mermaid|worker|classeur/i.test(n)), ...window.__ouvriers.map((o) => o.quoi)] })`);
    ouvertures.push(page);
  }
  const mediane = (cle) => ouvertures.map((o) => o[cle]).sort((a, b) => a - b)[1];
  console.log(`Ouverture (${LANGUE}) : premier affichage ${Math.round(mediane("affiche"))} ms, code lu ${(mediane("code") / 1e6).toFixed(1)} Mo, mémoire ${Math.round(mediane("memoire") / 1e6)} Mo`);

  verifier("rien du rendu riche n'est lu à l'ouverture", ouvertures.every((o) => o.lourds.length === 0), JSON.stringify(ouvertures[0].lourds));

  /* 2. Connexion, puis une longue réponse. */
  await chrome.cliquer(email, { contient: true });
  await chrome.attendreQue(`document.querySelector("input[type=password]")`, { quoi: "le mot de passe" });
  await chrome.cliquerSelecteur("input[type=password]");
  await chrome.taper(motDePasse);
  await chrome.touche("Enter");
  await chrome.attendreQue(`document.querySelector("textarea")`, { quoi: "le Chat" });
  await attendre(1500);
  await chrome.cliquerSelecteur("textarea");
  await chrome.taper("Écris la longue réponse.");
  await chrome.eval(`(window.__longues = [], window.__images = 0, (function f() { window.__images++; requestAnimationFrame(f); })(), 1)`);
  if (PROFIL) await chrome.envoyer("Profiler.enable").then(() => chrome.envoyer("Profiler.start"));
  const avant = await mesures();
  const t0 = Date.now();
  await chrome.touche("Enter");
  await chrome.attendreQue(`document.body.innerText.includes("Fin de la réponse d'essai.")`, { delai: 50_000, quoi: "la fin de la réponse" });
  const duree = Date.now() - t0;
  const apres = await mesures();
  if (PROFIL) writeFileSync(PROFIL, JSON.stringify((await chrome.envoyer("Profiler.stop")).profile));
  const page = await chrome.eval(`({ longues: window.__longues, images: window.__images })`);
  const bloque = page.longues.reduce((a, b) => a + b, 0);
  console.log(`Réponse de ${REPONSE.length} caractères en ${(duree / 1000).toFixed(1)} s : calcul ${(apres.TaskDuration - avant.TaskDuration).toFixed(1)} s (code ${(apres.ScriptDuration - avant.ScriptDuration).toFixed(1)}, styles ${(apres.RecalcStyleDuration - avant.RecalcStyleDuration).toFixed(1)}, mise en page ${(apres.LayoutDuration - avant.LayoutDuration).toFixed(1)}), ${page.longues.length} blocage(s) de plus de 50 ms (${Math.round(bloque)} ms, le pire ${Math.round(Math.max(0, ...page.longues))} ms), ${Math.round((page.images * 1000) / duree)} images/s`);

  /* 3. Rien ne manque. */
  await chrome.attendreQue(`document.querySelectorAll("img[src^='data:image/svg+xml']").length === 2 && document.querySelectorAll("math").length === 4 && [...document.querySelectorAll("pre")].every((p) => p.querySelector("span"))`, { quoi: "les schémas, les formules et les couleurs" });
  await attendre(800);
  const ouvriers = await chrome.eval("window.__ouvriers");
  verifier("les schémas ont attendu la fin de la réponse, dans leur ouvrier", ouvriers.filter((o) => /^schemas/.test(o.quoi)).length === 1 && ouvriers.every((o) => o.fini || !/^schemas/.test(o.quoi)), JSON.stringify(ouvriers));
  verifier("resté en bas : la fin de la réponse est toujours visible une fois le schéma dessiné", await chrome.eval(`(() => { const c = [...document.querySelectorAll(".overflow-y-auto")].filter((e) => e.querySelector("pre")).at(-1); return c && c.scrollHeight - c.scrollTop - c.clientHeight < 80; })()`), "remonté");
  verifier("le prix à côté de la formule reste du texte", await chrome.eval(`document.body.innerText.includes("$5 and $10.")`), "prix transformé");
  const rendu = await chrome.eval(`({ texte: document.body.innerText, cellules: [...document.querySelectorAll("table td")].map((e) => e.innerText), codes: document.querySelectorAll("pre").length, encours: Boolean(document.querySelector(".animate-spin")) })`);
  verifier("les soixante parties sont à l'écran, dans l'ordre", Array.from({ length: 60 }, (_, i) => rendu.texte.indexOf(`Partie ${i + 1}\n`)).every((p, i, l) => p > 0 && (i === 0 || p > l[i - 1])), rendu.texte.slice(-300));
  verifier("les soixante blocs de code aussi", rendu.codes === 60, rendu.codes);
  verifier("le tableau est un vrai tableau", JSON.stringify(rendu.cellules) === JSON.stringify(["Janvier", "120", "Février", "98"]), JSON.stringify(rendu.cellules));
  verifier("la réponse finie n'a plus de roue qui tourne", !rendu.encours, "roue encore là");
  if (LANGUE === "fr") {
    await chrome.eval(`document.execCommand = ((f) => function (...a) { window.__copie = document.activeElement?.value; return f.apply(this, a); })(document.execCommand)`);
    await chrome.eval(`navigator.clipboard.writeText = async (x) => { window.__copie = x; }`);
    // Le dernier bloc de code ; les boutons du tableau et des schémas viennent après.
    const COPIER = `[...document.querySelectorAll("pre")].at(-1).parentElement.querySelector("[data-hors-export] button")`;
    await chrome.eval(`${COPIER}.click()`);
    await chrome.attendreQue(`${COPIER}.innerText.trim() === "Copié"`, { delai: 5_000, quoi: "« Copié »" });
    verifier("« Copier » prend le code du bloc, et lui seul", (await chrome.eval("window.__copie")) === "const partie = 60;\nconsole.log(partie);", await chrome.eval("window.__copie"));
    await chrome.cliquer("Auto", { selecteur: "button" });
    await attendre(500);
    await chrome.cliquer("Comparer", { selecteur: "button", contient: true });
    await attendre(700);
    verifier("la fenêtre de comparaison des modèles s'ouvre avec son graphique", await chrome.eval(`Boolean(document.querySelector("[role=dialog] svg circle"))`), "pas de graphique");
    if (CAPTURE) writeFileSync(CAPTURE.replace(/\.png$/, "-comparer.png"), await chrome.capture());
    await chrome.touche("Escape");
    await attendre(400);
    verifier("et se ferme avec Échap", await chrome.eval(`!document.querySelector("[role=dialog]")`), "encore ouverte");
  }
  if (CAPTURE) {
    writeFileSync(CAPTURE, await chrome.capture());
    // La même réponse dans l'autre thème (une installation neuve s'ouvre en sombre) : le schéma s'y redessine.
    await chrome.eval(`(document.documentElement.dataset.theme = document.documentElement.dataset.theme === "sombre" ? "clair" : "sombre")`);
    await attendre(1200);
    writeFileSync(CAPTURE.replace(/\.png$/, "-autre-theme.png"), await chrome.capture());
    await chrome.eval(`(document.documentElement.dataset.theme = document.documentElement.dataset.theme === "sombre" ? "clair" : "sombre")`);
  }
  // La vue compacte de l'assistant passe par le même démarrage.
  await chrome.eval(`location.search = "?vue=assistant"`);
  await chrome.attendreQue(`document.documentElement.dataset.vue === "assistant" && document.querySelector("textarea, input[type=text]")`, { quoi: "la vue compacte" });
  verifier("la vue compacte de l'assistant s'ouvre, sans la barre latérale", await chrome.eval(`!document.querySelector("aside, nav")`), "barre latérale présente");
  if (CAPTURE) writeFileSync(CAPTURE.replace(/\.png$/, "-assistant.png"), await chrome.capture());
} catch (err) {
  echecs++;
  console.error(`arrêt : ${err instanceof Error ? err.message : err}\n${journal.slice(-1500)}`);
  if (chrome) console.error(await chrome.eval("document.body.innerText.slice(0, 600)").catch(() => ""));
} finally {
  await chrome?.fermerTout();
  passerelle.kill("SIGTERM");
  moteur.closeAllConnections();
  moteur.close();
  await attendre(800);
  if (passerelle.exitCode === null) passerelle.kill("SIGKILL");
  rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(echecs ? 1 : 0);
