# Rapport d'audit : MEGASHOP 2000, avant et après

> **Brouillon (#60).** Les chiffres « après » viennent d'une mesure provisoire, faite sur une
> branche qui regroupe les PR de Simon (commit `745fa5a`). Ils sont à remplacer par la mesure
> de #59, faite sur `main` une fois toutes les PR fusionnées. Les statuts sont ceux du
> 2026-12-09 ; la plupart des correctifs sont encore dans des PR ouvertes.

Détail des mesures et des preuves : [`AUDIT.md`](AUDIT.md) (mesures, inventaire de 48 problèmes,
reproductions rejouables avec `node scripts/repro-audit.js`). Ce rapport ne les refait pas.

## 1. Le site audité

Boutique en ligne de 2004 : un seul fichier `server.js` (529 lignes), pages en tableaux HTML, aucun
test, mot de passe admin en dur. Constat de départ : une page catalogue de 5,7 Mo, des failles XSS,
un prix de panier lu dans un cookie, plusieurs requêtes capables d'arrêter le serveur.

## 2. Avant / après

| Mesure | Avant (`78ac78e`) | Après (provisoire) |
|---|---|---|
| Poids de l'accueil / du catalogue | 2062 Ko / 5884 Ko | 98 Ko / 161 Ko |
| Requêtes (accueil) | 29 | 15 |
| LCP mobile du catalogue (simulé) | 34,5 s | 0,98 s |
| Lighthouse performance (mobile, catalogue) | 75 | 100 |
| Lighthouse accessibilité | 43 à 45 | 62 à 69 |
| Lighthouse bonnes pratiques | 88 à 92 | 92 à 96 |
| Fichiers de test | 0 | 14 (197 tests) |
| Lignes de `server.js` | 529 | 742 |

Lecture : le gain de poids vient presque entièrement des images (#52) et de la compression (#57).
`server.js` grossit parce que l'admin en POST avec session (#15) et la limitation des essais (#14)
ajoutent du code ; le découpage en modules (#46) n'est pas fait. L'accessibilité reste sous 70 dans
cette mesure, qui n'inclut pas encore la PR #56. Chaque page affiche une requête en erreur
(`/favicon.ico`, désormais en 404 depuis #39 ; il répondait 200 avant).

## 3. Problèmes par gravité

« Corrigé » = correctif écrit et testé. Il est fusionné dans `main` ou dans une PR encore ouverte.

| Gravité | Problèmes | Avec correctif | Non traités |
|---|---|---|---|
| Critique | 1 | 1 (#14) | 0 |
| Haute | 11 | 11 (#13 #15 #16 #17 #18 #20 #21 #29 #33 #36 #86) | 0 |
| Moyenne | 16 | 16 | 0 |
| Basse | 18 | 15 | 3 (#46, #49, #50) |
| Hors périmètre | 2 | 0 | 2 (#25, #44) |

**Non traités, avec la raison**

- **#25, historique Git** : l'énoncé impose de conserver l'historique et les données sont fictives
  (voir `AUDIT.md`, « Risques connus non traités »).
- **#44, HTTPS et paiement par carte** : dépend du déploiement et d'un prestataire de paiement
  (voir `AUDIT.md`).
- **#46, découpage de `server.js`** : *raison à confirmer par l'équipe.* Piste : ticket taille L,
  priorité « should », risque de régression élevé sans gain visible pour le client.
- **#49, jeu de données d'exemple** : *raison à confirmer.* `data/compteur.txt` est toujours réécrit
  à l'exécution.
- **#50, montants en centimes** : *raison à confirmer.* Priorité « could » ; #26 règle l'affichage
  sans changer le stockage.

## 4. Limites de cet audit

- Les cas de l'inventaire ont été reproduits par un script écrit avec une IA ; la relecture à la
  main par un membre de l'équipe reste à faire (voir `AUDIT.md`).
- Lighthouse mesure en simulation (réseau et processeur bridés) : les temps sont comparables entre
  eux, pas à un utilisateur réel.
- La couverture de test ne compte que les modules importés dans le process de test ; `server.js`,
  lancé en process enfant, n'est pas couvert.
