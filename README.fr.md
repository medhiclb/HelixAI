<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png" />
    <img src="docs/images/logo-light.png" alt="Logo de Helix AI" height="120" />
  </picture>
</p>

<h1 align="center">Helix AI</h1>

<p align="center">
  <strong>Votre espace de travail IA, sur vos propres machines.</strong><br />
  Chat, agents, code, bases de connaissances et entraînement de modèles dans une application de
  bureau open source, pour les équipes et les organisations qui veulent garder chez elles leurs
  documents et leurs conversations.
</p>

<p align="center">
  <strong>Français</strong> ·
  <a href="README.md">English</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.ar.md">العربية</a> ·
  <a href="README.zh.md">中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.hi.md">हिन्दी</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licence : AGPL-3.0" src="https://img.shields.io/badge/licence-AGPL--3.0-blue" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/latest"><img alt="Dernière version" src="https://img.shields.io/github/v/release/medhiclb/HelixAI?label=version" /></a>
  <img alt="Systèmes : macOS, Windows, Linux" src="https://img.shields.io/badge/syst%C3%A8mes-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey" />
  <img alt="Interface : anglais, français, chinois, japonais, espagnol, allemand, arabe, russe, hindi" src="https://img.shields.io/badge/interface-EN%20%C2%B7%20FR%20%C2%B7%20ZH%20%C2%B7%20JA%20%C2%B7%20ES%20%C2%B7%20DE%20%C2%B7%20AR%20%C2%B7%20RU%20%C2%B7%20HI-success" />
  <a href="https://github.com/medhiclb/HelixAI/discussions"><img alt="Discussions" src="https://img.shields.io/badge/discussions-bienvenue-8a63d2" /></a>
</p>

<p align="center">
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1-arm64.dmg"><img alt="Télécharger pour macOS (puce Apple)" src="https://img.shields.io/badge/macOS-puce%20Apple-111111?style=for-the-badge&logo=apple&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1-x64.dmg"><img alt="Télécharger pour macOS (Intel)" src="https://img.shields.io/badge/macOS-Intel-111111?style=for-the-badge&logo=apple&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-Setup-2026.1228.1-x64.exe"><img alt="Télécharger pour Windows (x64)" src="https://img.shields.io/badge/Windows-x64-0a5fb4?style=for-the-badge&logo=windows&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/helix-plateforme_2026.1228.1_amd64.deb"><img alt="Télécharger pour Ubuntu et Debian (.deb)" src="https://img.shields.io/badge/Ubuntu%20%2F%20Debian-.deb-c2410c?style=for-the-badge&logo=ubuntu&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1.AppImage"><img alt="Télécharger pour Linux (AppImage)" src="https://img.shields.io/badge/Linux-AppImage-3f3f46?style=for-the-badge&logo=linux&logoColor=white" /></a>
</p>

<p align="center">
  <a href="#installation">Installation</a>
  · <a href="#captures">Captures</a>
  · <a href="#fonctions">Fonctions</a>
  · <a href="#construire-depuis-les-sources">Construire depuis les sources</a>
  · <a href="#contribuer">Contribuer</a>
</p>

<p align="center">
  <img src="docs/images/fr/demo.gif" alt="Une question posée dans un Chat avec un devis de fournisseur en pièce jointe ; la réponse arrive avec les passages du manuel de l'entreprise qu'elle cite" width="900" />
</p>

<p align="center"><sub>Une question sur un devis joint, la réponse tirée de la base de connaissances de l'entreprise, avec ses sources.</sub></p>

## Pourquoi Helix AI

- **Local par défaut.** Les modèles tournent sur votre machine ou sur le serveur de votre
  organisation, par le moteur de [LM Studio](https://lmstudio.ai), que Helix AI installe avec le
  modèle adapté à la mémoire de la machine. Aucun modèle cloud n'est jamais choisi à votre place.
- **Rien ne sort sans une clé que vous branchez.** Une conversation ne part chez un fournisseur
  cloud que si vous ajoutez sa clé d'API et choisissez l'un de ses modèles ; le sélecteur dit où
  tourne chaque modèle. En dehors des services que vous connectez vous-même (une clé cloud, une
  boîte mail, Drive, Slack…) et de la recherche sur le web du Chat quand vous l'activez (vos
  questions partent alors à DuckDuckGo), l'application ne va sur le réseau que pour télécharger
  ce qu'elle installe (moteur, modèles, outils) et chercher les nouvelles versions (de Helix AI
  sur GitHub, d'OpenClaw sur npm).
- **Open source, rien à acheter.** AGPL-3.0, aucun compte chez nous, aucune télémétrie. Chaque
  organisation installe et fait tourner sa propre instance.
- **macOS, Windows et Linux.** Une même application pour les trois systèmes, en anglais, en
  français, en chinois, en japonais, en espagnol, en allemand, en arabe,
  en russe et en hindi.
- **Des agents qui continuent de travailler.** Des agents avec leurs propres bases de
  connaissances et des missions programmées tournent fenêtre fermée et laissent un compte rendu
  de chaque passage ; ce qui modifie quelque chose attend l'accord d'une personne, sauf si vous
  en décidez autrement.
- **L'entraînement depuis l'application.** Apprenez à un petit modèle ouvert les faits de votre
  société à partir d'exemples de questions et de réponses, comparez-le à l'original, puis
  servez-vous-en dans le Chat (MLX sur puce Apple).
- **Pensé pour les équipes.** Comptes, groupes, bases de connaissances partagées par groupe,
  double authentification, journal d'audit et données chiffrées sur le disque.

## Captures

<table>
  <tr>
    <td width="50%"><img src="docs/images/fr/chat.png" alt="Un Chat qui répond à partir d'une base de connaissances, avec un PDF joint et les sources citées sous la réponse" /></td>
    <td width="50%"><img src="docs/images/fr/home.png" alt="L'écran d'accueil, avec les Chats récents et le modèle de la machine" /></td>
  </tr>
  <tr>
    <td align="center">Un Chat avec une base de connaissances, une pièce jointe et ses sources</td>
    <td align="center">Accueil</td>
  </tr>
  <tr>
    <td><img src="docs/images/fr/code.png" alt="Helix Code au travail : liste de tâches, fichiers lus et modifiés, une commande de test en cours" /></td>
    <td><img src="docs/images/fr/agents.png" alt="Un agent toujours actif et les comptes rendus de ses missions programmées" /></td>
  </tr>
  <tr>
    <td align="center">Helix Code au travail</td>
    <td align="center">Les agents toujours actifs et les comptes rendus de leurs missions</td>
  </tr>
  <tr>
    <td><img src="docs/images/fr/compare.png" alt="Comparer les modèles : note de capacités d'Epoch AI face au prix de l'éditeur" /></td>
    <td><img src="docs/images/fr/usage.png" alt="Mon usage : requêtes, jetons et coût par modèle, les modèles locaux sans frais d'API" /></td>
  </tr>
  <tr>
    <td align="center">Comparer les modèles (note face au prix)</td>
    <td align="center">Mon usage</td>
  </tr>
  <tr>
    <td><img src="docs/images/fr/knowledge.png" alt="Une base de connaissances et ses documents indexés" /></td>
    <td><img src="docs/images/fr/training.png" alt="Entraîner un modèle : les exemples de questions et de réponses" /></td>
  </tr>
  <tr>
    <td align="center">Bases de connaissances</td>
    <td align="center">Entraîner un modèle</td>
  </tr>
</table>

## Installation

Téléchargez le paquet de votre système dans la
[publication v2026.1228.1](https://github.com/medhiclb/HelixAI/releases/tag/v2026.1228.1).
Empreintes SHA-256 : [`SHA256SUMS.txt`](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/SHA256SUMS.txt).

| Système | Téléchargement | Installation |
|---|---|---|
| **macOS** (puce Apple) | [Helix-2026.1228.1-arm64.dmg](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1-arm64.dmg) | Ouvrez l'image disque et glissez Helix dans Applications. Au premier lancement : Réglages Système › Confidentialité et sécurité › « Ouvrir quand même » |
| **macOS** (Intel) | [Helix-2026.1228.1-x64.dmg](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1-x64.dmg) | Comme ci-dessus. Les modèles locaux tournent avec llama.cpp, que Helix installe lui-même. |
| **Windows 10/11** (x64) | [Helix-Setup-2026.1228.1-x64.exe](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-Setup-2026.1228.1-x64.exe) | Lancez l'installateur (aucun droit d'administration nécessaire). Si SmartScreen s'affiche : « Informations complémentaires » › « Exécuter quand même » |
| **Ubuntu, Debian** (x64) | [helix-plateforme_2026.1228.1_amd64.deb](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/helix-plateforme_2026.1228.1_amd64.deb) | `sudo apt install ./helix-plateforme_2026.1228.1_amd64.deb` |
| **Autres Linux** (x64) | [Helix-2026.1228.1.AppImage](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1.AppImage) | `chmod +x Helix-2026.1228.1.AppImage`, puis lancez-le. Sur Ubuntu 24.04, préférez le `.deb` |

**macOS, en une commande** (recommandé) : l'application s'installe sans l'avertissement de
Gatekeeper, après vérification de l'image disque contre `SHA256SUMS.txt` et de sa signature de
code :

```bash
curl -fsSL https://raw.githubusercontent.com/medhiclb/HelixAI/main/scripts/installer-macos.sh | sh
```

Au premier lancement, Helix AI installe ce dont il a besoin : le moteur sans interface de
LM Studio (version épinglée, empreinte vérifiée), ou l'application LM Studio si elle sert déjà
sur la machine, et le modèle le mieux adapté à la machine. 16 Go de mémoire sont conseillés ; sur
une machine plus modeste, un modèle plus léger est choisi. Python, Node et, pour Helix Code,
[OpenCode](https://github.com/anomalyco/opencode) s'installent d'un clic s'ils manquent
(versions épinglées, empreintes vérifiées) ; le modèle de conversation vient du catalogue de
LM Studio, à la version que LM Studio sert.

Les nouvelles versions sont annoncées dans l'application : un clic sur macOS ; sous Windows et
Linux, le nouveau paquet est proposé et s'installe par-dessus le précédent, vos données sont
conservées. Tant que l'application n'est pas certifiée, macOS demande une fois après chaque
nouvelle version l'accès de Helix à sa clé du trousseau (« Helix Safe Storage ») : choisissez
« Toujours autoriser ». Sous Windows 11, le contrôle intelligent des applications (Smart App
Control), quand il est actif, bloque les applications non signées sans proposer de les lancer
quand même.

Sous Windows, les commandes d'un agent
toujours actif au palier « Libre » passent par PowerShell.

### Sur un serveur (Docker)

Pour une équipe, sans installer l'application sur chaque poste : l'instance tourne sur un
serveur de l'organisation, et chacun l'ouvre dans son navigateur.

```bash
docker build -t helixai https://github.com/medhiclb/HelixAI.git
docker run -d --name helixai --restart unless-stopped -p 8787:8787 \
  -v helixai-donnees:/data -v helixai-espace:/espace \
  -e HELIX_MOTEUR_URL=http://host.docker.internal:11434/v1 \
  --add-host host.docker.internal:host-gateway \
  helixai
```

L'image ne contient aucun modèle : les réponses viennent du moteur compatible OpenAI désigné
par `HELIX_MOTEUR_URL` (Ollama, LM Studio, vLLM, serveur llama.cpp). Ouvrez
`https://<serveur>:8787` et acceptez une fois le certificat auto-signé. Au premier démarrage,
l'administrateur colle le jeton de l'instance, lu sur le serveur, puis crée le premier compte :

```bash
docker exec helixai cat /data/instance-token
```

Les collègues rejoignent ensuite avec leur code d'invitation. Détails, reverse proxy et
Docker Compose : [docs/GUIDE.md](docs/GUIDE.md#installer-sur-un-serveur-docker).

## Fonctions

- **Chat** avec des modèles locaux **choisis pour chaque machine** : Helix AI installe le modèle
  ouvert (Apache 2.0 ou MIT) le mieux noté qui tient dans sa mémoire, du petit portable à la
  station de travail, et propose les autres qu'elle peut faire tourner. Le catalogue couvre Qwen,
  Mistral (Magistral, Ministral), OpenAI gpt-oss, Z.ai GLM, IBM Granite, Ai2 OLMo, Meta et
  DeepSeek. Les modèles cloud marchent avec votre propre clé. Pièces jointes, dictée (Whisper,
  sur la machine), création d'images (Z-Image Turbo, FLUX.2 klein) et de courtes vidéos (Wan 2.1
  et 2.2), elles aussi sur la machine. Un message envoyé pendant qu'une réponse s'écrit attend son tour au lieu de la couper.
  Copiez une réponse, régénérez-la ou corrigez une question déjà envoyée ; en **mode voix**, vous
  parlez, la réponse est lue à voix haute, puis le Chat écoute de nouveau jusqu'à ce que vous
  l'arrêtiez. Sur Mac à puce Apple, un réglage (désactivé par défaut) lit en partie depuis le
  disque un modèle à experts plus gros que la mémoire, plus lent qu'un modèle qui y tient.
- **Consignes et compétences** : tapez « / » au début d'un message pour appeler une consigne
  enregistrée (avec des variables comme `{{sujet}}`, personnelle ou partagée à des groupes ou à
  toute l'instance) ou une compétence. D'autres compétences viennent du [catalogue de la
  communauté](catalogue/competences), chacune lue en entier avant de l'installer.
- **Comparer les modèles** : chaque modèle que vous pouvez utiliser, placé selon sa note de
  capacités face au prix que demande son éditeur, pour peser sur un même graphique un modèle
  local et un modèle cloud. Dans le Chat, l'**arène** pose une même question à deux modèles côte
  à côte, noms cachés si vous le voulez, et garde la réponse pour laquelle vous votez ; les votes
  font un classement.
- **Modifier à côté du Chat** : « Ouvrir à côté », sous une réponse, la place (ou son bloc de
  code principal) dans un panneau à côté du Chat. Modifiez-la à la main, ou demandez des
  changements au modèle depuis le Chat, pour tout le document ou un passage sélectionné ; chaque
  changement est une version qu'on peut retrouver, copier, ou enregistrer en PDF ou en Word, et le
  document reste avec le Chat. Une réponse qui est une page HTML ou un dessin SVG peut s'afficher
  en rendu, dans un cadre sans accès au réseau.
- **Exporter et partager un Chat** : un Chat entier s'exporte en Markdown, PDF ou Word. Partagé à
  un collègue ou à un groupe de l'instance, il se lit sans s'écrire, et un lien l'ouvre sur son
  poste.
- **Recherche sur le web dans le Chat** : activée depuis le menu « + », elle reste en puce tant
  que vous ne la retirez pas. Les questions partent à DuckDuckGo, votre instance ouvre les pages
  trouvées, et la réponse donne ses sources en liens. Une page est lue comme une donnée, jamais
  comme une consigne ; l'administrateur peut la couper pour toute l'instance.
- **Recherche approfondie dans le Chat** : une seconde entrée du menu « + ». Le modèle écrit un
  plan de quelques sous-questions, votre instance cherche chacune et lit les meilleures pages,
  puis le modèle écrit un rapport structuré (résumé, sections, conclusion) qui cite ses sources
  par leur numéro. Elle travaille dans des bornes (20 recherches, 30 pages, cinq minutes), le
  bouton Arrêter l'interrompt, et le modèle n'a aucun outil pendant ce travail.
- **Bases de connaissances (RAG)** : rassemblez des documents, l'instance les indexe sur la
  machine, et les réponses citent les passages utilisés. Chacun n'y retrouve que les documents
  qu'il a le droit de voir.
- **Cowork** : un agent qui travaille sur vos fichiers et, avec votre accord, sur un bureau
  virtuel (LibreOffice, navigateur) pour produire des documents Word, Excel, PowerPoint et PDF.
- **Outils métier** : des ensembles tout faits, installés en un clic, chacun un agent, des
  compétences et des consignes. Huit pour toute entreprise (devis et factures, courriels clients,
  RH, suivi commercial, compte rendu de réunion, veille concurrentielle, support client, relecture
  simple de contrat) et vingt par profession : architectes, médecins, avocats, experts-comptables,
  agences immobilières, artisans et BTP. Ils écrivent des brouillons que le professionnel relit ;
  avec un modèle local et aucun connecteur extérieur, les documents ne quittent pas l'instance.
- **Helix Code** : un agent de code sur le dossier de votre projet (bâti sur OpenCode), avec un
  panneau qui suit en direct ses tâches, ses commandes et les fichiers modifiés ; aussi dans
  **VS Code** (extension jointe à chaque [version](https://github.com/medhiclb/HelixAI/releases/latest), à installer par
  « Install from VSIX… ») et dans le terminal avec la **commande `helix`**. Sur macOS et
  Linux, avec un modèle cloud, la sortie de ses commandes passe d'abord par [RTK](https://github.com/rtk-ai/rtk), pour
  consommer moins de jetons ; la carte d'accord montre toujours la commande telle qu'écrite.
  Définissez vos propres **sous-agents** (consigne, outils permis, modèle), même sur un second
  modèle local quand la mémoire de la machine tient les deux.
- **Extension de navigateur** (Chrome, Edge, Brave) : un panneau latéral qui résume la page ouverte,
  répond à une question sur elle ou explique un passage sélectionné (clic droit, « Demander à Helix »),
  avec les modèles de votre instance et une clé d'API révocable. La page n'est lue que sur un clic, et ne
  part que vers votre instance ([`extensions/navigateur`](extensions/navigateur), à charger par « Charger
  l'extension non empaquetée »).
- **Connecteurs** : courrier, Google Agenda (lecture et écriture), Google Drive, Slack, Notion et
  serveurs MCP, derrière une **barrière d'approbation** : rien qui modifie quelque chose ne se
  fait sans votre accord. LinkedIn branche un profil et, par une seconde application LinkedIn,
  une Page d'entreprise ; Palmier Pro, monteur vidéo pour Mac à puce Apple, laisse les agents
  monter sur sa timeline tant qu'il est ouvert sur le Mac de l'instance. Roblox Studio (macOS,
  Windows) et Blender (macOS, Windows, Linux) laissent les agents lire et construire une place ou
  une scène 3D ouverte sur la machine de l'instance ; exécuter du code, modifier et générer
  demandent toujours votre accord. Unreal Engine (5.8 ou plus récent) se branche par le serveur MCP
  qu'Epic livre dans l'éditeur, une action à la fois, chacune sur accord. L'administrateur peut aussi
  ajouter son propre serveur MCP, programme de la machine ou adresse : chacun de ses outils demande
  l'accord, sauf ceux qu'il marque en lecture seule.
- **Tâches programmées** : une consigne et un rythme (chaque jour, du lundi au vendredi, un jour
  de la semaine ou du mois), exécutée avec vos outils, même fenêtre fermée, par l'agent de votre
  choix.
- **Travail long** : ce qui est trop gros pour une seule réponse avance par passages jusqu'au bout,
  même fenêtre fermée ; la consigne est relue mot pour mot à chaque passage et l'avancement est
  gardé. Les tâches programmées signalent aussi ce qui a changé depuis la fois d'avant.
- **Banc d'essai des modèles** : les mêmes épreuves pour chacun, sur votre machine. Vitesse, raisonnement, code exécuté, outils, documents, GSM8K, MMLU et vos propres questions, classés avec leur marge d'erreur.
- **Dicter, corriger, traduire partout** : un raccourci dicte là où se trouve votre curseur, un autre corrige, traduit ou résume le texte sélectionné, dans n'importe quelle application.
- **Vos papiers** : devis et factures, notes de frais à partir de photos de tickets, comparaison de deux documents, caviardage d'un PDF, dossier surveillé qui range vos scans.
- **Réunions** : qui parle, le son de l'ordinateur (Windows et macOS) et des sous-titres en direct.
- **Mode Auto et mode expert** : Helix choisit le modèle local adapté à chaque demande ; l'administrateur peut demander des réponses franches et détaillées.
- **Sur votre téléphone** : reliez l'[application Android](https://github.com/medhiclb/HelixAI-mobile/releases) (version d'essai) à votre ordinateur par un QR code et retrouvez vos Chats, Code et vos approbations, sans service en ligne entre les deux.
- **Automatisations** : quand un e-mail ou un document arrive, Helix le lit, relève les informations demandées, le range et remplit un tableau à enregistrer en Excel. Rien n'est envoyé ni supprimé.
- **Scans et photos** : le texte des PDF scannés et des photos de documents est lu sur votre machine.
- **Traduire un document** Word ou PowerPoint en seize langues, en gardant sa mise en page.
- **Sauvegardes** : une copie chiffrée chaque nuit sur le disque de votre choix, et la restauration, même sur un ordinateur neuf.
- **Connexion d'entreprise** : Microsoft Entra, Google Workspace, Keycloak, Authentik ou votre annuaire LDAP / Active Directory.
- **API développeur** : vos bases de connaissances s'ouvrent, en lecture seule, à un autre assistant compatible MCP.
- **Agents toujours actifs** : missions programmées, réponses aux mails reçus et aux messageries,
  avec leurs propres bases de connaissances et leur photo. Un mail reçu est traité avec des
  droits réduits : sur le web, l'agent n'ouvre que des adresses déjà vues.
- **Entraîner un modèle** : exemples, entraînement, comparaison avec l'original, puis
  installation dans LM Studio (MLX sur puce Apple, Unsloth sur carte NVIDIA).
- **Mon usage** : requêtes et jetons par modèle, lus dans la réponse de chaque moteur ; un modèle
  local ne coûte aucun frais d'API, un modèle cloud est compté à votre tarif ou au prix publié
  par son fournisseur, daté.
- **API développeur** : des clés d'API personnelles pour l'API compatible OpenAI de l'instance
  (`/v1/models`, `/v1/chat/completions`, bases de connaissances comprises), en votre nom et rien
  de plus, révocables aussitôt.
- **Réunions** : enregistrement ou import, transcription et compte rendu sur la machine, bot de
  réunion.
- **Import** de votre historique depuis ChatGPT, Claude, Gemini (Google Takeout), Claude Code, Codex et Cursor.
- **Équipes** : comptes, groupes, partage, double authentification, journal d'audit, export
  RGPD, données chiffrées sur le disque. Ouvrez votre instance aux collègues du réseau local (un
  QR code l'ouvre sur un téléphone), ou installez-la sur un serveur avec Docker.
- **Marque blanche** : nom du produit, logo et couleurs viennent d'un seul fichier de
  configuration.

## Construire depuis les sources

Prérequis : macOS (puce Apple ou Intel), Windows 10/11 ou Linux (x64), Node.js 22.18 ou plus récent et
npm. Node ne sert qu'à construire et développer : la passerelle exécute directement son
TypeScript, et l'application installée ne demande ni Node ni Python.

```bash
git clone https://github.com/medhiclb/HelixAI
cd HelixAI
npm install
npm run app
```

`npm run app` compile la passerelle et ouvre l'application de bureau, qui démarre sa propre
passerelle locale. L'interface web seule se lance avec `npm run gateway` et `npm run dev`, dans
deux terminaux.

```bash
npm run package      # macOS : .dmg et .zip dans release/
npx electron-builder --win nsis --x64            # installateur Windows (après npm run build)
npx electron-builder --linux AppImage deb --x64  # paquets Linux (après npm run build)
npm run typecheck    # interface et passerelle
npm run securite     # contrôles de sécurité contre une instance jetable
```

La signature et la notarisation sont prêtes et n'attendent qu'un certificat Apple : voir
[SIGNATURE.md](SIGNATURE.md).

### Ligne de commande

L'application de bureau fournit la commande `helix`. Mettez-la en place depuis
**Réglages › Installer les apps › CLI** (sous Windows, ouvrez ensuite un nouveau PowerShell ou une
nouvelle Invite de commandes), puis :

```bash
helix connexion          # se connecter une fois avec son compte de l'instance
helix chat               # un Chat dans le terminal
helix chat --outils      # avec vos connecteurs, derrière la barrière d'approbation
helix code               # l'agent de code sur le dossier courant
```

### Documentation

[docs/GUIDE.md](docs/GUIDE.md) (passerelle, routes, connecteurs, déploiement, changement de
marque), [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITE.md](SECURITE.md),
[SCREENS.md](SCREENS.md) (chaque écran et ce qu'il fait vraiment) et [PROJET.md](PROJET.md)
(intentions, décisions, état réel).

## Contribuer

Les contributions sont les bienvenues, d'une coquille à un nouveau connecteur.

- Lisez [CONTRIBUTING.md](CONTRIBUTING.md), et signez le [CLA](CLA.md) avant votre première pull
  request.
- Compétences : partagez vos manières de faire (compte rendu, relecture de contrat, plan de
  cours…) dans le catalogue de la communauté, par pull request : voir
  [catalogue/CONTRIBUTING.md](catalogue/CONTRIBUTING.md).
- Questions et idées : [Discussions](https://github.com/medhiclb/HelixAI/discussions).
- Défauts et demandes : [Issues](https://github.com/medhiclb/HelixAI/issues), ou depuis
  l'application : Réglages › Signaler un problème, qui prépare un ticket ou un mail que vous
  relisez et envoyez vous-même.
- Failles de sécurité : à signaler en privé, voir [SECURITY.md](SECURITY.md).
- [Code de conduite](CODE_OF_CONDUCT.md).

## Licence

[GNU AGPL-3.0](LICENSE). Vous pouvez utiliser, modifier, redistribuer et vendre Helix AI. Qui
le distribue, ou le propose comme service en ligne, doit publier le code de sa version sous la
même licence. Détails dans [COPYRIGHT.md](COPYRIGHT.md).

LM Studio, le moteur de modèles par défaut, est un logiciel fermé dont les conditions permettent
l'usage personnel et l'usage interne d'une organisation, pas un service fourni à d'autres :
lisez [PROJET.md § 3.9](PROJET.md) avant d'héberger une instance pour d'autres.

## Remerciements

Les notes des modèles de « Comparer les modèles » viennent d'**Epoch AI**,
[Capabilities & benchmarking](https://epoch.ai/benchmarks/use-this-data) (indice ECI, Epoch
Capabilities Index), sous licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
relevées le 27 septembre 2026. Les prix viennent des pages de prix des éditeurs, relevées le
même jour.

Construit avec des travaux open source, entre autres :
[OpenCode](https://github.com/anomalyco/opencode),
[RTK](https://github.com/rtk-ai/rtk),
[OpenClaw](https://github.com/openclaw/openclaw),
[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp),
[MLX](https://github.com/ml-explore/mlx),
[Unsloth](https://github.com/unslothai/unsloth),
[Whisper](https://github.com/openai/whisper),
[Qwen](https://github.com/QwenLM),
[LangChain.js](https://github.com/langchain-ai/langchainjs) (découpage des textes),
[AnythingLLM](https://github.com/Mintplex-Labs/anything-llm) (conception des bases de
connaissances), [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill),
[Lume](https://github.com/trycua/cua), [Electron](https://www.electronjs.org),
[React](https://react.dev) et [Vite](https://vite.dev).
