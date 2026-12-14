import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { readFileSync } from "node:fs";

/*
 * Version affichée dans l'application, lue dans package.json à la construction.
 * Elle était écrite en dur dans branding.ts et n'a jamais suivi : l'application
 * annonçait v0.4.17 alors qu'elle en était à la 0.7.2. Une seule source, donc.
 */
const { version } = JSON.parse(readFileSync(path.resolve(__dirname, "package.json"), "utf8")) as {
  version: string;
};

/**
 * Politique de sécurité du contenu de l'application livrée.
 *
 * Posée dans la page elle-même, et non par un en-tête : l'application
 * empaquetée charge `index.html` depuis le disque, et les requêtes `file:`
 * ne passent pas par `webRequest` d'Electron. Un en-tête posé là ne
 * s'appliquait donc à rien (l'en-tête reste par ailleurs, pour le cas où
 * l'interface est servie en HTTP).
 *
 * `connect-src` garde `https:` ouvert : l'adresse de l'instance est celle du
 * serveur du client, saisie à la mise en route, inconnue à la construction.
 * La boucle locale est nommée pour la passerelle du poste. `http:` distant a
 * disparu : un poste ne parle plus à une instance en clair (lib/instance.ts).
 */
const POLITIQUE = [
  "default-src 'self'",
  "script-src 'self'",
  // Les styles compilés sont injectés dans la page par le bundle.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob: data:",
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:* blob: data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  /*
   * Un seul cadre : la page de chargement du mode « Rendu » du panneau
   * Document (14/12/2026, SECURITE.md § 73), à son adresse exacte dans
   * l'application livrée (`helix://app`, electron/main.cjs). Ni 'self' ni
   * autre chose : aucune autre page ne s'encadre, et une page rendue qui se
   * redirige vers un site est arrêtée.
   */
  "frame-src helix://app/apercu-html.html",
  /*
   * Pas de `frame-ancestors` ici : le navigateur l'ignore dans une balise
   * `meta` et écrit un avertissement dans la console à chaque ouverture. Il
   * reste dans l'en-tête posé par Electron, où il s'applique vraiment.
   */
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

/**
 * Insère cette politique dans la page construite. En développement, rien :
 * le serveur Vite injecte ses propres scripts en ligne et recompile à chaud.
 */
const politiqueDeContenu = () => ({
  name: "helix-csp",
  transformIndexHtml: {
    order: "post" as const,
    handler(html: string, ctx: { server?: unknown }) {
      if (ctx.server) return html;
      // Après la déclaration de jeu de caractères, qui doit rester en tête.
      return html.replace(
        /(<meta charset=[^>]*>)/i,
        `$1\n    <meta http-equiv="Content-Security-Policy" content="${POLITIQUE}" />`,
      );
    },
  },
});

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), politiqueDeContenu()],
  // Chemins relatifs : l'application empaquetée charge index.html depuis le
  // disque (file://), où les chemins absolus ne résoudraient pas.
  base: "./",
  define: {
    __HELIX_VERSION__: JSON.stringify(version),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      // Passerelle modèles Helix (voir gateway/). Évite toute question de CORS
      // et reproduit le chemin qu'aura l'application empaquetée.
      "/api": {
        target: process.env.HELIX_GATEWAY_URL ?? "http://localhost:8787",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
