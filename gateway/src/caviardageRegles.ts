import { detecter, nomsApresCivilite, type Categorie, type Trouvaille } from "./anonymisationRegles.ts";

/**
 * Repérer ce qu'il faut caviarder dans le texte d'une page de PDF (28/12/2026).
 * Mêmes règles que le masquage avant l'envoi (anonymisationRegles.ts), mais un
 * PDF n'est pas un message : un IBAN y passe à la ligne, une adresse tient sur
 * deux lignes, un formulaire met un chiffre par case. On relit donc le texte de
 * plusieurs façons, et chaque trouvaille est rendue en positions dans le texte
 * reçu. Ici rien ne lit le disque ni le réseau, et rien n'est journalisé.
 *
 * Le parti pris est l'inverse du masquage : en trop, la personne décoche ; en
 * moins, elle doit le voir elle-même.
 */

export interface Repere {
  debut: number;
  fin: number;
  categorie: Categorie;
}

/** Un caractère pour un autre, jamais plus ni moins : les positions restent bonnes. */
const normaliser = (s: string) =>
  s
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x6f0));

const sansAccents = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "");
/** Pour savoir vite si un nom a une chance d'être dans la page : ni accents, ni casse, ni espaces, ni tirets. */
const plier = (s: string) => sansAccents(s).toLowerCase().replace(/[\s\-\u2010-\u2015]/g, "");

/** « Hélène Martin » s'écrit aussi HÉLÈNE MARTIN et HELENE MARTIN dans un document. */
export function variantes(noms: readonly string[]): string[] {
  const sortie = new Set<string>();
  for (const brut of noms) {
    const nom = brut.trim().replace(/\s+/g, " ");
    if (nom.length < 2) continue;
    for (const v of [nom, sansAccents(nom)]) sortie.add(v).add(v.toUpperCase());
  }
  return [...sortie];
}

/** Les noms annoncés par une civilité, à chercher ensuite dans tout le document. « Madame la Directrice » n'en est pas un. */
export function nomsAnnonces(textes: readonly string[]): string[] {
  const sortie = new Set<string>();
  for (const texte of textes) {
    for (const nom of nomsApresCivilite(normaliser(texte))) {
      const mots = nom.split(/\s+/);
      if (/^(?:le|la|les)$/i.test(mots[0]!)) continue;
      sortie.add(nom);
      const dernier = mots[mots.length - 1]!;
      if (dernier.length >= 3) sortie.add(dernier);
    }
  }
  return [...sortie];
}

/** Un texte dont on a retiré des caractères, et la position d'origine de chacun de ceux qui restent. */
function retirer(texte: string, motif: RegExp): { texte: string; places: number[] } {
  const garder = new Uint8Array(texte.length).fill(1);
  for (const m of texte.matchAll(motif)) garder.fill(0, m.index!, m.index! + m[0].length);
  const places: number[] = [];
  let sortie = "";
  for (let i = 0; i < texte.length; i++) {
    if (!garder[i]) continue;
    places.push(i);
    sortie += texte[i];
  }
  return { texte: sortie, places };
}

/**
 * Tout ce que les règles trouvent dans le texte d'une page. Les lignes sont
 * séparées par « \n », les colonnes éloignées par « \t ».
 */
export function reperer(brut: string, noms: readonly string[] = []): Repere[] {
  const texte = normaliser(brut);
  if (!texte.trim()) return [];
  const plie = plier(texte);
  // Un nom de 300 personnes donne plusieurs expressions : seuls ceux dont un mot figure dans la page sont cherchés.
  const utiles = noms.filter((n) => n.split(/\s+/).some((mot) => mot.length >= 2 && plie.includes(plier(mot))));

  const gardes: Repere[] = [];
  /** `morceaux` : ce qui dépasse d'une trouvaille déjà faite devient un élément à part, que la personne peut décocher seul. */
  const ajouter = (t: Repere) => {
    const touches = gardes.filter((g) => g.debut < t.fin && t.debut < g.fin).sort((a, b) => a.debut - b.debut);
    if (touches.length === 0) return void gardes.push(t);
    if (touches.some((g) => g.debut <= t.debut && g.fin >= t.fin)) return;
    if (t.categorie !== "PERSONNE" && touches.every((g) => g.categorie === t.categorie || (g.debut >= t.debut && g.fin <= t.fin))) {
      // Une adresse sur deux lignes : un seul élément, celui qui contient les autres.
      const debut = Math.min(t.debut, touches[0]!.debut);
      const fin = Math.max(t.fin, ...touches.map((g) => g.fin));
      for (const g of touches) gardes.splice(gardes.indexOf(g), 1);
      gardes.push({ debut, fin, categorie: t.categorie });
      return;
    }
    let curseur = t.debut;
    for (const g of [...touches, { debut: t.fin, fin: t.fin }]) {
      const reste = texte.slice(curseur, Math.max(curseur, g.debut));
      const avant = reste.length - reste.trimStart().length;
      const utile = reste.trim();
      if (/[\p{L}\p{N}]/u.test(utile)) gardes.push({ debut: curseur + avant, fin: curseur + avant + utile.length, categorie: t.categorie });
      curseur = Math.max(curseur, g.fin);
    }
  };
  const lire = (lu: string, places: number[] | null, garder: (t: Trouvaille, debut: number, fin: number) => boolean) => {
    for (const t of detecter(lu, utiles)) {
      const debut = places ? places[t.debut]! : t.debut;
      let fin = places ? places[t.fin - 1]! + 1 : t.fin;
      if (t.categorie === "ADRESSE") {
        // La ville finit l'adresse : le premier mot de la ligne d'après n'en est pas la suite.
        const ville = /\d{5}[ \n]+\p{L}[^\n]*/u.exec(texte.slice(debut, fin));
        if (ville) fin = Math.min(fin, debut + ville.index + ville[0].length);
      }
      if (garder(t, debut, fin)) ajouter({ debut, fin, categorie: t.categorie });
    }
  };

  // 1. Ligne par ligne.
  lire(texte, null, () => true);
  if (texte.includes("\n")) {
    // 2. D'une ligne à la suivante, le passage à la ligne valant une espace.
    lire(texte.replace(/\n/g, " "), null, (_t, debut, fin) => texte.slice(debut, fin).includes("\n"));
    // 3. Un mot coupé par un trait d'union : « Mar-⏎tin ».
    const coupes = retirer(texte, /-\n/g);
    lire(coupes.texte, coupes.places, (_t, debut, fin) => /-\n/.test(texte.slice(debut, fin)));
    // 4. Coupé sans rien ajouter : « Jean-⏎Pierre », « claire@exemple⏎.fr ». Ailleurs, recoller deux lignes fabriquerait des mots.
    const colles = retirer(texte, /\n/g);
    lire(colles.texte, colles.places, (t, debut, fin) => {
      const pris = texte.slice(debut, fin);
      if (/[-._@/]\n|\n[._@-]/.test(pris)) return true;
      const saut = pris.indexOf("\n");
      return t.categorie === "EMAIL" && saut > pris.indexOf("@") && !gardes.some((g) => g.categorie === "EMAIL" && g.debut === debut);
    });
  }
  // 5. Un caractère par case, comme dans un formulaire : « F R 7 6 3 0 … ».
  for (const m of texte.matchAll(/(?<!\S)\S(?:[ \t]\S){7,}(?!\S)/g)) {
    const serre = retirer(m[0], /[ \t]/g);
    for (const t of detecter(serre.texte, utiles)) {
      ajouter({ debut: m.index! + serre.places[t.debut]!, fin: m.index! + serre.places[t.fin - 1]! + 1, categorie: t.categorie });
    }
  }
  return gardes.sort((a, b) => a.debut - b.debut);
}
