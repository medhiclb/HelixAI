/*
 * Pastille de l'assistant de bureau (15/12/2026). Un clic ouvre l'assistant,
 * un second le réduit : c'est le processus principal qui décide, la page ne
 * fait que le demander. Les textes (bulle, nom) viennent de lui, traduits.
 *
 * On la déplace en tirant la tête elle-même (plus de poignée, demande de
 * Medhi du 15/12/2026) : au-delà de 4 points de mouvement, c'est un
 * déplacement et le clic ne compte pas. La page n'envoie que l'écart du
 * pointeur ; le processus principal borne et garde la position.
 */
(() => {
  const pont = window.pastille;
  const portrait = document.getElementById("portrait");
  const ecoute = document.getElementById("ecoute");
  if (!pont || !portrait) return;
  const SEUIL = 4;
  let depart = null;
  let dernier = null;
  let deplace = false;
  portrait.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    depart = { x: e.screenX, y: e.screenY };
    dernier = { ...depart };
    deplace = false;
    portrait.setPointerCapture(e.pointerId);
  });
  portrait.addEventListener("pointermove", (e) => {
    if (!depart) return;
    if (!deplace && Math.hypot(e.screenX - depart.x, e.screenY - depart.y) < SEUIL) return;
    if (!deplace) portrait.classList.add("deplacement");
    deplace = true;
    const dx = e.screenX - dernier.x;
    const dy = e.screenY - dernier.y;
    dernier = { x: e.screenX, y: e.screenY };
    if (dx || dy) pont.deplacer(dx, dy);
  });
  const finir = () => {
    depart = null;
    portrait.classList.remove("deplacement");
  };
  portrait.addEventListener("pointerup", finir);
  portrait.addEventListener("pointercancel", finir);
  portrait.addEventListener("click", (e) => {
    // Un déplacement n'est pas un clic ; le clavier (Entrée, Espace) passe toujours.
    if (deplace) {
      deplace = false;
      e.preventDefault();
      return;
    }
    pont.basculer();
  });
  pont.surEtat((etat) => {
    if (!etat || typeof etat !== "object") return;
    const bulle = typeof etat.bulle === "string" ? etat.bulle : "";
    portrait.title = bulle;
    portrait.setAttribute("aria-label", bulle);
    portrait.classList.toggle("ouverte", etat.ouverte === true);
    portrait.classList.toggle("ecoute-active", etat.ecoute === true);
    if (ecoute) ecoute.hidden = etat.ecoute !== true;
  });
})();
