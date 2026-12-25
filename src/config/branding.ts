import helixMark from "@/assets/helix-mark.png";
import helixLogo from "@/assets/helix-logo.png";
import { t } from "@/lib/i18n";

/**
 * POINT DE PERSONNALISATION CLIENT UNIQUE.
 * -----------------------------------------------------------------------------
 * Toute la marque de la plateforme (nom affiche, logo, couleurs primaires,
 * URLs, pied de page) est pilotee depuis ce fichier. Changer ces valeurs suffit
 * a rebrander l'application entiere : aucun composant ne code une marque en dur.
 *
 * Les couleurs de theme (palette complete) vivent dans `src/styles/tokens.css`.
 * Ici on ne place que ce qui est propre a un client donne.
 */

export interface BrandLogo {
  /** Logo complet (mark + mot-repere) — utilise dans l'en-tete de barre laterale. */
  wordmark: string;
  /** Mark seul, sans texte — utilise au centre de l'ecran d'accueil. */
  mark: string;
  /** Texte alternatif accessible du logo. */
  alt: string;
}

/**
 * Édition du produit livrée au client.
 * `chat` = version allégée : conversation seule, modèles locaux, sans agent
 * qui agit sur la machine. `complete` = toutes les surfaces.
 */
export type Edition = "chat" | "complete";

/** Modules activables. Une édition n'est qu'un préréglage de ces drapeaux. */
export interface Features {
  cowork: boolean;
  /**
   * L'écran d'abonnement aux modèles hébergés.
   *
   * Éteint par défaut, dans les deux éditions : une entreprise qui installe
   * HelixAI chez elle n'a rien à acheter, et lui présenter une offre
   * commerciale dans ses propres réglages serait déplacé. Il s'allume par
   * `featureOverrides` dans la version distribuée par le prestataire qui,
   * lui, vend l'hébergement.
   */
  abonnement: boolean;
  code: boolean;
  projets: boolean;
  agents: boolean;
  bibliotheque: boolean;
  reunions: boolean;
  groupes: boolean;
  taches: boolean;
  /**
   * « Relier un téléphone ». Allumé le 25/12/2026, quand l'application Android
   * s'est téléchargée quelque part (`urls.applicationTelephone`). À éteindre par
   * `featureOverrides` pour un client à qui aucune application n'est proposée :
   * l'écran l'inviterait à scanner un code avec une application introuvable.
   */
  telephone: boolean;
}

export const EDITION_PRESETS: Record<Edition, Features> = {
  chat: {
    cowork: false,
    abonnement: false,
    telephone: true,
    code: false,
    projets: true,
    agents: true,
    bibliotheque: true,
    reunions: true,
    groupes: true,
    taches: true,
  },
  complete: {
    cowork: true,
    abonnement: false,
    telephone: true,
    code: true,
    projets: true,
    agents: true,
    bibliotheque: true,
    reunions: true,
    groupes: true,
    taches: true,
  },
};

export interface Branding {
  /** Nom produit affiche partout (barre laterale, titres, a-propos). */
  name: string;
  /** Nom court / handle technique (favicon, sous-domaines). */
  shortName: string;
  /** Accroche courte, utilisee sur les ecrans d'accueil secondaires. */
  tagline: string;
  /** Version applicative affichee dans Parametres > Preferences. */
  version: string;
  /** Edition livree a ce client (preregle les modules actifs). */
  edition: Edition;
  /** Surcharge ponctuelle de modules, par-dessus le preset d'edition. */
  featureOverrides?: Partial<Features>;
  /** Couleurs intrinseques du logo-mark. */
  logo: BrandLogo;
  /** URLs & contacts propres au client. */
  urls: {
    instance: string;
    marketing: string;
    releases: string;
    /** Où se télécharge l'application du téléphone (dépôt HelixAI-mobile). */
    applicationTelephone: string;
    /**
     * Où trouver le code source de **cette** version.
     *
     * Ce n'est pas une courtoisie : la licence du produit (AGPL-3.0) oblige qui
     * le distribue ou le propose comme service en ligne à en fournir le code à
     * ses utilisateurs. En marque blanche, c'est au prestataire d'y faire
     * pointer **son** dépôt, avec ses propres modifications. L'écran « À propos »
     * affiche cette adresse pour que l'obligation soit tenue par défaut.
     */
    sourceCode: string;
    dpoEmail: string;
    supportEmail: string;
  };
  /** Pied de page. */
  footer: {
    copyright: string;
    legalName: string;
  };
}

export const branding: Branding = {
  name: "Helix",
  shortName: "helix",
  tagline: t("Des agents IA souverains pour votre entreprise"),
  // Lue dans package.json à la construction : ne pas l'écrire à la main.
  version: __HELIX_VERSION__,
  edition: "complete",
  // Version du prestataire, qui propose l'hébergement des modèles. À retirer
  // pour un client en marque blanche : il installe chez lui, il n'achète rien.
  featureOverrides: { abonnement: true },
  logo: {
    // Images importées comme modules : l'outil de construction en calcule
    // l'adresse. C'est le seul moyen fiable — un chemin écrit à la main casse
    // soit sur une route imbriquée (« /parametres/profil »), soit une fois
    // l'application empaquetée et chargée depuis le disque.
    // Pour rebrander : remplacer les fichiers dans `src/assets/`.
    wordmark: helixLogo,
    mark: helixMark,
    alt: "Helix",
  },
  urls: {
    instance: "https://app.helix-agence.fr",
    marketing: "https://helix-agence.fr",
    // Le dépôt public (27/09/2026) ; « latest » mène toujours à la dernière version publiée.
    releases: "https://github.com/medhiclb/HelixAI/releases/latest",
    // La liste, pas « latest » : GitHub n'y range pas les versions d'essai (404 au 25/12/2026).
    applicationTelephone: "https://github.com/medhiclb/HelixAI-mobile/releases",
    sourceCode: "https://github.com/medhiclb/HelixAI",
    dpoEmail: "dpo@helix-agence.fr",
    supportEmail: "support@helix-agence.fr",
  },
  footer: {
    copyright: `© ${new Date().getFullYear()} Helix Agence`,
    // Nom commercial d'une micro-entreprise : le titulaire des droits est son exploitant (COPYRIGHT.md).
    legalName: "Helix Agence",
  },
};

/** Modules réellement actifs : preset d'édition + surcharges éventuelles. */
export const features: Features = {
  ...EDITION_PRESETS[branding.edition],
  ...(branding.featureOverrides ?? {}),
};

export default branding;
