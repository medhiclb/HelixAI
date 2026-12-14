import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import type http from "node:http";
import { entetesOrigine } from "./entetes.ts";

/**
 * L'interface servie par la passerelle elle-même (14/12/2026).
 *
 * ── Pourquoi ────────────────────────────────────────────────────────────────
 *
 * Jusqu'ici, l'écran vivait dans l'application de bureau (`helix://app`) ou
 * derrière le serveur de développement. Une instance installée sur un serveur
 * en une commande (image Docker, comme Open WebUI) n'a ni l'un ni l'autre :
 * l'équipe y vient avec un navigateur. La passerelle sert donc l'interface
 * construite (`vite build`, dossier `dist`), sur la même origine que son API.
 *
 * ── Quand ───────────────────────────────────────────────────────────────────
 *
 * Seulement si `HELIX_INTERFACE_DIR` désigne un dossier qui contient un
 * `index.html`. Sans elle, rien ne change : l'application de bureau lance sa
 * passerelle sans cette variable, et `/` y reste le contrôle de présence.
 *
 * ── Ce qui est servi, et comment ────────────────────────────────────────────
 *
 *  - des fichiers **statiques** du dossier, et rien d'autre : pas de liste de
 *    dossier, pas de chemin qui en sorte (`..`, lien symbolique, octet nul) ;
 *  - sans jeton ni séance : ces fichiers sont les mêmes que ceux du dépôt
 *    public, ils ne portent aucun secret. Les données, elles, restent
 *    derrière `/helix/*` et `/v1/*`, sous jeton et séance comme avant ;
 *  - avec la politique de contenu de l'application livrée (vite.config.ts),
 *    plus `frame-ancestors 'none'` qu'une balise `meta` ne sait pas poser.
 *    `connect-src` y devient `'self'` : servie par l'instance, l'interface
 *    ne parle qu'à elle.
 *
 * Le préfixe `/api` est retiré des chemins d'API (`retirerPrefixeApi`) :
 * c'est le chemin que prend l'interface servie en http tant qu'aucune
 * instance n'est notée (src/lib/endpoint.ts), comme derrière Vite.
 */

/** Dossier de l'interface construite, ou `null` si la passerelle ne la sert pas. */
let dossierMemorise: string | null | undefined;

export function dossierInterface(): string | null {
  if (dossierMemorise !== undefined) return dossierMemorise;
  const demande = process.env.HELIX_INTERFACE_DIR?.trim();
  if (!demande) return (dossierMemorise = null);
  try {
    const reel = realpathSync(resolve(demande));
    if (!existsSync(join(reel, "index.html"))) {
      console.error(`[helix] HELIX_INTERFACE_DIR (${demande}) ne contient pas index.html : l'interface ne sera pas servie.`);
      return (dossierMemorise = null);
    }
    return (dossierMemorise = reel);
  } catch {
    console.error(`[helix] HELIX_INTERFACE_DIR (${demande}) est introuvable : l'interface ne sera pas servie.`);
    return (dossierMemorise = null);
  }
}

/** La passerelle sert-elle l'interface ? */
export const interfaceServie = (): boolean => dossierInterface() !== null;

/**
 * Chemins de l'API : ceux-là ne sont jamais des fichiers de l'interface. Une
 * route de l'API ajoutée plus tard sous `/helix/` ou `/v1/` reste donc à
 * l'API, sans que personne ait à y penser.
 */
export function cheminApi(path: string): boolean {
  return path === "/health" || path === "/helix" || path.startsWith("/helix/") || path === "/v1" || path.startsWith("/v1/");
}

/** `/api/helix/data` → `/helix/data`. Rend `null` si le chemin ne commence pas par `/api`. */
export function retirerPrefixeApi(path: string): string | null {
  if (path === "/api") return "/";
  if (path.startsWith("/api/")) return path.slice(4);
  return null;
}

/** Politique de contenu de l'interface servie (même source que vite.config.ts, `connect-src` resserré). */
const POLITIQUE = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob: data:",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".bcmap": "application/octet-stream",
  ".pfb": "application/octet-stream",
};

/**
 * Le fichier du dossier que désigne ce chemin, ou `null`.
 *
 * Le chemin est décodé une fois, puis refusé s'il porte un octet nul ou un
 * segment `..` ; le chemin réel (liens symboliques suivis) doit encore rester
 * sous le dossier. Un dossier n'est jamais servi, ni listé.
 */
function fichierDe(racine: string, path: string): string | null {
  let decode: string;
  try {
    decode = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (decode.includes("\0") || decode.includes("\\")) return null;
  const segments = decode.split("/").filter(Boolean);
  if (segments.some((s) => s === ".." || s === ".")) return null;
  // Fichiers « cachés » (.env, .git…) : il n'y en a aucun dans une interface construite.
  if (segments.some((s) => s.startsWith("."))) return null;
  const candidat = join(racine, ...segments);
  try {
    const reel = realpathSync(candidat);
    if (reel !== racine && !reel.startsWith(racine + sep)) return null;
    return statSync(reel).isFile() ? reel : null;
  } catch {
    return null;
  }
}

/**
 * Sert un fichier de l'interface, ou la page d'entrée pour une adresse de
 * l'application (`/cowork`, `/parametres/profil` : le routeur de l'interface
 * s'en charge). Rend `false` si la requête n'est pas pour l'interface : la
 * passerelle poursuit alors son routage habituel.
 */
export function servirInterface(req: http.IncomingMessage, res: http.ServerResponse, path: string): boolean {
  const racine = dossierInterface();
  if (!racine) return false;
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  if (cheminApi(path)) return false;

  let fichier = path === "/" ? null : fichierDe(racine, path);
  let pageEntree = false;
  if (!fichier) {
    // Un fichier demandé (avec extension) qui n'existe pas : 404, pas la page d'entrée.
    if (path !== "/" && extname(path) !== "") {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" });
      res.end("404");
      return true;
    }
    fichier = join(racine, "index.html");
    pageEntree = true;
  }
  const type = TYPES[extname(fichier).toLowerCase()] ?? "application/octet-stream";
  /*
   * La page d'entrée reçoit `<base href="/">`. L'interface est construite
   * avec des chemins relatifs (`./assets/…`, pour l'application de bureau) :
   * rechargée sur `/parametres/profil`, elle aurait cherché
   * `/parametres/assets/…`, et l'écran serait resté blanc.
   */
  const page = type.startsWith("text/html")
    ? Buffer.from(readFileSync(fichier, "utf8").replace(/<head>/i, '<head>\n    <base href="/" />'), "utf8")
    : null;
  const taille = page ? page.length : statSync(fichier).size;
  /*
   * Les fichiers de `assets/` portent une empreinte dans leur nom (Vite) : ils
   * ne changent jamais, on les garde un an. La page d'entrée et le reste sont
   * relus à chaque fois : une nouvelle version de l'image doit se voir au
   * premier rechargement.
   */
  const immuable = !pageEntree && path.startsWith("/assets/");
  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": taille,
    "Content-Security-Policy": POLITIQUE,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": immuable ? "public, max-age=31536000, immutable" : "no-cache",
    ...entetesOrigine(req),
  });
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  if (page) {
    res.end(page);
    return true;
  }
  createReadStream(fichier)
    .on("error", () => res.destroy())
    .pipe(res);
  return true;
}
