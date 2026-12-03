# Carnet de bord IA

Une ligne par ticket, remplie au fil de l'eau. Le ticket est le numéro de l'issue GitHub (`#N`).

Verdicts, toujours suivis de la raison :

- **accepté** : gardé tel quel
- **corrigé** : gardé après modification
- **rejeté** : jeté

Le temps « agent » est le temps de travail de l'IA lu dans le journal de session. Le temps humain (relecture comprise) est déclaré par la personne, « non mesuré » s'il n'a pas été relevé. Sans estimation déclarée, le temps estimé est celui de la taille de l'issue.

Autres outils déclarés par Maxime : Hermes Agent, un super-agent qui orchestre ses sessions Claude Code depuis sa passerelle Discord, et DeepSeek Flash v4.1 (dernière version) pour des revues croisées à bas coût, via OpenRouter (clé nommée « hop »).

| Ticket | Outil, modèle, effort | Ce que j'ai demandé | Verdict et raison | Temps estimé → réel | Commit ou PR |
|---|---|---|---|---|---|
| #1 | Claude Code, Opus 5.5, medium | Faire le point sur le dépôt, les issues et les PR, puis créer le carnet | Accepté, à confirmer par Maxime : commité sans modification, colonnes de l'énoncé reprises | 10-15 min → agent 2 min avec #2, humain non mesuré | #77 |
| #2 | Claude Code, Opus 5.5, medium | Rédiger `AGENTS.md` à partir de l'issue et de l'énoncé | Verdict à confirmer par Maxime, qui a fourni le coût, l'intégration et la fiabilité et validé la règle sur les données. L'IA avait écrit « plan étudiant gratuit » alors que « gratuit » n'avait pas été dit, retiré avant le commit | 30 min à 1 h (taille de l'issue) → agent 2 min avec #1, humain non mesuré | #78 |
| #3 | Claude Code, Sonnet 5.5, effort à compléter par Simon | Mettre en place Vitest et `npm test` | Verdict à compléter par Simon. Dépendance justifiée : Vitest plutôt que `node:test` pour le mode run/watch, les assertions et `it.each`, limitée au développement | À compléter par Simon | #64 |
| #10 | Claude Code, Opus 5.5, medium | Écrire les tests de caractérisation du panier, des codes promo et de la commande | Accepté, à confirmer par Maxime : commité sans modification, 63 tests verts, 10 modifications volontaires de `server.js` toutes détectées | 2 à 4 h (taille de l'issue) → agent 2 min avec la review de #63 à #67, humain non mesuré | #79 |
| #27 | Claude Code, Opus 5.5, medium | Corriger le tri par prix, test d'abord | Accepté, à confirmer par Maxime : commité sans modification, test vu rouge puis vert, 37 tests verts. Un second test figeait le même bug sans le signaler, trouvé en relançant la suite | 20 min → agent 1 min, humain non mesuré | #80 |
| Review #63 à #67 | Claude Code, Opus 5.5, medium | Relire les PR de Simon | Accepté, à confirmer par Maxime : le harnais dépend du `data/` local, prouvé en changeant un stock. Fausse alerte de l'IA sur #72 (« supprime la CI ») : elle avait lu une sortie tronquée, écartée en vérifiant les fichiers de la PR | non estimé → agent 2 min avec #10, humain non mesuré | commentaires sur les PR |
| #12 | Claude Code, Opus 5.5, medium | Extraire le calcul du panier dans une fonction pure testée | Verdict à confirmer par Maxime : 77 tests verts, 22 comparaisons identiques entre l'ancien et le nouveau code. Le harnais ne copiait pas `lib/`, vu par les tests | 1 à 2 h (taille de l'issue) → agent non relevé, humain non mesuré | #85 |
| #20 | Claude Code, Opus 5.5, medium | Empêcher un produit inexistant de faire tomber le serveur | Verdict à confirmer par Maxime : 12 tests vus rouges puis verts, 89 au total | 30 min à 1 h (taille de l'issue) → agent non relevé, humain non mesuré | #87 |
| #13 | Claude Code, Opus 5.5, medium | Relire le prix du panier côté serveur et valider la quantité | Verdict à confirmer par Maxime : 24 tests vus rouges puis verts, 126 au total. La borne de 99 est un choix de l'IA, à valider en groupe | 1 à 2 h (taille de l'issue) → agent non relevé, humain non mesuré | #88 |
| #28 | Claude Code, Opus 5.5, medium | Additionner les quantités du panier | Verdict à confirmer par Maxime : 130 tests verts. L'IA avait effacé deux tests en éditant le fichier (128 au lieu de 130 attendus), vu au compte des tests et corrigé avant le commit | < 30 min (taille de l'issue) → agent non relevé, humain non mesuré | #99 |
| #29 | Claude Code, Opus 5.5, medium | Un seul code promo, recalculé côté serveur | Verdict à confirmer par Maxime : 25 tests vus rouges puis verts, 144 au total | 30 min à 1 h (taille de l'issue) → agent non relevé, humain non mesuré | #100 |
| #30 | Claude Code, Opus 5.5, medium | Livraison gratuite dès 50 euros inclus, après remise | Verdict à confirmer par Maxime : règle décidée par le groupe, 5 tests vus rouges puis verts, 148 au total | 30 min à 1 h (taille de l'issue) → agent non relevé, humain non mesuré | #102 |
| #26 | Claude Code, Opus 5.5, medium | Afficher tous les montants avec deux décimales | Verdict à confirmer par Maxime : 18 tests vus rouges puis verts, 163 au total | 30 min à 1 h (taille de l'issue) → agent non relevé, humain non mesuré | #111 |
| #33 | Claude Code, Opus 5.5, medium | Contrôler le stock à l'ajout, à la commande et dans l'admin | Verdict à confirmer par Maxime : 19 tests vus rouges puis verts, 185 au total. Le plafond de 99 de #13 est remplacé par le stock | 1 à 2 h (taille de l'issue) → agent non relevé, humain non mesuré | #112 |
| Review #89 à #98 et #101 | Claude Code, Opus 5.5, medium | Relire les PR de Maël, dont sept par un sous-agent | Verdict à confirmer par Maxime : la fuite de #97 a été reproduite avant publication. Le premier script ne supprimait pas la commande et donnait un faux négatif, corrigé | non estimé → agent non relevé, humain non mesuré | commentaires sur les PR |
| #32 | Claude Code, Opus 5.5, medium | Afficher le prix TTC dans la recherche | Verdict à confirmer par Maxime : test vu rouge puis vert, 185 tests | < 30 min (taille de l'issue) → agent non relevé, humain non mesuré | #117 |
| #37 | Claude Code, Opus 5.5, medium | Numéroter les commandes sans doublon | Verdict à confirmer par Maxime : 3 tests vus rouges puis verts, 190 au total. Limite signalée dans la PR : supprimer la dernière commande libère son numéro | < 30 min (taille de l'issue) → agent non relevé, humain non mesuré | #118 |
| #40 | Claude Code, Opus 5.5, medium | Passer la TVA à 20 % | Verdict à confirmer par Maxime : 34 tests vus rouges puis verts, 194 au total. Taux de 20 % demandé par l'issue, prix HT inchangés, donc prix TTC un peu plus hauts (Modem : 23,80 € devient 23,88 €) | < 30 min (taille de l'issue) → agent non relevé, humain non mesuré | #119 |
| Synchronisation de #85 à #119 | Claude Code, Opus 5.5, medium | Reprendre `main` dans toute la pile après la fusion de #90 | Verdict à confirmer par Maxime : un test de #89 (stock en texte) a échoué après la fusion, inversé dans #112 car #33 l'enregistre en entier | non estimé → agent non relevé, humain non mesuré | #85 à #119 |
