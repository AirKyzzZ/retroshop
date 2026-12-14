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

5. **Une fausse piste trop vite acceptée (#6, PR #68).** Le script de mesure échouait à la 24e
   exécution. L'IA a d'abord accusé Chrome et ajouté une reprise, sans effet. La vraie cause : la
   sortie du serveur n'était jamais lue, le tube se remplissait et bloquait le processus. Détectée
   parce que la reprise « corrigeait » le symptôme sans jamais le faire disparaître (ligne #6 du
   carnet). *Leçon : un correctif qui ne supprime pas la cause n'en est pas un.*
6. **Une fusion qui ferme les PR filles (Maxime, #87 et #99).** En fusionnant #87 avec suppression de
   la branche, GitHub a fermé #99 au lieu de la reporter sur `main` (même famille que le point 3).
   Détecté en relisant l'état de la PR après coup, réparé en restaurant la branche et en retargetant.
   *Leçon : retargeter les PR filles avant de fusionner le parent.*
7. **Une erreur que les tests ne voient pas (Maxime, #124).** Le minifieur CSS a fusionné
   `font-stretch` dans un raccourci `font` invalide, et toutes les tailles de titre sautaient.
   Vu sur capture, pas par les tests. *Leçon : un rendu visuel se vérifie à l'œil.*

## 3. Réponses aux 6 questions de l'annexe

Questions de l'énoncé (page « Modèles du carnet et du bilan »). Les réponses 2 et 4 sont les
sections 2 et 1 ci-dessus. Pour les autres, chacun répond pour soi. Les réponses de Simon ont été
rédigées avec l'IA à partir du carnet et des PR, puis doivent être relues par lui ; les éléments
entre parenthèses renvoient aux tickets qui les prouvent.

1. **Qu'est-ce que l'IA a le mieux fait, et pourquoi ?**
   - *Maxime :* les tests écrits avant les corrections. Un test vu rouge puis vert se vérifie
     facilement, donc on n'a pas à croire l'IA sur parole (#10 : 10 modifications volontaires de
     `server.js`, toutes détectées).
   - *Simon :* les tests de caractérisation (#9, 37 tests) et le script `repro-audit.js` : des
     tâches longues et répétitives dont le résultat se vérifie mécaniquement, le test passe ou non.
     Sa limite : en relecture, deux tests de #9 figeaient un bug sans le préfixe `current behaviour`.
   - *Maël :* à compléter.
3. **Qu'avez-vous décidé de ne jamais lui confier ?**
   - *Maxime :* la validation finale, les verdicts et les temps du carnet, et les secrets.
   - *Simon :* les verdicts et les temps humains du carnet, que `AGENTS.md` interdit d'inventer
     (mes 17 lignes sont confirmées par moi, et le temps est « non mesuré » plutôt qu'estimé), les
     secrets et les données personnelles dans un prompt, et la fusion d'une PR sans l'approbation
     d'un pair.
   - *Maël :* à compléter.
5. **Que changeriez-vous dans votre façon de lui demander les choses ?**
   - *Maxime :* demander la preuve (une commande et son résultat) plutôt qu'une affirmation, et
     éviter les longues piles de PR, qui nous ont coûté beaucoup de conflits.
   - *Simon :* demander la commande de vérification plutôt que le constat : l'IA a déclaré six PR
     « prêtes à fusionner » sans regarder leur branche cible, et trois de mes verdicts du carnet
     étaient mal classés jusqu'à ce que Maxime et Maël le relèvent. Et préférer des tickets
     indépendants aux piles : #73, #75 et #99 ont pris trois jours à fusionner.
   - *Maël :* à compléter.
6. **Y a-t-il des parties de votre dépôt que vous ne savez pas expliquer ? Lesquelles ?**
   - *Maxime :* à compléter après relecture du brief.
   - *Simon :* **à compléter par Simon.** Cette réponse ne peut venir que de lui.
   - *Maël :* à compléter.

## 4. Note sur l'usage de l'IA

Outil principal : Claude Code (Opus 5.5 et Sonnet 5.5 selon les lignes du carnet). Les niveaux
d'effort sont encore « à compléter » pour la plupart des lignes.

*Jugement d'ensemble à rédiger par l'équipe : ce que l'IA a accéléré, ce qu'elle a coûté en
relecture, ce qu'on ne lui délèguerait plus.*
