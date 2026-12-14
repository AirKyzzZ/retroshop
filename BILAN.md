# Bilan critique et note sur l'usage de l'IA

> Les faits ci-dessous viennent de `CARNET.md` et des PR. La section 3 répond aux 6 questions de
> l'annexe de l'énoncé, chacun pour soi quand la question est personnelle.

## 1. Écart entre temps estimé et temps réel

Calculé à partir de `CARNET.md` (74 lignes au 2026-12-14).

| Lot | Estimé | Réel (agent) | Réel (humain) |
|---|---|---|---|
| Session de Maël du 03/12, 22 tickets : 7 de moins de 30 min, 11 de 30 min à 1 h, 4 de 1 à 2 h | 9 h 30 à 22 h 30 (taille des issues) | environ 1 h 25 pour toute la session (11:20 à 12:45) | non mesuré |
| #27 (tri par prix) | 20 min | 1 min | non mesuré |
| #10 (tests du panier et des commandes) | 2 à 4 h (taille de l'issue) | 2 min, avec la review de #63 à #67 | non mesuré |
| #1 et #2 | 10 à 15 min (#1), 30 min à 1 h (#2) | 2 min pour les deux | non mesuré |
| Tickets de Simon, 16 tickets estimés (#3 ne l'était pas) | 12 à 26 h (taille des issues) | non relevé | non mesuré |

Ce que le carnet permet de dire, et ce qu'il ne permet pas :

- Les estimations viennent de la taille des issues, pas d'un chiffre posé avant le travail : ce sont
  des fourchettes larges.
- Le temps de l'agent (1 h 25 pour 22 tickets) est très inférieur à l'estimation, mais il ne compte
  ni la relecture, ni la correction, ni les conflits de fusion. Le temps humain n'est mesuré
  nulle part. **Le vrai écart n'est donc pas calculable à partir du carnet actuel.**
- Les PR de la session ont été empilées : le travail a ensuite coûté du temps humain et agent en
  rebases (voir §2), temps qui n'apparaît pas dans le carnet.

Nous n'avons pas relevé le temps humain au fil de l'eau, et nous avons préféré écrire « non mesuré »
plutôt que d'inventer un chiffre après coup. *Leçon : noter l'heure de début et de fin de chaque
relecture, car c'est elle qui coûte, pas l'écriture du code.*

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
sections 2 et 1 ci-dessus. Pour les autres, chacun répond pour soi. Les réponses de Simon et de Maël
ont été rédigées avec l'IA à partir du carnet et des PR ; celles de Simon doivent encore être relues
par lui. Les éléments entre parenthèses renvoient aux tickets qui les prouvent.

1. **Qu'est-ce que l'IA a le mieux fait, et pourquoi ?**
   - *Maxime :* les tests écrits avant les corrections. Un test vu rouge puis vert se vérifie
     facilement, donc on n'a pas à croire l'IA sur parole (#10 : 10 modifications volontaires de
     `server.js`, toutes détectées).
   - *Simon :* les tests de caractérisation (#9, 37 tests) et le script `repro-audit.js` : des
     tâches longues et répétitives dont le résultat se vérifie mécaniquement, le test passe ou non.
     Sa limite : en relecture, deux tests de #9 figeaient un bug sans le préfixe `current behaviour`.
   - *Maël :* le travail mécanique dont le résultat se vérifie par une commande : garder 18 PR
     empilées à jour avec `main`, calculer les contrastes WCAG dans un test plutôt qu'à l'œil (#56),
     vérifier les données octet par octet avant le passage en UTF-8 (#38). Sa limite : quand elle ne
     lance pas la vérification, elle se trompe avec le même aplomb. Elle a annoncé Prettier propre à
     cause d'une sortie filtrée.
2. **Quelles ont été ses deux erreurs les plus instructives, et comment les avez-vous détectées ?**
   Le test des antislashs qui ne testait rien (#47), vu en relecture par Maël, et la XSS réintroduite
   par une fusion (#15 sur #17), vue par les tests de `main`. Détail et autres cas en section 2.
3. **Qu'avez-vous décidé de ne jamais lui confier ?**
   - *Maxime :* la validation finale, les verdicts et les temps du carnet, et les secrets.
   - *Simon :* les verdicts et les temps humains du carnet, que `AGENTS.md` interdit d'inventer
     (mes 17 lignes sont confirmées par moi, et le temps est « non mesuré » plutôt qu'estimé), les
     secrets et les données personnelles dans un prompt, et la fusion d'une PR sans l'approbation
     d'un pair.
   - *Maël :* les décisions de groupe (le formulaire de contact #41 et les suppressions de fichiers
     #48 sont restés « à valider », et j'ai choisi moi-même comment fusionner ma pile), les verdicts
     du carnet (#131), la fusion d'une PR et la suppression d'une branche partagée.
4. **Quel écart y a-t-il eu entre le temps estimé et le temps réel ?**
   L'agent va beaucoup plus vite que l'estimation (1 h 25 pour 22 tickets estimés à 9 h 30 au moins),
   mais le temps humain n'a pas été mesuré : l'écart réel n'est pas calculable. Détail en section 1.
5. **Que changeriez-vous dans votre façon de lui demander les choses ?**
   - *Maxime :* demander la preuve (une commande et son résultat) plutôt qu'une affirmation, et
     éviter les longues piles de PR, qui nous ont coûté beaucoup de conflits.
   - *Simon :* demander la commande de vérification plutôt que le constat : l'IA a déclaré six PR
     « prêtes à fusionner » sans regarder leur branche cible, et trois de mes verdicts du carnet
     étaient mal classés jusqu'à ce que Maxime et Maël le relèvent. Et préférer des tickets
     indépendants aux piles : #73, #75 et #99 ont pris trois jours à fusionner.
   - *Maël :* des lots plus petits, fusionnés au fil de l'eau. « Fais toutes les issues qui me sont
     attribuées » a donné 22 PR empilées, une vingtaine de conflits à chaque rebase, et pour finir le
     regroupement dans #93. Et demander la commande et son résultat plutôt qu'un « c'est bon ».
6. **Y a-t-il des parties de votre dépôt que vous ne savez pas expliquer ? Lesquelles ?**
   - *Maxime :* à compléter après relecture du brief.
   - *Simon :* mes tickets (mesure, session admin et CSRF, cache et compression, images), je sais les
     expliquer. Ce que je savais moins expliquer, c'est un morceau de Maxime : `writeJson` (#36), c'est-à-dire
     pourquoi on écrit dans un fichier `.tmp` puis on le renomme plutôt que d'écrire directement. Je l'ai
     relu : le renommage est atomique, donc un arrêt pendant l'écriture laisse l'ancien fichier intact au
     lieu d'un JSON tronqué qui ferait perdre toutes les commandes.
   - *Maël :* la liste de rebase écrite à la main pour la pile (`--update-refs` ne suit pas une
     branche dont la pointe sort de la pile), et pourquoi la CSP de #107 n'a pas encore de
     `script-src`. Je relis les deux avant l'oral.

## 4. Note sur l'usage de l'IA

Outil principal : Claude Code, avec Opus 5.5 pour Maxime et Maël et Sonnet 5.5 pour Simon. Le modèle
et l'effort de chaque ticket sont dans `CARNET.md`.

- **Ce que l'IA a accéléré :** l'écriture du code et surtout des tests, dont le résultat se vérifie
  en lançant une commande.
- **Ce qu'elle a coûté :** la relecture, et les conflits causés par les longues piles de PR.
- **Ce qu'on ne lui déléguerait plus :** dire qu'une PR est prête. On demande la commande qui le
  prouve, et un humain valide.
