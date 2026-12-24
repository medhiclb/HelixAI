/** Le peu de Prism dont Helix se sert (le paquet ne porte pas ses types). */
declare module "prismjs/components/prism-core" {
  export interface JetonPrism {
    type: string;
    content: string | JetonPrism | (string | JetonPrism)[];
    alias?: string | string[];
  }
  const Prism: {
    languages: Record<string, unknown>;
    tokenize: (texte: string, grammaire: unknown) => (string | JetonPrism)[];
  };
  export default Prism;
}
