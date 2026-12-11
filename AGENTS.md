# Instructions pour les agents IA

RetroShop (MEGASHOP 2000) est un site e-commerce de 2004 à sauver sans le casser.
L'IA propose, l'humain valide.

## Stack

- Node.js 22 (`^22.12.0`, voir `engines` dans `package.json`)
- Serveur `http` natif, aucune dépendance d'exécution
- Données dans des fichiers JSON (`data/`)
- Tests : Vitest, en dépendance de développement

## Commandes

- `npm ci` : installer
- `npm start` : lancer le site sur http://localhost:8080
- `npm test` : lancer les tests (arrêter le site avant, le port 8080 est partagé)

## Boucle de travail

1. Lire l'issue et le code concerné, puis proposer un plan.
2. Faire une seule modification, avec un test qui établit le problème.
3. Lancer `npm test` : tout doit être vert.
4. Un humain relit le diff en entier et sait l'expliquer.
5. Commiter, puis compléter `CARNET.md` et le commiter aussi (dans la même PR ou une PR `docs:`).

## Conventions

- Un ticket = une issue = une branche = une PR.
- Branches : `type/N-sujet`, par exemple `fix/27-tri-prix`.
- Commits conventionnels en français : `fix: trier les prix en nombres (#27)`.
- `main` est protégée : PR, approbation d'un pair, fusion en squash.
- Un test `current behaviour: ...` décrit un bug connu. Seul le ticket qui corrige ce bug l'inverse.
- Suivre le style du fichier modifié, sans reformatage hors sujet.

## Interdits

- Pas de réécriture complète du site, ni de réécriture de l'historique de `main`.
- Pas de commit qui casse le site.
- Pas de nouvelle dépendance sans accord du groupe, justifiée dans `CARNET.md`.
- Pas de secret ni de donnée personnelle dans un prompt ou dans le dépôt.
- Pas de modification de `data/` par les tests ou à la main. Un ticket qui porte sur les données est la seule exception.
- Pas de test affaibli ou supprimé pour obtenir du vert.
- Pas de temps ni de verdict inventé dans `CARNET.md`.

## Choix des outils IA

| Critère | Principal : Claude Code | Secours gratuit : Antigravity CLI (`agy`) |
|---|---|---|
| Coût | Abonnement Claude Ultra | Plan étudiant, avec de bonnes limites |
| Données | Aucun secret ni donnée personnelle, uniquement le code et les données fictives du dépôt | Même règle |
| Intégration | S'intègre très bien avec les meilleurs modèles d'Anthropic | CLI utilisable dans le terminal |
| Fiabilité | Le meilleur harnais, selon nous, pour travailler en autonomie | Accès à de bons modèles |
