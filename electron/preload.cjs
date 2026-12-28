/**
 * Pont entre l'interface et le système, réduit au strict nécessaire.
 *
 * L'isolation de contexte est active : la page n'a aucun accès à Node. Ce
 * fichier ouvre trois portes. La première : demander au système d'afficher
 * son sélecteur de dossier. La page ne peut pas choisir le dossier à sa place,
 * ni lire quoi que ce soit ; elle déclenche une fenêtre que la personne remplit
 * elle-même, et récupère le chemin qu'elle a désigné.
 *
 * Tout ce qui touche aux fichiers continue de passer par la passerelle, qui
 * vérifie. Ce pont ne contourne rien.
 */

const { contextBridge, ipcRenderer } = require("electron");

/*
 * La seconde : l'état de la mise à jour de l'application (electron/miseAJour.cjs).
 * La page lit un état, demande une vérification, ou l'installation d'une
 * version déjà téléchargée et vérifiée. Elle ne fournit ni adresse ni fichier :
 * le flux vient du paquet, le lien de téléchargement aussi.
 */
/*
 * Coffre des secrets (electron/coffre.cjs).
 *
 * Lu **ici**, une fois, avant le premier script de la page : l'interface a
 * besoin de son jeton de séance au moment même où elle construit l'adresse de
 * la passerelle, c'est-à-dire avant d'avoir pu attendre quoi que ce soit. Un
 * seul aller-retour synchrone au démarrage ; ensuite, les écritures sont
 * asynchrones. Le rendu ne voit jamais le fichier ni la clé : seulement les
 * valeurs qu'il y a lui-même rangées.
 */
const coffreInitial = (() => {
  try {
    return ipcRenderer.sendSync("helix:coffre-initial");
  } catch {
    return { disponible: false, valeurs: {} };
  }
})();

/*
 * Un processus principal d'une version antérieure (application reconstruite
 * pendant qu'elle tournait) n'a pas ce canal : pas de réponse, pas de grand
 * stockage, et l'interface garde le stockage du navigateur.
 */
const grandInitial = (() => {
  try {
    const r = ipcRenderer.sendSync("helix:grand-initial");
    return r && typeof r === "object" ? r : { disponible: false, cles: [], valeurs: {} };
  } catch {
    return { disponible: false, cles: [], valeurs: {} };
  }
})();

contextBridge.exposeInMainWorld("helix", {
  /** La langue de l'écran, pour les textes de l'application elle-même (zone de notification, menu). */
  langue: (code) => ipcRenderer.send("helix:langue", String(code)),
  /**
   * « Mot de passe oublié ? » sur la machine de l'instance (electron/motDePasseOublie.cjs) :
   * l'ordinateur reconnaît la session (macOS), ou un code écrit dans un fichier
   * (Windows, Linux), puis le processus principal remet le nouveau mot de passe
   * à sa passerelle. La page ne voit jamais le code du fichier.
   */
  motDePasseOublie: {
    etat: () => ipcRenderer.invoke("helix:mdp-oublie-etat"),
    ecrireCode: (demande) => ipcRenderer.invoke("helix:mdp-oublie-fichier", demande),
    redefinir: (demande) => ipcRenderer.invoke("helix:mdp-oublie", demande),
    /** Repartir de zéro sur cet ordinateur (electron/repartirDeZero.cjs) : rien n'est supprimé, tout est mis de côté. */
    apercuRepartir: () => ipcRenderer.invoke("helix:repartir-apercu"),
    repartir: (demande) => ipcRenderer.invoke("helix:repartir", demande),
    bilanRepartir: () => ipcRenderer.invoke("helix:repartir-bilan"),
    oublierBilanRepartir: () => ipcRenderer.invoke("helix:repartir-oublier"),
  },
  /** Le système du poste (`darwin`, `win32`, `linux`) : l'écran dit ce qui vaut ici. */
  plateforme: process.platform,
  /** Le processeur (`arm64`, `x64`) : « Signaler un problème » distingue ainsi un Mac Apple silicon d'un Mac Intel (27/09/2026). */
  architecture: process.arch,
  /**
   * Ouvre le sélecteur de dossier du système. Renvoie le chemin, ou null.
   * `options` (titre, message, bouton), déjà traduits par l'écran : sans eux,
   * ceux du dossier de travail (l'emplacement des modèles a les siens, 28/09/2026).
   */
  choisirDossier: (options) => ipcRenderer.invoke("helix:choisir-dossier", options),
  /**
   * Copier du texte (electron/pressePapiers.cjs, 27/09/2026) : la permission
   * du presse-papiers est refusée à la page, les boutons « Copier » passent
   * donc par ici. Écrire seulement, jamais lire ; `vider` n'efface que la
   * dernière copie faite par Helix, si elle y est encore.
   */
  pressePapiers: {
    ecrire: (texte) => ipcRenderer.invoke("helix:presse-papiers-ecrire", texte),
    image: (octets) => ipcRenderer.invoke("helix:presse-papiers-image", octets),
    vider: (texte) => ipcRenderer.invoke("helix:presse-papiers-vider", texte),
  },
  /**
   * Relance la passerelle de cette machine. Sert quand l'instance vient d'être
   * ouverte aux collègues : l'adresse d'écoute se choisit au démarrage.
   */
  redemarrerPasserelle: () => ipcRenderer.invoke("helix:passerelle-redemarrer"),
  /** La ligne de commande `helix` : état, pose du lanceur dans ~/.local/bin (helix.cmd dans ~\.helix\bin sous Windows), retrait. */
  ligneDeCommande: {
    etat: () => ipcRenderer.invoke("helix:cli-etat"),
    installer: () => ipcRenderer.invoke("helix:cli-installer"),
    retirer: () => ipcRenderer.invoke("helix:cli-retirer"),
  },
  coffre: {
    /** Le système sait-il chiffrer ? Sinon l'interface garde son repli. */
    disponible: coffreInitial.disponible === true,
    /** Valeurs présentes au démarrage. Copie figée, jamais relue du disque. */
    valeurs: coffreInitial.valeurs ?? {},
    /**
     * Préférences de l'ancienne origine `file://`, à appliquer une seule fois
     * (electron/reprise.cjs). Vide ensuite, et pour toujours.
     */
    reprise: coffreInitial.reprise ?? {},
    poser: (cle, valeur) => ipcRenderer.invoke("helix:coffre-poser", cle, valeur),
  },
  /** Grand stockage des Chats (electron/grandStockage.cjs), sans la limite du navigateur. */
  grand: {
    disponible: grandInitial.disponible === true,
    cles: grandInitial.cles ?? [],
    valeurs: grandInitial.valeurs ?? {},
    illisibles: Array.isArray(grandInitial.illisibles) ? grandInitial.illisibles : [],
    /** Fichiers trouvés illisibles pendant cette séance : pourquoi, et où la copie a été gardée (bandeau de l'interface). */
    incidents: grandInitial.incidents && typeof grandInitial.incidents === "object" ? grandInitial.incidents : {},
    poser: (cle, valeur) => ipcRenderer.invoke("helix:grand-poser", cle, valeur),
    /** L'instance a rendu cette collection : le processus principal cesse de la tenir pour illisible. */
    relu: (cle) => ipcRenderer.invoke("helix:grand-relu", cle),
  },
  miseAJour: {
    etat: () => ipcRenderer.invoke("helix:maj-etat"),
    verifier: () => ipcRenderer.invoke("helix:maj-verifier"),
    installer: () => ipcRenderer.invoke("helix:maj-installer"),
    ouvrirPaquet: () => ipcRenderer.invoke("helix:maj-ouvrir-paquet"),
    /** Nouveautés des versions (23/10/2026) : `{ depuis?, jusqua, langue }`, lues par le processus principal dans les publications GitHub. */
    nouveautes: (demande) => ipcRenderer.invoke("helix:maj-nouveautes", demande),
    /** Version d'avant ce lancement, si l'application vient d'être mise à jour. */
    lancement: () => ipcRenderer.invoke("helix:maj-lancement"),
    nouveautesVues: (reglage) => ipcRenderer.invoke("helix:maj-nouveautes-vues", reglage),
    /** Abonnement aux changements ; renvoie la fonction de désabonnement. */
    surChangement: (rappel) => {
      const ecouteur = (_evenement, etat) => rappel(etat);
      ipcRenderer.on("helix:maj-etat", ecouteur);
      return () => ipcRenderer.removeListener("helix:maj-etat", ecouteur);
    },
  },
  /*
   * La troisième : le bot de réunion (electron/botReunion.cjs). La page
   * désigne une réunion Google Meet et confie l'adresse de l'instance et sa
   * séance, pour que le son parte au bon endroit ; le processus principal
   * vérifie le lien et n'ouvre que Google Meet.
   */
  /**
   * Invitation arrivée par lien `helix://rejoindre` : le collègue a cliqué
   * dans son mail, le système a réveillé l'application, et l'écran de
   * rattachement se remplit tout seul. Le rappel peut arriver avant que la
   * page soit prête : le processus principal garde alors le lien et le
   * redonne à l'abonnement.
   */
  surInvitation: (rappel) => {
    const ecouteur = (_evenement, invitation) => rappel(invitation);
    ipcRenderer.on("helix:invitation", ecouteur);
    ipcRenderer.send("helix:invitation-prete");
    return () => ipcRenderer.removeListener("helix:invitation", ecouteur);
  },
  /**
   * Lien `helix://chat` vers un Chat partagé (14/12/2026) : l'application va
   * au Chat, que l'instance montre ou non. Le processus principal garde le
   * lien jusqu'à ce que la page soit prête.
   */
  surLienChat: (rappel) => {
    const ecouteur = (_evenement, lien) => rappel(lien);
    ipcRenderer.on("helix:lien-chat", ecouteur);
    ipcRenderer.send("helix:lien-chat-pret");
    return () => ipcRenderer.removeListener("helix:lien-chat", ecouteur);
  },
  /** Le raccourci de dictée (28/12/2026, electron/dicter.cjs). */
  dicterReglage: {
    etat: () => ipcRenderer.invoke("helix:dicter-etat"),
    regler: (reglage) => ipcRenderer.invoke("helix:dicter-reglage", reglage),
  },
  /**
   * « Helix partout » (28/12/2026, electron/partout.cjs) : le réglage du
   * raccourci global, et le Chat que sa fenêtre passe à celle-ci. La sélection
   * lue ailleurs ne passe jamais par ici.
   */
  partoutReglage: {
    etat: () => ipcRenderer.invoke("helix:partout-etat"),
    regler: (reglage) => ipcRenderer.invoke("helix:partout-reglage", reglage),
    autoriser: () => ipcRenderer.invoke("helix:partout-accessibilite"),
    surChat: (rappel) => {
      const ecouteur = (_evenement, chat) => rappel(chat);
      ipcRenderer.on("helix:partout-chat", ecouteur);
      ipcRenderer.send("helix:partout-chat-pret");
      return () => ipcRenderer.removeListener("helix:partout-chat", ecouteur);
    },
  },
  /**
   * Le son de l'ordinateur (28/12/2026, electron/sonOrdinateur.cjs) : est-ce
   * possible ici, et « la personne vient de cliquer ». Le son lui-même passe
   * par `getDisplayMedia`, que le processus principal accorde ou refuse.
   */
  sonOrdinateur: {
    disponible: () => ipcRenderer.invoke("helix:son-ordinateur-etat"),
    preparer: () => ipcRenderer.invoke("helix:son-ordinateur-preparer"),
  },
  /**
   * Assistant de bureau (15/12/2026, electron/assistant.cjs) : sa fenêtre
   * compacte charge cette même interface avec ce même préchargement. La page
   * ouvre ou réduit la fenêtre, donne le nom choisi (borné par le processus
   * principal), dit si le micro du réveil vocal est ouvert (pris en compte
   * seulement depuis la fenêtre compacte), règle la pastille. Elle ne choisit
   * ni adresse, ni fichier, ni fenêtre.
   */
  assistant: {
    etat: () => ipcRenderer.invoke("helix:assistant-etat"),
    regler: (reglage) => ipcRenderer.invoke("helix:assistant-reglage", reglage),
    ouvrir: () => ipcRenderer.send("helix:assistant-ouvrir"),
    reduire: () => ipcRenderer.send("helix:assistant-reduire"),
    ouvrirApplication: () => ipcRenderer.send("helix:assistant-application"),
    nom: (nom) => ipcRenderer.send("helix:assistant-nom", String(nom)),
    ecoute: (actif) => ipcRenderer.send("helix:assistant-ecoute", actif === true),
    surVisibilite: (rappel) => {
      const ecouteur = (_evenement, visible) => rappel(visible === true);
      ipcRenderer.on("helix:assistant-visible", ecouteur);
      return () => ipcRenderer.removeListener("helix:assistant-visible", ecouteur);
    },
    surArretEcoute: (rappel) => {
      const ecouteur = () => rappel();
      ipcRenderer.on("helix:assistant-arreter-ecoute", ecouteur);
      return () => ipcRenderer.removeListener("helix:assistant-arreter-ecoute", ecouteur);
    },
  },
  bot: {
    envoyer: (demande) => ipcRenderer.invoke("helix:bot-envoyer", demande),
    arreter: (reunionId) => ipcRenderer.invoke("helix:bot-arreter", reunionId),
    afficher: (reunionId) => ipcRenderer.invoke("helix:bot-afficher", reunionId),
    liste: () => ipcRenderer.invoke("helix:bot-liste"),
    automatique: (autorisation) => ipcRenderer.invoke("helix:bot-auto", autorisation),
    compte: (action) => ipcRenderer.invoke("helix:bot-compte", action),
    surChangement: (rappel) => {
      const ecouteur = (_evenement, bots) => rappel(bots);
      ipcRenderer.on("helix:bot-etat", ecouteur);
      return () => ipcRenderer.removeListener("helix:bot-etat", ecouteur);
    },
  },
});
