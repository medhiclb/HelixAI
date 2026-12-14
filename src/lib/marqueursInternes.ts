/**
 * Retire les lignes de contrôle que la passerelle demande au modèle
 * (« VERIFIE : TOUT EST FAIT », « VERIFIE : INCOMPLET… », « RIEN A FAIRE »).
 * Elles servent à la passerelle pour trancher, pas à la personne : un petit
 * modèle les recopie parfois en plein texte, collées à une phrase. Retirées à
 * l'affichage, donc aussi pendant que la réponse s'écrit.
 */
export function sansMarqueursInternes(texte: string): string {
  return texte
    /*
     * Réflexion restée dans le texte : un moteur qui ne la sépare pas (réglage
     * de LM Studio, service compatible OpenAI) la livre entre balises dans la
     * réponse. Retirée, y compris ouverte et pas encore refermée pendant
     * l'écriture ; l'interrupteur « /no_think » recopié l'est aussi.
     */
    .replace(/<think>[\s\S]*?(?:<\/think>\s*|$)/g, "")
    .replace(/[ \t]*\/no_think\b/g, "")
    .replace(/[ \t]*V[ÉE]RIFI[ÉE][ \t]*:[ \t]*(?:TOUT EST FAIT|INCOMPLET)[^\n]*/gi, "")
    .replace(/^[ \t]*RIEN A FAIRE[ \t]*$/gim, "")
    .replace(/\n{3,}/g, "\n\n");
}
