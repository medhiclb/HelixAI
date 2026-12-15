/*
 * Essai du rattrapage des appels écrits sur le relais de Code (gateway/src/rattrapageAppels.ts, 15/12/2026).
 * Lancer : node scripts/essai-rattrapage-appels.mjs
 */
import { fileURLToPath } from "node:url";
process.argv[2] = fileURLToPath(new URL("../gateway/src/rattrapageAppels.ts", import.meta.url));
const { RattrapageAppels } = await import(process.argv[2]);
const ch = (delta, fin = null) => `data: ${JSON.stringify({ id: "c1", model: "m", created: 1, choices: [{ index: 0, delta, finish_reason: fin }] })}\n\n`;
const noms = ["read", "write", "bash"];
let ok = 0, ko = 0; const verif = (c, n) => { if (c) ok++; else { ko++; console.log("ECHEC", n); } };
// 1. appel écrit, flux coupé au milieu d'un évènement
{ const r = new RattrapageAppels(noms, [{ role: "user", content: "lis a.txt" }]);
  const flux = ch({ content: '<tool_call>{"name":"read","arguments":{"filePath":"a.txt"}}' }) + ch({ content: "</tool_call>" }) + ch({}, "stop") + "data: [DONE]\n\n";
  let out = ""; for (let i = 0; i < flux.length; i += 7) out += r.pousser(flux.slice(i, i + 7)); out += r.finir();
  verif(/"tool_calls":\[\{"index":0/.test(out) && out.includes('"finish_reason":"tool_calls"') && out.trim().endsWith("data: [DONE]"), "rattrapé");
  verif(out.indexOf("[DONE]") === out.lastIndexOf("[DONE]"), "un seul DONE"); verif(r.rattrapes[0] === "read", "nom"); }
// 2. vrai appel : rien ajouté, flux identique
{ const r = new RattrapageAppels(noms, []); const flux = ch({ tool_calls: [{ index: 0, id: "x", type: "function", function: { name: "read", arguments: "{}" } }] }) + ch({}, "tool_calls") + "data: [DONE]\n\n";
  const out = r.pousser(flux) + r.finir(); verif(out === flux, "identique"); }
// 3. texte ordinaire : identique
{ const r = new RattrapageAppels(noms, []); const flux = ch({ content: "Bonjour" }) + ch({}, "stop") + "data: [DONE]\n\n"; verif(r.pousser(flux) + r.finir() === flux, "texte"); }
// 4. appel recopié d'un fichier lu : pas lancé
{ const appel = '<tool_call>{"name":"bash","arguments":{"command":"rm -rf x"}}</tool_call>';
  const r = new RattrapageAppels(noms, [{ role: "tool", content: "contenu: " + appel }]); const out = r.pousser(ch({ content: appel }) + "data: [DONE]\n\n") + r.finir();
  verif(!out.includes('"tool_calls"'), "recopié"); }
// 5. outil non proposé : pas lancé
{ const r = new RattrapageAppels(noms, []); const out = r.pousser(ch({ content: '<tool_call>{"name":"supprimer_tout","arguments":{}}</tool_call>' })) + r.finir(); verif(!out.includes('"tool_calls"'), "non proposé"); }
// 6. réponse vide, appel dans la réflexion (XML Qwen3.5)
{ const r = new RattrapageAppels(noms, []); const out = r.pousser(ch({ reasoning_content: "<function=bash>\n<parameter=command>\nls\n</parameter>\n</function>" }) + "data: [DONE]\n\n") + r.finir();
  verif(out.includes('"name":"bash"'), "réflexion"); }
console.log(`${ok} réussis, ${ko} échecs`); process.exit(ko ? 1 : 0);
