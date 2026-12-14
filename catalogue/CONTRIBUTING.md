# Community skills catalogue

[English](#propose-a-skill) · [Français](#proposer-une-compétence)

## Propose a skill

A skill is a way of working written once and applied by the assistant when a request calls for
it: how to write meeting minutes, how to review a contract, how to plan a lesson. In Helix AI,
skills are **text only**. The catalogue accepts no script, no program and no binary, and a skill
never grants any permission or tool.

Every Helix AI version reads the catalogue as it was when that version was released (the
`v<version>` tag of this repository). Your skill appears in the app with the next release after
your pull request is merged. Before installing, people see the author, the licence, the
description and the full text.

### Folder layout

```
catalogue/competences/<id>/
  meta.json        name, description, author, licence, languages, version
  SKILL.md         the skill, in the first language listed in meta.json
  SKILL.en.md      one file per other language (SKILL.<language>.md)
  example.md       optional: up to three attached .md or .txt files (templates, examples)
```

- `<id>`: lowercase letters, digits and hyphens, 64 characters at most (`meeting-minutes`).
- Languages: `fr`, `en`, `zh`, `ja`, `es`, `de`, `ar`. One language is enough; more is welcome.

`meta.json`:

```json
{
  "nom": { "en": "Meeting minutes", "fr": "Compte rendu de réunion" },
  "description": { "en": "When I am asked for the minutes of a meeting...", "fr": "Quand on me demande..." },
  "auteur": "your-github-login",
  "licence": "MIT",
  "langues": ["en", "fr"],
  "version": "1.0.0"
}
```

`SKILL.md` (and each translation):

```markdown
---
name: <id>
description: "the same text as description.<language> in meta.json"
---

# The same text as nom.<language> in meta.json

1. The steps, in order.
2. What must never be done.
```

The header holds `name` and `description` only: `allowed-tools` or any other field is refused.

### Rules checked on every pull request

- Licence: **MIT or Apache-2.0** only. By proposing a skill you publish it under that licence,
  and you sign the project [CLA](../CLA.md) like any other contribution.
- Sizes: `SKILL.md` and each translation 16 KB at most (12,000 characters of instructions),
  attached files 20,000 characters, 96 KB per skill.
- Text only, valid UTF-8: no script (`.sh`, `.py`, `.js`...), no image, no binary, no sub-folder,
  no symbolic link.
- No link to an executable or an archive (`.exe`, `.sh`, `.dmg`, `.zip`...), no `javascript:`,
  `data:` or `file:` address, no "download then run" command (`curl ... | sh`).
- The index is up to date: run `node scripts/catalogue-index.mjs` (Node 24, no dependency) and
  add `catalogue/competences/index.json` to your pull request. It holds the SHA-256 fingerprint
  of every file; Helix AI checks each one before showing a skill.

Check locally before opening the pull request:

```
node scripts/catalogue-index.mjs
node scripts/catalogue-index.mjs --verifier
```

The automatic check does not judge the content. A maintainer reads every skill before merging:
it must be useful, honest, written for any organisation, and must not ask the assistant to bypass
the person's request or its safety rules.

## Proposer une compétence

Une compétence est une manière de faire écrite une fois, que l'assistant applique quand une
demande s'y prête : rédiger un compte rendu de réunion, relire un contrat, préparer un cours.
Dans Helix AI, une compétence n'est **que du texte**. Le catalogue n'accepte ni script, ni
programme, ni binaire, et une compétence ne donne jamais aucun droit ni aucun outil.

Chaque version de Helix AI lit le catalogue tel qu'il était à sa publication (le tag
`v<version>` de ce dépôt). Votre compétence apparaît dans l'application à la version qui suit la
fusion de votre pull request. Avant d'installer, chacun voit l'auteur, la licence, la description
et le texte complet.

### Le dossier

```
catalogue/competences/<identifiant>/
  meta.json        nom, description, auteur, licence, langues, version
  SKILL.md         la compétence, dans la première langue de meta.json
  SKILL.en.md      un fichier par autre langue (SKILL.<langue>.md)
  exemple.md       facultatif : jusqu'à trois fichiers joints .md ou .txt (modèles, exemples)
```

- `<identifiant>` : minuscules, chiffres et tirets, 64 caractères au plus (`compte-rendu-reunion`).
- Langues : `fr`, `en`, `zh`, `ja`, `es`, `de`, `ar`. Une seule suffit ; plusieurs, c'est mieux.

`meta.json` et `SKILL.md` suivent les modèles de la partie anglaise ci-dessus. Dans chaque
`SKILL.md`, `name` vaut l'identifiant, `description` reprend `description.<langue>` de
`meta.json`, et le titre `# …` reprend `nom.<langue>`. L'en-tête ne porte que `name` et
`description` : `allowed-tools` ou tout autre champ est refusé.

### Ce qui est vérifié à chaque pull request

- Licence : **MIT ou Apache-2.0** seulement. En proposant une compétence, vous la publiez sous
  cette licence, et vous signez le [CLA](../CLA.md) du projet comme pour toute contribution.
- Tailles : `SKILL.md` et chaque traduction 16 Ko au plus (12 000 caractères de manière de
  faire), fichiers joints 20 000 caractères, 96 Ko par compétence.
- Du texte seulement, en UTF-8 valide : aucun script (`.sh`, `.py`, `.js`…), aucune image, aucun
  binaire, aucun sous-dossier, aucun lien symbolique.
- Aucun lien vers un exécutable ou une archive (`.exe`, `.sh`, `.dmg`, `.zip`…), aucune adresse
  `javascript:`, `data:` ou `file:`, aucune commande « télécharger puis lancer » (`curl … | sh`).
- L'index est à jour : lancez `node scripts/catalogue-index.mjs` (Node 24, sans dépendance) et
  ajoutez `catalogue/competences/index.json` à la pull request. Il porte l'empreinte SHA-256 de
  chaque fichier ; Helix AI vérifie chacune avant de montrer une compétence.

Pour vérifier sur votre poste avant d'ouvrir la pull request :

```
node scripts/catalogue-index.mjs
node scripts/catalogue-index.mjs --verifier
```

Le contrôle automatique ne juge pas le contenu. Une personne qui maintient le projet lit chaque
compétence avant de la fusionner : elle doit être utile, honnête, écrite pour n'importe quelle
organisation, et ne jamais demander à l'assistant de passer outre la demande de la personne ou
ses règles de sécurité.
