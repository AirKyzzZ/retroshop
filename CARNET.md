# Carnet de bord IA

Une ligne par ticket, remplie au fil de l'eau. Le ticket est le numéro de l'issue GitHub (`#N`).

Verdicts, toujours suivis de la raison :

- **accepté** : gardé tel quel
- **corrigé** : gardé après modification
- **rejeté** : jeté

Le temps « agent » est le temps de travail de l'IA lu dans le journal de session. Le temps humain (relecture comprise) est déclaré par la personne.

| Ticket | Outil, modèle, effort | Ce que j'ai demandé | Verdict et raison | Temps estimé → réel | Commit ou PR |
|---|---|---|---|---|---|
| #1 | Claude Code, Opus 5.5, medium | Faire le point sur le dépôt, les issues et les PR, puis créer le carnet | Accepté, à confirmer par Maxime : commité sans modification, colonnes de l'énoncé reprises | 10-15 min → agent 2 min avec #2, humain à compléter | #77 |
| #2 | Claude Code, Opus 5.5, medium | Rédiger `AGENTS.md` à partir de l'issue et de l'énoncé | À compléter par Maxime : colonne Claude Code et ligne Données manquantes. L'IA avait écrit « plan étudiant gratuit » alors que « gratuit » n'avait pas été dit, retiré avant le commit | À compléter → agent 2 min avec #1, humain à compléter | #78 |
| #3 | Claude Code, Sonnet 5.5 (trailer du commit), effort à compléter par Simon | Mettre en place Vitest et `npm test` | Verdict à compléter par Simon. Dépendance justifiée : Vitest plutôt que `node:test` pour le mode run/watch, les assertions et `it.each`, limitée au développement | À compléter par Simon | #64 |
| #10 | Claude Code, Opus 5.5, medium | Écrire les tests de caractérisation du panier, des codes promo et de la commande | Accepté, à confirmer par Maxime : commité sans modification, 63 tests verts, 10 modifications volontaires de `server.js` toutes détectées | À compléter → agent 2 min avec la review de #63 à #67, humain à compléter | #79 |
| #27 | Claude Code, Opus 5.5, medium | Corriger le tri par prix, test d'abord | Accepté, à confirmer par Maxime : commité sans modification, test vu rouge puis vert, 37 tests verts. Un second test figeait le même bug sans le signaler, trouvé en relançant la suite | 20 min → agent 1 min, humain à compléter | #80 |
| Review #63 à #67 | Claude Code, Opus 5.5, medium | Relire les PR de Simon | Accepté, à confirmer par Maxime : le harnais dépend du `data/` local, prouvé en changeant un stock. Fausse alerte de l'IA sur #72 (« supprime la CI ») : elle avait lu une sortie tronquée, écartée en vérifiant les fichiers de la PR | Non estimé → agent 2 min avec #10, humain à compléter | commentaires sur les PR |
| #4 | Claude Code, Sonnet 5.5, effort à compléter | Ajouter un `.gitignore` | Verdict à compléter par Simon. La description de PR demandait une fusion en merge commit, que le ruleset de `main` interdit (squash seul) : signalé à la fusion, description corrigée | < 30 min (taille de l'issue) → à compléter | #63 |
| #5 | Claude Code, Sonnet 5.5, effort à compléter | Lancer les tests en CI à chaque push et PR | Verdict à compléter par Simon. En relecture, AirKyzzZ a vu que la CI tournait deux fois par PR : `push` limité à `main` | 30 min à 1 h (taille de l'issue) → à compléter | #65 |
| #8 | Claude Code, Sonnet 5.5, effort à compléter | Écrire le harnais qui lance le serveur sur une copie de `data/` | Verdict à compléter par Simon. En relecture, AirKyzzZ a montré que les tests dépendaient du `data/` local : jeu de données fixe ajouté dans `test/fixtures/` | 1 à 2 h (taille de l'issue) → à compléter | #66 |
| #9 | Claude Code, Sonnet 5.5, effort à compléter | Écrire les tests de caractérisation des pages GET | Verdict à compléter par Simon. 37 tests verts à l'écriture. En relecture, deux tests figeaient un bug sans le préfixe `current behaviour` (tri combiné, casse de la recherche) | 1 à 2 h (taille de l'issue) → à compléter | #67 |
| #6 | Claude Code, Sonnet 5.5, effort à compléter | Mesurer l'état initial avec un script reproductible | Verdict à compléter par Simon. Le script échouait à la 24e exécution : l'IA a d'abord accusé Chrome et ajouté une reprise, sans effet. Vraie cause : la sortie du serveur n'était jamais lue et le tube se remplissait | 1 à 2 h (taille de l'issue) → à compléter | #68 |
| #7 | Claude Code, Sonnet 5.5, effort à compléter | Inventorier les problèmes par gravité dans `AUDIT.md` | Verdict à compléter par Simon. 29 cas sur 30 reproduits par script avec Node 22, le 30e (DEP0169) avec Node 24. Vérification à la main encore à faire | 1 à 2 h (taille de l'issue) → à compléter | #69 |
| #25 | Claude Code, Sonnet 5.5, effort à compléter | Documenter les données présentes dans l'historique Git | Verdict à compléter par Simon. Partiel : le remplacement de `data/commandes.json` relève de #49 | < 30 min (taille de l'issue) → à compléter | #70 |
| #44 | Claude Code, Sonnet 5.5, effort à compléter | Documenter HTTPS et paiement par carte comme hors périmètre | Verdict à compléter par Simon. Documentation seule | < 30 min (taille de l'issue) → à compléter | #71 |
| #39 | Claude Code, Sonnet 5.5, effort à compléter | Répondre 404 aux pages et fichiers inconnus | Verdict à compléter par Simon. Test `current behaviour` inversé, 41 tests verts | < 30 min (taille de l'issue) → à compléter | #72 |
| #47 | Claude Code, Sonnet 5.5, effort à compléter | Remplacer les API dépréciées | Verdict à compléter par Simon. 52 tests verts avec Node 22 et 24. Le mois des dates reste faux (#31) | 30 min à 1 h (taille de l'issue) → à compléter | #73 |
| #14 | Claude Code, Sonnet 5.5, effort à compléter | Sortir le mot de passe admin du code et des logs, limiter les essais | Verdict à compléter par Simon. 66 tests verts | 1 à 2 h (taille de l'issue) → à compléter | #74 |
| #15 | Claude Code, Sonnet 5.5, effort à compléter | Connexion admin en POST avec session et jeton anti-CSRF | Verdict à compléter par Simon. 69 tests verts. La XSS du tableau de bord (#17) reste ouverte | 2 à 4 h (taille de l'issue) → à compléter | #75 |
| #57 | Claude Code, Sonnet 5.5, effort à compléter | Ajouter cache et compression aux fichiers statiques | Verdict à compléter par Simon. 82 tests verts | 30 min à 1 h (taille de l'issue) → à compléter | #76 |
| #52 | Claude Code, Sonnet 5.5, effort à compléter | Redimensionner et compresser les images | Verdict à compléter par Simon. Images comparées côte à côte avant commit ; catalogue de 5884 Ko à 178 Ko | 30 min à 1 h (taille de l'issue) → à compléter | #81 |
| #53 | Claude Code, Sonnet 5.5, effort à compléter | Ajouter doctype, langue et viewport | Verdict à compléter par Simon. 110 tests verts. Le mode standard ajoute de l'espace sous la bannière et dans le menu, repris par #55 | 1 à 2 h (taille de l'issue) → à compléter | #82 |
| #55 | Claude Code, Sonnet 5.5, effort à compléter | Mise en page responsive sans tableaux de présentation | Verdict à compléter par Simon. 122 tests verts. Les tests passaient alors que les captures montraient des montants coupés à 375 px : corrigé après relecture visuelle | 2 à 4 h (taille de l'issue) → à compléter | #83 |
