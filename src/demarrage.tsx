/*
 * Le démarrage de l'interface, chargé par main.tsx une fois le catalogue de la
 * langue lu : bien des modules appellent `t()` dès leur chargement.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AppAssistant } from "./pages/VueAssistant";
import { estVueAssistant } from "./lib/assistantBureau";
import { AppPartout } from "./pages/VuePartout";
import { AppDicter } from "@/pages/VueDicter";
import { estVueDicter } from "@/lib/dicter";
import { estVuePartout } from "./lib/partout";
import { startSync } from "./lib/store/sync";
import { appliquerReprise, reprendreAnciensSecrets } from "./lib/coffre";
import { suivreModaliteSaisie } from "./lib/modaliteSaisie";

/*
 * Marque le document quand l'interface tourne dans la fenêtre native : les
 * commandes de fenêtre du système flottent alors au-dessus du contenu et la
 * mise en page doit leur réserver la place (voir .titlebar-inset).
 */
if (new URLSearchParams(window.location.search).has("desktop")) {
  document.documentElement.dataset.desktop = "1";
}
// macOS seulement : la barre de titre y est masquée (Windows et Linux gardent celle du système).
if (new URLSearchParams(window.location.search).get("titre") === "flottant") {
  document.documentElement.dataset.titre = "flottant";
}

/*
 * Vue compacte de l'assistant de bureau (15/12/2026) : la fenêtre ouverte par
 * la pastille (electron/assistant.cjs), ou un onglet dans un navigateur. Même
 * interface, même séance ; seul l'écran change (pages/VueAssistant.tsx).
 */
const vueAssistant = estVueAssistant();
if (vueAssistant) document.documentElement.dataset.vue = "assistant";

/*
 * La petite fenêtre du raccourci global (28/12/2026, electron/partout.cjs).
 * La pastille de dictée (electron/dicter.cjs) suit la même règle.
 * Elle ne range rien et ne synchronise rien : elle vit le temps d'une
 * question, et la fenêtre principale reste la seule à écrire les Chats.
 */
const vueDicter = estVueDicter();
const vuePartout = estVuePartout() || vueDicter;
if (vuePartout) document.documentElement.dataset.vue = vueDicter ? "dicter" : "partout";

// Le cadre de focus seulement au clavier (lib/modaliteSaisie.ts).
suivreModaliteSaisie();

/*
 * Déplace dans le trousseau du système ce qu'une version antérieure avait
 * laissé en clair dans le stockage du navigateur. Fait avant tout le reste :
 * la suite lit ces valeurs.
 */
if (!vuePartout) reprendreAnciensSecrets(["helix:session-token", "helix:instance", "helix:identity:current"]);

/*
 * Et les préférences de l'ancienne origine `file://`, une seule fois : sans
 * cela, la mise à jour vers 0.22.0 aurait ramené le thème, les formats de date
 * et les réglages d'écran à leurs valeurs par défaut (voir lib/coffre.ts).
 */
if (!vuePartout) appliquerReprise();

/*
 * Rejoint l'instance partagée si elle est joignable : les comptes, projets,
 * conversations et tâches deviennent alors communs à tous les postes. Sans
 * instance, l'application fonctionne sur son cache local.
 */
if (!vuePartout) void startSync();

const racine = createRoot(document.getElementById("root")!);
// Sans StrictMode : son double montage ouvrirait le micro deux fois en développement.
if (vueDicter) racine.render(<AppDicter />);
else if (vuePartout) racine.render(<StrictMode><AppPartout /></StrictMode>);
else racine.render(
  <StrictMode>
    {vueAssistant ? <AppAssistant /> : <App />}
  </StrictMode>,
);
