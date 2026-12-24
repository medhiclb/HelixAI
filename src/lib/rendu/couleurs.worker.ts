import "./prismeReglage";
import Prism from "./prismeGlobal";
import type { JetonPrism } from "prismjs/components/prism-core";
/* L'ordre compte : une grammaire qui en étend une autre vient après elle. */
import "prismjs/components/prism-markup";
import "prismjs/components/prism-css";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-jsx";
import "prismjs/components/prism-tsx";
import "prismjs/components/prism-json";
import "prismjs/components/prism-python";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-powershell";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";
import "prismjs/components/prism-csharp";
import "prismjs/components/prism-java";
import "prismjs/components/prism-kotlin";
import "prismjs/components/prism-swift";
import "prismjs/components/prism-dart";
import "prismjs/components/prism-go";
import "prismjs/components/prism-rust";
import "prismjs/components/prism-ruby";
import "prismjs/components/prism-markup-templating";
import "prismjs/components/prism-php";
import "prismjs/components/prism-lua";
import "prismjs/components/prism-r";
import "prismjs/components/prism-yaml";
import "prismjs/components/prism-toml";
import "prismjs/components/prism-ini";
import "prismjs/components/prism-docker";
import "prismjs/components/prism-diff";
import "prismjs/components/prism-markdown";
// Types seulement : couleurs.ts allume cet ouvrier, l'importer pour de bon l'y ferait entrer en boucle.
import type { Demande, Morceau, Teinte } from "./couleurs";

/**
 * Le code découpé en morceaux teintés, hors de la page (24/12/2026). La réponse
 * n'est que du texte et un nom de teinte : jamais du HTML, la page en fait des
 * éléments React.
 */

/** Au-delà, la page passerait son temps à poser des éléments. */
const MORCEAUX_MAX = 12_000;

/** Les noms que Prism ne connaît pas sous cette forme. */
const ALIAS: Record<string, string> = {
  "c++": "cpp", "c#": "csharp", cs: "csharp", golang: "go", rs: "rust", kt: "kotlin", ps1: "powershell", pwsh: "powershell",
  console: "bash", zsh: "bash", mjs: "javascript", cjs: "javascript", node: "javascript", mts: "typescript", jsonc: "json", json5: "json",
  dockerfile: "docker", patch: "diff", conf: "ini", env: "ini", postgresql: "sql", mysql: "sql", sqlite: "sql", vue: "markup", python3: "python",
};

const TEINTES: Record<string, Teinte> = {
  comment: "commentaire", prolog: "commentaire", doctype: "commentaire", cdata: "commentaire", shebang: "commentaire",
  string: "chaine", char: "chaine", "attr-value": "chaine", regex: "chaine", url: "chaine", inserted: "chaine", "template-string": "chaine", "triple-quoted-string": "chaine",
  keyword: "motcle", atrule: "motcle", important: "motcle", rule: "motcle", directive: "motcle", title: "motcle",
  number: "nombre", boolean: "nombre", constant: "nombre", symbol: "nombre", null: "nombre", date: "nombre", datetime: "nombre",
  function: "fonction", "function-definition": "fonction", decorator: "fonction", annotation: "fonction", macro: "fonction",
  "class-name": "type", tag: "type", builtin: "type", selector: "type", namespace: "type", section: "type",
  property: "propriete", "attr-name": "propriete", variable: "propriete", key: "propriete", parameter: "propriete", deleted: "propriete", "literal-property": "propriete",
};

function teinter({ texte, langage }: Demande): Morceau[] | null {
  const nom = langage.toLowerCase();
  const grammaire = Object.hasOwn(Prism.languages, ALIAS[nom] ?? nom) ? Prism.languages[ALIAS[nom] ?? nom] : null;
  // `languages` porte aussi des fonctions (`extend`, `insertBefore`) : ce ne sont pas des langages.
  if (!grammaire || typeof grammaire !== "object") return null;
  const morceaux: Morceau[] = [];
  const poser = (t: string, teinte: Teinte | null) => {
    const dernier = morceaux[morceaux.length - 1];
    if (dernier && dernier[1] === teinte) dernier[0] += t;
    else if (t) morceaux.push([t, teinte]);
  };
  const parcourir = (c: string | JetonPrism | (string | JetonPrism)[], teinte: Teinte | null): void => {
    if (typeof c === "string") poser(c, teinte);
    else if (Array.isArray(c)) c.forEach((x) => parcourir(x, teinte));
    else {
      const noms = [c.type, ...(Array.isArray(c.alias) ? c.alias : c.alias ? [c.alias] : [])];
      // Ce qui est écrit dans une chaîne (« ${x} ») reprend la couleur du code, pas celle de la chaîne.
      const propre = noms.map((n) => (Object.hasOwn(TEINTES, n) ? TEINTES[n] : undefined)).find(Boolean) ?? null;
      parcourir(c.content, propre ?? (noms.includes("interpolation") ? null : teinte));
    }
  };
  parcourir(Prism.tokenize(texte, grammaire), null);
  // Un seul morceau sans teinte, ou trop de morceaux pour la page : le texte brut suffit.
  if (morceaux.length > MORCEAUX_MAX || !morceaux.some((m) => m[1])) return null;
  return morceaux.map((m) => m[0]).join("") === texte ? morceaux : null;
}

const poste = globalThis as unknown as { onmessage: (e: MessageEvent<Demande>) => void; postMessage: (r: Morceau[] | null) => void };
poste.onmessage = (e) => {
  let r: Morceau[] | null = null;
  try {
    r = teinter(e.data);
  } catch {
    r = null;
  }
  poste.postMessage(r);
};
