/**
 * Placement de la pastille et de la fenêtre compacte de l'assistant de bureau
 * (15/12/2026, electron/assistant.cjs).
 *
 * Module pur, sans Electron : `scripts/essai-gaspard.mjs` l'exerce tel quel,
 * aux quatre bords de l'écran. Un rectangle est `{ x, y, width, height }`, en
 * points de l'écran (ceux de `screen.getDisplayMatching(...).workArea`).
 */

/**
 * Taille de la fenêtre de la pastille : le portrait (48 px) et la marge de son
 * ombre. Le 15/12/2026 au soir, 88 px puis, à la demande de Medhi, la taille
 * de la tête de Bernard dans Actelyo (une petite tête ronde, environ 46 points
 * mesurés sur sa fenêtre). Plus de poignée : on tire la tête elle-même.
 */
const PASTILLE = { width: 60, height: 60 };
/** La fenêtre compacte, environ 400 × 550 (demande de Medhi). */
const COMPACTE = { width: 400, height: 550 };
/** Écart entre la pastille et la fenêtre compacte. */
const ECART = 8;

const borner = (v, min, max) => Math.round(max < min ? min : Math.min(Math.max(v, min), max));

/**
 * Place la pastille au premier lancement : en bas à droite de la zone utile
 * (au-dessus du Dock ou de la barre des tâches, que `workArea` exclut déjà),
 * à 24 points des bords. Choix de Medhi du 15/12/2026 ; la fenêtre compacte
 * s'ouvre alors au-dessus d'elle.
 */
function positionParDefaut(zone, taille = PASTILLE) {
  return {
    x: Math.round(zone.x + zone.width - taille.width - 24),
    y: Math.round(zone.y + zone.height - taille.height - 24),
  };
}

/**
 * Une position retenue ne vaut que si la pastille tient encore, entière, dans
 * l'un des écrans branchés (un écran débranché depuis, une résolution
 * changée : elle reviendrait sinon hors de vue, et on ne pourrait plus
 * l'attraper).
 */
function positionValide(position, zones, taille = PASTILLE) {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return false;
  return zones.some(
    (z) =>
      position.x >= z.x &&
      position.y >= z.y &&
      position.x + taille.width <= z.x + z.width &&
      position.y + taille.height <= z.y + z.height,
  );
}

/**
 * Où ouvrir la fenêtre compacte près de la pastille : au-dessus, sinon en
 * dessous, sinon à gauche, sinon à droite ; jamais hors de la zone utile de
 * l'écran (barre des menus, Dock et barre des tâches exclus). Une fenêtre
 * plus grande que l'écran est réduite à sa taille.
 *
 * Rend `{ x, y, width, height, cote }`, `cote` disant la place retenue
 * (« dessus », « dessous », « gauche », « droite » ou « dedans » quand aucune
 * ne tient et qu'on la pose par-dessus, bornée à l'écran).
 */
function placerFenetre(pastille, zone, taille = COMPACTE, ecart = ECART) {
  const width = Math.min(taille.width, zone.width);
  const height = Math.min(taille.height, zone.height);
  const xMin = zone.x;
  const xMax = zone.x + zone.width - width;
  const yMin = zone.y;
  const yMax = zone.y + zone.height - height;
  // Alignée sur le bord droit de la pastille : elle est d'ordinaire à droite de l'écran.
  const xAligne = borner(pastille.x + pastille.width - width, xMin, xMax);
  const yCentre = borner(pastille.y + pastille.height / 2 - height / 2, yMin, yMax);

  const dessus = pastille.y - ecart - height;
  if (dessus >= yMin) return { x: xAligne, y: Math.round(dessus), width, height, cote: "dessus" };
  const dessous = pastille.y + pastille.height + ecart;
  if (dessous <= yMax) return { x: xAligne, y: Math.round(dessous), width, height, cote: "dessous" };
  const gauche = pastille.x - ecart - width;
  if (gauche >= xMin) return { x: Math.round(gauche), y: yCentre, width, height, cote: "gauche" };
  const droite = pastille.x + pastille.width + ecart;
  if (droite <= xMax) return { x: Math.round(droite), y: yCentre, width, height, cote: "droite" };
  return { x: xAligne, y: yCentre, width, height, cote: "dedans" };
}

/**
 * Nom de l'assistant reçu de l'interface : 32 caractères au plus, sans
 * caractère de contrôle ni de réordonnancement bidirectionnel ; vide, le nom
 * par défaut. Même règle que `nomAssistant` (src/lib/appelVocal.ts).
 */
const NOM_PAR_DEFAUT = "Gaspard";
function nomPropre(brut) {
  if (typeof brut !== "string") return NOM_PAR_DEFAUT;
  const net = brut
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const coupe = Array.from(net).slice(0, 32).join("").trim();
  return coupe || NOM_PAR_DEFAUT;
}

module.exports = { PASTILLE, COMPACTE, ECART, positionParDefaut, positionValide, placerFenetre, nomPropre, NOM_PAR_DEFAUT };
