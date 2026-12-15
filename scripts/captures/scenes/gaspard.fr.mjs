/*
 * La démonstration de Gaspard, l'assistant de bureau (capturer.mjs, étape
 * `demo-gaspard`, 15/12/2026), dans la boulangerie fictive de la scène
 * française (fr.mjs) : Maple & Rye, Alex Morgan. Tout est inventé : Mme
 * Durand, le Clos des Tilleuls, les expéditeurs (domaines en `.example`).
 *
 * Les réponses du faux modèle sont des textes de la scène : la demande faite à
 * Gaspard (en flux), et, sans flux, le tri de chaque courriel et la fiche du
 * rendez-vous, au format que la passerelle attend (boiteReception.ts,
 * rendezVous.ts). Chacune est choisie par un mot de la demande (`declencheur`).
 */
export default {
  gaspard: {
    /** La fin de la réponse, attendue à l'écran avant de passer à la suite. */
    fin: "Merci à chacun !",
    demande: "Salut Gaspard, rédige un mot pour l'équipe : la boutique des Bords de rivière ouvre à 7 h à partir de lundi.",
    reponse: {
      declencheur: "ouvre à 7 h à partir de lundi",
      avantPremierMotMs: 600,
      rythmeMs: 55,
      texte: `Voici une proposition :

**Nouvel horaire aux Bords de rivière**

Bonjour à toutes et à tous, à partir de lundi, la boutique des Bords de rivière ouvrira à **7 h**. Pensez à vérifier le planning de l'équipe du matin.

Merci à chacun !
Alex`,
    },
  },

  rendezVous: {
    titre: "Rendez-vous avec Mme Durand",
    lieu: "Boutique rue du Marché",
    participants: ["Claire Durand"],
    /** Demain à cette heure (heure du poste) : le rendez-vous est toujours « à venir ». */
    heure: 14,
    documents: [
      {
        nom: "demande-buffet-durand.md",
        texte: `# Demande de Mme Claire Durand

Reçue le 9 décembre 2026.

- Buffet de mariage le samedi 6 février 2027, pour 120 invités, à la salle Le Clos des Tilleuls.
- Livraison souhaitée à 15 h. Elle transmettra le contact de la salle.
- Souhaite une pièce montée en choux et trois pièces salées ou sucrées par invité.
- Une invitée est allergique aux fruits à coque.
- Budget indicatif : 2 400 € TTC.
`,
      },
      {
        nom: "devis-D-2026-118.md",
        texte: `# Devis D-2026-118

Maple & Rye pour Mme Claire Durand, mariage du 6 février 2027.

- 360 mini-viennoiseries salées et sucrées, 1,10 € pièce : 396 €
- Pièce montée de 120 choux : 540 €
- 120 pains individuels, 0,60 € pièce : 72 €
- Livraison à la salle : 45 €
- Total : 1 053 € HT
- Acompte de 30 % à la commande. Valable jusqu'au 31 décembre 2026.
`,
      },
    ],
    /** Un document du manuel de la scène, relié lui aussi. */
    documentDuManuel: "procedures-allergenes.md",
    notes: "Elle aimerait goûter la brioche au potiron.",
    fiche: {
      historique:
        "Mme Durand prépare un buffet de mariage pour 120 invités le samedi 6 février 2027, à la salle Le Clos des Tilleuls, avec une livraison souhaitée à 15 h. Le devis D-2026-118 prévoit 360 mini-viennoiseries, une pièce montée de 120 choux, 120 pains individuels et la livraison, pour 1 053 € HT, valable jusqu'au 31 décembre 2026. Une invitée est allergique aux fruits à coque : nos procédures imposent de préparer ces produits en dernier, sur un plan de travail et avec des outils dédiés.",
      points: [
        "Relire avec elle le devis D-2026-118 (1 053 € HT), valable jusqu'au 31 décembre 2026",
        "Confirmer la livraison à 15 h à la salle Le Clos des Tilleuls",
        "Expliquer comment le buffet est préparé pour l'invitée allergique aux fruits à coque",
        "Lui faire goûter la brioche au potiron",
      ],
      pieces: ["Acompte de 30 % à la commande", "Contact de la salle Le Clos des Tilleuls pour la livraison"],
      questions: [
        "Son budget indicatif (2 400 € TTC) laisse de la marge : souhaite-t-elle ajouter des pièces ?",
        "Les allergènes doivent-ils être affichés sur le buffet ?",
      ],
    },
  },

  boite: {
    adresse: "alex@maple-rye.example",
    serveur: "imap.maple-rye.example",
    /** L'adresse publique que la passerelle juge ; la connexion est conduite au faux serveur local (prealable.mjs). */
    ip: "93.184.216.40",
    courriels: [
      {
        ilYaMinutes: 25,
        de: "Green Valley Dairy <commandes@greenvalley.example>",
        objet: "Livraison de beurre de jeudi annulée",
        corps:
          "Bonjour,\n\nNotre camion est en panne : la livraison de beurre et de crème prévue jeudi matin ne pourra pas être assurée. Nous pouvons livrer vendredi à 6 h, ou vous pouvez passer à l'entrepôt jeudi avant 10 h. Merci de nous dire aujourd'hui ce qui vous convient.\n\nCordialement,\nSophie, Green Valley Dairy",
        tri: {
          categorie: "urgent",
          metier: "livraison",
          resume: "Green Valley Dairy annule la livraison de beurre de jeudi et propose vendredi 6 h ou un retrait jeudi avant 10 h ; réponse attendue aujourd'hui.",
          brouillon: "Bonjour Sophie,\n\nMerci de nous avoir prévenus. Nous préférons [à compléter : livraison vendredi à 6 h, ou retrait jeudi avant 10 h].\n\nBien cordialement,\nAlex Morgan\nMaple & Rye",
        },
      },
      {
        ilYaMinutes: 70,
        de: "Café du Port <contact@cafeduport.example>",
        objet: "Commande de samedi : 40 baguettes ?",
        corps: "Bonjour Alex,\n\nPour samedi, pourrions-nous passer à 40 baguettes au lieu de 30, et ajouter deux douzaines de croissants ? Livraison à la même heure si possible.\n\nMerci !\nJulien",
        tri: {
          categorie: "a-repondre",
          metier: "commande",
          resume: "Le Café du Port demande 40 baguettes au lieu de 30 et deux douzaines de croissants pour samedi.",
          brouillon: "Bonjour Julien,\n\nMerci pour votre message. Nous notons votre demande pour samedi : 40 baguettes et deux douzaines de croissants. [à compléter : confirmation et heure de livraison]\n\nBien cordialement,\nAlex Morgan",
        },
      },
      {
        ilYaMinutes: 140,
        de: "Claire Durand <claire.durand@mail.example>",
        objet: "Notre rendez-vous de demain",
        corps: "Bonjour,\n\nJe confirme notre rendez-vous de demain à 14 h pour le buffet du mariage. Pourrai-je goûter la brioche au potiron ?\n\nBien à vous,\nClaire Durand",
        tri: {
          categorie: "a-repondre",
          metier: "rendez-vous",
          resume: "Mme Durand confirme le rendez-vous de demain à 14 h et demande à goûter la brioche au potiron.",
          brouillon: "Bonjour Madame Durand,\n\nMerci pour votre confirmation : nous vous attendons demain à 14 h. [à compléter : dégustation de la brioche au potiron]\n\nBien cordialement,\nAlex Morgan",
        },
      },
      {
        ilYaMinutes: 200,
        de: "Harbour Packaging <factures@harbour-packaging.example>",
        objet: "Votre facture de novembre",
        corps: "Bonjour,\n\nVotre facture HP-2611 de novembre (boîtes et sacs en papier) est disponible. Paiement à 45 jours.\n\nL'équipe Harbour Packaging",
        tri: { categorie: "pour-info", metier: "facturation", resume: "La facture HP-2611 de novembre de Harbour Packaging est disponible, payable à 45 jours.", brouillon: "" },
      },
      {
        ilYaMinutes: 260,
        de: "Salon Pain & Co <info@salon-painco.example>",
        objet: "Dernière chance : -20 % sur votre stand",
        corps: "Réservez votre stand au salon Pain & Co avant vendredi et profitez de 20 % de remise.",
        tri: { categorie: "publicite", metier: "prospection", resume: "Offre de 20 % sur un stand au salon Pain & Co, jusqu'à vendredi.", brouillon: "" },
      },
    ],
  },
};
