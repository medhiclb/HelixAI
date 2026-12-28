import { t } from "@/lib/i18n";

/**
 * Des exemples prêts à essayer (28/12/2026). Une première installation
 * télécharge plusieurs gigaoctets, puis s'ouvre sur une page vide : la
 * personne choisit ici, pendant l'attente, ce qu'elle essaiera. Le texte se
 * pose dans la zone de saisie, elle l'envoie elle-même. Tout y est inventé.
 */
export interface Exemple {
  id: "devis" | "mail" | "notes";
  titre: string;
  detail: string;
  question: string;
}

export const exemples = (): Exemple[] => [
  {
    id: "devis",
    titre: t("Vérifier un devis"),
    detail: t("Trouver ce qui manque ou ce qui coûte trop cher."),
    question: t("Relis ce devis. Dis-moi si le total est juste, ce qui manque, et les questions à poser avant de signer.\n\nDevis no 118, peinture d'un bureau de 40 m²\n- Protection et préparation : 280 €\n- Peinture, deux couches : 1 240 €\n- Nettoyage : 90 €\nTotal hors taxes : 1 710 €\nAcompte de 50 % à la commande."),
  },
  {
    id: "mail",
    titre: t("Répondre à un mail délicat"),
    detail: t("Une réponse polie et ferme, prête à relire."),
    question: t("Écris une réponse polie et ferme à ce mail, en proposant une solution.\n\n« Bonjour, ma commande devait arriver mardi et je n'ai toujours rien. Personne ne répond au téléphone. Je veux être remboursée aujourd'hui. Mme Martin »"),
  },
  {
    id: "notes",
    titre: t("Mettre des notes au propre"),
    detail: t("Un compte rendu et la liste de qui fait quoi."),
    question: t("Transforme ces notes en compte rendu court, puis en tableau : qui, quoi, pour quand.\n\nréunion lundi, Paul appelle l'imprimeur avant jeudi, affiches 200 ex, budget 350 max, Lina relit le texte demain, salle à confirmer (Paul?), prochain point vendredi 10h"),
  },
];

/*
 * Le choix fait à la mise en route attend que le Chat s'ouvre. En mémoire
 * seulement : un exemple oublié ne doit pas ressurgir trois jours plus tard.
 */
let attendu: string | null = null;
export const garderExemple = (question: string | null): void => {
  attendu = question;
};
export function prendreExemple(): string | null {
  const q = attendu;
  attendu = null;
  return q;
}
