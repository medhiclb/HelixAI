# CRM de l’agence Helix

Application web privée issue du CRM Actelyo. Entreprises, contacts, pipeline entrant et sortant, rendez-vous, relances, messagerie commune filtrée sur les contacts CRM, calendriers, débriefs, propositions exportables, documents d’équipe et historique. Les données de démarrage sont vides. Le domaine cible est `crm.helix-agence.fr`.

## Développement

Node 24. Installer avec `npm ci`, puis `npm run dev`. En développement, sans projet Supabase, le mode local garde les fiches sur l’appareil. En production, l’application attend la configuration de la base. Vérifier avec `npm test` et `npm run build`.

## Déploiement privé

1. Créer un projet Supabase européen dédié au CRM Helix. Appliquer `supabase/schema.sql`, puis les fichiers de `supabase/migrations/` dans l’ordre de leur nom. L’agence a son propre identifiant d’espace et sa propre base.
2. L’adresse initiale autorisée est `medhi.clabaut@gmail.com`. Autoriser explicitement une autre adresse vérifiée via `insert into public.crm_allowed_emails (email) values ('adresse@exemple.fr');` depuis l’administration SQL. Pour une révocation, retirer l’adresse et révoquer les sessions de ce compte dans Supabase Auth.
3. Configurer le Site URL et la redirection d’authentification sur `https://crm.helix-agence.fr`, le lien de connexion Supabase et le SMTP de l’agence.
4. Créer un projet de déploiement dédié, à partir de `agence/crm`. Renseigner les variables de `.env.example`, associer le sous-domaine et appliquer les enregistrements indiqués par l’hébergeur. Pour les API et les données CRM, choisir une région européenne. L’option Vercel dans `vercel.json` cible Paris. Générer une clé de chiffrement unique avec `openssl rand -hex 32`.
5. Pour Gmail ou Microsoft, configurer les applications OAuth de l’agence avec le callback `https://crm.helix-agence.fr/api/callback`. Les comptes IMAP et calendriers externes se connectent dans le CRM. Le coffre de documents supporte les fichiers déposés dans le CRM.

Un mail mis à la corbeille ou effacé dans Gmail disparaît de la boîte commune au passage suivant : la synchronisation lit l’historique de Gmail depuis le dernier point connu, gardé dans la colonne existante `sync_state` de `crm_connections`. Aucune migration n’est à appliquer pour cela, et la permission `gmail.readonly` déjà demandée suffit. Le message reste en base, marqué supprimé, avec son entreprise et son suivi. Au premier passage après la mise à jour, ou après plus d’une semaine sans synchronisation, l’état de chaque mail Gmail déjà relevé est relu par tranches de 50 avant de reprendre l’historique.

## Tâche quotidienne

`vercel.json` appelle `/api/cron` une fois par jour à 5 h UTC, la fréquence permise par le plan Vercel Hobby. La synchronisation courante se fait depuis les onglets ouverts ; la tâche rattrape les comptes en retard (pages enchaînées dans la limite de 60 s), les agendas externes, la purge des documents supprimés et la rétention : historique des actions conservé 180 jours, opérations d’envoi 30 jours (90 si leur issue est incertaine), créneaux d’agenda passés de plus de 30 jours.

La sauvegarde métier est écrite dans le stockage privé `crm-backups`, sous `daily/AAAA-MM-JJ/` : un fichier compressé par table et par tranche, et un `manifest.json.gz` avec l’empreinte de chaque fichier. Les sept derniers jours sont conservés. Pour vérifier une restauration, télécharger un dossier du jour, y ajouter `schema.sql` et le dossier `migrations`, puis lancer `node scripts/test-crm-restore.mjs <dossier>` : la restauration se fait dans une base PGlite isolée.

## Accès depuis le site et formulaire

Ajouter un lien « Espace CRM » vers `https://crm.helix-agence.fr` au site de l’agence après vérification de la connexion. Une règle de redirection à intégrer à la configuration Vercel du site est fournie sous `site/redirect.json`.

Le formulaire existant utilise Web3Forms. S’il dispose de la fonctionnalité Webhooks, ajouter une destination POST `https://crm.helix-agence.fr/api/site-contact` et l’en-tête `Authorization: Bearer <SITE_CONTACT_SECRET>`. La clé est propre au CRM et comporte au moins 32 caractères. Le formulaire peut continuer à envoyer ses emails via Web3Forms.

L’API accepte les champs actuels `nom`, `entreprise`, `email`, `message`, avec `telephone`, `objet` et `objet_label` facultatifs. Une demande sans thème explicite devient « Demande de projet ». Elle crée ou retrouve le contact et son entreprise, ajoute un débrief et une relance et ouvre une opportunité entrante quand le thème est commercial et qu’aucune opportunité active correspondante n’existe. Pour un autre serveur de formulaire, envoyer `{ delivery_id, contact }` avec un identifiant stable de 64 caractères hexadécimaux par soumission.

## HelixAI

Renseigner `HELIX_AI_URL` avec l’URL de base de la passerelle de l’agence, `HELIX_AI_KEY` avec une clé d’instance dédiée et `HELIX_AI_MODEL` avec l’identifiant d’un modèle local ou européen sélectionné dans cette instance. Le serveur CRM doit pouvoir atteindre cette passerelle en HTTPS. Une instance qui écoute seulement sur le Mac ne sera pas joignable depuis Vercel. Sur un déploiement CRM sur le même hôte, une adresse loopback HTTP est acceptée.

L’onglet HelixAI génère des brouillons de relance, de synthèse de compte ou de proposition. La demande peut inclure les derniers débriefs et opportunités d’une entreprise choisie, dans la limite de six fiches. Les réponses sont des brouillons à relire et aucun email n’est envoyé automatiquement.

## PostgreSQL dédié pour la réception du site

Sur une instance PostgreSQL vierge dédiée à Helix, `node scripts/postgres-bootstrap.mjs` produit le SQL transactionnel du schéma. Créer un compte de connexion dédié, membre uniquement du rôle `crm_intake`, puis configurer sa chaîne Neon dans `CRM_INTAKE_DATABASE_URL` et renseigner `SITE_CONTACT_SECRET`. Le compte de réception peut uniquement appeler la fonction de collecte et ne dispose pas d’accès direct aux fiches. La collecte requiert un administrateur dans l’espace CRM pour attribuer les demandes.

Ce chemin couvre la réception HTTP. La connexion des utilisateurs et le tableau de bord continuent de dépendre de Supabase. N’activez pas la réception PostgreSQL en production tant que cet espace ne peut pas traiter les demandes collectées.

### Mode PostgreSQL du tableau de bord

Pour un environnement de validation Neon, le même script de bootstrap crée les fonctions de connexion, les sessions privées et le rôle `crm_app`. Configurer un utilisateur de connexion dédié au CRM, membre de `crm_app`, puis renseigner son URL avec `CRM_APP_DATABASE_URL`. Les variables `CRM_SMTP_URL` et `CRM_MAIL_FROM` servent à envoyer le lien de connexion et `APP_URL` en fixe l’origine. Compiler avec `VITE_CRM_BACKEND=postgres`.

Ce mode couvre l’authentification par lien e-mail et les fiches du tableau de bord. Les documents, la synchronisation de messagerie et d’agenda, ainsi que les actions HelixAI dépendent encore du mode Supabase. Les formulaires utilisent le rôle séparé `crm_intake`. La première connexion d’un administrateur initialise le membre qui recevra les demandes.

Le mode PostgreSQL utilise par défaut « Continuer avec Google ». Créer un client Web Google Identity Services réservé à l’origine `https://crm.helix-agence.fr`, et renseigner son identifiant public dans `CRM_GOOGLE_LOGIN_CLIENT_ID`. Google fournit une preuve d’identité et le CRM applique sa liste d’adresses autorisées. Pour proposer aussi le lien par e-mail, configurer SMTP puis activer `VITE_CRM_EMAIL_LOGIN=true`.

En mode PostgreSQL, renseigner également `CRM_GOOGLE_LOGIN_CLIENT_SECRET` avec le secret du même client Web et `TOKEN_ENCRYPTION_KEY` pour conserver les connexions Gmail, Drive et Agenda dans le profil navigateur. Chaque service nécessite une première autorisation. Les jetons de renouvellement sont chiffrés dans des cookies HttpOnly.
