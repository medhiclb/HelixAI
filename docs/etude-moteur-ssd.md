# Étude : faire tourner des modèles depuis le SSD (« LLM in a Flash »)

Document interne. Étude du 14/12/2026, demandée par Medhi : « possibilité de faire passer
des modèles via SSD aussi pour plus de rapidité ; il y a un projet GitHub comme ça ; fais au
mieux ».

## En bref

- **Aucun des projets repérés ne passe** : deux n'ont pas de licence du tout (donc tous droits
  réservés), les trois sous MIT sont soit trop jeunes, soit plus lents que llama.cpp, soit
  contredits par leurs propres issues, et deux d'entre eux changent la sortie du modèle pour
  gagner de la vitesse.
- **La bonne brique existe déjà, et Helix la pose déjà** : llama.cpp (MIT) a fusionné entre
  octobre et décembre 2026 un « cache MoE » (`--moe-cache-mib`) qui garde les experts les plus
  servis en mémoire et lit les autres sur le disque, et depuis le 10/12/2026 il les lit en
  « direct I/O » sur macOS. C'est exactement l'idée d'Apple, en amont, maintenu, sans changer
  le résultat du modèle. Helix pose llama.cpp (`gateway/src/llamaCpp.ts`), mais à la
  construction b11146 du 23/09/2026, qui n'a pas ce cache.
- **Essai sur ce Mac (M4, 16 Go)** : fonctionne, sortie identique au modèle entièrement en
  mémoire, 15 à 18 jetons/s avec un tiers des experts en cache, contre 4 à 5 jetons/s par mmap
  dans la même configuration. Mais le cas qui compte (un modèle plus gros que la mémoire) n'a
  pas pu être mesuré dans la limite de 6 Go de téléchargement.
- **Recommandation** : ne rien intégrer tant que l'essai décisif (Qwen3 30B A3B, déjà au
  catalogue de Helix, sur un Mac de 16 Go) n'a pas été fait ; ensuite, pas de moteur
  supplémentaire : monter la version épinglée de llama.cpp et ajouter un réglage au moteur
  ouvert. Plan en fin de document.
- **Suite, le même jour** : intégré sur demande de Medhi (section 6) ; l'essai décisif a été
  fait avec gpt-oss 20B (12,1 Go) à la place de Qwen3 30B A3B (18,6 Go, la place manquait) :
  2,6 à 2,8 jetons/s sur le Mac de 16 Go, là où le modèle entier en mémoire ne se chargeait
  pas. Loin des 8 à 10 jetons/s espérés.

Rappel : seul ce qui sert surtout dans un modèle MoE se prête à la lecture depuis le SSD. Pour
un modèle dense, chaque jeton relit tous les poids qui ne tiennent pas en mémoire : 30 Go lus
à 5 Go/s donnent au mieux 0,17 jeton/s (calcul de ssd-llm, `BENCHMARKS.md`). « Plus de
rapidité » n'est vrai qu'au sens « un modèle qu'on ne pouvait pas charger du tout tourne,
lentement » ; un modèle qui tient en mémoire est toujours plus rapide.

## 1. Les projets repérés

Relevé du 14/12/2026 (API GitHub, dépôts clonés et lus ; les fichiers de code cités ont été
ouverts, pas seulement les README).

| Projet | Licence (fichier lu) | Activité | Ce qu'il fait vraiment | Verdict |
|---|---|---|---|---|
| fiveangle/flash-moe | **aucune** | copie (fork) vide de danveloper/flash-moe, 1 étoile | rien de plus que l'original | écarté |
| danveloper/flash-moe | **aucune** (pas de LICENSE, rien dans le README) | 4 602 étoiles, 553 copies, 20 issues ouvertes, dernier commit 19/03/2026 (écrit en 24 h) | moteur C/Objective-C/Metal écrit pour **un seul modèle** (Qwen3.5-397B-A17B), experts lus par `pread` parallèle, 4,4 jetons/s sur M3 Max 48 Go et SSD à 17,5 Go/s ; poids à reconditionner avec ses scripts ; pas d'API HTTP | écarté : sans licence, un seul modèle, abandonné |
| walter-grace/mac-code (l'adresse menonpg/mac-code n'existe pas) | **aucun fichier LICENSE** ; le README écrit « MIT » sans texte | 1 031 étoiles, 8 issues, dernier commit 09/04/2026 | un agent en Python autour de llama.cpp ; le « 35B à 30 jetons/s sur 16 Go » est un modèle en 2 bits **qui tient en mémoire** (IQ2_M, 10,6 Go), pas de la lecture sur SSD. La partie SSD (`research/expert-sniper`, `research/flash-streaming`) est une suite de scripts de recherche (`sniper_122b_v4.py`…), avec un « biais de routage vers les experts en cache » qui **change la sortie** du modèle ; chiffres annoncés : Qwen3-30B-A3B 4,3 jetons/s, Qwen3.5-35B-A3B 5,4 jetons/s sur Mac mini M4 16 Go | écarté : licence non posée, code de recherche, sortie altérée |
| szibis/MLX-Flash | MIT (fichier lu) | 15 étoiles, un seul auteur (47 commits), dernier commit 29/10/2026 | 40 000 lignes (serveur HTTP, Rust, Docker, retouche d'images, tableaux de bord…). Le serveur compatible OpenAI (`serve.py`) appelle simplement `mlx_lm.load` et **n'utilise pas** le module de lecture des experts (`expert_streaming.py`), qui lui-même met à zéro les experts absents du cache (sortie altérée). Les « 82 jetons/s pour un 30B » sont mesurés sur un Mac de 36 Go où le modèle tient. Issue 16 ouverte : tout modèle plus gros que la mémoire plante au chargement (« Insufficient Memory ») | écarté : promesse contredite par le code et par ses issues |
| matt-k-wong/mlx-flash | MIT (fichier lu) | 145 étoiles, 11 copies, 0 issue, dernier commit 06/12/2026, un auteur | MLX en chargement paresseux (mmap) puis évaluation couche par couche ; pas de lecture sélective des experts (prévue en v0.6). Ses propres mesures : **deux fois plus lent** qu'MLX quand le modèle tient (51 contre 101 jetons/s) et **0,7 jeton/s** pour un 30B MoE sur 16 Go (`docs/findings.md`). Le « serveur compatible OpenAI » (`scripts/flash_server.py`) est un prototype au chemin de modèle écrit en dur et au gabarit Llama 3 | écarté : mmap n'apporte rien que llama.cpp ne fasse déjà, serveur inutilisable |
| quantumnic/ssd-llm | MIT (fichier lu) | 70 étoiles, moteur **réécrit le 13/12/2026**, version 2.1.1 publiée le 14/12/2026 | Rust, GGUF, API OpenAI et Ollama, sortie comparée à llama.cpp (honnête et vérifiée). Mais **processeur seulement** (pas de GPU), génération 1,4 à 2,2 fois plus lente que llama.cpp au processeur, et **refuse les modèles MoE** (README, « Status ») : il ne lit depuis le SSD que des couches entières de modèles denses | écarté : pas de MoE, plus lent que llama.cpp, trop neuf |
| t8/hypura (discussion llama.cpp 20852) | **aucune** (le README écrit « MIT », pas de fichier) | 672 étoiles, dernier commit 03/10/2026 | Rust autour de llama.cpp, répartition des tenseurs entre GPU, RAM et NVMe | écarté : licence non posée |
| PR llama.cpp 23440 (discussion 23324, kisasexypantera94) | MIT (llama.cpp) | ouverte ; le mainteneur (am17an, 14/11/2026) la juge trop limitée et demande une solution générale branchée sur le cache MoE | experts lus par `pread` dans un réservoir de Metal ; 13 jetons/s pour Qwen3-30B-A3B Q6_K sur M1 Pro 16 Go selon l'auteur | dépassée par ce qui a été fusionné (ci-dessous) |

Les modèles des projets sous MIT sont ceux de mlx-community (format MLX) ou des GGUF : leur
licence est celle du modèle d'origine, à vérifier un par un ; ce n'est pas le projet qui
l'impose. Qwen3 30B A3B (Apache 2.0) et OLMoE (Apache 2.0) conviennent ; les Gemma, Llama et
Nemotron mis en avant par certains README ne conviennent pas.

## 2. Ce que llama.cpp sait faire, en amont

llama.cpp lit déjà le modèle par mmap depuis le SSD, comme LM Studio : quand le modèle ne tient
pas, macOS lit les pages à la demande, une par une, et la vitesse s'effondre (environ
2 jetons/s mesurés par l'auteur de la PR 34226 pour un 35B A3B sur 16 Go).

Depuis octobre 2026, une série de PR fusionnées construit un **cache MoE** (étiquette
`moe-cache`, une trentaine de PR, dont 30637, 31233, 33133, 33698, 33963, 34038, 34226,
34635) :

- `-cmoe` laisse les experts dans la mémoire de l'hôte, `--moe-cache-mib N` en garde N Mio
  sur le GPU, choisis par un cache (SLRU puis « LRFU/MQ ») ; le calcul reste exact, aucun
  expert n'est sauté.
- Quand les experts dépassent 1,2 fois la mémoire disponible, le cache lit ceux qui manquent
  en **direct I/O** (`F_NOCACHE` sur macOS, 8 fils, lectures qui se chevauchent avec le
  calcul), au lieu des défauts de page du mmap. `LLAMA_MOE_CACHE_DIRECT_IO=0|1` force le
  choix.
- Sur macOS, ce direct I/O date de la PR 34226, fusionnée le 10/12/2026 (commit `4f70dda`,
  présent dans la construction b13267 du 14/12/2026). Mesures de son auteur, Qwen3.6-35B-A3B
  UD-Q4_K_M (20,6 Go) : M2 Pro 16 Go, de 1,9 à **9,6 jetons/s** ; M4 Max 36 Go, de 2 à
  14,6 jetons/s. Non refaites ici.
- La documentation (`docs/moe-cache.md` à b13267) ne cite encore que l'iOS pour le direct
  I/O ; le réglage automatique de la taille (`--moe-cache-mib auto`, PR 34056) a été fermé sans
  fusion le 11/12/2026. C'est une fonction de quelques semaines, qui bouge encore.

## 3. Essai sur ce Mac (14/12/2026)

**Machine** : Mac à puce Apple M4, 16 Go, macOS 27, d'autres travaux en cours (42 % de
mémoire libre au départ, 3,95 Gio « disponibles » selon llama.cpp).

**Téléchargé** (dans le dossier jetable de la session, jamais dans un cache global) :
- llama.cpp b13267, `llama-b13267-bin-macos-arm64.tar.gz`, 17,5 Mo, SHA-256
  `8823f4d9…8c8833a47`, identique au `digest` de GitHub ;
- OLMoE-1B-7B-0125-Instruct Q3_K_M (allenai, **Apache 2.0**), 3,34 Go, révision
  `2ac1d273…`, SHA-256 `6dfb61d4…8033d7dc`, identique à l'identifiant LFS de Hugging Face.
  MoE de 7 milliards de paramètres, 64 experts par couche dont 8 servent à chaque jeton.

Total 3,36 Go, supprimé à la fin. Rien n'a été chargé dans LM Studio.

**Mesures** (`llama-server`, contexte 4 096, invite de 217 jetons, 128 jetons générés,
température 0, deux passages ; mémoire par `/usr/bin/time -l`) :

| Configuration | Invite (jetons/s) | Génération (jetons/s) | Empreinte max | RSS max |
|---|---:|---:|---:|---:|
| A. tout sur le GPU, mmap (llama.cpp ordinaire, comme LM Studio) | 411 / 979 | 84,5 / 93,9 | 0,66 Go | 3,14 Go |
| B. experts au processeur (`-cmoe`), sans cache | 68 / 300 | 34,8 / 52,7 | 2,00 Go | 4,96 Go |
| C. `-cmoe --moe-cache-mib 256`, direct I/O forcé | 341 / 344 | 15,3 / 13,5 | 1,07 Go | 4,39 Go |
| D. `-cmoe --moe-cache-mib 1024`, direct I/O forcé | 322 / 321 | 17,7 / 14,7 | 1,90 Go | 4,36 Go |
| E. comme D, mais lectures par mmap (`LLAMA_MOE_CACHE_DIRECT_IO=0`) | 36 / 45 | 4,4 / 5,1 | 1,80 Go | 4,57 Go |

Ce qu'on en tire :
- **Le texte de D est identique à celui de A** (mêmes premiers mots, température 0) : le cache
  ne change pas la sortie. B, C et E diffèrent légèrement (calcul au processeur pour B et E,
  une couche hors cache pour C : arrondis différents, pas d'expert sauté).
- En D, le cache a servi 59 % des experts demandés et le direct I/O a lu **41,6 Gio** en une
  vingtaine de secondes (journal de llama.cpp) : de l'ordre de 2 Gio/s.
- **Direct I/O contre mmap, à configuration égale : 3 à 4 fois plus rapide** (D contre E),
  même avec un fichier que macOS pouvait garder en cache.
- Un modèle qui tient en mémoire reste bien plus rapide tel quel (A : 94 jetons/s, contre 15
  à 18) : le réglage ne doit servir qu'aux modèles qui ne tiennent pas.

Limites, à dire honnêtement :
- **Le cas qui compte n'est pas mesuré** : ici le modèle (3,3 Go) tenait dans la mémoire.
  C'est le chemin du code qui est mesuré, pas un vrai modèle plus gros que la mémoire.
- `F_NOCACHE` ne garantit pas que macOS n'ait pas servi certaines lectures depuis son cache ;
  le débit de 2 Gio/s est donc une borne, pas le débit du SSD.
- Les chiffres de mémoire mélangent pages du fichier (RSS) et mémoire propre (empreinte) ;
  sans manque de mémoire réel, ils ne disent pas ce que le système garderait sous pression.
- Comparaison avec LM Studio non faite (consigne : n'y charger aucun modèle) ; A est le même
  moteur que celui de LM Studio, en mmap.

## 4. L'essai décisif, tel que prévu (fait autrement : section 6)

Il demande environ 20 Go de disque libre (ici 10 à 12) :

1. llama.cpp b13267 ou plus récent (archive macOS arm64, empreinte de GitHub).
2. `Qwen/Qwen3-30B-A3B-GGUF`, `Qwen3-30B-A3B-Q4_K_M.gguf`, 18,6 Go, SHA-256
   `0d003f66…3c01aa8f5` : **c'est déjà le fichier que Helix épingle** pour le moteur ouvert
   (`llamaCpp.ts`). Apache 2.0.
3. Trois passages, LM Studio sans modèle chargé :
   - `llama-server -m … -ngl 99 -c 8192 -fa on` (mmap ordinaire : la référence attendue est
     de l'ordre de 2 jetons/s ou un refus) ;
   - `… -cmoe -lm mmap --moe-cache-mib 4500 --no-repack --no-warmup` (direct I/O automatique) ;
   - le même avec `--moe-cache-mib 3000`, pour voir la pente.
4. Noter jetons/s, empreinte, et surtout si le reste du Mac reste utilisable (pas d'échange
   massif en mémoire virtuelle : `vm_stat` avant et après).

Si l'on retrouve l'ordre de grandeur annoncé (8 à 10 jetons/s), l'intégration se justifie.

## 5. L'intégration proposée (faite, avec les écarts de la section 6)

Pas de nouveau moteur : le moteur ouvert existe, avec sa clé, son port, son empreinte, son
mode routeur (`modeles.ini`). Il suffit :

1. **Monter la version épinglée** de llama.cpp (b11146 → une construction ≥ b13267), avec les
   empreintes des deux archives macOS. À essayer d'abord sur un Mac Intel : c'est le seul où
   le moteur ouvert sert d'office, et 2 100 constructions séparent les deux versions.
2. **Un réglage** « Lecture depuis le SSD » (désactivé par défaut), dans les réglages du moteur :
   quand il est actif et qu'un modèle MoE du catalogue dépasse la mémoire disponible, sa section
   de `modeles.ini` reçoit `cpu-moe`, `load-mode = mmap`, `moe-cache-mib` (une part de la
   mémoire disponible, à régler par l'essai) et `no-repack`. Phrase à l'écran : « Pour des
   modèles plus gros que la mémoire ; plus lent qu'un modèle qui tient en mémoire. »
3. **La difficulté réelle** : sur un Mac à puce Apple, le moteur ouvert ne sert qu'avec
   `HELIX_MOTEUR=llamacpp`, et il coupe alors LM Studio (`llamaCppBase.ts`,
   `moteurOuvert`). Faire cohabiter les deux (LM Studio pour les modèles qui tiennent,
   llama.cpp pour le seul modèle lu depuis le SSD) est une décision d'architecture à prendre
   avec Medhi, pas un détail du réglage.
4. Ensuite : SECURITE.md (même surface que le moteur ouvert, rien de nouveau exposé : même
   clé, 127.0.0.1, `--offline`), contrôles dans `scripts/securite.mjs` (version et empreintes,
   réglage désactivé par défaut, options passées seulement aux modèles MoE), textes par `t()`
   et catalogues à 100 % dans les six langues, aide intégrée.

À surveiller avant de figer une version : l'état de `--moe-cache-mib auto` (PR 34056) et la
mise à jour de `docs/moe-cache.md` pour macOS.

## 6. Fait le 14/12/2026 : intégration et essai décisif

Medhi a demandé l'intégration sans attendre (« Utilise le meilleur »). Mesures complètes,
conditions et décisions : PROJET.md, « 14/12/2026 : lire un modèle plus gros que la
mémoire » ; sécurité : SECURITE.md § 82.

**Écarts avec le plan de la section 5 :**
- **Versions** : b13267 sur puce Apple, b13171 sur Mac Intel (pas de b13267 pour macOS x64 :
  ggml-org a retiré cette archive, PR 34402). b13171 n'a pas la lecture directe sous macOS,
  qui ne sert de toute façon qu'au réglage, proposé seulement sur puce Apple.
- **Cohabitation** (point 3) : tranchée ainsi. LM Studio reste le moteur des modèles qui
  tiennent ; le réglage ajoute une source « llama.cpp » à part (identifiants `disque/…`), un
  seul `llama-server` sans mode routeur, sur le port et avec la clé du moteur ouvert. Un seul
  gros modèle local à la fois : chaque côté vide l'autre avant de charger.
- **Modèles** : pas seulement ceux du catalogue. Tout GGUF à experts déjà sur la machine
  (dossier de LM Studio ou de Helix), plus gros que la mémoire, lu dans ses en-têtes.
- **Taille du cache** : réglée par l'essai. Compter la mémoire disponible comme llama.cpp
  (pages libres, de fichiers, purgeables) ou comme `vm_stat` (libres et inactives) la
  sous-estimait de moitié ou plus ; c'est le pourcentage de `memory_pressure`
  (`kern.memorystatus_level`) qui est retenu, moins 35 % de réserve. 15 % de réserve faisait
  échanger 1,8 Gio sur le disque sans rien gagner.

**Essai (gpt-oss 20B MXFP4, Mac M4 16 Go, b13267)** : tout en mémoire, la mémoire libre est
tombée à 7 % pendant le chargement (arrêté) ; experts sans cache 1,6 jeton/s une fois les pages
du fichier chassées ; cache de 3 Gio avec lecture directe 2,7 jetons/s, sans lecture directe
1,0 ; par le chemin de Helix 2,6 à 2,8 jetons/s, 40 % de mémoire libre au plus bas, rien
d'échangé. Même texte à température 0 partout où le modèle a répondu.

**Reste ouvert** : Qwen3 30B A3B (le cas de la section 4) ; un vrai Mac Intel ; des Mac de
24 Go et plus, où la réserve de 35 % est sans doute trop prudente ; `--moe-cache-mib auto`
(PR 34056), qui pourrait remplacer le calcul de Helix quand il sera fusionné et décrit pour
macOS.
