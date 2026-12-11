# Bilan critique et note sur l'usage de l'IA

> **Brouillon (#61).** Les faits ci-dessous viennent de `CARNET.md` et des PR. Les réponses aux
> 6 questions de l'annexe de l'énoncé et les jugements personnels restent à rédiger par l'équipe :
> l'énoncé n'est pas dans le dépôt, donc les questions ne sont pas reprises ici.

## 1. Écart entre temps estimé et temps réel

Calculé à partir de `CARNET.md` (33 lignes au 2026-12-09).

| Lot | Estimé | Réel (agent) | Réel (humain) |
|---|---|---|---|
| Session de Maël du 03/12, 22 tickets : 7 de moins de 30 min, 11 de 30 min à 1 h, 4 de 1 à 2 h | 9 h 30 à 22 h 30 (taille des issues) | environ 1 h 25 pour toute la session (11:20 à 12:45) | non mesuré |
| #27 (tri par prix) | 20 min | 1 min | à compléter |
| #1 et #2 | 10 à 15 min (#1) | 2 min pour les deux | à compléter |
| Tickets de Simon (#3 à #9, #14, #15, #25, #39, #44, #47, #52, #53, #55, #57) | à compléter | à compléter | à compléter |

Ce que le carnet permet de dire, et ce qu'il ne permet pas :

- Les estimations viennent de la taille des issues, pas d'un chiffre posé avant le travail : ce sont
  des fourchettes larges.
- Le temps de l'agent (1 h 25 pour 22 tickets) est très inférieur à l'estimation, mais il ne compte
  ni la relecture, ni la correction, ni les conflits de fusion. Le temps humain n'est mesuré
  nulle part. **Le vrai écart n'est donc pas calculable à partir du carnet actuel.**
- Les PR de la session ont été empilées : le travail a ensuite coûté du temps humain et agent en
  rebases (voir §2), temps qui n'apparaît pas dans le carnet.

À faire : chaque membre complète ses lignes « humain » (relecture comprise) ; l'écart se calcule
ensuite ligne par ligne.

## 2. Erreurs de l'IA les plus instructives, et comment elles ont été détectées

Toutes sont tirées des PR, pas reconstituées.

1. **Un test qui ne testait rien (#47, PR #73).** Le cas `'/img\\..\\..\\server.js'` était écrit dans
   une chaîne JS normale : les antislashs disparaissaient et le test passait sans rien vérifier.
   Détecté par la relecture de Maël (vérifié avec `node -e`), corrigé avec `String.raw`.
   *Leçon : un test vert ne prouve rien tant qu'on ne l'a pas vu rouge.*
2. **Une faille réintroduite par une fusion (#15 sur #17).** En rebasant l'admin en POST sur
   `main`, la nouvelle fonction `pageAdmin` remplaçait le code dont #17 avait échappé les champs :
   la XSS revenait. Détectée par les tests XSS de `main` une fois réécrits pour le POST. Un
   premier remplacement automatique n'avait en plus échappé qu'une partie des champs (le nom du
   client était passé), ce que les mêmes tests ont signalé.
   *Leçon : après chaque résolution de conflit, relancer les tests de sécurité, pas seulement
   vérifier que le code compile.*
3. **Un état supposé sans vérification (PR empilées).** L'IA a déclaré six PR « prêtes à
   fusionner » sans regarder leur branche cible. Trois ont été fusionnées dans des branches
   intermédiaires au lieu de `main`. Rien n'a été perdu, mais la pile a dû être reconstruite.
   Détectée par les erreurs de l'API GitHub (« base branch no longer exists »).
   *Leçon : faire vérifier les faits (base, CI, approbations) par une commande, pas par
   mémoire de la conversation.*
4. **Tests de `main` écrits pour l'ancien comportement.** Plusieurs tests de caractérisation
   figeaient le défaut (`admin123` en dur, année depuis 1900). Les correctifs les ont fait
   échouer, ce qui est voulu : ils ont servi de liste de ce qui change.

## 3. Réponses aux 6 questions de l'annexe

*À rédiger par l'équipe, avec des exemples du carnet (1 à 2 phrases chacune).*

1. *(question à reporter)*
2. *(question à reporter)*
3. *(question à reporter)*
4. *(question à reporter)*
5. *(question à reporter)*
6. *(question à reporter)*

## 4. Note sur l'usage de l'IA

Outil principal : Claude Code (Opus 5.5 et Sonnet 5.5 selon les lignes du carnet). Les niveaux
d'effort sont encore « à compléter » pour la plupart des lignes.

*Jugement d'ensemble à rédiger par l'équipe : ce que l'IA a accéléré, ce qu'elle a coûté en
relecture, ce qu'on ne lui délèguerait plus.*
