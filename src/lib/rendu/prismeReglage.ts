/*
 * À lire avant le cœur de Prism : dans un ouvrier, il pose sinon son propre
 * écouteur de messages, qui prendrait nos demandes pour les siennes et
 * éteindrait l'ouvrier après la première.
 */
(globalThis as { Prism?: unknown }).Prism = { manual: true, disableWorkerMessageHandler: true };

export {};
