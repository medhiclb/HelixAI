/*
 * Pastille de l'assistant de bureau (15/12/2026). Un clic ouvre l'assistant,
 * un second le réduit : c'est le processus principal qui décide, la page ne
 * fait que le demander. Les textes (bulle, nom) viennent de lui, traduits.
 */
(() => {
  const pont = window.pastille;
  const portrait = document.getElementById("portrait");
  const ecoute = document.getElementById("ecoute");
  const poignee = document.getElementById("poignee");
  if (!pont || !portrait) return;
  portrait.addEventListener("click", () => pont.basculer());
  pont.surEtat((etat) => {
    if (!etat || typeof etat !== "object") return;
    const bulle = typeof etat.bulle === "string" ? etat.bulle : "";
    portrait.title = bulle;
    portrait.setAttribute("aria-label", bulle);
    if (poignee) poignee.title = typeof etat.deplacer === "string" ? etat.deplacer : "";
    portrait.classList.toggle("ouverte", etat.ouverte === true);
    portrait.classList.toggle("ecoute-active", etat.ecoute === true);
    if (ecoute) ecoute.hidden = etat.ecoute !== true;
  });
})();
