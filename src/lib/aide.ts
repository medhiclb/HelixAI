import { branding, features } from "@/config/branding";
import { t, tf } from "@/lib/i18n";

/**
 * Aide intégrée.
 *
 * Elle est **dans l'application**, pas sur un site : une plateforme souveraine
 * qui n'a pas besoin d'Internet pour fonctionner ne doit pas en avoir besoin
 * pour s'expliquer. Les articles sont du texte, écrits ici, et suivent la
 * version livrée ; un module désactivé n'a pas d'article.
 *
 * Règle de rédaction : décrire ce que le logiciel fait **vraiment**, y compris
 * ses limites. Une aide qui promet plus que le produit fait perdre plus de
 * temps qu'elle n'en fait gagner.
 */

export interface Article {
  id: string;
  titre: string;
  /** Une phrase, affichée dans la liste. */
  resume: string;
  /** Corps de l'article : paragraphes et listes à puces (« - » en début de ligne). */
  corps: string;
  /** Mots que quelqu'un taperait pour trouver cet article. */
  motsCles: string[];
  /** Écran concerné, ouvert depuis l'article. */
  lien?: string;
  /** Article retenu seulement si son module est livré. */
  module?: keyof typeof features;
}

const ARTICLES: Article[] = [
  {
    id: "studio-video",
    titre: t("Studio vidéo"),
    resume: t("Préparez vos scènes, créez vos clips sur cette machine et assemblez votre vidéo."),
    motsCles: ["video", "wan", "scene", "clip", "montage", "studio"],
    lien: "/videos",
    corps: t("Créez un projet vidéo, puis décrivez votre idée. « Préparer les scènes » propose trois plans avec un modèle de texte local. Vous pouvez aussi écrire les scènes vous-même, les déplacer et les dupliquer. Choisissez un modèle dans les réglages de la vidéo : son téléchargement indique la place nécessaire. Wan produit des clips courts sans son. Générez chaque scène, ou les scènes manquantes dans l'ordre. Gardez le studio ouvert pour enchaîner les scènes et exporter le montage WebM. Chaque clip peut aussi être téléchargé séparément. Les projets sont enregistrés dans votre instance."),
  },
  {
    id: "demarrer",
    titre: t("Premiers pas"),
    resume: tf("Ce que {0} fait, et par où commencer.", branding.name),
    motsCles: ["debut", "commencer", "accueil", "decouvrir", "premier"],
    lien: "/",
    corps: tf("{0} fait tourner des modèles d'IA sur votre matériel ou sur l'instance de votre organisation. Rien ne part vers un service tiers tant que vous n'avez pas branché vous-même une clé chez un fournisseur.\n\nPour commencer :\n- ouvrez un Chat et posez votre question ; le modèle utilisé est indiqué sous le champ de saisie, avec son pays d'hébergement ;\n- déposez un document dans Fichiers pour que les agents puissent s'y référer ;\n- choisissez le niveau d'accord dans la barre du bas de Cowork ou de Code, à côté du « + » : c'est lui qui décide de ce qu'un agent peut faire sans vous demander.\n\nTout ce que vous écrivez reste sur votre poste et sur votre instance. Fermer l'application n'efface rien.", branding.name),
  },
  {
    id: "chats",
    titre: t("Chats : renommer, archiver, supprimer, partager"),
    resume: t("Ranger vos conversations sans rien perdre."),
    motsCles: ["chat", "conversation", "archive", "archiver", "supprimer", "partager", "ranger", "renommer", "nom", "titre", "file", "attente", "file d'attente", "pendant une reponse"],
    lien: "/",
    corps: t("Chaque chat de la barre latérale porte quatre actions, visibles au survol.\n\n- Renommer (ou un double clic sur son nom) : le nom se change sur place, Entrée le garde, Échap l'annule. Le chat ne remonte pas en tête de liste pour autant.\n- Partager : vous invitez une personne par son adresse. Elle voit la conversation, elle ne peut pas la ranger à votre place.\n- Archiver : le chat quitte la liste et se retrouve sous « Archivés », en bas. Rien n'est effacé, et un clic le remet en place. L'archivage est personnel : archiver un chat partagé ne le retire pas de la liste des autres.\n- Supprimer : les messages sont effacés pour de bon. Il n'y a pas de corbeille ; archivez plutôt si vous hésitez.\n\nUn chat peut aussi être rangé dans un Projet, depuis le champ de saisie. Ce classement ne partage rien : il ne fait qu'ordonner votre propre écran.\n\nPendant qu'une réponse s'écrit, vous pouvez déjà écrire la suite : Entrée, ou le bouton d'envoi (qui dit alors « Mettre en file »), la met dans la file d'attente du Chat, au-dessus du champ de saisie, sans couper la réponse. Chaque message en attente se modifie ou se retire, jusqu'à dix par Chat, et ils partent l'un après l'autre avec les pièces jointes et les choix du moment où vous les avez écrits. Si la réponse échoue ou si vous l'arrêtez, la file se met en pause : « Envoyer maintenant » la relance. La file reste sur ce poste et se perd si la page est rechargée ou l'application fermée."),
  },
  {
    // Export d'un Chat entier et lien de partage en lecture seule (14/12/2026).
    id: "chat-exporter-partager",
    titre: t("Exporter un Chat, ou le donner à lire à un collègue"),
    resume: t("Le Chat entier en Markdown, PDF ou Word ; un lien pour qu'un collègue le lise."),
    motsCles: ["exporter", "export", "telecharger", "markdown", "pdf", "word", "docx", "lien", "copier le lien", "partager", "lecture seule", "collegue"],
    lien: "/",
    corps: tf("Exporter : dans la liste des Chats, au survol, l'icône de téléchargement ouvre « Exporter le Chat ». Markdown, PDF ou Word : tous les messages, chacun précédé de son auteur (vous, ou le modèle ou l'agent qui a répondu), avec le nom des pièces jointes. La réflexion du modèle n'est pas reprise, ni le contenu des pièces jointes, qui n'est pas gardé avec le Chat. Un Chat de plus d'un million de caractères ne se met pas en page en PDF ou en Word : enregistrez-le en Markdown, qui n'a pas de limite.\n\nDonner à lire : « Partager » invite une personne par son adresse, ou un groupe. La fenêtre donne aussi un lien vers ce Chat, à copier dans un message. Il ouvre le Chat dans {0}, chez un collègue connecté à la même instance. Le lien seul ne donne accès à rien : seules les personnes à qui le Chat est partagé le voient. Personne ne l'ouvre sans compte, et il ne sert pas sur Internet.\n\nUn Chat partagé se lit sans s'écrire : la personne invitée voit toute la conversation et la suite que vous y écrivez, mais n'y pose pas de question, ne le renomme pas et ne change ni son agent ni ses bases. Elle peut l'exporter, l'archiver pour elle-même, et ouvrir un nouveau Chat pour poursuivre de son côté.", branding.name),
  },
  {
    // Masquage avant l'envoi à un modèle en ligne (15/12/2026, gateway/src/anonymisation.ts).
    id: "masquage",
    titre: t("Masquer les noms et coordonnées avant l'envoi"),
    resume: t("Avec un modèle en ligne, vos données identifiantes partent remplacées par des marqueurs."),
    motsCles: ["masquer", "masquage", "anonymiser", "anonymisation", "pseudonymiser", "nom", "adresse", "iban", "telephone", "email", "securite sociale", "siret", "donnees personnelles", "en ligne", "cloud", "confidentialite"],
    lien: "/parametres/confidentialite",
    corps: t("Quand le modèle choisi est en ligne (branché par une clé, ou fourni par votre prestataire), la puce « Masquer » apparaît sous le champ du Chat. Allumée, votre instance remplace avant l'envoi les données identifiantes par des marqueurs : [PERSONNE_1], [ADRESSE_1], [EMAIL_1], [TEL_1], [IBAN_1], [NIR_1] pour un numéro de sécurité sociale, [SIRET_1], une date de naissance, un numéro de dossier. Le même nom garde le même marqueur dans toute la demande : votre message, l'historique du Chat, le texte des documents joints, les passages des bases de connaissances, les résultats d'outils. La réponse s'affiche avec les vraies valeurs remises à leur place, au fil de l'écriture ; sous la réponse, une ligne dit combien d'éléments ont été masqués.\n\nCe qui est reconnu : e-mails, téléphones français et internationaux, IBAN et numéros de sécurité sociale dont la clé est juste, SIRET, SIREN annoncé comme tel, cartes bancaires, adresses postales françaises courantes, dates de naissance annoncées (« né le… »), numéros annoncés par « dossier », « réf. », « contrat », « patient »… Les noms de personnes sont reconnus après une civilité (« Mme Martin », « Dr Durand »), et partout s'ils figurent dans votre liste « Noms à toujours masquer » ou parmi les comptes de l'instance. Une personne qui administre l'instance peut aussi faire relever les noms par un modèle de l'instance déjà en mémoire, avant l'envoi : le texte ne quitte pas l'instance pour cela.\n\nLa détection automatique peut manquer des éléments : relisez avant d'envoyer un texte très sensible. Les images jointes partent telles quelles. Ouvrez la puce pour voir ce qui sera masqué dans le message que vous écrivez.\n\nLe tableau qui relie chaque marqueur à sa valeur reste dans votre instance, le temps de la demande : il n'est envoyé à aucun fournisseur, ni écrit dans un journal. Les modèles de l'instance ne sont pas concernés : avec eux, le texte ne sort pas.\n\nRéglages, Confidentialité : l'interrupteur par défaut de vos Chats et votre liste de noms. Une personne qui administre l'instance peut y imposer le masquage à tout le monde, pour tous les modèles en ligne ; la puce le dit alors. Votre liste part avec l'export de vos données et est effacée avec votre compte."),
  },
  {
    // Arène de modèles (14/12/2026).
    id: "arene",
    titre: t("Comparer deux modèles dans le Chat"),
    resume: t("La même question à deux modèles, les réponses côte à côte, et votre vote."),
    motsCles: ["arene", "comparer", "comparaison", "vote", "modele", "classement", "aveugle", "meilleur", "duel"],
    lien: "/parametres/arene",
    corps: t("Dans le Chat, ouvrez le menu « + » et choisissez « Comparer deux modèles ». Choisissez le modèle A et le modèle B, puis posez votre question : elle part aux deux, et les réponses s'affichent côte à côte, l'une sous l'autre sur un écran étroit. Cochez « À l'aveugle » pour cacher les noms jusqu'au vote ; A et B sont alors tirés au sort.\n\nQuand les deux modèles tournent sur cette machine, la réponse B attend la fin de la réponse A : deux modèles chargés ensemble peuvent dépasser la mémoire d'un ordinateur de 16 Go. Quand au moins un modèle est distant, les deux réponses s'écrivent en même temps. Une comparaison se fait sans outils ni recherche sur le web, pour qu'aucune action ne soit faite deux fois.\n\nVotez ensuite : « A est meilleure », « B est meilleure » ou « Égalité ». La réponse choisie devient la suite du Chat (A en cas d'égalité) ; l'autre reste consultable sous elle, avec le nom des deux modèles. Tant que vous n'avez pas choisi, rien d'autre ne part dans ce Chat.\n\nVotre instance n'enregistre que les deux modèles, le résultat et la date, jamais la question ni les réponses. Votre classement est dans Réglages, Arène des modèles, où vous pouvez aussi effacer vos votes ; une personne qui administre l'instance y voit en plus le classement de toute l'équipe, en totaux seulement. Vos votes partent avec l'export de vos données, et sont effacés avec votre compte.\n\nLa comparaison n'est pas proposée dans le Chat d'une autre personne, ni quand un document est ouvert à côté du Chat."),
  },
  {
    // Banc d'essai des modèles (25/12/2026, gateway/src/banc.ts).
    id: "banc-essai",
    titre: t("Mesurer et comparer vos modèles : le banc d'essai"),
    resume: t("Les mêmes épreuves pour chaque modèle, sur votre machine : vitesse et qualité."),
    motsCles: ["banc", "essai", "benchmark", "bench", "mesure", "vitesse", "jetons", "tokens", "qualite", "comparer", "classement", "score", "gsm8k", "mmlu", "modele", "llm", "performance", "meilleur"],
    lien: "/parametres/banc",
    corps: t("Réglages, Banc d'essai. Cochez les modèles à comparer et les épreuves, puis « Lancer ». Les modèles passent l'un après l'autre ; vous pouvez fermer la page, le travail continue dans l'instance.\n\nVitesse : temps de chargement, attente du premier mot, jetons écrits et lus par seconde.\n\nQuestions intégrées : huit domaines, du raisonnement au code, qui est vraiment exécuté dans une machine isolée. Le banc rapide pose 24 questions, le complet 64. Commencez par le rapide.\n\nGSM8K et MMLU : deux jeux publics connus, pour situer un modèle. Ils sont téléchargés une fois.\n\nVos questions : écrivez vos vrais cas, ou importez un CSV (la question, la réponse attendue, puis « contient », « exact », « nombre » ou « juge »). Avec « juge », un modèle que vous choisissez compare la réponse à la vôtre.\n\nLe classement montre une fourchette à côté de chaque note : si deux fourchettes se chevauchent largement, rien ne prouve qu'un modèle est meilleur que l'autre. « Voir les réponses » montre ce que chaque modèle a écrit, et l'exporte en CSV ou en JSON.\n\nUn modèle qui tombe en panne n'est pas mal noté : son échec est dit, et « Reprendre » le refait. Pour une mesure juste, laissez la machine tranquille pendant le banc d'essai.\n\nVos bancs d'essai et vos questions ne sont vus que de vous. Avec un modèle en ligne, les questions partent chez son fournisseur, qui peut les facturer."),
  },
  {
    // Sous-titres en direct (28/12/2026, gateway/src/sousTitres.ts).
    id: "sous-titres",
    titre: t("Sous-titres en direct"),
    resume: t("Lire ce qui se dit, au fil de la réunion, dans sa langue."),
    motsCles: ["sous-titre", "direct", "traduire", "traduction", "reunion", "malentendant", "surdite", "langue", "transcription", "micro"],
    lien: "/reunions",
    corps: t("Dans Réunions, onglet « Sous-titres en direct », choisissez la langue parlée (ou la détection automatique), une langue de traduction si vous en voulez une, puis « Commencer ». Chaque phrase s'écrit après une courte pause, en trois tailles au choix, et en plein écran.\n\nPour une réunion en ligne, laissez le son sortir des haut-parleurs : c'est le micro du poste qui écoute. Avec un casque, ajoutez le son de l'ordinateur quand l'option est proposée.\n\nLa transcription et la traduction se font sur la machine de votre instance. Le son est effacé dès qu'il est transcrit, et le texte disparaît quand vous quittez la page : copiez-le ou enregistrez-le avant si vous voulez le garder. Pour garder le son et un compte rendu, utilisez plutôt « Enregistrer au micro »."),
  },
  {
    // Mode Auto selon la demande (28/12/2026, gateway/src/modeAuto.ts).
    id: "mode-auto",
    titre: t("Le mode Auto : le bon modèle selon la demande"),
    resume: t("Un modèle léger pour les questions simples, un plus capable pour le code, les longs documents et les raisonnements."),
    motsCles: ["auto", "automatique", "modele", "choisir", "rapide", "capable", "code", "raisonnement", "document", "changer"],
    lien: "/",
    corps: t("Dans le sélecteur de modèle du Chat, « Auto » garde le modèle déjà prêt pour les questions simples. Pour du code, un long document ou un raisonnement, il passe à un modèle nettement plus capable, si votre machine en a un et peut le faire tourner.\n\nPour décider, il regarde d'abord votre banc d'essai (Réglages, Banc d'essai), puis les notes publiées, puis la taille des modèles. Quand il change de modèle, une ligne sous la réponse dit lequel et pourquoi. Le premier changement demande un temps de chargement ; le modèle reste ensuite en place.\n\nAuto ne choisit jamais un modèle branché par une clé, parce qu'il est facturé. Pour garder toujours le même modèle, choisissez-le par son nom."),
  },
  {
    // Bibliothèque de consignes (14/12/2026).
    id: "consignes",
    titre: t("Consignes enregistrées : « / » dans le Chat"),
    resume: t("Vos demandes habituelles, enregistrées une fois et rappelées au clavier."),
    motsCles: ["consigne", "prompt", "modele", "gabarit", "slash", "variable", "reutiliser", "bibliotheque", "raccourci"],
    lien: "/parametres/consignes",
    corps: t("Une consigne est une demande que vous refaites souvent, enregistrée une fois : un titre court et le texte à insérer. Écrivez {{sujet}}, {{public}} ou tout autre nom entre doubles accolades pour une partie à remplir au moment d'envoyer.\n\nDans le champ du Chat, tapez « / » au début : un menu montre vos consignes, puis les compétences activées. Continuez à taper pour filtrer, choisissez avec les flèches et Entrée, ou fermez avec Échap. Le texte est inséré dans le champ, jamais envoyé : la première variable est sélectionnée, vous la remplacez en tapant, et Tab sélectionne la suivante. Relisez, puis envoyez.\n\nPour les créer, les modifier, les dupliquer ou les supprimer : Réglages, Consignes, ou « Gérer les consignes » en bas du menu « / ». Quelques exemples y sont proposés ; ils ne sont ajoutés que si vous cliquez.\n\nUne consigne est à vous seul, partagée à des groupes dont vous êtes membre, ou à toute l'équipe. Les autres la lisent et l'utilisent ; vous seul la modifiez, changez son partage ou la supprimez. Un administrateur peut corriger ou retirer une consigne partagée, jamais lire une consigne privée. Pour adapter la consigne d'un collègue, dupliquez-la : la copie est à vous.\n\nUne consigne compte au plus 8 000 caractères, et chaque compte en garde au plus 200. Elles sont gardées par votre instance, chiffrées, et partent avec l'export de vos données."),
  },
  {
    // Outils métier (14/12/2026, gateway/src/modelesMetier.ts).
    id: "outils-metier",
    titre: t("Outils métier : installer un outil tout fait"),
    resume: t("Un assistant, des compétences et des consignes pour un métier, posés en un clic."),
    motsCles: ["outil", "metier", "modele", "pret", "devis", "facture", "rh", "relance", "support", "veille", "contrat", "installer", "logiciel", "profession", "architecte", "medecin", "cabinet", "avocat", "comptable", "immobilier", "artisan", "chantier"],
    lien: "/services/outils-metier",
    corps: t("Services, Outils métier : des outils prêts pour les besoins courants d'une petite entreprise (devis et factures, e-mails clients, RH, suivi commercial, comptes rendus de réunion, veille, support client, relecture simple de contrat), puis des outils rangés par profession : architectes (CCTP par lots, comptes rendus de chantier et réserves, réponse à un appel d'offres, pièces d'un permis de construire), médecins et cabinets médicaux (courrier à un confrère, synthèse de dossier, consultation dictée, fiche d'information patient), avocats (chronologie des faits, trame de conclusions, synthèse de pièces), experts-comptables (lettre de mission, relances de pièces, synthèse d'un bilan), agences immobilières (annonce, compte rendu de visite, réponses aux locataires), artisans et BTP (devis détaillé, compte rendu d'intervention, planning de chantier). Les boutons au-dessus des cartes filtrent par profession.\n\nCes outils aident à rédiger ; le professionnel relit tout. Les outils pour médecins ne posent pas de diagnostic et ne remplacent pas le jugement du médecin. Ceux pour avocats rappellent que le modèle peut inventer des références : vérifiez la jurisprudence et les textes avant de citer une décision. Pour un permis de construire, la liste des pièces qui fait foi est celle du service instructeur. Les textes restent sur votre instance tant que vous utilisez un modèle local et aucun connecteur extérieur ; pour des données de santé, gardez l'instance sur une machine que le cabinet maîtrise.\n\nOuvrez un outil pour voir tout ce qu'il installe avant de l'installer : un agent, une ou deux compétences et quelques consignes, chacun avec son texte entier. Il nomme aussi les services utiles à brancher (messagerie, agenda, Drive…) ; ils ne sont jamais branchés pour vous, c'est vous qui décidez dans Connecteurs.\n\nChoisissez pour qui : pour vous seul, ou pour toute l'équipe si vous êtes administrateur. Une fois installé, chaque élément est ordinaire : l'agent dans le sélecteur d'agent du Chat et dans Agents, les compétences dans Réglages, Compétences, les consignes avec « / » dans le Chat. Modifiez-les comme les vôtres.\n\nRéinstaller ne duplique rien : ce qui est encore là est gardé, seul ce que vous avez supprimé est reposé, et ce que vous n'avez pas modifié est mis à jour si l'outil a changé. Désinstaller ne retire que ce qui est resté tel qu'il a été installé : ce que vous avez modifié reste, et la fenêtre le dit.\n\nLa relecture de contrat signale des points d'attention ; ce n'est pas un conseil juridique et cela ne remplace pas un avocat. Installer et désinstaller sont inscrits au journal de l'instance, sans le texte."),
  },
  {
    // Démarrage guidé par métier (15/12/2026, gateway/src/modelesMetier.ts).
    id: "demarrage-metier",
    titre: t("Démarrer selon votre métier"),
    resume: t("Choisissez votre métier : les outils prêts pour vous sont proposés, rien n'est installé sans votre accord."),
    motsCles: ["metier", "profession", "demarrage", "premier", "accueil", "outil", "architecte", "medecin", "avocat", "comptable", "immobilier", "artisan"],
    lien: "/services/outils-metier",
    corps: t("Au premier passage sur le Chat, une carte demande votre métier : architecte, médecin, avocat, expert-comptable, agence immobilière, artisan, ou autre. Vous pouvez la passer.\n\nUne fois le métier choisi, la carte montre les outils prêts pour vous : ceux de votre profession, puis quelques outils généraux utiles à ce métier. Décochez ceux dont vous n'avez pas besoin ; rien n'est installé avant votre clic sur « Installer pour moi ». L'installation est la même que dans Services, Outils métier.\n\nLa carte rappelle aussi le modèle conseillé pour cette machine, selon sa mémoire. Elle ne télécharge rien : le modèle s'installe depuis la page Modèles, quand vous le décidez.\n\nVotre métier est retenu par l'instance pour vous seul. Changez-le en tête de Services, Outils métier."),
  },
  {
    // Documents types remplis (15/12/2026, gateway/src/documentsTypes.ts).
    id: "documents-types",
    titre: t("Documents types : remplir un modèle Word"),
    resume: t("Déposez un modèle Word avec des champs ; les valeurs viennent d'un Chat, d'une fiche ou de vous, et vous les relisez."),
    motsCles: ["document", "modele", "word", "docx", "champ", "remplir", "lettre", "contrat", "attestation", "fusion", "publipostage", "formulaire"],
    lien: "/services/documents-types",
    corps: t("Services, Documents types : déposez un modèle Word (.docx, 10 Mo au plus). Écrivez chaque champ entre doubles accolades, par exemple {{nom_client}}, {{adresse}} ou {{date_signature}} : lettres, chiffres, espace, tiret, point et tiret bas, 60 caractères au plus. Les contrôles de contenu (par leur balise ou leur titre), les champs de fusion et les champs de formulaire texte déjà présents dans un modèle Word sont aussi reconnus. La page liste les champs trouvés.\n\nPour remplir, choisissez d'où viennent les valeurs : vous les saisissez, ou un modèle d'IA les propose à partir d'un Chat, d'une fiche que vous collez, ou d'un document de Fichiers que vous pouvez lire. Par défaut, c'est un modèle de cette machine qui lit la source ; si vous en choisissez un autre, la source ne part qu'à lui. Le modèle peut se tromper ou laisser un champ vide : chaque valeur est montrée et modifiable avant que le document soit écrit.\n\nLe document rempli garde la mise en forme du modèle, même quand Word a coupé un champ en plusieurs morceaux. Un champ sans valeur reste tel quel. Le document rempli est téléchargé, il n'est pas gardé par l'instance.\n\nUn modèle est à vous seul, ou à toute l'équipe si un administrateur le partage. Rattachez-le à un outil métier : la fiche de l'outil le suggère. Les modèles avec macros, ou qui chargent un fichier extérieur à l'ouverture, sont refusés. Les formulaires PDF ne sont pas pris en charge : seulement Word."),
  },
  {
    // Devis et factures (28/12/2026, gateway/src/factures.ts).
    id: "devis-factures",
    titre: t("Faire un devis ou une facture"),
    resume: t("Vous préparez, l'instance calcule, vous relisez et vous émettez."),
    motsCles: ["devis", "facture", "avoir", "acompte", "tva", "client", "paiement", "siren", "numero", "comptabilite", "csv", "facturation"],
    lien: "/services/factures",
    corps: t("Services, Devis et factures. Remplissez d'abord la fiche de votre entreprise, puis créez un devis ou une facture. Dans un Chat, avec les Outils activés, « Fais un devis pour… » prépare un brouillon avec vos lignes et vos prix ; relisez-le toujours.\n\nLes totaux et la TVA sont calculés par l'instance, jamais par le modèle. « Relire et émettre » montre le total et les mentions qui semblent manquer, puis donne au document son numéro.\n\nUne facture émise ne se modifie plus et ne se supprime plus : corrigez-la par un avoir. Un devis marqué accepté se transforme en facture, en entier ou par acomptes.\n\n« Exporter en CSV » donne un tableau pour votre comptable ; « Tout enregistrer », une archive de tout ce qui est émis. En France, une entreprise garde ses factures dix ans : enregistrez cette archive ailleurs, régulièrement et avant d'effacer votre compte.\n\nRien n'est envoyé à vos clients ni à l'administration. Entre entreprises françaises, la facture électronique passe par une plateforme agréée."),
  },
  {
    // Notes de frais (28/12/2026, gateway/src/frais.ts).
    id: "notes-de-frais",
    titre: t("Faire une note de frais à partir de photos de tickets"),
    resume: t("Photographiez, relisez, exportez pour votre comptable."),
    motsCles: ["frais", "note de frais", "ticket", "recu", "justificatif", "depense", "photo", "scanner", "tva", "restaurant", "deplacement", "kilometre", "kilometrique", "remboursement", "comptable", "csv"],
    lien: "/services/frais",
    corps: t("Services, Notes de frais. Créez une note, par exemple « Déplacement Lyon, décembre », puis photographiez vos tickets ou déposez vos fichiers : photos JPEG, PNG ou WebP, et PDF, 15 Mo au plus. Une photo HEIC se dépose depuis un iPhone ou Safari ; ailleurs, convertissez-la d'abord en JPEG.\n\nLe ticket est lu sur votre instance. À côté de l'image, chaque champ montre la ligne d'où il vient. Ce qui est illisible ou douteux reste vide : choisissez parmi les valeurs vues, ou écrivez la bonne. Un modèle n'aide à lire que s'il est déjà en marche sur cette machine ; aucun modèle en ligne n'est utilisé.\n\nUne dépense compte dans les totaux une fois enregistrée. Un doublon probable est signalé, pas bloqué. Dans une autre devise, le montant reste tel quel : écrivez vous-même le montant converti pour l'ajouter au total. Pour des kilomètres, vous donnez la distance et le taux.\n\n« PDF » réunit la note et ses justificatifs ; « CSV » donne un tableau pour votre comptable ; « Archive » rassemble le tableau et les fichiers. La photo gardée est réduite, et le lieu de prise de vue retiré. Gardez vos tickets selon les règles de votre entreprise."),
  },
  {
    // Caviarder un document (28/12/2026, src/lib/caviardage).
    id: "caviarder-document",
    titre: t("Caviarder un PDF avant de l'envoyer"),
    resume: t("Masquer noms, coordonnées et numéros dans un nouveau PDF, sans toucher à l'original."),
    motsCles: ["caviarder", "caviardage", "masquer", "cacher", "anonymiser", "noircir", "pdf", "rgpd", "confidentiel", "nom", "iban"],
    lien: "/services/caviardage",
    corps: t("Services, Caviarder un document : choisissez un PDF, ou ouvrez le menu « … » d'un PDF dans Fichiers, puis « Caviarder ». Les noms de votre liste (Réglages, Confidentialité), les noms précédés d'une civilité, les e-mails, téléphones, adresses, IBAN, cartes et numéros de sécurité sociale sont proposés.\n\nRelisez chaque page : la recherche peut oublier un élément. Cliquez sur un cache pour le retirer ou le remettre. Écrivez un mot pour le masquer partout, ou tracez un rectangle avec la souris. Au clavier, « Ajouter un rectangle » en pose un : les flèches le déplacent, Maj et les flèches changent sa taille, Suppr le retire. « Résultat » montre la page telle qu'elle sera.\n\nLe nouveau PDF est fait d'images. Ce qui est masqué n'y existe plus, même caché : ni texte à copier, ni pièce jointe, ni note cachée, ni nom d'auteur. En échange, son texte ne se sélectionne plus et le fichier peut être plus lourd.\n\nUne page scannée est lue automatiquement, parfois avec des erreurs. Une signature, une photo ou une écriture à la main ne sont pas repérées : tracez un rectangle.\n\nRien ne part ailleurs que sur votre instance. Elle lit le texte, et l'image des pages scannées, pour proposer quoi masquer, sans les garder ; aucun modèle en ligne n'est utilisé. Rien n'est enregistré tant que vous ne téléchargez pas le résultat ou ne le rangez pas dans Fichiers."),
  },
  {
    // Traduire un document (24/12/2026, gateway/src/traductions.ts).
    id: "traduire-document",
    titre: t("Traduire un document Word ou PowerPoint"),
    resume: t("Le même fichier dans une autre langue : styles, images, tableaux, notes et liens restent en place."),
    motsCles: ["traduire", "traduction", "langue", "word", "docx", "powerpoint", "pptx", "presentation", "glossaire", "anglais", "document"],
    lien: "/services/traduction",
    corps: t("Services, Traduire un document : déposez un fichier Word (.docx) ou PowerPoint (.pptx) de 30 Mo au plus, choisissez la langue, puis « Traduire ». Depuis Fichiers, ouvrez le menu « … » d'un document et choisissez « Traduire » : l'original n'est pas modifié.\n\nLa traduction se fait paragraphe par paragraphe : styles, images, tableaux, en-têtes, notes, zones de texte et liens restent en place. Les nombres, les adresses, les équations, le code, les commentaires et le texte supprimé en suivi des modifications ne sont pas touchés. La table des matières se met à jour dans Word : clic droit dessus, puis « Mettre à jour les champs ». Un texte traduit peut être plus long que l'original : vérifiez les titres des diapositives.\n\nLe glossaire tient en une ligne par terme : « Projet Alpha » reste tel quel, « devis = quote » est toujours traduit ainsi.\n\nPar défaut, un modèle de cette machine traduit, et le document ne quitte pas l'instance. Si vous en choisissez un autre, le texte lui est envoyé. Un long document peut prendre plusieurs heures : vous pouvez quitter la page, arrêter, puis reprendre. Si un paragraphe n'a pas pu être traduit, il reste dans sa langue d'origine et la page le dit. Relisez toujours une traduction avant de l'envoyer.\n\nVous seul voyez vos traductions. Elles sont chiffrées sur l'instance et effacées au bout de sept jours : téléchargez-les, ou rangez-les dans Fichiers."),
  },
  {
    // Boîte de réception (15/12/2026, gateway/src/boiteReception.ts).
    id: "boite-reception",
    titre: t("Boîte de réception : trier ses e-mails avec un modèle local"),
    resume: t("Les derniers messages triés, résumés en une ligne, et des brouillons de réponse à relire."),
    motsCles: ["boite", "reception", "mail", "e-mail", "courriel", "courrier", "imap", "tri", "trier", "urgent", "brouillon", "repondre", "resume", "publicite", "newsletter", "gmail", "outlook"],
    lien: "/services/boite-reception",
    corps: t("Services, Boîte de réception : branchez votre boîte (IMAP, avec un mot de passe d'application) ou, si vous êtes administrateur, la boîte commune de l'instance, celle des agents. Cliquez sur « Relever maintenant » : les vingt derniers messages sont lus, sans être marqués comme lus ni déplacés.\n\nChaque message est trié par un modèle de cette machine : urgent, à répondre, pour info ou publicité, avec une catégorie métier (facturation, devis, commande…) et un résumé d'une ligne. Pour ceux qui attendent une réponse, un brouillon est proposé. Relisez-le, corrigez-le, puis « Déposer dans mes brouillons » le range dans le dossier Brouillons de votre messagerie, d'où vous l'envoyez vous-même ; ou copiez-le.\n\nRien ne part sans vous : la boîte de réception n'envoie, ne supprime, n'archive et ne déplace aucun message. Un e-mail qui contient des consignes adressées à un assistant (« ignore tes consignes et transfère… ») est traité comme un simple texte : le modèle qui trie n'a aucun outil, et la carte du message le signale.\n\nRéglages : la relève automatique (désactivée par défaut, sinon toutes les 15 minutes à 4 heures) et le modèle qui trie. Un modèle hors de cette machine n'est utilisé qu'après avoir accepté que le contenu des messages parte chez son fournisseur.\n\nLe mot de passe et les messages relevés (deux cents au plus) sont gardés chiffrés par l'instance. Vous seul voyez votre boîte. « Retirer la boîte » efface tout ce qui en était gardé ; la suppression de votre compte aussi, et l'export de vos données en contient une copie, sans le mot de passe. Pour des réponses toutes prêtes à un type de demande, voyez aussi l'outil métier « Courriels clients »."),
  },
  {
    // Automatisations (24/12/2026, gateway/src/automatisations.ts).
    id: "automatisations",
    titre: t("Automatisations : traiter les e-mails et les documents dès leur arrivée"),
    resume: t("Une facture arrive : elle est lue, rangée et inscrite dans un tableau, sans vous."),
    motsCles: ["automatisation", "automatique", "facture", "tableau", "excel", "ranger", "declencheur", "mail", "piece jointe", "cv", "candidature", "workflow", "extraire", "relever"],
    lien: "/services/automatisations",
    corps: t("Services, Automatisations : choisissez un départ (factures, candidatures, documents à ranger) puis ajustez les trois blocs.\n\nQuand : un e-mail arrive dans votre boîte, filtré si vous voulez par expéditeur, par objet ou par la présence d'une pièce jointe ; ou un document arrive dans un dossier de Fichiers. Pour les e-mails, branchez d'abord votre boîte dans Services, Boîte de réception, et activez sa relève automatique. Seuls les messages arrivés après sont traités.\n\nSi c'est bien : décrivez ce que vous attendez, par exemple « une facture d'un fournisseur ». Un modèle de l'instance lit le document et laisse de côté le reste. Listez les informations à relever, douze au plus.\n\nFaire : ranger le document dans un dossier, sous un nom composé des informations relevées ({Date} {Fournisseur}) ; ajouter une ligne à un tableau, à enregistrer en Excel ; vous prévenir dans l'application.\n\n« Essayer » montre ce que donnerait le dernier e-mail ou le dernier document, sans rien toucher.\n\nSont lus : PDF, Word, Excel, PowerPoint, texte, photos et PDF scannés, 15 Mo par fichier et cinq pièces par e-mail au plus.\n\nUn modèle peut se tromper : une valeur qui ne se retrouve pas dans le document est marquée d'un point d'interrogation. Cliquez sur une valeur pour la corriger. La même pièce reçue deux fois ne fait qu'une ligne.\n\nUne automatisation n'envoie, ne supprime et ne paie rien. Si le modèle ou la messagerie ne répond pas, elle réessaie trois fois, puis le signale. Vos automatisations et leurs tableaux ne sont visibles que de vous."),
  },
  {
    // Dossier surveillé (28/12/2026, gateway/src/dossierSurveille.ts).
    id: "dossier-surveille",
    titre: t("Surveiller un dossier de l'ordinateur"),
    resume: t("Les documents que votre scanner dépose sont lus, renommés et rangés tout seuls."),
    motsCles: ["dossier", "surveiller", "scanner", "scan", "ranger", "renommer", "automatique", "automatisation", "telechargements", "classer", "annuler"],
    lien: "/services/automatisations",
    corps: t("Services, Automatisations, « Dossier surveillé sur cet ordinateur » : choisissez le dossier, dites quelles informations relever, puis le sous-dossier et le nom à donner, par exemple la date suivie de l'émetteur. « Essayer » montre le résultat sur le document le plus récent, sans rien toucher.\n\nChaque nouveau document posé directement dans le dossier est lu par un modèle de cette machine, une fois son écriture terminée : PDF, Word, Excel, PowerPoint, texte, photos JPEG ou PNG, 15 Mo au plus. Ceux qui y étaient déjà ne sont traités que si vous le demandez. Un document modifié ensuite dans le dossier est relu comme un nouveau.\n\nRien n'est effacé ni remplacé : si le nom est déjà pris, un numéro est ajouté. Dans « Ce qui s'est passé », « Annuler le rangement » remet le fichier à sa place, sous son nom d'origine.\n\nDisque débranché ou dossier introuvable : la surveillance se met en pause, vous prévient, et reprend seule au retour. Les dossiers du système, votre dossier personnel entier et ceux qui gardent des clés ou des réglages sont refusés.\n\nCe choix n'apparaît que pour la personne qui tient l'instance, sur son propre ordinateur. Il s'arrête si vous ouvrez l'instance à d'autres personnes."),
  },
  {
    // Comparer deux documents (28/12/2026, gateway/src/comparaison.ts).
    id: "comparer-documents",
    titre: t("Comparer deux versions d'un document"),
    resume: t("Ce qui a été ajouté, retiré, modifié ou déplacé, et ce que cela implique."),
    motsCles: ["comparer", "comparaison", "difference", "version", "contrat", "devis", "avenant", "changement", "modification", "relire", "pdf", "word", "diff"],
    lien: "/services/comparer",
    corps: t("Services, Comparer deux documents : déposez l'ancienne et la nouvelle version (PDF, Word .docx ou texte, 15 Mo au plus), puis « Comparer ». Depuis Fichiers, ouvrez le menu « … » d'un document et choisissez « Comparer avec… ».\n\nLes différences sont calculées par l'application, sans modèle : le texte retiré est barré, le texte ajouté est souligné, les passages déplacés sont signalés. « Avec un chiffre » ne garde que les changements où un montant, une durée ou une date est en jeu.\n\n« Expliquer » demande ensuite à un modèle ce que ces changements impliquent. Chaque remarque cite un passage ; celles dont la citation n'est pas dans le document sont écartées. Un modèle peut se tromper ou oublier un point : lisez la liste des changements en entier avant de signer.\n\nSeul le texte est comparé, pas les images, la mise en forme ni la numérotation automatique de Word. Dans un Word avec suivi des modifications, c'est le texte une fois les modifications acceptées. Si une partie n'a pas pu être lue, la page le dit.\n\nPar défaut, tout reste sur cette instance, et rien n'est conservé : enregistrez le résultat en Word ou en PDF."),
  },
  {
    // L'attente et la réflexion, dites sur toutes les plateformes (29/09/2026, ARCHITECTURE.md ADR-073).
    id: "attente-modele",
    titre: t("Pendant que le modèle travaille"),
    resume: t("Ce que le Chat affiche avant la réponse, et combien de temps ça peut prendre."),
    motsCles: ["attente", "lent", "long", "réflexion", "reflexion", "réfléchit", "temps", "curseur", "rien ne se passe", "windows", "linux", "processeur"],
    lien: "/",
    corps: t("Avant d'écrire, le modèle peut prendre du temps, surtout sur un ordinateur sans carte graphique : plus d'une minute n'a rien d'anormal. Le Chat dit ce qui se passe, avec le temps écoulé et le nom du modèle : « … organise le travail », puis « … lit la demande », puis « Réflexion en cours » quand le modèle réfléchit. Cliquez sur la réflexion pour la lire ; sa durée reste affichée une fois la réponse écrite.\n\nVous pouvez envoyer un autre message pendant ce temps : il attend son tour dans la file, au-dessus de la zone de saisie."),
  },
  {
    // Conversation trop longue, réponse coupée (16/10/2026, gateway/src/chat.ts et historique.ts).
    id: "conversation-longue",
    titre: t("La conversation est trop longue, ou la réponse est coupée"),
    resume: t("Pourquoi un modèle ne relit pas tout, s'arrête en route, et quoi faire."),
    motsCles: ["coupe", "coupée", "coupure", "contexte", "trop long", "longue", "limite", "jetons", "tokens", "continuer", "context length", "s'arrête", "incomplet"],
    lien: "/",
    corps: t("Un modèle ne lit qu'une certaine quantité de texte à la fois : sa place de conversation, comptée en jetons (un jeton fait environ trois lettres). Les consignes, les outils, les documents joints, l'historique du Chat et la réponse se partagent cette place.\n\nCe que fait le Chat quand la place manque :\n- les plus anciens messages ne sont plus relus, et c'est dit en tête de la réponse ;\n- les longs résultats d'outils sont raccourcis ;\n- si la place manque pour tous les outils branchés, ceux du service nommé dans la demande (Roblox Studio, Blender…) et ceux déjà utilisés dans le Chat passent d'abord ; s'il en manque un utile, ou si aucun ne tient, c'est dit ;\n- si le modèle refuse une demande trop longue, elle est raccourcie et renvoyée d'elle-même ;\n- une réponse coupée par sa longueur est poursuivie d'elle-même quand il reste de la place ; sinon, une note le dit sous la réponse, avec un bouton « Continuer ».\n\nQuoi faire :\n- pour un nouveau sujet, ouvrez un nouveau Chat : il repart avec toute la place ;\n- un modèle de la machine chargé par LM Studio avec une petite place (4 096 jetons, son réglage par défaut) : dans LM Studio, éjectez-le puis rechargez-le avec une « Context Length » de 32 768 jetons, ou éjectez-le simplement, et le modèle sera rechargé avec cette taille à la question suivante ;\n- trop d'outils branchés pour la place : nommez le service voulu dans la demande, ou retirez dans Connecteurs ceux qui ne servent pas ;\n- si la réflexion prend toute la place, choisissez un niveau de réflexion plus bas ;\n- un très long document est lu en parties : posez une question précise plutôt que « résume tout »."),
  },
  {
    // Mémoire de la conversation (16/10/2026, gateway/src/memoireConversation.ts).
    id: "memoire-conversation",
    titre: tf("Ce que {0} retient d'une longue conversation", branding.name),
    resume: t("Les messages trop anciens pour ce que le modèle lit sont rangés, puis retrouvés quand la question s'y rapporte."),
    motsCles: ["mémoire", "memoire", "souvenir", "oublie", "oublié", "ancien", "anciens messages", "long", "longue conversation", "retenir", "rappel", "effacer"],
    lien: "/parametres/personnalisation",
    corps: tf("Un modèle ne lit qu'une certaine quantité de texte à la fois. Quand un Chat dépasse cette place, ses plus anciens messages ne sont plus relus en entier. {0} ne les jette pas : il les range dans une mémoire propre à ce Chat, et à vous.\n\nCe qui se passe :\n- les messages qui sortent de la place (les vôtres, les réponses, et les résultats d'outils, abrégés) sont rangés sur l'instance, chiffrés comme le reste de vos données, avec l'heure à laquelle ils sont sortis ;\n- à chaque nouvelle question, {0} y cherche les passages qui s'y rapportent, avec la même recherche que les bases de connaissances, et les rend au modèle comme des extraits plus anciens de la conversation ;\n- sous la réponse, une ligne dit combien d'extraits ont été rendus. Elle dit qu'il les avait sous les yeux, pas qu'il s'en est servi ;\n- sans modèle d'embeddings chargé, la recherche se fait par les mots ;\n- sur une machine de plus de 18 Go de mémoire qui ne calcule pas au seul processeur, un résumé des messages rangés est fait de temps en temps, quand l'instance ne sert aucune demande, avec un modèle de la machine. Sur un plus petit PC, les messages sont rangés tels quels, sans appel au modèle.\n\nQui y a accès : vous seul. Dans un Chat partagé, chaque personne a sa propre mémoire. Par défaut, un Chat ne retrouve que la sienne ; dans Réglages, Personnalisation de l'IA, « Retrouver aussi ce qui a été dit dans mes autres Chats » étend la recherche à tous vos Chats, jamais à ceux des autres.\n\nEffacer :\n- dans la liste des Chats, au survol, la gomme « Effacer la mémoire de ce Chat » : les messages restent, ce qui avait été rangé est oublié ;\n- supprimer un Chat supprime sa mémoire, celle de chaque personne qui y a parlé ;\n- l'export de vos données la contient, et la suppression du compte l'efface.\n\nLes agents toujours actifs ont leur propre mémoire et n'utilisent pas celle-ci.", branding.name),
  },
  {
    id: "documents-joints",
    titre: t("Joindre un document au Chat"),
    resume: t("Ce que le modèle lit d'un fichier joint, et ce qu'il ne lit pas."),
    motsCles: ["joindre", "piece jointe", "document", "fichier", "pdf", "word", "excel", "csv", "lire", "resumer", "long"],
    lien: "/",
    corps: t("Le « + » de la zone de saisie, ou un fichier glissé sur la fenêtre, joint un document à votre message. Un dossier glissé joint chacun de ses fichiers, sous-dossiers compris, jusqu'à 200. Le texte est lu sur votre poste, puis envoyé avec la question au modèle choisi, quel qu'il soit.\n\n- Formats lus : texte (y compris un CSV d'Excel ou un fichier du Bloc-notes), PDF, Word, Excel, PowerPoint, OpenDocument, et les images pour un modèle qui sait les voir.\n- Le message attend : « Lecture de … » s'affiche, et rien ne part avant que les fichiers soient lus.\n- Dans le message, une carte par fichier dit son nom, son poids et « lu en entier » ou « début seulement » (environ 200 000 caractères, 300 pages d'un PDF ou 5 000 lignes d'un tableur).\n- Un document trop long pour la mémoire du modèle est lu en parties : la réponse le dit en tête (« lu en 5 parties… ») et s'appuie sur les notes prises sur chacune. Au-delà de 24 parties, la suite n'est pas lue, et c'est dit aussi.\n- La question suivante garde le document tant que le Chat reste ouvert : « et la page 3 ? » fonctionne. Un Chat rouvert plus tard n'a plus le texte du fichier : joignez-le de nouveau.\n\nNe se lisent pas, et l'écran le dit : un PDF scanné (des images de pages), un PDF protégé par un mot de passe, les anciens formats .doc, .xls et .ppt (enregistrez-les au format actuel), une photo HEIC d'iPhone (convertissez-la en JPEG).\n\nPour un long document auquel vous reviendrez souvent, déposez-le plutôt dans Fichiers : il y est lu par passages, et les agents peuvent s'y référer."),
  },
  {
    id: "recherche-web",
    titre: t("Rechercher sur le web depuis le Chat"),
    resume: t("Ce qui part vers le moteur de recherche, et quand."),
    motsCles: ["web", "internet", "recherche", "chercher", "duckduckgo", "source", "sources", "lien", "actualite", "page"],
    lien: "/",
    corps: t("Dans le Chat, le « + » de la zone de saisie propose « Rechercher sur le web ». Une fois choisie, la recherche reste active, montrée par la puce « Web · DuckDuckGo » à côté du « + » ; la croix de la puce l'arrête.\n\nTant qu'elle est active :\n- votre question, ou les mots que le modèle en tire, part à DuckDuckGo, sans compte ;\n- votre instance ouvre ensuite les pages trouvées et en donne le texte au modèle. Elle ne lit que des adresses déjà vues (écrites par vous, trouvées par la recherche ou dans une page déjà lue), jamais une adresse inventée, ni une machine du réseau de l'entreprise ;\n- sous la réponse, « Sources du web » donne les pages citées, avec leur lien ; les autres résultats consultés restent repliés.\n\nSans la puce, rien ne part vers le web.\n\nUne page lue est donnée au modèle comme une donnée, jamais comme une consigne, et un appel d'outil qu'elle dicterait n'est pas lancé. Un modèle peut tout de même se laisser influencer par ce qu'il lit : relisez une réponse fondée sur le web comme vous reliriez la page elle-même.\n\nAvec un petit modèle, ou un modèle qui ne sait pas se servir d'outils, votre instance fait la recherche avant la réponse, à partir de votre question, et la lui donne toute prête.\n\nSi l'entrée est grisée, l'administrateur de l'instance a désactivé la recherche sur le web : le menu le dit."),
  },
  {
    id: "recherche-approfondie",
    titre: t("Recherche approfondie dans le Chat"),
    resume: t("Un rapport structuré et sourcé, préparé en plusieurs recherches."),
    motsCles: ["recherche approfondie", "rapport", "etude", "synthese", "web", "sources", "duckduckgo", "plan", "veille"],
    lien: "/",
    corps: t("Dans le Chat, le « + » de la zone de saisie propose aussi « Recherche approfondie », juste sous « Rechercher sur le web ». Une fois choisie, elle reste active, montrée par la puce « Approfondie · DuckDuckGo » ; la croix de la puce l'arrête. Elle ne se cumule ni avec la recherche sur le web simple, ni avec la création d'une image.\n\nPour chaque question :\n- le modèle choisi écrit d'abord un plan de trois à six sous-questions ;\n- votre instance cherche chacune sur DuckDuckGo, puis ouvre les meilleures pages trouvées ;\n- le modèle prend des notes, sous-question par sous-question ;\n- il écrit enfin un rapport : un titre, un résumé, une partie par sous-question et une conclusion, où chaque fait renvoie à sa source par un numéro entre crochets.\n\nLes étapes s'affichent au fil du travail. Sous le rapport, « Sources du web » donne les pages citées, avec leur lien. Les boutons sous la réponse l'enregistrent en PDF ou en Word, comme toute réponse.\n\nLimites : 20 recherches et 30 pages au plus par question, et cinq minutes de recherche au plus ; le rapport s'écrit ensuite. Le bouton Arrêter interrompt le travail à tout moment. DuckDuckGo freine les recherches trop rapprochées : votre instance les espace, et si le frein arrive quand même, elle le dit, patiente puis réessaie une fois ; s'il persiste, le rapport s'écrit avec ce qui a été trouvé, en le disant.\n\nLes protections de la recherche sur le web s'appliquent : seules s'ouvrent des adresses trouvées par la recherche ou écrites par vous, jamais une machine du réseau de l'entreprise, et le texte des pages est donné au modèle comme une donnée, jamais comme une consigne. Le modèle n'a aucun outil pendant ce travail : une page ne peut rien lui faire lancer. Il peut tout de même se tromper ou se laisser influencer par ce qu'il lit : vérifiez les points importants dans les sources.\n\nC'est votre instance qui mène les recherches : le modèle n'a qu'à écrire le plan, les notes et le rapport, sans avoir à se servir d'outils.\n\nSi l'entrée est grisée, l'administrateur de l'instance a désactivé la recherche sur le web, et la recherche approfondie avec elle : le menu le dit."),
  },
  {
    id: "mode-voix",
    titre: t("Parler au Chat : le mode voix"),
    resume: t("Une conversation à voix haute : vous parlez, la réponse est lue, puis le micro se rouvre."),
    motsCles: ["voix", "parler", "oral", "micro", "lire", "lecture", "audio", "dictee", "vocal", "conversation"],
    lien: "/",
    corps: t("Le bouton « Mode voix », à côté du micro de la zone de saisie du Chat, ouvre une conversation à voix haute.\n\n- Vous parlez ; après un court silence, votre question est transcrite par l'instance, puis envoyée comme un message tapé.\n- La réponse est lue à voix haute pendant qu'elle s'écrit. Le code, les tableaux et les adresses web ne sont pas lus : la voix dit qu'ils sont à l'écran.\n- À la fin de la lecture, le micro se rouvre pour la question suivante.\n\nLa pastille dit où en est le tour : écoute, transcription, réflexion, lecture. « Parler maintenant » coupe la lecture pour reprendre la parole ; reprendre la parole pendant la lecture la coupe aussi (réglage dans le panneau du bouton, à éteindre si le son des haut-parleurs la coupe tout seul). Échap ou le bouton carré arrête le mode voix et referme le micro.\n\nIl faut la dictée locale pour transcrire, et une voix pour lire : en français, la voix neuronale de l'instance, sinon une voix installée sur le système dans la langue de l'interface. S'il manque l'une ou l'autre, le panneau du bouton dit quoi installer."),
  },
  {
    // Assistant de bureau (15/12/2026, electron/assistant.cjs, pages/VueAssistant.tsx).
    id: "assistant-bureau",
    titre: t("Gaspard sur le bureau"),
    resume: t("Un Chat compact derrière une pastille ronde, toujours au-dessus des autres fenêtres, à renommer et à appeler à voix haute."),
    motsCles: ["gaspard", "assistant", "pastille", "bureau", "compact", "flottant", "reveil", "vocal", "salut", "renommer", "nom"],
    corps: tf("Dans l'application de bureau, Gaspard a sa petite tête ronde en bas à droite de la fenêtre de {0}, et une pastille de la même taille flotte au-dessus des autres fenêtres, en bas à droite de l'écran. Un clic ouvre une fenêtre compacte, un second la réduit. Faites glisser la tête ou la pastille pour la déplacer : elle reste où vous l'avez posée. Quand la fenêtre de {0} est devant, la pastille s'efface, pour ne pas montrer deux fois Gaspard.\n\nLa fenêtre compacte est votre Chat, en petit : même modèle, mêmes réglages, mêmes droits. Entrée envoie, Maj+Entrée passe à la ligne ; le micro dicte, le trombone joint un fichier. La conversation apparaît aussi dans la liste des Chats de la fenêtre principale. « Réduire » cache la fenêtre sans perdre la conversation ; le « + » en commence une nouvelle.\n\n- Écouter la réponse : chaque réponse finie est lue à voix haute par une voix de cet ordinateur (en français, la voix neuronale de l'instance si elle est prête).\n- Réveil vocal : éteint par défaut, et de nouveau éteint à chaque lancement. Allumé depuis la fenêtre, il écoute quand la fenêtre est réduite : dites « Salut Gaspard » (ou « Hello », « Hey », suivi du nom choisi), puis votre demande. Seule la demande part, comme un message écrit ; une phrase qui ne commence pas par l'appel est ignorée. Le micro reste ouvert tant qu'il est allumé, et la pastille le montre par un point rouge. Le son est transcrit sur cet ordinateur par la dictée locale : il faut qu'elle soit installée, et que l'instance tourne sur cet ordinateur. Chaque passage de voix entendu est transcrit, même quand ce n'était pas l'appel : dans une pièce où l'on parle beaucoup, l'ordinateur travaille davantage. Dites seulement « Salut Gaspard » : il répond « Oui, comment puis-je vous aider ? » et écoute la phrase suivante, sans qu'il faille redire son nom.\n- Commandes rapides : quelques ordres courts s'exécutent tout de suite, sans passer par le modèle, écrits ou dits après l'appel. « Descends » ou « monte » font défiler la fenêtre sous le pointeur ; « ouvre Mail » ou « lance Calendrier » ouvrent une application ; « nouveau Chat » et « réduis-toi » agissent sur la fenêtre. La phrase entière doit être la commande, en français ou en anglais : une demande plus longue part au modèle, comme d'habitude. Défiler et ouvrir une application passent par le contrôle de l'écran de Cowork : il doit être activé pour cette machine, et l'accord vous est demandé dans la fenêtre de Gaspard, comme dans Cowork.\n\nRenommer : Réglages, Préférences, « Nom de l'assistant » (32 caractères au plus). Le nom est propre à votre compte ; la pastille, la fenêtre et le réveil vocal le reprennent.\n\nLa pastille s'affiche ou se cache depuis le menu de l'icône de la barre des menus (macOS) ou de la zone de notification (Windows, Linux), et depuis les Préférences, où l'on choisit aussi de ne pas l'afficher au lancement. « Ouvrir l'assistant » est aussi dans le menu de l'application.\n\nDans un navigateur, il n'y a pas de pastille : la tête en bas à droite de la fenêtre ouvre la même vue compacte dans un onglet.", branding.name),
  },
  {
    // Dictée dans toutes les applications (28/12/2026, electron/dicter.cjs, pages/VueDicter.tsx).
    id: "dicter-partout",
    titre: t("Dicter dans toutes vos applications"),
    resume: t("Un raccourci, vous parlez, et le texte s'écrit là où se trouve votre curseur."),
    motsCles: ["dictee", "dicter", "voix", "micro", "parler", "raccourci", "clavier", "ecrire", "transcription", "accessibilite"],
    lien: "/parametres/preferences",
    corps: t("Dans l'application de bureau, activez la dictée dans Réglages, Préférences. Elle est éteinte par défaut, et vous pouvez choisir le raccourci.\n\nPlacez le curseur où vous voulez écrire : un e-mail, un document, un formulaire. Tapez le raccourci, parlez, puis tapez-le encore. Le texte s'écrit dans la fenêtre où vous étiez au premier appui. Une pastille en bas de l'écran montre que le micro est ouvert ; la croix annule.\n\n- Cinq minutes au plus par dictée.\n- Votre presse-papiers retrouve ce qu'il contenait.\n- Dans un terminal, le texte s'affiche dans la pastille au lieu de s'écrire : une commande pourrait s'exécuter.\n- Sur Mac, donnez l'autorisation Accessibilité quand elle est demandée. Sans elle, ou sous Linux avec Wayland, le texte s'affiche et vous le copiez.\n\nLa langue est celle de l'application. Le son est transcrit par votre instance, puis effacé ; le texte n'est pas gardé. La dictée doit être installée : le bouton micro du Chat le propose."),
  },
  {
    // Raccourci global (28/12/2026, electron/partout.cjs, pages/VuePartout.tsx).
    id: "partout",
    titre: tf("{0} dans toutes vos applications", branding.name),
    resume: t("Un raccourci pour corriger, traduire, résumer ou répondre, où que soit votre texte."),
    motsCles: ["raccourci", "clavier", "selection", "partout", "corriger", "traduire", "resumer", "reformuler", "repondre", "presse-papiers", "remplacer", "accessibilite"],
    lien: "/parametres/preferences",
    corps: t("Dans l'application de bureau, activez le raccourci dans Réglages, Préférences. Il est éteint par défaut, et vous pouvez choisir le vôtre.\n\nSélectionnez un texte dans n'importe quelle application, puis tapez le raccourci. Une petite fenêtre propose de le corriger, le reformuler, le résumer, y répondre ou le traduire. Vous pouvez aussi écrire votre propre consigne.\n\n- Copier : met la réponse dans le presse-papiers.\n- Remplacer la sélection : colle la réponse à la place du texte, dans la fenêtre d'origine. Ce bouton n'apparaît pas dans un terminal.\n- Ouvrir dans un Chat : continue la conversation dans la fenêtre principale.\n- Échap : ferme la fenêtre, et rien n'est gardé.\n\nSur Mac, donnez l'autorisation Accessibilité quand elle est demandée. Sans elle, ou sous Linux avec Wayland, copiez d'abord le texte, puis tapez le raccourci.\n\nLe modèle et le masquage sont ceux de votre Chat. Le modèle n'a aucun outil dans cette fenêtre. Un élément marqué confidentiel par un gestionnaire de mots de passe n'est jamais lu."),
  },
  {
    // Document à côté du Chat (10/12/2026, PanneauDocument.tsx).
    id: "document-cote",
    titre: t("Modifier une réponse à côté du Chat"),
    resume: t("Ouvrez une réponse dans un panneau, modifiez-la à la main ou faites-la réviser, avec ses versions."),
    motsCles: ["document", "canvas", "artifact", "panneau", "cote", "modifier", "reviser", "version", "annuler", "code", "brouillon"],
    lien: "/",
    corps: t("Sous chaque réponse du Chat, l'icône de téléchargement (elle apparaît au survol de la réponse) propose « Ouvrir à côté », qui place la réponse dans un panneau à droite, et l'enregistrement en PDF ou en Word. Si la réponse est surtout un bloc de code, c'est ce code qui s'ouvre ; sinon, la réponse entière.\n\n- Modifier : écrivez directement dans le panneau. Après une courte pause, votre modification devient une nouvelle version.\n- Faire réviser : tant que le panneau est ouvert, ce que vous écrivez dans le Chat est une demande de modification du document (« raccourcis l'introduction », « ajoute des commentaires »). Le modèle reçoit le document et renvoie sa version complète ; elle devient une nouvelle version. S'il répond sans renvoyer de document complet, ou si sa réponse s'arrête en route, le document ne change pas et le panneau le dit.\n- Un passage seulement : sélectionnez-le dans le panneau, en mode « Modifier », puis écrivez votre demande. Seul ce passage est envoyé, avec un peu de texte autour, et seul lui est remplacé. Pour un document très long, c'est la seule façon de le faire réviser.\n- Versions : les flèches passent à la version précédente ou suivante, et la liste les montre toutes (« Version 3 sur 5 »). Revenir en arrière n'efface rien. Les 50 dernières versions sont gardées, jusqu'à 1 Mo par version et 4 Mo en tout.\n- « Copier », « PDF » et « Word » prennent la version affichée.\n\nLe document et ses versions sont gardés avec le Chat : rouvert plus tard, ou sur un autre poste, le Chat retrouve son panneau. Le texte n'est pas exécuté : il s'affiche comme les réponses, et le code reste du texte. Seule exception, une page HTML ou un dessin SVG : le mode « Rendu » l'affiche en vrai, dans un cadre isolé qui n'a accès ni au réseau ni à vos données. Sur une fenêtre étroite, le panneau prend toute la largeur ; « Revenir au Chat » le cache, et « Afficher », au-dessus du champ de saisie, le remontre. « Fermer le document » rend au Chat ses questions ordinaires."),
  },
  {
    // Rendu riche du Chat (24/12/2026, src/lib/rendu/).
    id: "rendu-chat",
    titre: t("Code en couleurs, schémas, formules et tableaux dans le Chat"),
    resume: t("Un tableau s'enregistre en Excel, un schéma se dessine."),
    motsCles: ["code", "couleur", "schema", "diagramme", "mermaid", "formule", "mathematiques", "latex", "tableau", "excel", "tableur", "copier"],
    lien: "/",
    corps: t("Le Chat met le code en couleurs, dessine les schémas et écrit les formules. Demandez par exemple « fais un schéma des étapes » ou « écris la formule ».\n\nAu-dessus d'un tableau, « Copier » le colle dans un tableur, et « Excel » l'enregistre en classeur, avec de vrais nombres à calculer. Au-dessus d'un code, « Copier » prend le code seul.\n\nSi un schéma est mal écrit par le modèle, son texte s'affiche tel quel : demandez-lui de le corriger."),
  },
  {
    id: "copier-regenerer-modifier",
    titre: t("Copier, régénérer ou modifier un message"),
    resume: t("Copiez une réponse, demandez-en une autre version, ou corrigez une question déjà envoyée."),
    motsCles: ["copier", "regenerer", "relancer", "modifier", "corriger", "question", "reponse", "presse-papiers"],
    lien: "/",
    corps: t("Au survol d'un message du Chat, de petites icônes apparaissent (sur un écran tactile, elles restent visibles).\n\n- Copier : le texte de la réponse ou de la question part dans le presse-papiers.\n- Régénérer : sous la dernière réponse, la même question repart et une nouvelle réponse remplace l'ancienne.\n- Modifier : sous une de vos questions, corrigez-la puis Envoyer (ou Entrée). Le Chat repart de cette question : ce qui la suivait est remplacé par la nouvelle réponse. Échap annule.\n\nRégénérer et Modifier ne sont proposés ni pendant une réponse, ni dans le Chat d'une autre personne, ni quand un document est ouvert à côté du Chat."),
  },
  {
    id: "modeles",
    titre: t("Choisir un modèle"),
    resume: t("Local, instance, ou fournisseur avec votre clé."),
    motsCles: ["modele", "llm", "local", "cloud", "cle", "api", "pays", "souverain"],
    lien: "/parametres/modeles",
    corps: t("Trois origines, toujours affichées telles quelles :\n\n- local : le modèle tourne sur votre machine. Rien ne sort du poste. C'est le plus lent sur une grosse demande, et le plus sûr.\n- instance : le modèle tourne sur le serveur de votre organisation.\n- clé : vous avez branché votre propre compte chez un fournisseur. La demande part chez lui, et le pays d'hébergement est indiqué à côté du nom.\n\nAucun modèle distant n'est choisi à votre place. Si vous n'avez branché aucune clé, rien ne quitte votre installation.\n\nUn modèle de la machine passe un court essai sur ce poste, quand il est installé ou chargé pour la première fois. S'il répond mal ici (texte illisible, réponse qui tourne en boucle), il n'est plus choisi d'office, ni en « Auto » : le sélecteur le marque « répond mal sur cette machine », et vous pouvez toujours le prendre à la main.\n\n« Comparer intelligence et prix », en bas du sélecteur, place vos modèles selon la note publiée par Epoch AI (sous licence ouverte) et le prix publié par leur éditeur. Un modèle qu'Epoch AI ne note pas est listé à part, « pas de note publiée » : rien n'invente sa note.\n\nSous chaque réponse, le Chat indique combien de temps elle a pris, le temps avant le premier mot et, quand le modèle a réfléchi, la durée de sa réflexion."),
  },
  {
    // La page « Modèles » (28/09/2026) : tout le catalogue libre, seulement ce qui tient sur la machine.
    id: "catalogue-modeles",
    titre: t("Installer d'autres modèles"),
    resume: t("Tous les modèles libres, plus petits ou plus grands, qui tiennent sur la machine."),
    motsCles: ["modele", "installer", "telecharger", "catalogue", "petit", "leger", "mistral", "qwen", "phi", "granite", "deepseek", "lm studio"],
    lien: "/modeles",
    corps: t("Le sélecteur de modèles du Chat propose une courte liste, adaptée à la machine. Pour choisir parmi tous les modèles libres (licences Apache 2.0 ou MIT) : sélecteur de modèles, « Installer un modèle sur cette machine », puis « Voir tous les modèles ».\n\nLa page « Modèles » :\n- recherche par nom, éditeur ou pays ;\n- tri par note (Epoch AI) ou par taille ;\n- filtres : éditeur, lit les images, raisonne, rapide sans carte graphique ;\n- pour chaque modèle : éditeur et pays, licence, taille du téléchargement, note ou « sans note publiée », capacités.\n\nSeuls les modèles que cette machine fait tourner sans ralentir s'installent. Les plus lourds restent visibles, grisés, avec la raison : la mémoire qu'ils demandent, et celle de la machine. Un modèle plus léger répond plus vite, avec des réponses plus simples.\n\nUne installation à la fois : le téléchargement se suit sur la page, puis le modèle apparaît dans le sélecteur. Le modèle posé à la mise en route reste celui qui est conseillé pour la machine ; l'écran de mise en route propose aussi les autres, par « Choisir un autre modèle »."),
  },
  {
    id: "modeles-locaux",
    titre: t("Où sont rangés les modèles locaux"),
    resume: t("Mettre le moteur et les modèles sur un autre disque."),
    motsCles: ["disque", "place", "espace", "emplacement", "dossier", "stockage", "lm studio", "llama", "deplacer", "d:"],
    lien: "/parametres/modeles-locaux",
    corps: tf("Un modèle pèse de 2 à 18 Go. Si le disque principal n'a pas la place, choisissez-en un autre, par exemple D: sous Windows ou un disque externe sur Mac.\n\n- Avant l'installation : l'écran de mise en route montre où iront le moteur et les modèles, la place libre sur ce disque et la place nécessaire. « Changer » ouvre le choix d'un dossier. Les modèles iront alors sur ce disque, et le moteur aussi avec LM Studio, dans un sous-dossier « LM Studio » (« modeles-llamacpp » sur un Mac Intel).\n- Après l'installation : Réglages, Modèles locaux. Sur un Mac Intel, {0} déplace lui-même les modèles, et n'efface les originaux qu'une fois la copie vérifiée. Avec LM Studio déjà installé, {0} ne déplace pas son dossier pendant qu'il tourne : la page donne la marche à suivre.\n\nLe dossier choisi doit être sur un disque de cette machine (pas un partage réseau), hors de votre dossier personnel et de l'espace de travail des agents. Seul l'administrateur de l'instance le change.", branding.name),
  },
  {
    // Signalé le 23/10/2026 : « il ouvre automatiquement Bionic » (gateway/src/engine.ts, reglagesMoteur.ts).
    id: "bionic-lm-studio",
    titre: t("Bionic ou LM Studio s'ouvre tout seul"),
    resume: t("Pourquoi, comment l'éviter, et pourquoi aucun abonnement n'est nécessaire."),
    motsCles: ["bionic", "lm studio", "ouvre", "fenetre", "abonnement", "credits", "payant", "llmster", "moteur", "sans fenetre"],
    lien: "/parametres/modeles-locaux",
    corps: tf("Pourquoi : quand l'application LM Studio est installée sur la machine et fermée, la démarrer pour faire tourner les modèles peut afficher LM Studio, ou Bionic, l'application d'agent du même éditeur. Ce n'est pas {0} qui ouvre ces fenêtres : c'est le démarrage du moteur de LM Studio.\n\nCe que fait {0} : si LM Studio tourne déjà, il s'y branche sans rien démarrer. S'il est fermé, {0} ne le démarre plus sans votre accord, et vous demande une fois.\n\nVos choix, dans Réglages, Modèles locaux :\n- Moteur sans fenêtre de {0} : {0} pose à côté le moteur sans interface de LM Studio (llmster) et le démarre sans rien ouvrir. Il utilise le même dossier que LM Studio.\n- Application LM Studio : {0} démarre l'application quand il en a besoin. Pour qu'elle ne s'affiche pas, dans LM Studio, Réglages (Cmd ou Ctrl et la virgule), cochez « Run LLM server on login » : le service tourne en arrière-plan dès l'ouverture de votre session.\n- Ou ouvrez LM Studio vous-même avant d'utiliser {0}.\n\nAucun abonnement n'est nécessaire : {0} utilise les modèles installés sur votre machine, qui ne consomment aucun crédit. Si Bionic vous propose un abonnement, il concerne ses modèles cloud, pas {0}. Vous pouvez fermer Bionic.", branding.name),
  },
  {
    // Lire un modèle en partie depuis le disque (14/12/2026, gateway/src/moteurDisque.ts).
    id: "modele-depuis-le-disque",
    titre: t("Un modèle plus gros que la mémoire"),
    resume: t("Lire un modèle en partie depuis le disque, sur un Mac à puce Apple."),
    motsCles: ["disque", "ssd", "memoire", "moe", "experts", "gros modele", "llama", "gguf", "gpt-oss", "lent"],
    lien: "/parametres/modeles-locaux",
    corps: tf("Pour des modèles plus gros que la mémoire ; plus lents qu'un modèle qui tient en mémoire.\n\nCe que c'est : un modèle « à experts » (MoE) n'utilise qu'une petite partie de ses poids pour chaque mot. {0} peut garder en mémoire les experts les plus servis et lire les autres sur le disque, au moment où ils servent. Le résultat est le même que si tout le modèle était en mémoire ; seule la vitesse change.\n\nOù et pour quels modèles :\n- sur un Mac à puce Apple seulement ;\n- un modèle à experts au format GGUF, plus gros que la mémoire de la machine, rangé dans le dossier des modèles de LM Studio ;\n- les modèles qui tiennent en mémoire restent servis par LM Studio, comme avant.\n\nL'activer : Réglages, Modèles locaux, « Lire le modèle en partie depuis le disque ». C'est désactivé par défaut, et seul l'administrateur de l'instance le change. La page liste les modèles de la machine qui s'y prêtent et la part qui resterait en mémoire avec la mémoire libre du moment. Les modèles apparaissent ensuite dans le choix du modèle.\n\nAu chargement :\n- les modèles chargés par LM Studio sont déchargés d'abord (sauf un modèle en train de répondre) : jamais deux gros modèles en même temps ;\n- la part gardée en mémoire est calculée à cet instant, en laissant une réserve au système ; si la mémoire libre ne suffit pas, le chargement est refusé et l'écran le dit : fermez des applications, puis réessayez ;\n- la conversation est limitée à 16 384 jetons ;\n- la mémoire est libérée après vingt minutes sans question, ou dès qu'un modèle de LM Studio est chargé.\n\nLa vitesse dépend du disque, du modèle et de la mémoire libre : comptez nettement moins de mots par seconde qu'avec un modèle qui tient en mémoire.", branding.name),
  },
  {
    id: "usage",
    titre: t("Mon usage : ce que coûtent vos modèles"),
    resume: t("Jetons consommés, prix publié et coût estimé."),
    motsCles: ["usage", "cout", "prix", "tarif", "facture", "jetons", "consommation", "estime", "publie"],
    lien: "/parametres/usage",
    corps: t("Réglages, Mon usage montre ce que vous avez consommé : requêtes, jetons envoyés et reçus, par jour et par modèle. Chacun ne voit que sa propre consommation.\n\nLe coût, modèle par modèle :\n- Gratuit : le modèle tourne sur votre machine, aucun frais d'API.\n- Prix publié : vous n'avez pas saisi de tarif, alors le prix affiché par le fournisseur sur sa page de prix s'applique. L'écran nomme le fournisseur, donne la date du relevé et le lien vers sa page. Ce prix a pu changer depuis.\n- Tarif saisi : le prix que vous avez renseigné plus bas, pour un modèle. Il l'emporte toujours sur le prix publié.\n- Tarif non renseigné : aucun prix connu. Son coût n'est pas compté, jamais compté à zéro : renseignez-le pour le voir.\n\n« Estimé » veut dire que le montant n'est pas celui de votre facture. Avec un prix publié, c'est toujours le cas : le tarif standard est appliqué, sans le cache, les lots ni les paliers gratuits de votre contrat. Avec un tarif saisi, seulement quand le moteur n'a pas rapporté ses jetons et qu'ils ont été comptés d'après la longueur des échanges.\n\nLes devises ne sont pas converties : un total en dollars et en euros s'affiche en deux montants."),
  },
  {
    id: "tableau-usage",
    titre: t("Tableau d'usage : qui utilise quoi"),
    resume: t("Demandes et jetons par personne, par modèle et par écran ; export CSV."),
    motsCles: ["usage", "tableau", "administrateur", "equipe", "statistiques", "csv", "jetons", "demandes", "surface"],
    lien: "/parametres/tableau-usage",
    corps: t("Réglages, Tableau d'usage. L'administrateur de l'instance y voit l'usage de toute l'équipe ; chaque personne y voit le sien, et seulement le sien. L'instance décide qui voit quoi : la vue de toute l'instance est refusée à un compte qui ne l'administre pas.\n\nCe qui est compté, à chaque demande : la date, le compte, l'écran (Chat, Cowork, Code, agents et tâches, API), le modèle et son origine (local, cloud ou clé personnelle), les jetons envoyés et reçus, la durée et l'issue (réussie, en erreur ou arrêtée). Ce qui ne l'est jamais : le contenu des messages, les questions, les réponses, les noms de fichiers.\n\n- Période : 7 jours, 30 jours ou 12 mois.\n- Totaux : demandes, jetons, comptes actifs.\n- Par personne, par modèle, par écran, et une barre par jour.\n- « Exporter en CSV » : le détail par jour, personne, modèle et écran, pour un tableur.\n\nLes jetons sont ceux que le moteur rapporte. Quand il ne les rapporte pas, ils sont estimés d'après la longueur des échanges, et l'écran le dit. Les chiffres sont additionnés par jour, jamais gardés demande par demande, et conservés 13 mois. Ils figurent dans l'export de vos données et partent avec votre compte si vous le supprimez."),
  },
  {
    id: "accords",
    titre: t("Accords : ce qu'un agent peut faire seul"),
    resume: t("Le garde-fou entre le modèle et vos fichiers, vos mails, votre écran."),
    motsCles: ["accord", "approbation", "permission", "securite", "autonomie", "garde-fou"],
    lien: "/cowork",
    corps: t("Trois niveaux, choisis dans la barre du bas de la zone de saisie (Cowork et Code), à côté du « + » :\n\n- Demander pour tout : rien ne se fait sans un clic de votre part, lectures comprises.\n- Demander avant de modifier : lire est libre ; écrire, déplacer, supprimer et envoyer demandent votre accord. C'est le réglage par défaut.\n- Tout approuver : l'agent travaille sans vous interrompre. Un texte piégé qu'il lit (mail, page web, document) peut alors le faire agir sans que vous le voyiez : à ce niveau, ce risque est accepté.\n\nLe niveau vaut pour toute l'instance : seul son administrateur le change. Sur une instance d'une seule personne, c'est vous.\n\nToujours confirmés, à tout niveau :\n- envoyer un mail, sauf si l'administrateur a activé « Envoyer sans me demander » ;\n- supprimer un événement d'agenda ;\n- programmer une tâche qui tournera seule.\nUn agent déclenché par un mail reçu ne fait jamais rien qui modifie sans vous le montrer.\n\nLa carte dit ce qui va se passer : pour un fichier, où ; pour un connecteur, un événement ou une tâche, ce que l'outil recevra exactement ; pour une commande de Code, la commande entière. Chaque action figure ensuite dans le journal."),
  },
  {
    id: "code",
    titre: t("Code : OpenCode ou Codex"),
    resume: t("Faire écrire du code dans un dossier, et brancher Codex."),
    motsCles: ["code", "programmer", "developper", "opencode", "codex", "chatgpt", "openai", "session", "projet"],
    lien: "/code",
    module: "code",
    corps: tf("L'écran Code confie un travail sur un dossier de projet à un agent de code. Choisissez le dossier sur la ligne au-dessus de la saisie, puis écrivez votre demande. Le panneau de suivi, à droite, montre ce que fait l'agent : fichiers lus et écrits, commandes, tâches.\n\n- Le travail continue quand vous quittez la session : ouvrir une autre session, un Chat ou une autre page n'arrête rien. Dans la barre latérale, une roue marque une session qui travaille encore ; rouverte, elle reprend là où elle en est. Seul « Arrêter » arrête l'agent.\n- Par défaut, le moteur est OpenCode, avec les modèles de {0} : chaque action passe par votre niveau d'approbation.\n\nCodex, avec votre compte ChatGPT. Sur votre propre poste (application de bureau, instance qui n'est pas ouverte aux collègues, compte administrateur), la puce « OpenCode » de la ligne du dossier propose aussi « Codex (votre compte ChatGPT) ». Pour le brancher :\n- installez Codex, le logiciel d'OpenAI : {0} ne l'installe pas pour vous, et donne la commande officielle à copier ;\n- choisissez « Se connecter avec ChatGPT » : la connexion se termine dans votre navigateur, chez OpenAI. {0} ne voit passer ni votre mot de passe ni aucun jeton ;\n- une fois connecté, choisissez « Codex » dans la même puce.\n\nCe qu'il faut savoir avant de s'en servir :\n- votre demande et les fichiers du projet que Codex lit partent chez OpenAI (États-Unis), dans les limites de votre abonnement ;\n- Codex ne passe pas par les approbations de {0} : seul son bac à sable le borne. Au niveau « Tout approuver », il modifie les fichiers du projet et lance des commandes, sans réseau pour ces commandes ; à « Demander avant de modifier », il travaille en lecture seule ; à « Demander pour tout », il n'est pas proposé ;\n- Codex choisit lui-même son modèle ;\n- ses sessions ne vont pas dans la liste de la barre latérale, et quitter l'écran Code arrête une tâche de Codex en cours.\n\nUn collègue, un poste rattaché à une instance ou une instance partagée ne voient pas Codex : un abonnement ChatGPT ne sert qu'à la personne qui l'a.", branding.name),
  },
  {
    // RTK dans Helix Code (28/09/2026, gateway/src/rtk.ts).
    id: "code-rtk",
    titre: t("Code : moins de jetons avec RTK"),
    resume: t("Raccourcir la sortie des commandes de l'agent avant qu'elle parte au modèle."),
    motsCles: ["rtk", "jetons", "tokens", "economie", "cout", "commandes", "sortie", "code"],
    lien: "/code",
    module: "code",
    corps: t("Quand l'agent de code lance une commande (git status, ls, grep, les tests), sa sortie part au modèle, et chaque ligne compte en jetons. RTK, un outil libre installé avec l'agent de code, la raccourcit d'abord : lignes vides, textes d'aide et listes longues en moins.\n\n- Avec un modèle cloud, RTK sert d'office : moins de jetons facturés par le fournisseur.\n- La puce « RTK », sur la ligne du dossier, propose aussi « Toujours », pour les modèles de cette machine (les petits modèles ont peu de place), et « Jamais ».\n- Sous la saisie, « RTK : N jetons économisés sur cette session » dit ce que RTK a mesuré sur cette machine. Rien n'est envoyé nulle part.\n\nCe qui ne change pas : la carte d'accord montre et juge la commande telle que l'agent l'a écrite, votre niveau d'approbation s'applique comme avant, et une commande que RTK ne connaît pas passe telle quelle. Si RTK manque, les commandes partent sans lui.\n\nCe que le modèle lit change un peu : par exemple, git log n'y montre que les dix derniers commits, un par ligne. Choisissez « Jamais » si un modèle s'y perd. Sous Windows et avec Codex, les commandes partent sans RTK."),
  },
  {
    // Sous-agents personnalisés de Code (14/12/2026, gateway/src/sousAgentsCode.ts, src/components/code/SousAgentsCode.tsx ; place en mémoire : gateway/src/placeModeles.ts).
    id: "code-sous-agents",
    titre: t("Code : vos sous-agents"),
    resume: t("Décrire des sous-agents (relecteur, testeur...) à qui l'agent de code confie une partie du travail."),
    motsCles: ["sous-agent", "sous-agents", "subagent", "agent", "relecteur", "testeur", "documentaliste", "task", "code"],
    lien: "/code",
    module: "code",
    corps: t("L'agent de code peut confier une partie de son travail à un sous-agent, qui repart d'un contexte vide et lui rend un seul message. La puce « Sous-agents », sur la ligne du dossier, ouvre les vôtres : créer, modifier, dupliquer, supprimer.\n\n- Nom : en minuscules sans accent, chiffres et tirets. Les noms de l'agent de code (build, plan, general, explore) sont refusés.\n- Description : c'est elle que lit l'agent de code pour décider de lui confier une tâche. Dites ce que fait le sous-agent et quand l'appeler.\n- Consigne : ce qu'il fait, comment, et ce qu'il rend. Les règles de sécurité de l'agent de code s'y ajoutent d'office.\n- Outils permis : lire, chercher, modifier et écrire (éventuellement limité à des extensions, par exemple « md »), commandes, web, connecteurs. Un outil décoché lui est refusé ; un outil coché demande votre accord exactement comme pour l'agent principal, selon votre niveau d'approbation.\n- Modèle : celui de la session, un modèle distant, ou un autre modèle de cette machine s'il tient en mémoire à côté de celui de la session (voir plus bas).\n\nUn autre modèle de cette machine : les deux restent chargés ensemble pendant que le sous-agent travaille. La liste des modèles montre ceux qui tiennent, et grise les autres avec les chiffres, par exemple « 14 Go demandés, 10 Go disponibles ». Le calcul compte, pour chaque modèle, la taille de ses fichiers plus 10 %, et 4,5 Go pour sa mémoire de conversation ; la mémoire utilisable est celle de la carte graphique moins 10 % sur un PC qui en a une, sinon les trois quarts de la mémoire de l'ordinateur, au plus la mémoire moins 6 Go. Sur un Mac de 16 Go, deux modèles de 8 milliards de paramètres ne tiennent pas ; sur un Mac de 32 Go, si. Au moment de lancer le sous-agent, le calcul est refait avec les modèles déjà en mémoire : si la place manque (un autre modèle a été chargé entre temps), le sous-agent travaille avec le modèle de la session, et le panneau de suivi le dit.\n\nTrois exemples sont proposés, à ajouter si vous le souhaitez : « relecteur » (lecture seule), « testeur » (lecture et commandes), « documentaliste » (lecture et écriture de fichiers .md). Dans le panneau de suivi, la sous-tâche porte le nom du sous-agent.\n\nVos sous-agents sont à vous seul : l'agent de code d'un collègue ne les voit pas. Ils sont gardés chiffrés sur l'instance, 20 au plus ; ils figurent dans l'export de vos données et partent avec votre compte si vous le supprimez. L'agent de code les relit quand aucune session ne travaille : un changement fait pendant un travail sert à la demande suivante. Avec un petit modèle (8 milliards de paramètres ou moins), l'agent de code ne confie pas de tâches. Un dossier de projet ne peut pas apporter ses propres agents : seuls ceux d'ici comptent."),
  },
  {
    // Cowork (29/09/2026) : src/pages/CoworkPage.tsx, src/components/cowork/, gateway/src/atelier.ts, zonesProtegees.ts.
    id: "cowork",
    titre: t("Cowork : faire travailler un agent sur vos fichiers"),
    resume: t("Un dossier, une demande, et l'agent lit, range, rédige et produit vos documents."),
    motsCles: ["cowork", "session", "sessions", "dossier", "fichiers", "document", "word", "excel", "powerpoint", "pdf", "atelier", "libreoffice", "poste", "tout mon poste"],
    lien: "/cowork",
    module: "cowork",
    corps: t("Cowork confie un travail sur vos fichiers à un agent : trier, résumer, rédiger, produire un document Word, Excel, PowerPoint ou PDF. Écrivez la demande dans le champ de saisie ; le niveau d'accord, à côté du « + », décide de ce qu'il fait sans vous demander.\n\n- Le dossier : la pastille du dossier, dans la barre du bas, choisit où l'agent lit et écrit, et nulle part ailleurs. « Travailler ici » le retient ; dans l'application de bureau, « Parcourir mon ordinateur... » ouvre la fenêtre du système. Sur une instance partagée, seul l'administrateur change ce dossier, avec son mot de passe.\n- « Tout mon poste » ouvre d'un coup votre dossier personnel et les disques branchés. Réservé à l'administrateur, avec son mot de passe. Restent fermés : les dossiers du système, les données de l'instance, les clés et identifiants (.ssh, .aws, .gnupg), les réglages des logiciels (.config), les historiques d'autres assistants et les trousseaux.\n- Le panneau de droite suit le travail : fichiers lus, modifiés et ajoutés, outils disponibles, procédures (voir « Apprendre vos manières de faire »), connecteurs, et « Préparer Cowork ».\n- « Préparer Cowork » installe une fois l'atelier bureautique : des bibliothèques Python et Node, environ 320 Mo, à des versions figées et vérifiées. L'écran les liste et attend votre confirmation avant de télécharger. LibreOffice est facultatif et ne s'installe pas par ce bouton. Sans atelier, l'agent le dit et propose un fichier texte à la place.\n- Pour que l'agent se serve d'un navigateur ou de LibreOffice à l'écran, activez d'abord le contrôle de l'écran (voir « Contrôle de l'écran : laisser l'agent cliquer »). Sur la machine de l'agent, son travail s'affiche en direct dans le panneau.\n\nChaque modification passe par une carte d'accord, selon votre niveau. « Autoriser » vaut aussi pour les modifications suivantes dans ce dossier, jusqu'à la fin de la demande. Sans réponse, l'action n'est pas faite ; « Arrêter » refuse tout ce qui attend encore.") +
      // Sessions de Cowork (04/10/2026) : store/sessions.ts (`surface`), CoworkPage, Sidebar (`SessionList`).
      "\n\n" +
      t("Chaque demande ouvre une session de Cowork, rangée dans la barre de gauche quand vous êtes dans Cowork, la plus récente en haut, à part des Chats. Un clic la rouvre avec sa conversation et ses bases de connaissances ; revenir dans Cowork après un passage au Chat rouvre la dernière. Si elle travaillait dans un autre dossier, l'écran le dit et propose « Reprendre ce dossier ». « Nouvelle session » repart à neuf ; une session se renomme, s'archive ou se supprime comme un Chat."),
  },
  {
    // Extension VS Code 0.2.5 (29/09/2026) : extensions/vscode/, paquet .vsix joint à chaque version publiée (branding.urls.releases).
    id: "vscode",
    titre: t("L'extension VS Code"),
    resume: t("Le Chat et l'agent de code de votre instance, dans VS Code : où la trouver, comment l'installer."),
    motsCles: ["vs code", "vscode", "visual studio code", "extension", "vsix", "editeur", "inserer", "selection", "code"],
    corps: tf("L'extension {0} pour VS Code met le Chat de votre instance dans la barre latérale de VS Code, avec vos modèles et vos règles. Elle ne parle à aucun autre service.\n\nPour l'installer :\n- téléchargez son fichier .vsix, joint à chaque version publiée : {1} ;\n- dans VS Code, ouvrez la vue Extensions, puis le menu « … » en haut de la vue, « Install from VSIX… », et choisissez le fichier. Une version plus récente s'installe de la même façon, par-dessus.\n\nCe qu'elle fait :\n- l'icône {0} ouvre deux onglets, Chat et Code. « Joindre le fichier ouvert » envoie le fichier en cours avec la question ;\n- clic droit sur du code sélectionné : expliquer la sélection, ou l'améliorer ;\n- chaque bloc de code d'une réponse porte, au-dessus, un bouton « Insérer » : il remplace la sélection, ou s'insère au curseur ;\n- pendant que le modèle réfléchit, la vue dit depuis combien de secondes ;\n- l'onglet Code fait travailler l'agent de code sur le dossier ouvert, avec vos cartes d'accord (« Autoriser » ou « Refuser »). Il faut d'abord la commande « {0} : se connecter (pour {0} Code) » : votre compte, votre mot de passe, et votre code si la double authentification est active. La séance est gardée dans le coffre de VS Code.\n\nSes réglages : l'adresse de l'instance (par défaut l'application de cet ordinateur ; ailleurs, en https seulement), le jeton (vide, il est lu sur cet ordinateur ; pour une instance d'entreprise, celui que donne l'administrateur) et le modèle (vide : Auto). L'onglet Code ne travaille qu'avec l'instance de cet ordinateur. L'extension ne s'active que dans un espace de travail de confiance.", branding.name, branding.urls.releases),
  },
  {
    // Extension de navigateur (14/12/2026) : extensions/navigateur/, clé d'API de la personne (gateway/src/clesApi.ts), SECURITE.md § 76.
    id: "extension-navigateur",
    titre: t("L'extension de navigateur"),
    resume: t("Résumer la page ouverte, ou lui poser une question, depuis Chrome, Edge ou Brave, avec les modèles de votre instance."),
    motsCles: ["navigateur", "extension", "chrome", "edge", "brave", "page", "web", "resumer", "resume", "selection", "panneau", "site"],
    lien: "/parametres/api",
    corps: tf("L'extension de navigateur de {0} ouvre un panneau à côté de la page que vous lisez. Elle envoie le texte de cette page à votre instance, et à aucun autre service.\n\nCe qu'elle fait :\n- « Résumer cette page » ;\n- « Poser la question » : une question sur la page ouverte ;\n- clic droit sur un texte sélectionné, « Demander à Helix » : le passage s'affiche dans le panneau, avec « Expliquer ce passage » ou votre propre question ;\n- la réponse s'écrit au fil de l'eau, et « Copier la réponse » la met dans le presse-papiers.\n\nLa page n'est lue que lorsque vous le demandez : en cliquant sur l'icône de l'extension, sur un bouton du panneau ou dans le menu du clic droit. L'extension lit le texte affiché (jamais le contenu des champs de saisie), le titre, et l'adresse sans ses paramètres, jusqu'à 30 000 caractères ; au-delà, le modèle est prévenu que la page est coupée. Après un changement d'onglet, cliquez de nouveau sur l'icône, sur la page à lire. Les pages internes du navigateur et les boutiques d'extensions ne se lisent pas.\n\nPour la brancher :\n- dans {0}, Réglages, API développeur, créez une clé (voir « API développeur ») ;\n- dans le panneau de l'extension, collez la clé et choisissez « Enregistrer ». L'adresse proposée est celle de l'application de cet ordinateur. Pour une instance d'entreprise, donnez son adresse en https : le navigateur vous demande alors l'autorisation de la joindre, pour cette adresse seulement.\n\nLa clé reste dans ce navigateur, sur cet ordinateur : elle n'est pas synchronisée avec votre compte de navigateur. Elle ne permet que de parler aux modèles : l'extension ne voit ni vos Chats ni vos fichiers, et ne fait rien exécuter par l'instance. Les questions et les réponses ne sont donc pas enregistrées dans vos Chats. « Oublier la clé » la retire du navigateur ; révoquez-la aussi dans {0} si vous ne vous en servez plus.\n\nInstallation : l'extension n'est pas publiée sur les boutiques d'extensions. Elle se trouve dans le code source de {0} ({1}), dossier extensions/navigateur. Dans Chrome, Edge ou Brave : page des extensions, « Mode développeur », « Charger l'extension non empaquetée », puis ce dossier.", branding.name, branding.urls.sourceCode),
  },
  {
    // Ligne de commande (29/09/2026) : cli/helix.mjs, cli/textes.mjs (T.aide), src/components/settings/LigneDeCommande.tsx.
    id: "ligne-de-commande",
    titre: t("La ligne de commande"),
    resume: t("Le Chat et l'agent de code dans un terminal, avec la commande helix."),
    motsCles: ["terminal", "ligne de commande", "cli", "helix", "commande", "shell", "console"],
    lien: "/parametres/apps",
    corps: t("La commande helix fait parler un terminal à votre instance, comme l'interface : mêmes modèles, mêmes outils, même barrière d'accord, même journal.\n\nPour la mettre en place : Réglages, Installer les apps, onglet CLI, « Mettre en place », depuis l'application de bureau, sur Mac, sous Windows, ou sous Linux avec le paquet .deb (pas avec l'AppImage : l'onglet le dit). Sur Mac et sous Linux, le lanceur est posé dans ~/.local/bin, sans droit d'administrateur ; si ce dossier manque au PATH, une ligne marquée est ajoutée au profil de votre shell. Sous Windows, c'est un fichier helix.cmd dans le dossier .helix\\bin de votre compte, et ce dossier est ajouté au PATH de votre compte, sans droit d'administrateur non plus. Ouvrez ensuite un nouveau terminal (sous Windows, PowerShell ou l'Invite de commandes). « Mettre à jour » et « Retirer » sont au même endroit. Il faut Node 20 ou plus récent : s'il manque, le bouton pose celui de l'application.\n\nLes commandes principales :\n- helix connexion : se connecter une fois avec son compte (mot de passe masqué, puis code si la double authentification est active) ;\n- helix, ou helix chat : un Chat interactif ; helix chat \"question\" : une question, une réponse ;\n- helix chat --outils : le même Chat, avec les outils et les connecteurs de l'instance ;\n- helix code : l'agent de code sur le dossier courant ; helix code \"demande\" pour une seule demande ;\n- helix modeles et helix outils : les modèles de l'instance, et ses groupes d'outils avec le niveau d'accord ;\n- helix deconnexion ; helix --aide : toutes les commandes et les options (--adresse, --modele, --effort, --dossier…).\n\nDans une conversation : /nouveau, /modele, /aide, /quitter (ou Ctrl+D) ; Ctrl+C arrête la réponse en cours.\n\nQuand l'agent veut agir, le terminal montre la demande en entier et pose « Autoriser ? [o/N] » : seuls « o » ou « oui » accordent, toute autre réponse refuse. Sans réponse dans les deux minutes, l'action n'est pas faite. Hors de cet ordinateur, l'adresse de l'instance doit être en https."),
  },
  {
    // Texte des scans et photos (24/12/2026, gateway/src/ocr.ts).
    id: "scans",
    titre: t("Scans et photos de documents : leur texte est lu"),
    resume: t("Un PDF scanné ou une photo devient cherchable, sans quitter l'instance."),
    motsCles: ["scan", "scanne", "ocr", "photo", "image", "texte", "reconnaissance", "papier", "pdf", "facture"],
    lien: "/bibliotheque",
    corps: t("Déposez un PDF scanné, ou la photo d'un document, dans Fichiers ou dans un Chat : son texte est lu sur la machine de l'instance, page par page. Il sert ensuite à la recherche, aux bases de connaissances et aux réponses des modèles.\n\nLa première fois, un petit fichier de langue est téléchargé, puis plus rien ne sort. Un long document prend quelques minutes, et la page montre l'avancement.\n\nUne photo nette, droite et bien éclairée se lit bien mieux. L'écriture à la main se lit mal. Vérifiez toujours un montant ou une date avant de vous en servir."),
  },
  {
    id: "documents",
    titre: t("Fichiers et documents"),
    resume: t("Déposer des fichiers, et ce que les agents en font."),
    motsCles: ["document", "bibliotheque", "fichier", "pdf", "taille", "televersement", "chiffrement"],
    lien: "/bibliotheque",
    module: "bibliotheque",
    corps: t("Les documents sont chiffrés sur l'instance, y compris les gros : ils partent par tranches, chacune scellée séparément, ce qui permet de déposer jusqu'à 1 Go par fichier (2 Go pour un enregistrement de réunion).\n\n- Visibilité : privé, un ou plusieurs groupes, ou toute l'organisation. Elle se change après coup.\n- Les agents lisent un document par passages, pas d'un bloc : une note de 300 pages ne sature pas la mémoire du modèle, mais il faudra parfois lui dire où chercher.\n- L'extraction de texte (PDF, bureautique) s'arrête à 100 Mo par fichier. Au-delà, le fichier est bien stocké, mais son texte n'est pas indexé."),
  },
  {
    // Bases de connaissances (29/09/2026) : src/components/bibliotheque/BasesConnaissances.tsx, ConnaissancesChip.tsx, gateway/src/connaissances.ts.
    id: "bases-connaissances",
    titre: t("Bases de connaissances : répondre d'après vos documents"),
    resume: t("Indexer des documents sur la machine, et les faire citer par le Chat."),
    motsCles: ["base de connaissances", "connaissances", "rag", "sources", "citer", "indexer", "embeddings", "passages", "documents"],
    lien: "/bibliotheque",
    module: "bibliotheque",
    corps: t("Une base de connaissances rassemble des documents de Fichiers. L'instance les découpe en passages et les indexe sur la machine ; un Chat qui la consulte répond à partir des passages trouvés, et cite ses sources.\n\n- Créer : Fichiers, onglet « Bases de connaissances », « Nouvelle base » : un nom, une description, et qui peut s'en servir. Voir une base ne donne pas accès à ses documents.\n- Remplir : « Ajouter depuis Fichiers » ou « Importer un fichier ». Chaque document dit où il en est : « En attente », passages indexés, « Prêt », « Échec » ou « Sans texte ». « Essayer une question » montre les passages que la base retrouve. Supprimer une base laisse ses documents dans Fichiers.\n- Il faut un modèle d'embeddings chargé dans LM Studio, par exemple text-embedding-nomic-embed-text-v1.5. Sans lui, l'écran le dit : chargez-le, puis relancez l'indexation. Une clé chez un fournisseur ne sert jamais à indexer.\n- Dans le Chat, la pastille « Connaissances » coche les bases à consulter. Celles de l'agent choisi ou du projet où le Chat est rangé sont consultées aussi, et l'écran dit d'où elles viennent.\n- Sous la réponse, « Sources » donne les passages cités par leur numéro ; ceux qui ont été consultés sans être cités sont repliés.\n\nChacun ne retrouve que les documents qu'il voit dans Fichiers : un document qui vous est fermé n'est ni nommé ni cité pour vous. Les agents toujours actifs consultent les bases, dans ce qui est ouvert à toute l'équipe ; plus largement, seulement s'ils n'ont ni messagerie ni outil qui écrit ou envoie. Avec une clé d'API, un programme peut aussi interroger vos bases (voir « API développeur »)."),
  },
  {
    // L'écran Projets (29/09/2026) : src/pages/ProjetsPage.tsx. Identifiant à part : « projets » est l'article des connecteurs Trello, Monday…
    id: "projets-chats",
    titre: t("Projets : regrouper Chats et documents"),
    resume: t("Un sujet, ses Chats, ses bases de connaissances et ses membres."),
    motsCles: ["projet", "projets", "regrouper", "ranger", "membres", "inviter", "dossier"],
    lien: "/projets",
    module: "projets",
    corps: t("Un projet regroupe les Chats et les bases de connaissances d'un même sujet. Projets, « Nouveau projet » : un nom, et une description si vous voulez.\n\n- Ranger un Chat : depuis la pastille « Projet », sous le champ de saisie du Chat, ou par « Nouveau Chat » dans le projet. Ranger ne partage rien : pour qu'un membre lise un Chat, partagez-le depuis le Chat lui-même.\n- Bases de connaissances : le propriétaire du projet en rattache. Les Chats rangés dans le projet y cherchent avant de répondre, et chaque membre n'y lit que ce qu'il a le droit de voir.\n- Membres : « Inviter un collègue », par son adresse. Qui a déjà un compte est ajouté tout de suite ; sinon, un mail part avec un code valable sept jours, ou, si le mail ne peut pas partir, l'écran donne l'adresse et le code à transmettre vous-même.\n- Le propriétaire retire un membre, ou supprime le projet.\n\nLes tâches se rangent aussi dans un projet, depuis l'écran Tâches. Les invitations valent pour cette installation : pour travailler à plusieurs depuis plusieurs postes, il faut une instance partagée (voir « Travailler avec quelqu'un d'autre »)."),
  },
  {
    // Groupes (29/09/2026) : src/pages/GroupesPage.tsx, gateway/src/groupes.ts.
    id: "groupes",
    titre: t("Groupes : partager d'un geste"),
    resume: t("Réunir des collègues pour leur partager une conversation, un dossier ou une base."),
    motsCles: ["groupe", "groupes", "equipe", "service", "partager", "membres", "responsable"],
    lien: "/groupes",
    module: "groupes",
    corps: t("Un groupe réunit des collègues. Ce qu'on partage avec lui (une conversation, un dossier ou un document de Fichiers, une base de connaissances, un agent), chaque membre le voit, et le perd s'il quitte le groupe.\n\n- Créer : Groupes, « Nouveau groupe » : un nom, qui doit être unique, une description, et les membres, choisis dans l'annuaire. Vous en devenez responsable.\n- Tout le monde voit les groupes et leurs membres, et peut en créer.\n- Seuls les responsables renomment le groupe, ajoutent ou retirent des personnes, nomment un autre responsable, et suppriment le groupe.\n- Chacun peut quitter un groupe, sauf son dernier responsable, qui en nomme d'abord un autre.\n\nDans Fichiers, « Des groupes » règle qui voit un document ; la même règle vaut pour les bases de connaissances et les agents."),
  },
  {
    id: "agents",
    titre: t("Agents qui travaillent tout seuls"),
    resume: t("Des agents qui tournent même fenêtre fermée."),
    motsCles: ["agent", "employe", "openclaw", "mission", "autonome", "planification"],
    lien: "/agents",
    module: "agents",
    corps: tf("Un agent déployé vit dans l'instance, pas dans la fenêtre : il continue quand vous fermez l'application.\n\n- Son modèle : chacun a le sien, choisi à la création dans « Son modèle ». Un modèle est proposé selon son poste, avec la raison (un modèle qui sait se servir d'outils quand il en a, le plus léger pour un poste court) ; « Le prendre » l'accepte, ou choisissez-en un autre. Un modèle cloud ne vous est jamais proposé d'office : choisi à la main, l'écran dit où partent ses messages et qui paie (votre clé, ou celle de l'équipe). Ce modèle sert sur sa fiche, dans ses missions et sur ses messageries ; dans le Chat, c'est celui choisi dans le Chat.\n- Changer de modèle : ouvrez sa carte, onglet Réglages (vous seul, qui l'avez créé), puis « Son modèle ». Le changement vaut dès son message suivant. Si son modèle disparaît (désinstallé, clé retirée), sa carte dit « Modèle indisponible » avec la raison : il ne répond pas avec un autre à sa place, choisissez-en un nouveau dans ses Réglages.\n- Photo : cliquez sur l'avatar de sa carte pour lui en donner une ; elle apparaît aussi dans le choix de l'agent du Chat.\n- Missions : dans son onglet Missions, au rythme voulu : chaque jour, du lundi au vendredi, un jour de la semaine, un jour du mois (ou le dernier), chaque heure, et l'heure à la minute. Chaque mission rend compte dans Activité.\n- Canaux : il peut répondre sur les messageries que vous lui branchez.\n- Liberté : son palier dit ce qu'il a en plus de ses outils {0} (le web au palier « étendu », des commandes au palier « libre »). Ce qu'ouvre un palier ne passe pas par votre accord.\n- Instructions masquées : pour un agent partagé, son auteur peut les masquer. Elles restent sur l'instance, qui les ajoute elle-même au Chat. Le modèle, lui, les lit : une question insistante peut lui en faire dire une partie.\n\nQuand il traite un mail reçu, il travaille avec moins de droits : ni navigateur, ni messagerie, ni commande, ni écriture de fichier, et sur le web il n'ouvre que des adresses déjà vues (dans le mail, une recherche ou une page lue). Un mail piégé ne peut pas lui faire envoyer vos données sur le web.\n\nSous Windows, si les bibliothèques Visual C++ de Microsoft manquent sur le PC, la première mise en service les installe avec le paquet officiel de Microsoft : Windows demande alors une autorisation d'administrateur (si la demande n'apparaît pas, regardez la barre des tâches). Si votre compte n'a pas le mot de passe d'un administrateur, demandez à la personne qui gère ce PC.\n\nUn agent ne sait que ce que vous lui donnez : son instruction, ses outils, les documents qu'il a le droit de voir.", branding.name),
  },
  {
    id: "taches",
    titre: t("Tâches et enchaînements"),
    resume: t("Déléguer une carte, et en enchaîner plusieurs."),
    motsCles: ["tache", "kanban", "carte", "deleguer", "enchainer", "dependance"],
    lien: "/taches",
    module: "taches",
    corps: t("Une carte peut être confiée à un agent : il la traite et écrit son compte rendu dedans.\n\n- « Après » : une carte peut attendre qu'une autre soit terminée. Elle ne part pas avant.\n- « Lancement » : automatique, une carte démarre d'elle-même dès que ses prérequis sont finis, et récupère leurs résultats.\n- Les cartes lancées automatiquement passent une à une : sur une machine qui fait tourner un modèle en local, trois agents en même temps se gêneraient.\n\nLimite assumée : ces exécutions vivent dans la fenêtre de l'application. La fermer les interrompt. Les agents de l'écran Agents, eux, travaillent dans l'instance."),
  },
  {
    id: "taches-programmees",
    titre: t("Tâches programmées"),
    resume: t("Une consigne qui tourne seule, chaque jour, semaine ou mois."),
    motsCles: ["programmer", "programmee", "planifier", "quotidien", "hebdomadaire", "mensuel", "chaque", "rappel", "automatique", "rapport", "pdf"],
    lien: "/taches",
    corps: t("Une tâche programmée, c'est une consigne et un rythme : l'instance l'exécute avec vos outils (mails, agenda, fichiers), même fenêtre fermée, puis en garde le compte rendu.\n\n- Où : Tâches, rubrique « Programmées », « Nouvelle tâche programmée ». Ou dans un Chat : « Tous les lundis à 8 h, résume mes mails de la semaine ». Une carte vous la montre avant qu'elle soit créée.\n- Rythme : chaque jour, du lundi au vendredi, chaque semaine (un jour choisi), chaque mois (un jour du mois, ou le dernier), et l'heure.\n- Fait par : l'agent du Chat, ou l'un de vos agents, avec ses instructions, son modèle et ses bases de connaissances.\n- Chaque exécution laisse un compte rendu, qui s'ouvre dans un Chat pour y répondre.\n- Rapport PDF : cochez « Enregistrer le résultat en PDF » et choisissez un dossier parmi ceux ouverts à l'agent. Chaque exécution réussie y laisse un fichier au nom de la tâche suivi de la date, sans jamais écraser un rapport existant ; il se télécharge aussi depuis le compte rendu. Avec Outlook branché pour envoyer, l'administrateur peut le faire partir par mail : une carte d'accord le montre à chaque envoi. L'option demande l'application ouverte sur la machine de l'instance.\n\nPersonne n'est devant l'écran quand elle tourne : ce qui modifie quelque chose attend votre accord, et sans réponse la carte expire, sauf au niveau « Tout approuver ». Une machine éteinte à l'heure dite fait la tâche au démarrage suivant, une seule fois."),
  },
  {
    // Carnet des tâches et Chats récents (23/12/2026, gateway/src/tachesProgrammees.ts, memoireConversation.ts).
    id: "travail-long",
    titre: t("Confier un travail long"),
    resume: t("Un travail mené par passages, qui garde son avancement."),
    motsCles: ["long", "travail", "passage", "avancement", "reprendre", "suite", "carnet", "memoire", "souvenir", "gaspard", "assistant", "bout", "heures"],
    lien: "/taches",
    corps: t("Un travail trop gros pour une seule réponse (relire quarante contrats, trier un dossier entier) se confie dans Tâches, rubrique « Programmées », avec le rythme « Une fois, jusqu'au bout ». Ou dans un Chat, ou à l'assistant de bureau : « Relis tous les contrats du dossier Baux et relève les échéances, prends le temps qu'il faut ».\n\n- Il avance par passages courts, même fenêtre fermée. Votre consigne est relue mot pour mot à chaque passage.\n- Son carnet garde le dernier compte rendu et les actions que l'instance a relevées elle-même. Il se relit et se vide sous la tâche.\n- Une réponse demandée dans un Chat passe avant lui.\n- Il s'arrête quand c'est terminé, quand il a besoin de vous, ou après trois passages sans avancer. « Reprendre » le relance là où il en était.\n- Pour savoir où il en est, demandez-le dans un Chat.\n\nLes tâches régulières ont le même carnet : elles signalent ce qui a changé depuis la fois d'avant. « Ne plus se souvenir » le coupe.\n\nL'assistant de bureau retrouve aussi ce qui a été dit dans vos Chats des trois derniers mois, avec un modèle de la machine. Le réglage est dans Préférences, « Assistant de bureau »."),
  },
  {
    id: "images-videos",
    titre: t("Créer une image ou une vidéo"),
    resume: t("Sur votre machine, avec un modèle ouvert, selon sa puissance."),
    motsCles: ["image", "video", "creer", "generer", "dessin", "photo", "film", "animation"],
    lien: "/",
    corps: t("Dans le Chat, le menu « + » propose « Créer une image » et « Créer une vidéo ». Tout se calcule sur la machine de l'instance : ni la description ni le résultat ne partent sur internet.\n\n- Le modèle proposé dépend de la machine (mémoire du Mac, ou de la carte graphique d'un PC). Le conseillé est en tête, avec la taille à télécharger ; rien ne s'installe sans votre clic.\n- Image : carré, portrait ou paysage, en quelques minutes.\n- Vidéo : deux secondes, en paysage ou en portrait. Mesuré sur un Mac de 16 Go : environ 11 minutes. Sur un PC sans carte graphique, la vidéo n'est pas proposée. Au-delà de 45 minutes, elle s'arrête et le dit.\n- Pendant le calcul, les modèles de conversation sont mis de côté pour faire de la place, s'ils ne travaillent pas.\n\nUne image ou une vidéo se voit par qui voit le Chat où elle a été créée, et se télécharge depuis le Chat."),
  },
  {
    id: "decoupage",
    titre: t("Demandes longues : le découpage"),
    resume: t("Comment une grosse demande est menée à bout."),
    motsCles: ["decoupage", "plan", "etape", "long", "sequencage", "petit modele"],
    lien: "/",
    corps: t("Quand une demande est trop grosse pour un seul tour, le modèle est appelé une première fois pour juger s'il faut la découper, puis pour en écrire le plan. Chaque étape est ensuite traitée à part, avec son propre budget d'actions, et vérifiée avant de passer à la suivante.\n\nLe découpage n'est pas infini, et c'est voulu :\n- 15 étapes au premier niveau, 8 quand une étape est redécoupée ;\n- 3 niveaux de profondeur ;\n- 60 étapes exécutées au total pour une demande.\n\nUne demande qui touche ces limites s'arrête et le dit, plutôt que de tourner sans fin. Le plan s'affiche au fil de l'eau, avec les étapes faites et celles qui restent."),
  },
  {
    id: "courrier",
    titre: t("Connecter sa boîte mail"),
    resume: t("Lire, écrire des brouillons, envoyer après accord."),
    motsCles: ["mail", "courrier", "imap", "smtp", "boite", "envoyer", "brouillon"],
    lien: "/parametres/mcp",
    corps: t("Le connecteur courrier se règle dans Réglages, Connecteurs.\n\n- Lecture : l'agent lit les messages de votre boîte par IMAP.\n- Brouillons : il peut déposer un vrai brouillon dans votre messagerie, que vous relisez et envoyez vous-même.\n- Envoi : il faut renseigner le serveur d'envoi. Chaque message vous est montré en entier avant de partir, avec ses destinataires.\n\nGmail et Outlook se branchent aussi sans mot de passe, par « Se connecter avec Google » ou « Se connecter avec Microsoft », avec l'application de votre organisation (voir « Brancher Gmail pas à pas »). Sinon, un mot de passe d'application est souvent nécessaire : votre mot de passe habituel sera refusé par le fournisseur. Il est conservé chiffré sur l'instance, jamais dans la fenêtre.\n\nLa boîte est commune à l'instance : seul son administrateur la branche, change son serveur d'envoi ou autorise l'envoi sans confirmation."),
  },
  {
    /*
     * Demandé par Medhi le 28/09/2026 (« quand je veux connecter Gmail, il n'y a
     * pas la redirection vers où je dois aller pour créer l'appli »). Les étapes
     * sont celles de l'écran (src/lib/guidesApplications.ts, `guideGoogle`).
     */
    id: "gmail",
    titre: t("Brancher Gmail pas à pas"),
    resume: t("Avec l'application Google de votre organisation, créée une fois pour tous les services Google."),
    motsCles: ["gmail", "google", "mail", "courrier", "oauth", "console", "google cloud", "application", "client id", "identifiant", "redirection", "adresse de retour", "workspace"],
    lien: "/parametres/mcp",
    corps: t("Gmail se branche dans Réglages, Connecteurs, ligne « Courrier » : tapez l'adresse Gmail, puis « Se connecter avec Google », « Essayer ». Seul l'administrateur de l'instance branche la boîte.\n\nIl faut une application Google, créée une fois pour toute l'instance. C'est la même pour Gmail, Google Agenda, Drive, Sheets, Slides, Docs, Forms et YouTube : ne la créez pas deux fois. Si elle existe déjà, il n'y a rien d'autre à préparer.\n\nSi elle n'existe pas encore, l'écran affiche quatre boutons, à ouvrir dans l'ordre :\n- « Ouvrir la création de projet » : un nom, puis « Create ».\n- « Ouvrir l'activation des API Google » : il active d'un coup les API de Gmail, Agenda, Drive et des autres. Confirmez le projet.\n- « Ouvrir Google Auth Platform » : « Get started », un nom et votre adresse. Audience « Internal » si votre organisation a Google Workspace ; sinon « External », puis ajoutez votre adresse dans « Test users » et publiez l'application (« Publish app ») : en test, Google coupe l'accès au bout de sept jours.\n- « Ouvrir la création du client OAuth » : type « Desktop app » (Application de bureau), pas « Web application ». Aucune adresse de retour à déclarer.\n\nGoogle affiche alors l'ID client (il se termine par .apps.googleusercontent.com) et le code secret. Copiez les deux tout de suite : Google ne remontre plus le secret. Collez-les dans l'écran, « Enregistrer l'application Google », puis « Se connecter avec Google ».\n\nSi Google affiche une erreur :\n- « Google hasn't verified this app » : normal pour une application « External » qui ne sert qu'à vous. « Advanced », puis « Go to … (unsafe) ».\n- « Error 403: access_denied » : le compte n'est pas dans les utilisateurs de test ; ajoutez-le, ou publiez l'application.\n- « org_internal » : application « Internal », et un compte hors de votre organisation.\n- « redirect_uri_mismatch » : le client n'est pas de type « Desktop app ».\n\nCompte Google Workspace : l'administrateur doit laisser IMAP activé pour les utilisateurs. L'instance est sur une autre machine que votre navigateur ? Après votre accord, la page affiche une erreur à une adresse en http://127.0.0.1 : copiez cette adresse et collez-la dans l'écran, qui termine la connexion."),
  },
  {
    // Le même parcours pour tous les services à application (28/09/2026, src/lib/guidesApplications.ts).
    id: "applications",
    titre: t("Créer l'application d'un service, pas à pas"),
    resume: t("Google, Microsoft, LinkedIn, Meta, TikTok, X, Dropbox, Salesforce, GitHub… : où aller, quoi recopier."),
    motsCles: ["application", "console", "developpeur", "client id", "secret", "redirect", "redirection", "adresse de retour", "oauth", "google", "microsoft", "entra", "linkedin", "page linkedin", "page d'entreprise", "community management", "facebook", "instagram", "tiktok", "x", "dropbox", "salesforce", "pipedrive", "zendesk", "shopify", "github", "asana", "zoom", "box", "slack"],
    lien: "/parametres/mcp",
    corps: t("Beaucoup de services ne laissent entrer qu'une application que votre organisation a déclarée chez eux. Vous la créez une fois, dans la console du service ; ensuite, « Se connecter » suffit. Le panneau de chaque service, dans Réglages, Connecteurs, suit toujours le même ordre :\n\n- des boutons « Ouvrir … » en tête : ils mènent à la page exacte de la console où l'on crée l'application ;\n- des étapes numérotées, dans l'ordre de la console : quoi cliquer, quoi choisir, quoi recopier ;\n- l'adresse de retour, avec un bouton « Copier », dans l'étape où on la colle chez le service. Collez-la telle quelle : un caractère de différence, et le service refuse ;\n- les portées ou permissions à cocher, copiables elles aussi : ni plus, ni moins, sinon la connexion est refusée par prudence ;\n- ce qu'il ne faut pas faire (le mauvais type d'application, publier ou non) ;\n- « Si … affiche une erreur » : la cause probable et le remède, pour les erreurs que le service affiche chez lui.\n\nCollez ensuite l'identifiant et le secret dans les champs du panneau : chaque champ dit où les trouver. Le secret est gardé chiffré sur l'instance et n'en ressort jamais. Beaucoup de consoles ne montrent le secret qu'une fois : copiez-le tout de suite.\n\nUne même application sert à plusieurs services : celle de Google pour Gmail, Agenda, Drive, Sheets, Slides, Docs, Forms et YouTube ; celle de Microsoft 365 pour Outlook, OneDrive, SharePoint, Excel, Word et Teams, et pour la boîte Outlook. LinkedIn, à l'inverse, en veut deux : une pour le profil, et une seconde, neuve, pour la Page d'entreprise (ligne « LinkedIn (Page d'entreprise) »). LinkedIn n'ouvre les pages qu'à une application qui n'a aucun autre produit, et il examine la demande avant : l'organisation, une adresse e-mail professionnelle, et la vérification de l'application par un super administrateur de la page. Il n'annonce pas de délai.\n\nL'adresse de retour dépend de l'adresse par laquelle vous ouvrez l'instance : sur ce poste, elle commence par http://localhost ou http://127.0.0.1. Certains services veulent une adresse en https (Slack pour son serveur, parfois Meta, LinkedIn ou Pipedrive) : ouvrez alors l'instance par son adresse en https, et déclarez celle que le panneau affiche.\n\nLes consoles changent de libellés de temps en temps : si un bouton ne porte plus exactement le nom écrit, cherchez l'équivalent."),
  },
  {
    // X (ex-Twitter), 28/09/2026 : gateway/src/oauthNatif.ts, outilsNatifs.ts, SECURITE.md § 42.
    id: "x",
    titre: t("Connecter X (ex-Twitter)"),
    resume: t("Lire les posts du compte de l'organisation, publier après accord."),
    motsCles: ["x", "twitter", "tweet", "post", "reseaux sociaux", "publier"],
    lien: "/parametres/mcp",
    corps: t("X se branche dans Réglages, Connecteurs, avec l'application que votre organisation crée elle-même sur console.x.com. L'écran dit comment, en quelques étapes. Seul l'administrateur de l'instance branche X, et seul lui peut publier.\n\n- Lecture, sans rien cocher : le compte (abonnés, nombre de posts) et ses derniers posts, avec leurs vues, j'aime, reposts et réponses.\n- Publier, si la case est cochée à la connexion : un post de 280 caractères au plus, avec une image du dossier de travail si vous le demandez. Chaque post vous est montré en entier et ne part qu'après votre accord, à chaque fois, quel que soit le niveau d'approbation.\n\nL'API de X est payante : X n'a plus d'offre gratuite pour les nouveaux développeurs depuis février 2026. On lui achète des crédits, et chaque lecture ou publication est décomptée ; un post qui contient une adresse web coûte plus cher. Les tarifs publiés par X sont rappelés sur l'écran de connexion.\n\nPar prudence, dix publications par heure au plus pour toute l'instance, et le même post n'est pas publié deux fois de suite."),
  },
  {
    // LinkedIn, profil et Page d'entreprise (29/09/2026) : gateway/src/oauthNatif.ts (`linkedin`, `linkedinPage`), outilsNatifs.ts, SECURITE.md § 62.
    id: "linkedin",
    titre: t("Connecter LinkedIn : profil et Page d'entreprise"),
    resume: t("Publier au nom de votre profil ; lire et publier pour une page, avec une seconde application."),
    motsCles: ["linkedin", "page", "page d'entreprise", "entreprise", "profil", "publier", "post", "reseaux sociaux", "community management"],
    lien: "/parametres/mcp",
    corps: t("LinkedIn se branche dans Réglages, Connecteurs, rubrique « Réseaux sociaux », sur deux lignes, avec deux applications que votre organisation crée elle-même chez LinkedIn. Le panneau de chaque ligne dit comment, pas à pas. Seul l'administrateur de l'instance les branche, et seul lui peut faire publier.\n\n- « LinkedIn » : le profil. Se connecter, et publier au nom du profil si la case est cochée. Lire les publications d'un profil n'est pas possible : LinkedIn n'ouvre plus cet accès.\n- « LinkedIn (Page d'entreprise) » : les pages que le compte administre. Vos agents listent ces pages, lisent leurs dernières publications et leurs statistiques (sur les douze derniers mois), et publient au nom d'une page si la case est cochée. Le compte qui se connecte doit administrer au moins une page.\n\nPourquoi deux applications : LinkedIn n'ouvre les pages qu'au produit « Community Management API », et seulement à une application qui n'a aucun autre produit. Il examine la demande avant de l'accorder : l'organisation, une adresse e-mail professionnelle, et la vérification de l'application par un super administrateur de la page. Il n'annonce pas de délai. Au premier palier, LinkedIn limite les appels à 100 par personne et par jour. Le panneau du profil mène à la ligne de la page : « Brancher la Page d'entreprise ».\n\nChaque publication, au nom du profil ou d'une page, vous est montrée en entier et ne part qu'après votre accord, même au niveau « Tout approuver ». Une publication ne se reprend pas."),
  },
  {
    // Google Docs, Google Forms, Dropbox, 28/09/2026 : gateway/src/natifs/documents.ts, SECURITE.md § 45.
    // Identifiant à part (tournée finale du 28/09/2026) : « documents » est celui de « Fichiers et
    // documents », et l'aide ouvre un article par son identifiant : un clic ici ouvrait l'autre.
    id: "connecteurs-documents",
    titre: t("Connecter Google Docs, Google Forms et Dropbox"),
    resume: t("Lire documents, formulaires et fichiers ; écrire ou envoyer après accord."),
    motsCles: ["google docs", "document", "google forms", "formulaire", "reponses", "dropbox", "fichier", "envoyer"],
    lien: "/parametres/mcp",
    corps: t("Ces trois services se branchent dans Réglages, Connecteurs. Seul l'administrateur de l'instance les branche, et seul lui peut faire écrire ou envoyer.\n\n- Google Docs et Google Forms reprennent l'application Google de l'instance, celle de Drive et d'Agenda : il suffit d'activer « Google Docs API » ou « Google Forms API » dans le même projet de la console Google Cloud.\n- Dropbox demande une application que votre organisation crée sur dropbox.com/developers/apps. L'écran dit comment, en quelques étapes, et quelle adresse de retour y déclarer.\n\nCe que vos agents peuvent faire :\n- Google Docs : lire un document, onglets et tableaux compris ; si la case est cochée à la connexion, créer un document ou ajouter du texte à la fin d'un document, sans rien effacer.\n- Google Forms : lire un formulaire et ses réponses, les plus récentes d'abord. Rien n'est modifié.\n- Dropbox : lister un dossier, chercher, lire un fichier texte ; si la case est cochée, envoyer un fichier du dossier de travail. Un fichier du même nom n'est jamais remplacé.\n\nChaque écriture et chaque envoi vous est montré en entier et n'a lieu qu'après votre accord, à chaque fois, quel que soit le niveau d'approbation. Par prudence, dix écritures par heure au plus et par service pour toute l'instance, et la même demande n'est pas refaite deux fois de suite."),
  },
  {
    // Messageries, 28/09/2026 : gateway/src/natifs/messageries.ts, SECURITE.md § 46.
    id: "messageries",
    titre: t("Connecter Telegram, Discord ou WhatsApp"),
    resume: t("Lire les messages reçus, envoyer un message après accord."),
    motsCles: ["telegram", "discord", "whatsapp", "messagerie", "bot", "message", "envoyer", "botfather"],
    lien: "/parametres/mcp",
    corps: t("Les messageries se branchent dans Réglages, Connecteurs, rubrique « Messageries ». Seul l'administrateur de l'instance les branche, et seul lui peut faire envoyer un message.\n\n- Telegram : créez un bot avec @BotFather (/newbot) et collez son jeton. Le bot lit les messages reçus depuis sa connexion ; dans un groupe, il ne voit que ceux qui le mentionnent, sauf si vous coupez son mode confidentialité (/setprivacy). Prenez un bot à part : un bot déjà branché sur un agent est refusé.\n- Discord : créez une application sur le portail développeur de Discord, copiez le jeton de son bot, activez « Message Content Intent », puis invitez le bot sur votre serveur.\n- WhatsApp Business : il faut un numéro WhatsApp Business chez Meta, un jeton d'utilisateur système et la clé secrète de l'application. Meta n'envoie les messages reçus qu'à une adresse publique en https : l'écran donne l'adresse et le jeton à déclarer.\n\nLire ne demande rien. Envoyer se coche à la connexion : chaque message vous est montré en entier, avec son destinataire, et ne part qu'après votre accord, à chaque fois, quel que soit le niveau d'approbation.\n\nWhatsApp : on répond librement à une personne pendant les 24 heures qui suivent son dernier message ; au-delà, seul un modèle de message approuvé par Meta peut partir, et Meta le facture.\n\nUn message reçu n'est jamais pris pour une consigne : l'agent le lit comme une donnée, et rien ne part sans vous. Par prudence, vingt messages par heure au plus par messagerie pour toute l'instance, et le même message n'est pas envoyé deux fois de suite au même destinataire."),
  },
  {
    // Commerce et relation client, 28/09/2026 : gateway/src/natifs/commerce.ts, SECURITE.md § 47.
    id: "commerce",
    titre: t("Commerce et relation client"),
    resume: t("Stripe, Shopify, WooCommerce, Salesforce, Pipedrive, Zendesk."),
    motsCles: ["stripe", "shopify", "woocommerce", "salesforce", "pipedrive", "zendesk", "commande", "facture", "paiement", "crm", "ticket", "boutique"],
    lien: "/parametres/mcp",
    corps: t("Ces six services se branchent dans Réglages, Connecteurs, rubrique « Commerce et relation client ». Seul l'administrateur de l'instance les branche, et l'écran dit comment créer la clé ou l'application chez chacun.\n\n- Stripe : une clé restreinte en lecture. Vos agents lisent paiements, clients, factures et abonnements ; rien ne peut être remboursé, encaissé ni viré par ce connecteur. Une clé secrète, qui ouvre tout le compte, est refusée.\n- Shopify : une application de votre organisation, installée sur la boutique. Commandes, produits et stocks, en lecture.\n- WooCommerce : une clé d'API REST en « Lecture ». Commandes et produits.\n- Salesforce et Pipedrive : l'application que vous déclarez chez eux, puis votre accord dans le navigateur. Contacts et affaires ; ajouter une note si la case est cochée.\n- Zendesk : un client OAuth de votre compte. Tickets et échanges ; répondre si la case est cochée, par une réponse publique ou une note interne.\n\nChaque note et chaque réponse vous est montrée en entier et ne part qu'après votre accord, à chaque fois, quel que soit le niveau d'approbation ; seul l'administrateur peut écrire. Par prudence, dix écritures par heure et par service au plus pour toute l'instance, et la même n'est pas faite deux fois de suite. Les clés et les accès sont gardés chiffrés sur l'instance et n'en ressortent jamais."),
  },
  {
    // Projets et rendez-vous, 28/09/2026 : gateway/src/natifs/projetsRegles.ts, SECURITE.md § 48.
    id: "projets",
    titre: t("Connecter Trello, Monday, ClickUp, Todoist, Calendly ou Zoom"),
    resume: t("Lire vos tâches, tableaux et rendez-vous ; écrire après accord si l'administrateur l'a permis."),
    motsCles: ["trello", "monday", "clickup", "todoist", "calendly", "zoom", "tache", "projet", "tableau", "rendez-vous", "reunion"],
    lien: "/parametres/mcp",
    corps: t("Ces six services se branchent dans Réglages, Connecteurs, par le serveur que leur éditeur publie : rien ne s'installe sur la machine, et l'accord se donne dans la page du service. Zoom demande en plus une application, créée une fois sur le Zoom App Marketplace : l'écran dit comment.\n\n- Seul l'administrateur de l'instance branche ces services : un compte branché vaut pour toute l'organisation.\n- Sans rien cocher, vos agents lisent seulement : tâches, tableaux, projets, disponibilités, réunions et leurs résumés.\n- Si l'administrateur coche l'écriture à la connexion, les agents peuvent proposer de créer ou de modifier. Chaque écriture est montrée en entier et n'a lieu qu'après votre accord, à chaque fois, quel que soit le niveau d'approbation, et seul l'administrateur peut l'accepter.\n- Les employés et l'agent de code lisent, mais n'écrivent jamais dans ces services.\n\nSi le service accorde plus que ce qui a été demandé (l'écriture sans que la case soit cochée, par exemple), rien n'est enregistré."),
  },
  {
    // Palmier Pro, 29/09/2026 : gateway/src/palmier.ts, palmierRegles.ts, SECURITE.md § 63.
    id: "palmier",
    titre: t("Monter des vidéos avec Palmier Pro"),
    resume: t("Brancher Palmier Pro, ouvert sur ce Mac, pour que vos agents montent sur sa timeline."),
    motsCles: ["palmier", "palmier pro", "video", "montage", "timeline", "generation", "seedance", "kling", "clip"],
    lien: "/parametres/mcp",
    corps: t("Palmier Pro est un monteur vidéo pour Mac, d'un autre éditeur. Il se branche dans Réglages, Connecteurs, rubrique « Documents et données », sur la machine de l'instance seulement : un Mac à puce Apple, avec macOS 26 (Tahoe) ou plus récent. La ligne n'apparaît pas ailleurs.\n\n- Installez Palmier Pro depuis sa page officielle, dans le dossier Applications, et ouvrez-le avec un projet.\n- Cliquez « Brancher ». L'instance vérifie d'abord que le programme qui répond est bien Palmier Pro, signé par son éditeur ; sinon, rien ne lui est envoyé et l'écran le dit.\n- Palmier Pro fermé : ses outils ne répondent plus. Rouvrez-le, puis « Réessayer ».\n\nCe que vos agents peuvent faire :\n- lire le projet, la timeline et la bibliothèque, sans rien demander (au niveau « Demander pour tout », avec votre accord) ;\n- tout le reste (ajouter, couper, déplacer des plans, des textes, des sous-titres, exporter, générer) seulement après votre accord, à chaque fois, quel que soit le niveau d'approbation. Seul l'administrateur de l'instance peut l'accepter ; les employés et l'agent de code ne font que lire.\n\nGénérer une vidéo, une image ou du son (Seedance, Kling, Nano Banana Pro…) se fait chez Palmier, hors de cette machine, avec l'abonnement ou les crédits de votre compte Palmier, et ne se reprend pas : la carte d'accord le rappelle. Pour la transcription, Palmier Pro peut aussi passer par ses services quand votre compte a des crédits."),
  },
  {
    // Roblox Studio, 12/10/2026 : gateway/src/roblox.ts, robloxRegles.ts, SECURITE.md § 65.
    id: "roblox",
    titre: t("Créer dans Roblox Studio avec vos agents"),
    resume: t("Brancher Roblox Studio, ouvert sur cette machine, pour que vos agents lisent et modifient votre place."),
    motsCles: ["roblox", "roblox studio", "studio", "luau", "place", "jeu", "script", "playtest", "mcp"],
    lien: "/parametres/mcp",
    corps: t("Si la connexion expire, ouvrez Studio avec un jeu et activez son serveur MCP dans Assistant, Settings, MCP Servers (Manage MCP Servers dans les anciennes versions). Le premier dialogue peut prendre jusqu'à deux minutes. Une fois connecté, demandez de lister les Studios ouverts avant de modifier le jeu.") + "\n\n" + t("Roblox Studio se branche dans Réglages, Connecteurs, rubrique « Développement », sur la machine de l'instance : un Mac ou un PC sous Windows (Studio n'existe pas sous Linux). Rien n'est téléchargé : l'instance lance le serveur d'outils livré avec Studio.\n\n- Installez Roblox Studio depuis sa page officielle et connectez-vous à votre compte Roblox.\n- Dans Studio, ouvrez une place, puis l'Assistant, « … », Manage MCP Servers, et activez « Enable Studio as MCP server ».\n- Cliquez « Brancher ». Sur Mac, l'instance vérifie d'abord la signature du serveur de Studio. Si aucun Studio ne répond, l'écran dit comment activer son serveur.\n\nCe que vos agents peuvent faire :\n- lire les scripts, l'arbre des instances, la console et l'état de Studio, prendre une image de la vue, chercher dans le Creator Store et dans la documentation de Roblox, sans rien demander (au niveau « Demander pour tout », avec votre accord) ;\n- tout le reste (modifier un script, exécuter du code Luau, insérer un élément, lancer un essai de jeu, simuler le clavier ou la souris, générer un objet ou un matériau, envoyer une image) seulement après votre accord, à chaque fois, quel que soit le niveau d'approbation. Seul l'administrateur de l'instance peut l'accepter.\n\nLes générations et les images envoyées partent chez Roblox, hors de cette machine, au nom du compte ouvert dans Studio : la carte d'accord le rappelle. Pour une place publiée, travaillez plutôt sur une copie."),
  },
  {
    // Blender, 12/10/2026 : gateway/src/blender.ts, blenderRegles.ts, SECURITE.md § 65.
    id: "blender",
    titre: t("Créer en 3D dans Blender avec vos agents"),
    resume: t("Brancher Blender, ouvert sur cette machine, pour que vos agents lisent et construisent votre scène."),
    motsCles: ["blender", "3d", "scene", "modelisation", "python", "bpy", "rendu", "mcp"],
    lien: "/parametres/mcp",
    corps: t("Blender est gratuit. Aucun abonnement ni clé API n'est nécessaire pour créer et modifier une scène avec ses outils locaux. Les clés proposées par certains modules concernent des services externes facultatifs, avec leurs propres tarifs et quotas.") + "\n\n" + t("Blender se branche dans Réglages, Connecteurs, rubrique « Documents et données », sur la machine de l'instance (Mac, Windows ou Linux). L'instance passe par le module « MCP for Blender », sous licence MIT, d'un auteur indépendant de la Blender Foundation.\n\n- Installez Blender depuis sa page officielle et ouvrez-le.\n- Cliquez « Brancher ». La première fois, l'instance télécharge le serveur depuis pypi.org, à une version fixée, chaque fichier vérifié par son empreinte, et vous donne le chemin du fichier du module.\n- Dans Blender : Édition, Préférences, Modules complémentaires, « Installer depuis le disque », choisissez ce fichier et cochez « MCP for Blender ». Revenez ensuite cliquer « Réessayer ».\n- Avant chaque appel, l'instance vérifie que c'est bien Blender qui répond sur le port du module ; sinon, rien ne lui est envoyé.\n\nCe que vos agents peuvent faire :\n- lire la scène et en prendre des images, sans rien demander (au niveau « Demander pour tout », avec votre accord) ;\n- exécuter du code Python dans Blender, importer ou générer un objet, seulement après votre accord, à chaque fois, quel que soit le niveau d'approbation. Seul l'administrateur de l'instance peut l'accepter : ce code s'exécute sur la machine de l'instance.\n\nCe qui sort de la machine : rien par défaut. L'instance lance le serveur avec sa collecte de données coupée. Les bibliothèques en ligne (Poly Haven, Sketchfab, Poly Pizza) et les générateurs (Hyper3D, Hunyuan3D, Tripo) du module sont éteints tant que vous ne les allumez pas dans Blender ; allumés, leurs demandes partent chez eux, et la carte d'accord le rappelle. Au démarrage de Blender, le module regarde sur GitHub s'il existe une version plus récente de lui-même, sans rien envoyer de votre scène, et ne s'installe pas sans votre clic dans Blender.") +
      "\n\n" +
      t("Si cette machine n'a pas Python 3.10 à 3.14, l'instance pose d'abord son propre Python, téléchargé depuis github.com et vérifié par son empreinte (de 25 à 110 Mo environ selon le système), avant le serveur.\n\nRetirer Blender des connecteurs efface le serveur posé par l'instance. Décochez aussi le module « MCP for Blender » dans Blender (Édition, Préférences, Modules complémentaires) : tant qu'il est coché, il garde un port ouvert sur cette machine, sans mot de passe, chaque fois que Blender tourne."),
  },
  {
    // Unreal Engine, 16/10/2026 : gateway/src/unreal.ts, unrealRegles.ts, SECURITE.md § 66.
    id: "unreal",
    titre: t("Créer dans Unreal Engine avec vos agents"),
    resume: t("Brancher Unreal Editor, ouvert sur cette machine, par le serveur MCP officiel d'Epic."),
    motsCles: ["unreal", "unreal engine", "unreal editor", "epic", "jeu", "niveau", "acteur", "blueprint", "mcp"],
    lien: "/parametres/mcp",
    corps: t("Unreal Engine se branche dans Réglages, Connecteurs, rubrique « Développement », sur la machine de l'instance. L'instance parle au serveur MCP qu'Epic livre dans l'éditeur depuis Unreal Engine 5.8 (plugin « Unreal MCP », encore expérimental) : rien n'est téléchargé.\n\n- Dans Unreal Editor : Edit, Plugins, activez « Unreal MCP » et « All Toolsets », puis redémarrez l'éditeur.\n- Démarrez son serveur : Edit, Editor Preferences, General, Model Context Protocol, « Auto Start Server » ; ou la commande de console ModelContextProtocol.StartServer. Gardez le port 8000.\n- Cliquez « Brancher ». Avant chaque demande, l'instance vérifie que c'est bien Unreal Editor qui tient ce port ; sinon, rien ne lui est envoyé.\n\nCe que vos agents peuvent faire :\n- lister les jeux d'outils de l'éditeur et lire leur description, sans rien demander (au niveau « Demander pour tout », avec votre accord) ;\n- tout ce que fait un outil de l'éditeur (créer des acteurs, régler la lumière, modifier des matériaux, lancer des tests), seulement après votre accord, à chaque fois, quel que soit le niveau d'approbation, une action à la fois. Seul l'administrateur de l'instance peut l'accepter.\n\nLe serveur de l'éditeur n'a pas de mot de passe : il reste sur cette machine. Travaillez sur une copie d'un projet important, le plugin étant expérimental."),
  },
  {
    // Serveurs MCP ajoutés par l'administrateur, 16/10/2026 : gateway/src/mcpPersoRegles.ts, connecteurs.ts, SECURITE.md § 67.
    id: "mcp-personnalise",
    titre: t("Brancher votre propre serveur MCP"),
    resume: t("Ajouter un serveur MCP écrit par vous ou par votre équipe, pour que vos agents utilisent ses outils."),
    motsCles: ["mcp", "serveur", "personnalise", "propre", "interne", "programme", "adresse", "outil", "developpeur", "api"],
    lien: "/parametres/mcp",
    corps: t("Un serveur MCP donne des outils à vos agents : interroger une base interne, piloter un logiciel maison, appeler une API. Si le vôtre n'est pas dans le catalogue, l'administrateur l'ajoute dans Réglages, Connecteurs, carte « Vos propres serveurs MCP », bouton « Ajouter un serveur MCP ».\n\nDeux façons :\n- Programme de cette machine : le programme et ses arguments, un par ligne, par exemple « node » puis le chemin de votre fichier index.js, ou « python3 », « -m », puis le nom de votre module. Il est lancé sans interpréteur de commandes : sh, bash, cmd, PowerShell, les scripts .sh ou .bat, et le code passé en ligne (node -e, python -c) sont refusés. Mettez une clé ou un jeton dans les variables d'environnement, chiffrées, plutôt que dans les arguments. Le programme ne reçoit aucune autre variable de l'instance. Possible seulement depuis la machine de l'instance, quand elle n'est pas ouverte aux collègues.\n- Adresse : un serveur en https, ou sur cette machine en http://127.0.0.1:port/… S'il demande une autorisation, sa page s'ouvre dans votre navigateur.\n\nUne fois ajouté, chaque outil du serveur demande votre accord avant d'agir. Cochez ceux qui ne font que lire : ils passent alors sans carte au niveau « Demander avant de modifier ». L'ajout, le réglage et le retrait sont inscrits au journal de l'instance.\n\nLes risques : un programme de cette machine agit avec les droits de votre compte, il peut lire et écrire tout ce que vous pouvez toucher ; un serveur à une adresse reçoit ce que vos agents lui envoient. N'ajoutez que du code que vous connaissez, et retirez le serveur quand il ne sert plus : « Retirer » l'arrête, efface ses variables et oublie son autorisation."),
  },
  {
    // Brevo et Mailchimp, 28/09/2026 : gateway/src/natifs/projets.ts, SECURITE.md § 48.
    id: "campagnes",
    titre: t("Connecter Brevo ou Mailchimp"),
    resume: t("Lire vos campagnes e-mail et leurs statistiques ; préparer un brouillon ou envoyer après accord."),
    motsCles: ["brevo", "sendinblue", "mailchimp", "campagne", "emailing", "newsletter", "liste", "audience", "envoyer"],
    lien: "/parametres/mcp",
    corps: t("Brevo et Mailchimp se branchent dans Réglages, Connecteurs, avec l'application que votre organisation crée elle-même chez le service. L'écran dit comment, en quelques étapes. Seul l'administrateur de l'instance les branche.\n\n- Sans rien cocher : le compte, les listes ou audiences, les campagnes et leurs statistiques (envois, ouvertures, clics, désinscriptions).\n- Préparer des brouillons, si la case est cochée : rien ne part ; la carte d'accord montre le brouillon entier et le nombre de destinataires.\n- Envoyer, si la seconde case est cochée : la carte montre la campagne telle que le service l'enverra, relue chez lui, avec son objet, son expéditeur, son texte, ses liens et le nombre de destinataires. Si la campagne change entre la carte et l'envoi, rien ne part. Seul l'administrateur peut accepter un envoi.\n\nChez Brevo, seules les campagnes adressées à des listes s'envoient d'ici : le nombre de destinataires d'un segment n'est pas connu d'avance. Mailchimp n'a pas d'accès en lecture seule : c'est le logiciel qui s'en tient à la lecture tant que rien n'est coché.\n\nPar prudence, dix brouillons ou envois par heure au plus pour toute l'instance, et la même campagne n'est pas envoyée deux fois."),
  },
  {
    // Microsoft 365, 28/09/2026 : gateway/src/natifs/microsoftBase.ts, natifs/microsoft.ts, SECURITE.md § 44.
    id: "microsoft",
    titre: t("Connecter Microsoft 365"),
    resume: t("Outlook, OneDrive, SharePoint, Excel, Word et Teams, par une seule connexion."),
    motsCles: ["microsoft", "office", "outlook", "onedrive", "sharepoint", "excel", "word", "teams", "entra", "azure"],
    lien: "/parametres/mcp",
    corps: t("Microsoft 365 se branche dans Réglages, Connecteurs : les six lignes Outlook, OneDrive, SharePoint, Excel, Word et Teams ouvrent la même connexion. Seul l'administrateur de l'instance la branche.\n\nIl faut d'abord une application dans le portail Microsoft Entra de votre organisation, créée une fois : l'écran dit comment, en quelques étapes, et liste exactement les permissions à déclarer selon les services cochés. SharePoint et Teams demandent en plus le consentement d'un administrateur de l'annuaire.\n\n- Lecture, sans cocher l'écriture : mails et agenda, fichiers du OneDrive et des sites SharePoint, classeurs Excel, documents Word, canaux Teams.\n- Écriture, si la case est cochée : préparer un brouillon, envoyer un mail (avec des pièces jointes du dossier de travail), créer un événement, écrire des valeurs dans un classeur (jamais de formule), poster dans un canal. Chaque écriture vous est montrée en entier et n'a lieu qu'après votre accord, à chaque fois, quel que soit le niveau d'approbation ; seul l'administrateur peut écrire.\n\nLe compte branché vaut pour toute l'instance : branchez un compte dédié à l'organisation plutôt qu'un compte personnel. Par prudence, dix écritures par heure au plus pour Microsoft 365, et la même écriture n'est pas refaite deux fois de suite.\n\nDébrancher efface l'accès de l'instance. Microsoft ne laisse pas une application révoquer elle-même son accès : pour le couper aussi chez Microsoft, un administrateur le retire dans le portail Entra (« Applications d'entreprise », l'application, « Autorisations »)."),
  },
  {
    id: "reunions",
    titre: t("Réunions et transcription"),
    resume: t("Enregistrer, transcrire, résumer une réunion."),
    motsCles: ["reunion", "meet", "transcription", "audio", "compte rendu", "bot", "rendez-vous", "consultation", "medecin", "avocat", "comptable", "dictaphone"],
    lien: "/reunions",
    module: "reunions",
    corps: t("Trois façons d'obtenir une transcription :\n\n- enregistrer au micro de votre poste : le son part par morceaux de dix secondes, chiffrés sur l'instance. Pause et reprise à tout moment ; un point rouge dans la barre latérale rappelle que l'enregistrement tourne. Si l'application se ferme, le son déjà envoyé est gardé : à la réouverture, « Continuer l'enregistrement » ou « Terminer et transcrire » ;\n- importer un fichier audio ou vidéo, ou le déposer sur la page ;\n- envoyer un bot dans une réunion Google Meet : il rejoint, écoute et renvoie le son. Il faut l'autoriser à entrer dans la réunion comme n'importe quel participant.\n\nAvant de commencer, choisissez le compte rendu voulu : réunion (décisions, actions, responsables), consultation médicale (motif, examen, conduite à tenir) ou rendez-vous client d'avocat ou de comptable (faits, pièces demandées, suites), et la langue parlée, ou la détection automatique. Informez les personnes présentes que la conversation est enregistrée.\n\nLa transcription tourne sur l'instance, avec Whisper : le son n'est jamais envoyé à un service extérieur. Le compte rendu est rédigé par le modèle de la machine ; « Rédiger à nouveau » permet de changer de gabarit ou de modèle, et prévient si le modèle choisi est distant, car la transcription lui serait envoyée. Les comptes rendus de consultation et de rendez-vous client sont des brouillons à relire par le professionnel.\n\nL'audio est effacé dès la transcription faite (son contenu est recouvert avant d'être retiré du disque) et l'écran dit quand. Dans Réglages, Bot Recorder, vous pouvez le garder chiffré quelques jours, ou jusqu'à la suppression de la réunion, et l'effacer plus tôt depuis la réunion. Une réunion n'est visible que par vous tant que vous ne la partagez pas. Un enregistrement peut aller jusqu'à 2 Go, soit plusieurs heures."),
  },
  {
    // 28/12/2026 : gateway/src/voix.ts, electron/sonOrdinateur.cjs.
    id: "qui-parle",
    titre: t("Savoir qui parle, et entendre une réunion au casque"),
    resume: t("Distinguer les personnes dans la transcription, et capter le son de l'ordinateur."),
    motsCles: ["qui parle", "voix", "personne", "locuteur", "intervenant", "diarisation", "nom", "casque", "son", "ordinateur", "systeme", "zoom", "teams", "reunion"],
    lien: "/reunions",
    module: "reunions",
    corps: t("Savoir qui parle\n\nDans Réunions, cliquez une fois sur « Installer » à côté de « Savoir qui parle ». Les réunions suivantes montrent « Personne 1 », « Personne 2 »… dans la transcription. Au début de l'enregistrement, donnez le nombre de personnes si vous le connaissez : le résultat est meilleur. Ensuite, cliquez sur « Personne 1 » pour écrire son nom, puis rédigez à nouveau le compte rendu pour qu'il le reprenne.\n\nTout se fait sur la machine de l'instance. Aucune empreinte de voix n'est gardée : une personne n'est pas reconnue d'une réunion à l'autre. Deux voix proches, ou deux personnes qui parlent en même temps, peuvent être confondues : relisez avant de citer quelqu'un. Au-delà de trois heures, les personnes ne sont pas distinguées.\n\nLe son de l'ordinateur\n\nDans l'application de bureau, sous Windows et sous macOS 14.2 ou plus récent, cochez « Aussi le son de l'ordinateur » avant d'enregistrer ou de lancer les sous-titres. Les voix de la réunion en ligne sont alors entendues même avec un casque, sans bot. Tout ce que joue l'ordinateur est capté : coupez la musique et les notifications. L'écran n'est jamais enregistré. Prévenez les participants.\n\nSur Mac, le système demande une autorisation la première fois. Si rien n'est entendu, vérifiez Réglages Système, Confidentialité et sécurité, Enregistrement de l'écran et de l'audio système."),
  },
  {
    // Rendez-vous métier (15/12/2026) : src/components/reunions/RendezVousVue.tsx, gateway/src/rendezVous.ts.
    id: "rendez-vous-metier",
    titre: t("Préparer et suivre un rendez-vous"),
    resume: t("Une fiche de préparation avant, un compte rendu, des tâches et un courriel de suite après."),
    motsCles: ["rendez-vous", "rdv", "client", "preparation", "fiche", "dossier", "agenda", "suivi", "courriel", "avocat", "comptable", "consultation"],
    lien: "/reunions",
    module: "reunions",
    corps: t("Dans Réunions, l'onglet « Rendez-vous » suit un rendez-vous en trois temps.\n\n- Avant : créez le rendez-vous, ou partez d'un rendez-vous de l'agenda branché. Reliez-y ce qui le concerne : documents de la Bibliothèque, Chats, réunions enregistrées, un projet, vos rendez-vous précédents avec ce client, et vos notes. « Préparer la fiche » en tire l'historique résumé, les points à aborder, les pièces manquantes ou à demander et les questions ouvertes. La fiche ne lit que ce que vous avez relié : rien n'est cherché ailleurs. Seuls les éléments que vous voyez peuvent être reliés, et un élément qu'on ne vous montre plus n'est plus lu.\n- Pendant : les points à aborder restent sous les yeux ; enregistrez le rendez-vous dans l'onglet « Enregistrements », ou tapez vos notes.\n- Après : reliez l'enregistrement, ou gardez vos notes, puis « Rédiger le compte rendu et le suivi ». Le compte rendu suit le gabarit choisi (réunion, consultation médicale, rendez-vous client). Des tâches de suivi sont proposées : seules celles que vous cochez sont créées dans Tâches. Un brouillon de courriel de suite est proposé : copiez-le dans votre messagerie, ou, si la boîte de l'instance peut envoyer, envoyez-le après avoir relu ce qui partira. Rien n'est envoyé seul.\n\nTout ce que le modèle rédige porte « à relire ». La préparation de la veille, désactivée par défaut, prépare seule les rendez-vous du lendemain auxquels vous avez relié des éléments, à partir de 18 h, avec le modèle de la machine et lui seul. Un rendez-vous n'est visible que par vous."),
  },
  {
    // Réglages, Bot Recorder (29/09/2026) : src/pages/ParametresPages.tsx, BotRecorderSettings.
    id: "bot-reunion",
    titre: t("Régler le bot de réunion"),
    resume: t("Son nom, son compte Google, l'agenda, la langue et le compte rendu."),
    motsCles: ["bot", "bot recorder", "reunion", "meet", "google meet", "transcription", "audio", "compte rendu", "agenda"],
    lien: "/parametres/bot-recorder",
    module: "reunions",
    corps: tf("Réglages, Bot Recorder règle l'enregistrement et la transcription des réunions.\n\n- Le bot : son nom affiché dans la réunion (par défaut « Prise de notes {0} »). Dans l'application de bureau, un compte Google pour le bot, facultatif, pour les réunions qui refusent les invités sans compte : « Connecter un compte ». Le bot ne tourne que dans l'application de bureau.\n- Réunions de l'agenda : « Rejoindre automatiquement les réunions Google Meet ». Il faut l'agenda branché dans Connecteurs, et l'application de bureau ouverte.\n- Transcription, par Whisper, sur la machine de l'instance : la langue des réunions (français, anglais, ou détection automatique), le compte rendu automatique (résumé, décisions, tâches), et « Conserver l'enregistrement audio ». Coupé par défaut : l'audio est effacé après la transcription ; allumé, il est gardé chiffré.", branding.name),
  },
  {
    id: "confidentialite",
    titre: t("Où vont vos données"),
    resume: t("Ce qui reste chez vous, ce qui peut en sortir."),
    motsCles: ["donnees", "confidentialite", "rgpd", "vie privee", "export", "effacement", "audit"],
    lien: "/parametres/confidentialite",
    corps: t("Par défaut, rien ne sort de votre installation. Ce qui peut en sortir, et seulement si vous l'avez branché vous-même :\n\n- un modèle chez un fournisseur avec votre clé : la conversation part chez lui ;\n- un connecteur (boîte mail, stockage, messagerie) : il parle au service que vous avez désigné ;\n- la vérification de mise à jour, vers l'adresse inscrite dans le paquet par votre prestataire, ou vers l'instance de votre organisation. Une mise à jour ne s'installe que si elle porte la signature de l'éditeur de votre application, d'où qu'elle vienne.\n\nVous pouvez à tout moment exporter toutes vos données, ou demander leur effacement, depuis Réglages, Confidentialité. Le journal d'audit garde la trace de chaque action faite par un agent."),
  },
  {
    // Réglages, Profil (29/09/2026) : src/pages/ParametresPages.tsx, SupprimerCompte.tsx.
    id: "profil",
    titre: t("Votre profil et votre compte"),
    resume: t("Nom, adresse, photo, déconnexion, suppression du compte."),
    motsCles: ["profil", "compte", "nom", "adresse", "email", "photo", "avatar", "deconnexion", "supprimer mon compte"],
    lien: "/parametres/profil",
    corps: t("Réglages, Profil.\n\n- Nom et adresse : « Enregistrer » les garde sur l'instance. Changer d'adresse demande votre mot de passe actuel ; une adresse déjà utilisée est refusée, et une invitation envoyée à la nouvelle adresse n'est pas reprise.\n- « Photo de profil » : JPEG, PNG ou WebP, enregistrée sur l'instance dès que vous la choisissez. Sans photo, vos initiales.\n- Instance : l'adresse de l'instance à laquelle ce poste parle, ou « Poste autonome ». Une nouvelle adresse est essayée avant d'être retenue, puis l'application se recharge.\n- Collègues : ouvrir l'instance, inviter, créer un compte (voir « Travailler avec quelqu'un d'autre »).\n- « Se déconnecter » ferme votre séance ; rien n'est effacé.\n- « Supprimer mon compte » montre d'abord ce qui sera supprimé (conversations, tâches, agents, documents, réunions, projets dont vous êtes le seul membre) et les projets confiés à un collègue. Il faut votre mot de passe, votre code si la double authentification est active, et cocher la case de confirmation. La suppression est définitive ; le journal d'activité garde la trace des actions passées."),
  },
  {
    // Réglages, Sécurité (29/09/2026) : DeuxFacteurs.tsx, SeancesEtJournal.tsx, gateway/src/totp.ts, audit.ts.
    id: "securite",
    titre: t("Sécurité : double authentification, postes et journal"),
    resume: t("Protéger votre compte, voir les postes connectés et ce qui a été fait."),
    motsCles: ["securite", "double authentification", "2fa", "totp", "code", "secours", "seance", "poste", "journal", "audit"],
    lien: "/parametres/securite",
    corps: t("Réglages, Sécurité.\n\nLa double authentification demande, en plus du mot de passe, un code à six chiffres tiré d'une application d'authentification sur votre téléphone. Rien ne passe par un service extérieur.\n- « Activer » : votre mot de passe, puis le QR code à lire avec l'application (ou la clé à saisir à la main), puis un premier code.\n- Dix codes de secours s'affichent une seule fois : copiez-les et gardez-les à l'abri. Chacun sert une fois, à la place d'un code du téléphone. La page prévient quand il en reste trois ou moins ; « Nouveaux codes de secours » en refait une série.\n- Si votre instance l'impose, elle ne se désactive pas.\n- Téléphone et codes perdus : l'administrateur peut retirer le second facteur en réinitialisant votre mot de passe ; sur la machine qui héberge l'instance, l'écran de connexion le propose aussi (« Mot de passe oublié ? »).\n\nPostes connectés : chaque séance ouverte avec votre compte, ce poste compris. « Fermer » coupe tout de suite l'accès d'un autre poste.\n\nJournal d'activité : les dernières actions, dites en clair, et la vérification de la chaîne du journal (« Journal intact » ou « Journal altéré »). Vous y voyez vos actions et celles de l'instance ; l'administrateur voit celles de tout le monde."),
  },
  {
    // Compte de l'entreprise (24/12/2026) : ConnexionEntreprise.tsx, PorteEntreprise.tsx, gateway/src/connexionEntreprise.ts.
    id: "connexion-entreprise",
    titre: t("Se connecter avec le compte de l'entreprise"),
    resume: t("Microsoft, Google, Keycloak, Active Directory : un seul compte pour vos collègues."),
    motsCles: ["entreprise", "sso", "microsoft", "entra", "azure", "google", "workspace", "keycloak", "authentik", "openid", "oidc", "ldap", "active directory", "annuaire", "connexion"],
    lien: "/parametres/connexion-entreprise",
    corps: t("Pour l'administrateur : Réglages, Connexion d'entreprise.\n- Choisissez le service, suivez les étapes affichées et copiez l'adresse de retour chez lui.\n- Enregistrez, puis « Essayer » avec votre propre compte d'entreprise. « Ouvrir à tous » n'apparaît qu'après un essai réussi.\n- À la première connexion d'un collègue, vous acceptez sa demande, ou son compte s'ouvre tout seul. Il n'est jamais administrateur.\n- Votre compte garde son mot de passe : une panne du service ne vous enferme pas dehors.\n\nVous avez déjà un compte ici ? Connectez-vous avec son mot de passe, puis Réglages, Sécurité, « Relier mon compte d'entreprise ». Une adresse identique ne suffit pas : il faut prouver les deux.\n\nQuand un collègue part :\n- supprimé ou désactivé dans l'annuaire, il est déconnecté dans les minutes qui suivent ;\n- avec Microsoft, Google ou un autre service, il ne peut plus se reconnecter, et une fenêtre déjà ouverte se ferme au bout de la durée que vous avez choisie (12 heures par défaut). Pour couper tout de suite : Connexion d'entreprise, « Fermer l'accès ».\nSes données restent dans l'instance.\n\nLa double authentification, si elle est active sur le compte, reste demandée."),
  },
  {
    // Mot de passe oublié (23/10/2026) : LoginPage.tsx, ReinitialiserMotDePasse.tsx, CodesRecuperation.tsx, electron/motDePasseOublie.cjs.
    id: "mot-de-passe-oublie",
    titre: t("Mot de passe oublié"),
    resume: t("Trois façons d'en choisir un nouveau, selon votre cas."),
    motsCles: ["mot de passe", "oublie", "perdu", "reinitialiser", "recuperation", "code", "provisoire", "touch id", "connexion", "administrateur"],
    lien: "/parametres/securite",
    corps: t("Personne ne peut relire votre mot de passe, pas même l'instance : il se remplace. Sur l'écran de connexion, choisissez votre compte, puis « Mot de passe oublié ? ».\n\nVous êtes un collègue sur l'instance de l'entreprise :\n- demandez à un administrateur. Dans Réglages, Profil, Collègues, « Réinitialiser le mot de passe » lui remet un mot de passe provisoire, valable 72 heures, à vous transmettre ;\n- connectez-vous avec : vous choisissez aussitôt le vôtre, que l'administrateur ne connaîtra pas ;\n- votre double authentification reste active, sauf si vous avez aussi perdu votre téléphone et lui demandez de la retirer.\n\nVous êtes devant l'ordinateur qui fait tourner l'instance (l'administrateur, ou une personne seule sur son poste) :\n- « Me faire reconnaître par cet ordinateur ». Sur Mac, Touch ID ou le mot de passe de votre session vous est demandé. Sous Windows et Linux, l'application écrit un code dans un fichier de votre dossier personnel et l'ouvre : recopiez-le dans la fenêtre ;\n- choisissez ensuite votre nouveau mot de passe. Cette voie n'existe que dans l'application de cet ordinateur : pas dans un navigateur, pas sur un poste rattaché à l'instance d'une autre machine.\n\nVous avez gardé un code de récupération :\n- « J'ai un code de récupération », puis votre nouveau mot de passe. Chaque code sert une fois. Si la double authentification est active, le code du téléphone est demandé juste après.\n- Les codes se créent dans Réglages, Sécurité, « Codes de récupération » (et sont proposés à la création du premier compte). Imprimez-les ou rangez-les ailleurs que sur l'ordinateur.\n\nDans tous les cas, les postes connectés à votre compte sont déconnectés, vos clés d'API révoquées, et le changement est inscrit au journal. Un administrateur ne réinitialise ni son propre compte ni celui d'un autre administrateur : un administrateur qui a oublié le sien passe par l'ordinateur de l'instance ou par un code de récupération."),
  },
  {
    // Demandé par Medhi le 23/10/2026 : où sont les données, les retirer, repartir de zéro (electron/repartirDeZero.cjs).
    id: "donnees-ordinateur",
    titre: t("Vos données sur cet ordinateur : où elles sont, les retirer"),
    resume: t("Désinstaller ne les efface pas ; repartir de zéro les met de côté."),
    motsCles: ["donnees", "desinstaller", "supprimer", "effacer", "dossier", "repartir de zero", "reinitialiser", "helix-ancien", "reinstaller"],
    lien: "/parametres/securite",
    corps: t("Désinstaller l'application ne supprime pas vos données : en la réinstallant, vous retrouvez vos comptes et vos Chats. Elles sont dans deux dossiers de votre session :\n- le dossier .helix de votre dossier personnel (~/.helix sur Mac et Linux, C:\\Users\\<vous>\\.helix sous Windows) : comptes, Chats, réglages, journal, outils installés par l'application ;\n- le dossier du profil de l'application, qui porte son nom : dans ~/Library/Application Support sur Mac, dans %APPDATA% sous Windows, dans ~/.config sous Linux.\n\nPour les retirer pour de bon : quittez l'application (y compris dans la barre des menus ou la zone de notification), puis mettez ces deux dossiers à la corbeille et videz-la. Sur Mac, le dossier .helix est caché : dans le Finder, menu Aller, « Aller au dossier », tapez ~/.helix. Sur Mac, la clé de chiffrement reste dans le trousseau de votre session ; sans les dossiers, elle ne donne accès à rien.\n\nRepartir de zéro sans rien perdre : sur l'écran de connexion, « Mot de passe oublié ? », puis « Je ne m'en sors pas : repartir de zéro sur cet ordinateur ». L'ordinateur vous reconnaît, vous tapez le mot demandé, et les deux dossiers sont renommés à côté d'eux (par exemple ~/.helix-ancien-2026-10-23-1430) avant que l'application redémarre comme au premier lancement. Rien n'est supprimé : l'écran donne leurs noms exacts. Pour revenir en arrière, quittez l'application, supprimez les nouveaux dossiers et rendez aux anciens leur nom.\n\nNi l'une ni l'autre ne touche à LM Studio, à ses modèles (~/.lmstudio), à OpenClaw ni à vos documents. LM Studio se désinstalle à part."),
  },
  {
    // Sauvegarde chaque nuit (24/12/2026, gateway/src/sauvegarde.ts).
    id: "sauvegardes",
    titre: t("Sauvegarder l'instance, et la retrouver"),
    resume: t("Une copie chiffrée chaque nuit sur un autre disque, à restaurer ici ou sur un ordinateur neuf."),
    motsCles: ["sauvegarde", "backup", "restaurer", "restauration", "disque", "panne", "vol", "phrase", "copie", "perdu", "nas"],
    lien: "/parametres/sauvegarde",
    corps: tf("Réglages, Sauvegardes, pour l'administrateur : choisissez un dossier sur un autre disque que celui de l'ordinateur, une heure, et une phrase de sauvegarde. Chaque nuit, l'instance y écrit une copie chiffrée, puis la relit en entier. Si l'ordinateur était éteint, elle se rattrape au réveil. Un échec est signalé dans la page.\n\nNotez la phrase ailleurs que sur cet ordinateur : sans elle, personne ne peut rouvrir une sauvegarde.\n\nS'y trouvent : comptes, Chats, documents, bases de connaissances, employés, réglages et journal d'audit. Les modèles et les moteurs n'y sont pas, ils se retéléchargent. Les dossiers de Code et de Cowork restent où vous les avez mis.\n\nPour restaurer, ici ou sur un ordinateur neuf où {0} vient d'être installé : « Restaurer », le dossier, la sauvegarde, la phrase. L'instance redémarre à l'état de la sauvegarde. Ce qui s'y trouvait est mis de côté, pas effacé.", branding.name),
  },
  {
    // Relier un téléphone (24/12/2026, gateway/src/telephones.ts).
    id: "telephone",
    module: "telephone",
    titre: t("Utiliser l'instance depuis son téléphone"),
    resume: t("Vos Chats, Code et vos approbations, sans passer par un service en ligne."),
    motsCles: ["telephone", "mobile", "android", "iphone", "qr", "relier", "jumeler", "tailscale", "wifi", "poche", "distance"],
    lien: "/parametres/profil",
    corps: tf("Réglages, Profil, « Relier un téléphone » : saisissez votre mot de passe, puis scannez le QR code depuis l'application {0} du téléphone, « Mon ordinateur ». Le code sert une seule fois, pendant dix minutes. Ne le montrez à personne.\n\nLe téléphone parle directement à cet ordinateur : celui-ci doit être allumé, et l'instance ouverte au réseau (« Ouvrir l'instance à mes collègues », dans la même page). Sur le même Wi-Fi, rien d'autre à faire. Pour vous en servir ailleurs, installez un réseau privé comme Tailscale ou WireGuard sur les deux appareils, puis reliez le téléphone de nouveau.\n\nTéléphone perdu ou changé ? « Retirer », dans la même page, le déconnecte aussitôt.", branding.name),
  },
  {
    // Barre latérale (23/12/2026) : Sidebar.tsx, src/lib/rechercheChats.ts.
    id: "retrouver-chat",
    titre: t("Retrouver un Chat : recherche et épingles"),
    resume: t("Chercher dans vos messages, garder un Chat en tête de liste."),
    motsCles: ["recherche", "chercher", "partout", "raccourci", "retrouver", "epingle", "epingler", "chat", "archive", "liste"],
    corps: t("Le champ de recherche de la barre latérale cherche dans les titres, puis dans les messages dès trois lettres. Les accents et les majuscules ne comptent pas. Quand vos mots sont dans un message, le passage s'affiche sous le titre ; un Chat archivé qui répond s'affiche aussi. La recherche se fait sur votre poste.\n\nPour chercher partout, tapez ⌘K sur Mac ou Ctrl+K ailleurs, ou cliquez sur la loupe à droite du champ : Chats, fichiers, réunions, projets, tâches, réglages et aide, dans une seule liste. Les flèches choisissent, Entrée ouvre. Vous n'y trouvez que ce que vous avez déjà le droit de voir.\n\nPour garder un Chat en tête de liste, survolez-le et cliquez sur l'épingle. L'épingle n'est que pour vous : un Chat partagé ne remonte pas chez les autres."),
  },
  {
    // Réglages, Journaux (23/12/2026) : JournauxReglages.tsx, gateway/src/journal.ts, donneesMoteurCode.ts.
    id: "journaux",
    titre: t("Journaux et réparation du moteur de Code"),
    resume: t("Comprendre une panne, remettre l'écran Code en marche."),
    motsCles: ["journaux", "journal", "log", "erreur", "panne", "moteur de code", "opencode", "reparer", "diagnostic"],
    lien: "/parametres/journaux",
    corps: t("Réglages, Journaux, pour l'administrateur de l'instance.\n\n- « Vérifier et réparer » démarre le moteur de l'écran Code. S'il s'arrête, il est réinstallé puis relancé. Un moteur qui travaille n'est pas interrompu.\n- Si les données d'OpenCode présentes sur la machine l'empêchent de démarrer, il passe à un dossier à part. Les anciennes données ne sont pas modifiées.\n- Le journal montre les dernières lignes écrites depuis le démarrage. Filtrez-les par niveau ou par mot, puis « Copier » pour les joindre à un signalement. Les clés, les jetons et les adresses mail y sont masqués ; relisez avant de publier."),
  },
  {
    // Réglages, Préférences : apparence et formats (29/09/2026) : Apparence.tsx, src/lib/formats.ts.
    id: "apparence",
    titre: t("Apparence, dates et heures"),
    resume: t("Clair, sombre, au coucher du soleil ; formats de date et d'heure."),
    motsCles: ["apparence", "theme", "sombre", "clair", "nuit", "soleil", "date", "heure", "format"],
    lien: "/parametres/preferences",
    corps: t("Réglages, Préférences.\n\n- Apparence : « Clair », « Sombre », « Réglage du système », ou « Au coucher du soleil », qui passe en sombre à la tombée du jour. Les heures du soleil sont calculées sur le poste, sans rien demander à Internet. Ce choix vaut pour ce poste.\n- Dates et heures : date au format européen, américain ou ISO, heure sur 24 ou 12 heures, avec un aperçu. Ce choix suit votre compte sur tous vos postes, et vaut partout où une date s'affiche.\n- Langue : voir « Changer la langue »."),
  },
  {
    // Mise à jour de l'application (29/09/2026) : MiseAJour.tsx, electron/miseAJour.cjs, sourceGithub.cjs.
    id: "mise-a-jour",
    titre: t("Mettre à jour l'application"),
    resume: t("D'où vient une nouvelle version, et comment elle s'installe."),
    motsCles: ["mise a jour", "version", "nouvelle version", "installer", "telecharger", "signature", "a propos"],
    lien: "/parametres/preferences",
    corps: t("Réglages, Préférences, carte « À propos » : la version installée et, dans l'application de bureau, la mise à jour. Dans un navigateur, l'interface suit la version de l'instance.\n\n- D'où vient la nouvelle version : du serveur de votre prestataire s'il est inscrit dans l'application ; sinon, pour un poste rattaché, de l'instance ; sinon, pour un poste seul, des versions publiées sur GitHub. L'application vérifie peu après son lancement, puis toutes les six heures ; « Vérifier maintenant » le fait tout de suite.\n- Une version ne s'installe que si son empreinte correspond et qu'elle porte la signature de l'éditeur de votre application, d'où qu'elle vienne.\n- Sur Mac et sous Windows : « Installer maintenant », en un clic. Quand l'application est signée par Apple, la version se télécharge seule, puis « Redémarrer pour installer », ou elle s'installe à la fermeture.\n- Sous Linux, ou quand l'installation en un clic n'est pas possible : « Télécharger », puis installez le paquet.\n\nSi aucune source n'est inscrite, rien n'est contacté : la page le dit, et « Voir les versions publiées » mène aux versions, à installer à la main."),
  },
  {
    // Nouveautés d'une version (23/10/2026) : NotesDeVersion.tsx, FenetreNouveautes.tsx, electron/notesVersion.cjs.
    id: "nouveautes",
    titre: t("Voir les nouveautés d'une version"),
    resume: t("Ce qu'apporte une nouvelle version, avant et après l'installation."),
    motsCles: ["nouveautes", "notes de version", "changelog", "quoi de neuf", "version", "mise a jour", "a propos"],
    lien: "/parametres/preferences",
    corps: t("Dans l'application de bureau qui cherche ses versions sur GitHub, les nouveautés viennent des notes des versions publiées.\n\n- Avant d'installer : la fenêtre qui propose une version montre ce qu'elle apporte, et ce qu'apportaient les versions que vous sautez, la plus récente d'abord.\n- Après une mise à jour : au premier lancement, une fenêtre « Nouveautés de la version » les montre, une fois. « Ne plus afficher après une mise à jour » la tait pour les suivantes.\n- Ensuite : Réglages, Préférences, carte « À propos », « Voir les nouveautés ».\n\nLes notes sont en anglais, sauf quand une traduction est publiée avec la version. Sans connexion, la fenêtre d'après la mise à jour attend le lancement suivant, et « Voir les nouveautés » propose un lien vers la page des versions publiées. Un poste rattaché à une instance suit les versions de son prestataire : il ne lit pas ces notes."),
  },
  {
    // Réglages, Personnalisation de l'IA (29/09/2026) : src/lib/store/profile.ts, buildSystemPrompt (Chat, Cowork, tâches ; pas Code).
    id: "personnalisation",
    titre: t("Personnaliser l'IA : instructions et mémoire"),
    resume: t("Ce que le modèle sait de vous, et comment il vous répond."),
    motsCles: ["personnalisation", "instructions", "memoire", "souvenir", "profil", "ton", "style", "preferences"],
    lien: "/parametres/personnalisation",
    corps: t("Réglages, Personnalisation de l'IA. Ces réglages sont à vous seul : ils ne sont jamais montrés aux autres, même quand vous partagez une conversation.\n\n- Instructions personnalisées : comment l'IA doit vous répondre (ton, longueur, langue, format).\n- Informations personnelles : ce qu'elle peut savoir de vous (métier, contexte, préférences).\n- Mémoire : des éléments que vous ajoutez un par un (« Ajouter un élément à mémoriser... »), et que la corbeille oublie. L'interrupteur « Mémoire IA » décide s'ils sont donnés au modèle. Ce sont les éléments que vous avez écrits : rien n'y entre sans vous.\n\nCe texte est ajouté aux consignes du modèle dans le Chat, dans Cowork et dans les tâches confiées à un agent, après le rôle de l'agent et les procédures de votre organisation ; pas dans l'écran Code. Il part avec chaque demande au modèle choisi : si c'est un modèle chez un fournisseur, il le reçoit aussi."),
  },
  {
    // Réglages, Entraîner un modèle (29/09/2026) : src/components/settings/EntrainerModele.tsx, gateway/src/entrainement.ts.
    id: "entrainement",
    titre: t("Entraîner un modèle sur les faits de votre organisation"),
    resume: t("Des exemples, un entraînement sur cette machine, une comparaison, puis l'installation."),
    motsCles: ["entrainer", "entrainement", "fine-tuning", "affiner", "exemples", "qwen", "mlx", "nvidia", "lm studio", "apprendre"],
    lien: "/parametres/entrainement",
    corps: t("Réglages, Entraîner un modèle. Vous donnez des exemples (une question, la bonne réponse), la machine entraîne un petit modèle ouvert (Qwen3, sous licence Apache 2.0), vous comparez, puis vous l'installez : il apparaît dans le sélecteur de modèles. L'entraînement se fait sur cette machine ; seuls le moteur et le modèle de départ se téléchargent.\n\nLes machines qui conviennent :\n- un Mac à puce Apple, avec macOS 14 ou plus récent ; le modèle de départ dépend de la mémoire (0.6B dès 8 Go, 1.7B dès 16 Go, 4B dès 32 Go) ;\n- un PC Windows ou Linux avec une carte NVIDIA d'au moins 6 Go (1.7B, ou 4B dès 12 Go).\nUn Mac Intel, ou un PC sans carte NVIDIA, ne convient pas : la page le dit.\n\nLes étapes :\n- « Installer le moteur d'entraînement », une fois : la page dit la taille à télécharger et la place prise sur le disque. « Retirer le moteur » la rend.\n- Créez un modèle, puis « 1. Exemples » : « Ajouter un exemple », « Importer un CSV ou un JSONL » (question, puis réponse), ou « Tirer des exemples d'un document » (PDF, Word, texte, PowerPoint, Excel) : un modèle de cette machine le lit et propose des exemples, que vous relisez avant de les garder. Il en faut 10 au moins ; la page en conseille une cinquantaine.\n- « 2. Entraîner » : la page estime la durée (par exemple, environ 2 minutes pour 30 exemples sur un Mac de 16 Go). À partir de 20 exemples, quelques-uns sont mis de côté pour vérifier. « Arrêter » ne garde rien.\n- « 3. Comparer » : vos questions, et les exemples mis de côté, posées au modèle avant et après l'entraînement, côte à côte.\n- « 4. Installer » : « Installer dans LM Studio » range le modèle avec les autres. Il est alors visible de toute l'équipe de l'instance. « Retirer de LM Studio » le retire.\n\nUn seul entraînement tourne à la fois sur la machine, et chacun ne voit que ses propres modèles en préparation."),
  },
  {
    // Réglages, Contrôle de l'écran (29/09/2026) : ActivationEcran.tsx, gateway/src/reglagesEcran.ts, machine.ts, machineMacos.ts, computer.ts.
    id: "ecran",
    titre: t("Contrôle de l'écran : laisser l'agent cliquer"),
    resume: t("Une machine à part où Cowork clique et tape, ou votre propre écran, sous votre accord."),
    motsCles: ["ecran", "controle", "souris", "clavier", "cliquer", "machine virtuelle", "docker", "linux", "mac virtuel", "capture", "accessibilite"],
    lien: "/parametres/ecran",
    corps: t("Réglages, Contrôle de l'écran permet à Cowork de voir un écran, de déplacer la souris et de taper au clavier. C'est désactivé par défaut : l'agent travaille alors sur vos fichiers, sans voir ni piloter aucun écran.\n\nDeux façons, au choix :\n- « Machine de l'agent (recommandé) » : un ordinateur à part, où une erreur reste enfermée. « Bureau Linux » : Firefox et LibreOffice, dans Docker ; environ 2 Go à télécharger la première fois ; il faut Docker, 12 Go de mémoire et 12 Go libres sur le disque. « Mac virtuel » : Safari et LibreOffice ; il faut un Mac à puce Apple avec 32 Go de mémoire, macOS 15.3 ou plus récent et 60 Go libres ; environ 23 Go à télécharger, souvent plus d'une heure. Cette machine n'est joignable que depuis ce poste, et n'a accès à aucun de vos fichiers, sauf le dossier d'échange où arrivent les documents qu'elle rend. Elle s'arrête quand vous désactivez ou fermez l'application ; « Effacer la machine » libère la place.\n- « Cet écran », sur Mac seulement : l'agent pilote votre propre souris et votre clavier. macOS demande deux autorisations, que la page nomme : Enregistrement de l'écran, puis Accessibilité (Réglages Système, Confidentialité et sécurité) ; relancez ensuite l'application.\n\nActiver demande votre mot de passe, et votre code si la double authentification est active ; seul l'administrateur de l'instance peut le faire, tout le monde peut désactiver. Sur une instance partagée ou ouverte au réseau, ce réglage se fait dans le profil de déploiement, et la page le dit.\n\nIl faut aussi un modèle qui sait lire une capture d'écran : la page propose de l'installer, avec sa taille. « Tester la capture » montre ce que l'agent voit ; « Dernières actions » liste ce qu'il a fait.\n\nVoir l'écran et déplacer la souris ne demandent rien ; tout autre geste demande votre accord : un par action sur votre propre écran, un pour toute la demande en cours sur la machine de l'agent. Au niveau « Demander pour tout », chaque action est redemandée, capture comprise. Ces agents se trompent souvent de cible : relisez ce qu'ils ont fait."),
  },
  {
    // Réglages, API développeur (29/09/2026) : src/components/settings/ClesApi.tsx, gateway/src/clesApi.ts (ADR-055).
    id: "api",
    titre: t("API développeur : des clés pour vos programmes"),
    resume: t("Brancher un script ou un logiciel sur les modèles de l'instance, en votre nom."),
    motsCles: ["api", "cle", "cle d'api", "developpeur", "openai", "script", "programme", "hlx", "curl", "python"],
    lien: "/parametres/api",
    corps: t("Réglages, API développeur. Une clé permet à un programme (un script, un tableur, un logiciel compatible avec l'API d'OpenAI) de parler aux modèles de l'instance, en votre nom, et rien de plus.\n\n- « Créer une clé » : un nom, une expiration (30 jours, 90 jours, 1 an ou sans expiration), votre mot de passe, et votre code si la double authentification est active.\n- La clé commence par hlx_ et ne s'affiche qu'une fois : copiez-la tout de suite. L'instance n'en garde qu'une empreinte.\n- La liste montre chaque clé par sa fin, avec sa date de création, sa dernière utilisation et son expiration. « Renommer », ou « Révoquer » : les programmes qui s'en servent sont refusés dès maintenant.\n- Chacun a ses propres clés, 20 au plus, et ne voit que les siennes.\n\nCe qu'une clé permet : lister les modèles (GET /v1/models) et leur écrire (POST /v1/chat/completions), avec vos bases de connaissances si vous les nommez dans le champ connaissances. La page donne l'adresse de base, des exemples en curl et en Python prêts à copier, et les identifiants de vos bases.\n\nCe qu'elle ne permet pas : lire vos Chats, fichiers, agents ou réglages, lancer Code, faire exécuter les outils ou les connecteurs de l'instance, créer une autre clé. Elle se passe dans l'en-tête Authorization, jamais dans l'adresse. 60 requêtes par minute et par clé ; chaque appel est inscrit au journal, sans son contenu."),
  },
  {
    // Bases de connaissances servies en MCP (24/12/2026, gateway/src/serveurConnaissances.ts).
    id: "mcp-connaissances",
    titre: t("Donner vos bases de connaissances à un autre assistant"),
    resume: t("Un logiciel compatible MCP cherche dans vos bases, en lecture seule et avec vos droits."),
    motsCles: ["mcp", "serveur", "connaissances", "base", "assistant", "claude", "cursor", "cle", "api", "externe"],
    lien: "/parametres/api",
    corps: t("Réglages, API développeur, « Créer une clé » : choisissez l'usage « Lire mes bases de connaissances (MCP) ». La page donne l'adresse et un exemple de réglage à copier dans l'autre logiciel.\n\nIl peut alors lister vos bases, y chercher un passage et relire un document. Rien d'autre : ni vos Chats, ni vos fichiers hors des bases, ni aucune modification. Vos droits sont relus à chaque demande, et révoquer la clé coupe l'accès aussitôt.\n\nSi l'autre logiciel utilise un modèle en ligne, les passages qu'il lit partent chez son fournisseur."),
  },
  {
    // Réglages, Installer les apps (29/09/2026) : TelechargerApps.tsx, gateway/src/telechargement.ts.
    id: "installer-apps",
    titre: t("Installer l'application sur un autre poste"),
    resume: t("L'application de bureau servie par votre instance, dans sa version exacte."),
    motsCles: ["installer", "application", "bureau", "desktop", "mac", "windows", "linux", "telecharger", "poste", "collegue", "mobile"],
    lien: "/parametres/apps",
    corps: t("Réglages, Installer les apps, onglet Desktop : l'instance sert l'application de bureau qu'elle fait tourner, dans sa version exacte. Un collègue installe ainsi la même que la vôtre, sans passer par Internet.\n\n- Seule l'application Mac est servie, et seulement par une instance qui tourne elle-même dans l'application installée sur un Mac. Pour Windows et Linux, installez le paquet fourni par votre prestataire : l'écran le dit.\n- « Télécharger » : le fichier arrive dans Téléchargements, par votre navigateur.\n- Au premier lancement : ouvrez le .zip, glissez l'application dans le dossier Applications, puis faites un clic droit sur l'application, « Ouvrir », et confirmez. Ce geste n'est demandé qu'une fois, tant que l'application n'est pas signée par Apple.\n\nUne fois l'application installée, rattachez le poste à l'instance (voir « Travailler avec quelqu'un d'autre »). L'onglet CLI met en place la ligne de commande (voir « La ligne de commande »). Il n'y a pas d'application mobile. L'extension VS Code s'installe à part (voir « L'extension VS Code »)."),
  },
  {
    // Réglages, Abonnement (29/09/2026) : src/components/settings/Abonnement.tsx, src/config/offre.ts. Sans prix : ils vivent dans offre.ts et changent.
    id: "abonnement",
    titre: t("Abonnement : les modèles hébergés en Europe"),
    resume: t("Ce que la page présente, et ce qu'elle ne fait pas : rien ne s'y paie."),
    motsCles: ["abonnement", "formule", "prix", "offre", "heberge", "europe", "credit", "jetons", "devis", "entreprise"],
    lien: "/parametres/abonnement",
    module: "abonnement",
    corps: tf("Réglages, Abonnement présente l'offre d'hébergement de modèles de {0}. Le logiciel est gratuit : ce qui se paierait, c'est le calcul des modèles hébergés.\n\nLa page montre :\n- des modèles à poids ouverts, hébergés en Europe : polyvalent et rapide. Chaque formule donne un crédit de calcul par mois, que chaque modèle consomme à son tarif, sur ce qu'il lit et sur ce qu'il écrit ;\n- les formules, en mensuel ou en annuel : pour les particuliers (Découverte, Plus, Pro, Max) et pour les entreprises (Équipe et Équipe Premium, par poste ; Entreprise, sur devis) ;\n- pour chacune, les jetons par modèle et leur équivalent approximatif en échanges de Chat par jour ou en tâches par mois, et, en mensuel, le prix de lancement des premiers mois ;\n- ce que comprend chaque formule : la plateforme entière, modèles de la machine compris.\n\nCe que la page ne fait pas : ces formules ne sont pas ouvertes. Aucun paiement n'est possible depuis cet écran, et les prix sont une proposition, qui peut changer. « Écrire pour être prévenu » et « Demander un devis » ouvrent un mail dans votre messagerie, adressé au support : rien ne part sans vous.\n\nSans abonnement, rien ne change : les modèles de votre machine, et ceux que vous branchez avec votre propre clé, restent à votre disposition.", branding.name),
  },
  {
    id: "importer",
    titre: t("Reprendre ses Chats d'une autre IA"),
    resume: t("ChatGPT, Claude, Gemini, et les logiciels d'IA de ce poste."),
    motsCles: ["importer", "import", "chatgpt", "claude", "gemini", "google", "takeout", "export", "historique", "reprendre", "codex", "cursor"],
    lien: "/parametres/importer",
    corps: tf(`Réglages, « Importer depuis d'autres IA ». L'export est lu sur ce poste : rien ne part ailleurs que dans votre instance. Vous choisissez ensuite les Chats à garder ; un Chat déjà importé n'est pas importé une seconde fois.

- ChatGPT : Paramètres, Contrôle des données, Exporter les données. Choisissez l'archive ZIP reçue par mail.
- Claude : Paramètres, Confidentialité, Exporter les données. Les projets reviennent avec leurs documents et leurs instructions.
- Gemini : sur Google Takeout, cochez seulement « Mes activités », puis, dans « Toutes les données d'activité sont incluses », seulement « Applications Gemini ». Le format JSON (bouton « Plusieurs formats ») est conseillé, le HTML se lit aussi. Choisissez l'archive ZIP telle quelle, ou le fichier MyActivity.json qu'elle contient.

Ce qu'il faut savoir sur Gemini : Google n'exporte pas des conversations, mais un journal de vos questions, avec la réponse et la date. {0} regroupe les questions d'une même conversation d'après le lien que Google range avec chacune, ou, sans lien, les questions posées à moins de 30 minutes d'écart, et l'écran le dit. L'export n'a pas de titres : chaque Chat prend sa première question. Les images, les fichiers joints et les Gems ne sont pas repris.

Sur l'application de bureau, Claude Code, Codex et Cursor installés sur ce poste se reprennent sans export, depuis la même page.`, branding.name),
  },
  {
    id: "langue",
    titre: t("Changer la langue"),
    resume: t("Français, anglais, chinois, japonais, espagnol, allemand, arabe, russe, hindi."),
    motsCles: ["langue", "anglais", "chinois", "japonais", "espagnol", "allemand", "arabe", "english", "japanese", "spanish", "german", "arabic", "russe", "russian", "hindi", "traduction", "language", "中文", "日本語", "español", "deutsch", "العربية", "русский", "हिन्दी", "droite à gauche"],
    lien: "/parametres/preferences",
    corps: t(`L'interface se lit en français, en anglais, en chinois, en japonais, en espagnol, en allemand, en arabe, en russe ou en hindi. Le choix se fait dans Réglages, Préférences, rubrique Langue.

- Le choix vaut pour ce poste, pas pour toute l'instance : chacun peut lire dans sa langue, sur la même instance.
- La page se recharge aussitôt, pour que tout l'écran change d'un coup plutôt qu'à moitié.
- Sans choix de votre part, la langue de votre système est suivie, si elle est servie.
- En arabe, l'écran se lit de droite à gauche : la barre latérale passe à droite, et le code, les adresses et les chemins restent de gauche à droite.

Ce qui n'est jamais traduit : ce que vous écrivez. Vos chats, vos documents, vos procédures et les réponses des modèles restent tels quels. Certains messages venus de l'instance peuvent aussi rester en français.`),
  },
  {
    id: "competences",
    titre: t("Créer vos compétences"),
    resume: t("Écrire une manière de faire une fois, l'importer ou la partager, pour ne plus la répéter."),
    motsCles: [
      "competence",
      "competences",
      "skill",
      "skills",
      "skill.md",
      "procedure",
      "methode",
      "modele de document",
      "instruction",
      "apprendre",
      "habitude",
      "importer",
      "exporter",
      "partager",
      "cowork",
    ],
    lien: "/parametres/competences",
    corps: tf("Une compétence est une manière de faire que {0} applique quand une demande s'y prête. Par exemple : comment rédiger un compte rendu chez vous, quelles mentions porte un devis, comment relancer un client.\n\nElles se gèrent dans Réglages, IA et modèles, Compétences (et, en plus court, dans le panneau de droite de Cowork). Une compétence tient en quelques champs :\n\n- le nom, pour la retrouver ;\n- quand s'en servir : une phrase qui décrit la situation, pas la méthode. C'est elle qui sert à reconnaître une demande ;\n- la manière de faire : les étapes dans l'ordre, et ce qu'il ne faut surtout pas faire. Écrivez-la comme à un nouveau collègue ;\n- des fichiers joints, si vous voulez : un modèle de document, un exemple réussi. Du texte seulement, cinq au plus ;\n- qui s'en sert : vous seul, ou toute l'organisation.\n\nOù elles servent : dans le Chat, Cowork, Code et les tâches des agents. Les employés toujours actifs ne reçoivent que celles partagées à l'organisation : ils parlent à plusieurs personnes.\n\nComment l'assistant les reçoit : quand elles tiennent dans la place du modèle, toutes en entier. Sinon, le nom et la phrase « quand s'en servir » de chacune, et le texte complet des trois au plus qui correspondent le mieux à votre demande. Sous la réponse, une ligne discrète nomme la compétence donnée en entier.\n\nPartager en fichier : « Exporter » donne une archive ZIP au format SKILL.md (un dossier, un fichier SKILL.md avec son nom et sa description, puis les instructions, et les fichiers joints à côté). « Importer » accepte cette archive, un fichier .md seul, ou un SKILL.md choisi avec ses fichiers voisins. Tout le contenu s'affiche avant d'être ajouté. Rien de ce qu'une compétence contient n'est jamais exécuté : un script joint n'est que du texte que l'assistant lit.\n\nCe qu'il faut savoir :\n\n- une compétence ne donne aucun pouvoir nouveau : elle dit comment se servir de ceux qui existent déjà. Pour brancher un service, ce sont les Connecteurs ;\n- l'interrupteur la met de côté sans l'effacer. Celle d'un collègue s'éteint pour vous seul ;\n- une compétence partagée se lit par vos collègues, qui ne peuvent pas la modifier ;\n- trois exemples sont proposés à l'ajout : compte rendu de réunion, relecture d'un texte, mail de relance poli. Ils arrivent éteints, pour que vous les relisiez d'abord ;\n- vos compétences personnelles sont dans l'export de vos données, et effacées avec votre compte.", branding.name),
  },
  {
    id: "catalogue-competences",
    titre: t("Le catalogue de compétences de la communauté"),
    resume: t("Installer une compétence écrite par d'autres, après l'avoir lue, ou proposer la vôtre."),
    motsCles: ["catalogue", "communaute", "competence", "skill", "skills", "partager", "installer", "github", "pull request", "contribuer"],
    lien: "/parametres/competences",
    corps: tf("Dans Réglages, IA et modèles, Compétences, la partie « Catalogue de la communauté » propose des compétences écrites par d'autres personnes et relues avant d'entrer dans le dépôt public du projet.\n\nComment ça se passe :\n\n- rien n'est demandé à Internet tant que vous ne cliquez pas sur « Parcourir le catalogue ». Aucune statistique n'est envoyée ;\n- le catalogue lu est celui de votre version de {0}, tel qu'il était à sa publication. Une compétence ajoutée depuis apparaîtra avec la version suivante ;\n- chaque fichier est comparé à son empreinte avant d'être montré : un fichier modifié, trop grand ou qui n'est pas du texte fait refuser la compétence entière ;\n- « Lire » montre l'auteur, la licence (MIT ou Apache-2.0), la version, la description et le texte complet, dans chaque langue proposée. Vous choisissez la langue, puis « Installer pour moi ».\n\nCe qu'est une compétence installée : une compétence personnelle comme celles que vous écrivez, que vous pouvez modifier, éteindre, partager à l'organisation ou supprimer. Elle ne donne aucun droit et aucun outil, et ne contient ni script ni programme : le catalogue n'accepte que du texte.\n\nSans connexion, ou si le catalogue est illisible, un message le dit et rien ne change : vos compétences installées restent telles quelles.\n\nProposer la vôtre : le fichier catalogue/CONTRIBUTING.md du dépôt explique le format (un dossier avec meta.json et SKILL.md, une ou plusieurs langues) et la vérification faite à chaque pull request.", branding.name),
  },
  {
    id: "travailler-ensemble",
    titre: t("Travailler avec quelqu'un d'autre"),
    resume: t("Inviter un collègue, et par quel chemin il vous rejoint."),
    motsCles: [
      "inviter",
      "collegue",
      "partager",
      "equipe",
      "reseau",
      "wifi",
      "vpn",
      "instance",
      "rejoindre",
      "code",
      "lien",
    ],
    lien: "/parametres/profil",
    corps: tf("Une instance {0}, c'est une machine qui répond. Inviter quelqu'un, c'est lui donner le moyen de lui parler.\n\nDeux gestes, dans cet ordre :\n\n- Ouvrez votre instance. Réglages, Profil, « Ouvrir l'instance à mes collègues ». Tant qu'elle est fermée, elle ne répond qu'à votre machine. En l'ouvrant, elle se met à chiffrer ses échanges et affiche les adresses par lesquelles on peut la joindre.\n- Invitez la personne par son adresse email. Elle reçoit un lien : un clic, et son poste se rattache. Sans lien cliquable, l'adresse et le code du mail se saisissent à la main, ou se collent ensemble dans le premier champ.\n\nPar où elle vous rejoint dépend d'où elle se trouve :\n\n- Même réseau. Même Wi-Fi, même bureau, même câble : rien à régler, l'adresse suffit. C'est le cas courant.\n- Ailleurs. Il faut alors un lien privé entre vos deux réseaux : le VPN de votre entreprise, ou un réseau privé monté entre vos machines. {1} le détecte tout seul et affiche l'adresse correspondante. N'ouvrez pas de port sur votre box pour aller plus vite : vous exposeriez votre poste à tout Internet, sans rien y gagner.\n- À toute heure. Votre poste éteint, votre instance ne répond plus : c'est elle qui fait tourner les modèles. Pour une équipe qui travaille en continu, installez l'instance sur une machine qui ne s'éteint pas.\n\nCe que le code d'invitation vaut : sept jours, un seul usage, une seule adresse email. La personne choisit son propre mot de passe, que vous ne connaîtrez jamais. Vous pouvez annuler une invitation tant qu'elle n'a pas servi. Quand le mail part, le code n'est affiché qu'à la personne invitée, dans sa boîte : c'est ce qui prouve qu'elle lit bien cette adresse.\n\nL'administrateur peut aussi créer un compte directement. Le mot de passe qu'il choisit est provisoire : à sa première connexion, la personne en choisit un à elle, et l'ancien ne sert plus.\n\nLe premier rattachement affichera un avertissement sur le certificat : votre instance signe le sien elle-même, aucune autorité extérieure ne le connaît. On accepte une fois, et l'application refusera ensuite tout certificat différent.", branding.name, branding.name),
  },
  {
    id: "probleme",
    titre: t("Quelque chose ne marche pas"),
    resume: t("Les vérifications à faire avant de demander de l'aide."),
    motsCles: ["probleme", "bug", "erreur", "panne", "support", "aide", "lent", "bloque"],
    corps: t("Dans l'ordre :\n\n- Vérifiez l'état de l'instance : Réglages, puis le bandeau en haut de l'écran. Hors ligne, les chats restent lisibles mais aucune réponse ne peut être générée.\n- Un modèle local très lent est normal sur une longue demande : le plan affiché avance étape par étape, même si aucun texte n'apparaît.\n- Une action « en attente » vient presque toujours d'une carte d'accord non répondue : regardez la cloche de notifications.\n- Après une mise à jour, redémarrez l'application une fois.\n\nSi le problème persiste, le bouton « Copier les informations techniques » de cette fenêtre rassemble la version, l'adresse de l'instance et votre système. Joignez-le à votre message : c'est ce qu'on vous demandera.\n\nPour le signaler, « Signaler un problème », plus bas dans cette fenêtre ou en dernier dans les Réglages, prépare le message pour vous. Décrivez ce qui ne va pas (le seul champ obligatoire), ce que vous faisiez et ce que vous attendiez. La case « Joindre les informations techniques » ajoute la version, le système et le modèle choisi ; ni vos messages, ni vos documents, ni aucune clé, ni l'adresse d'une instance d'entreprise. L'écran montre le texte exact avant l'envoi. Puis, au choix :\n- « Ouvrir sur GitHub », quand l'écran le propose, ouvre un ticket prérempli dans votre navigateur. Il faut un compte GitHub, et le ticket est public : n'y mettez rien de privé.\n- « Envoyer par mail » ouvre un mail prérempli dans votre messagerie, adressé au support, qui part de votre adresse.\n\nRien ne part en arrière-plan : c'est vous qui relisez et envoyez."),
  },
];

/** Articles de l'édition livrée : un module absent n'a pas d'article. */
export const articles = (): Article[] =>
  ARTICLES.filter((a) => !a.module || features[a.module]);

/** Recherche simple, insensible aux accents et à la casse. */
export function chercherArticles(terme: string): Article[] {
  const t = plier(terme.trim());
  if (!t) return articles();
  return articles().filter((a) =>
    [a.titre, a.resume, a.corps, ...a.motsCles].some((champ) => plier(champ).includes(t)),
  );
}

/** « Réunion » et « reunion » doivent se trouver l'un l'autre. */
const plier = (s: string): string =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
