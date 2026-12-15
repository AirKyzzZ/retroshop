# Rapport d'audit : MEGASHOP 2000, avant et après

> Les chiffres viennent de `AUDIT.md` (mesure finale du 2026-12-14 sur `main`, commit `dc4bf52`, #59).

Détail des mesures et des preuves : [`AUDIT.md`](AUDIT.md) (mesures avant et après, inventaire de
48 problèmes, reproductions rejouables avec `node scripts/repro-audit.js`). Ce rapport ne les
refait pas.

## 1. Le site audité

Boutique en ligne de 2004 : un seul fichier `server.js` (529 lignes), pages en tableaux HTML, aucun
test, mot de passe admin en dur. Constat de départ : une page catalogue de 5,7 Mo, des failles XSS,
un prix de panier lu dans un cookie, plusieurs requêtes capables d'arrêter le serveur.

## 2. Avant / après

| Mesure | Avant (`78ac78e`) | Après (`dc4bf52`) |
|---|---|---|
| Poids de l'accueil / du catalogue | 2062 Ko / 5884 Ko | 96 Ko / 161 Ko |
| Requêtes (accueil / catalogue) | 29 / 36 | 13 / 20 |
| LCP mobile simulé du catalogue | 34,5 s | 0,78 s |
| Lighthouse performance (catalogue mobile) | 75 | 100 |
| Lighthouse accessibilité | 43 à 45 | 100 |
| Lighthouse bonnes pratiques | 88 à 92 | 92 à 96 |
| Fichiers de test / tests | 0 / 0 | 38 / 582 |
| Couverture de `lib/` (instructions / branches) | sans objet | 97,95 % / 96,05 % |
| Lignes de `server.js` | 529 | 1293 |

Lecture : le gain de poids vient presque entièrement des images (#52) et de la compression (#57).
L'accessibilité passe à 100 grâce à #53, #54 et #56. `server.js` grossit : l'admin en POST avec
session (#15) et la limitation des essais (#14) ajoutent du code, et Prettier (#51) répartit
sur plusieurs lignes ce qui tenait sur une. Le découpage en modules (#46) n'est pas fait.
Chaque page affiche une requête en erreur (`/favicon.ico`, désormais en 404 depuis #39 ; il
répondait 200 avant).

## 3. Problèmes par gravité

« Corrigé » = correctif fusionné dans `main`, avec test.

| Gravité | Problèmes | Corrigés | Non traités |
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
- **#46, découpage de `server.js`** : ticket de taille L, qui touche tout le fichier. Le risque de
  régression était trop élevé juste avant le rendu, sans gain visible pour le client. Les calculs et
  les contrôles sont déjà sortis dans `lib/`.
- **#49, jeu de données d'exemple** : `data/` change encore quand on utilise le site. On peut déjà
  travailler sur une copie avec `DATA_DIR` (#45), et les tests ont leurs propres données.
- **#50, montants en centimes** : changer le format de stockage touche le panier, les commandes et
  l'administration. L'affichage est arrondi (#26), le stockage reste en nombres à virgule.

## 4. Limites de cet audit

- Les cas de l'inventaire ont été reproduits par un script écrit avec une IA. Simon en a rejoué
  douze à la main sur l'état initial (voir `AUDIT.md`) ; les autres reposent sur le script ou sur la
  lecture du code.
- Lighthouse mesure en simulation (réseau et processeur bridés) : les temps sont comparables entre
  eux, pas à un utilisateur réel.
- La couverture ne compte que les modules importés dans le process de test (`lib/`) ; `server.js`,
  lancé en process enfant, n'est pas couvert. Elle a été mesurée avec un outil installé dans une
  copie jetable, sans ajouter de dépendance au dépôt.
- La mesure a été faite avant #129, qui a corrigé 7 tests en échec sous Windows à cause des
  séparateurs de chemin. Les 582 tests passent maintenant sous Windows et sous Linux.
