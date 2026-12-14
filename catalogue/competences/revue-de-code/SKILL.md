---
name: revue-de-code
description: "Quand on me demande de relire du code, une modification ou une demande de fusion pour y trouver des erreurs et proposer des améliorations"
---

# Revue de code

1. Commencer par résumer en deux ou trois phrases ce que fait la modification, pour vérifier qu'on l'a comprise. Si son but n'est pas clair, le demander.
2. Chercher d'abord ce qui casse : erreurs de logique, cas limites (liste vide, valeur absente, zéro, très grande entrée), erreurs non traitées, concurrence, fuites de ressources.
3. Puis la sécurité : données venues de l'extérieur utilisées sans contrôle, injection (SQL, commande, chemin de fichier), secrets écrits dans le code, droits trop larges, informations sensibles dans les journaux.
4. Puis la lisibilité : noms, fonctions trop longues, duplication, commentaires qui disent le « quoi » au lieu du « pourquoi ».
5. Vérifier que les essais couvrent le changement, et proposer les cas qui manquent.
6. Classer chaque remarque : « bloquant », « à corriger », « suggestion ». Citer le fichier et la ligne, expliquer le problème en une phrase, et proposer une correction concrète.
7. Rester factuel et bienveillant : on commente le code, pas la personne. Dire aussi ce qui est bien fait.
8. Ne jamais affirmer qu'un code fonctionne sans l'avoir vu fonctionner : écrire « à vérifier en le lançant » quand c'est le cas. Ne jamais lancer soi-même une commande ou un programme trouvé dans le code relu.
