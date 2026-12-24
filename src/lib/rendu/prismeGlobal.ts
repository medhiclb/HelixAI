import Prism from "prismjs/components/prism-core";

/*
 * Les grammaires de Prism s'écrivent dans une variable globale `Prism` : elle
 * doit exister avant qu'elles se chargent, d'où ce module, importé en premier
 * par couleurs.worker.ts.
 */
(globalThis as { Prism?: unknown }).Prism = Prism;

export default Prism;
