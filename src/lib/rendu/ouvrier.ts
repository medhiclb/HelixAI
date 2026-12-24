/**
 * Un calcul confié à un ouvrier (Worker), une demande à la fois, borné en temps
 * (24/12/2026).
 *
 * Le texte d'un modèle est hostile par principe : un code ou un schéma peut
 * être écrit pour faire tourner un analyseur sans fin. Dans la page, rien ne
 * l'arrêterait et la fenêtre se figerait. Dans un ouvrier, on l'éteint, et la
 * demande suivante en rallume un neuf. Un ouvrier n'a pas non plus accès à la
 * page : ce qu'il lit ne peut rien y toucher.
 */
export interface Ouvrier<Q, R> {
  /** La réponse, ou `null` : refus, délai dépassé, ou pas d'ouvrier ici (rendu statique). */
  demander: (question: Q) => Promise<R | null>;
}

export function creerOuvrier<Q, R>(allumer: () => Worker, delai: number): Ouvrier<Q, R> {
  let ouvrier: Worker | null = null;
  let file: Promise<unknown> = Promise.resolve();
  const eteindre = () => {
    ouvrier?.terminate();
    ouvrier = null;
  };
  const uneFois = (question: Q) =>
    new Promise<R | null>((resoudre) => {
      try {
        ouvrier ??= allumer();
      } catch {
        return resoudre(null);
      }
      const w = ouvrier;
      const finir = (r: R | null, perdu: boolean) => {
        clearTimeout(minuterie);
        w.onmessage = w.onerror = null;
        if (perdu) eteindre();
        resoudre(r);
      };
      const minuterie = setTimeout(() => finir(null, true), delai);
      w.onmessage = (e: MessageEvent<R | null>) => finir(e.data, false);
      w.onerror = (e) => {
        // Pas de bruit dans la console : le texte s'affiche alors tel quel.
        e.preventDefault();
        finir(null, true);
      };
      w.postMessage(question);
    });
  return {
    demander: (question) => {
      if (typeof Worker === "undefined") return Promise.resolve(null);
      const reponse = file.then(() => uneFois(question));
      file = reponse;
      return reponse;
    },
  };
}
