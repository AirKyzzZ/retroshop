# Audit de MEGASHOP 2000

## Avant : état initial

Mesures produites par `npm run measure` (`scripts/measure.js`) sur le dernier commit
avant nos changements. Le commit est extrait dans un dossier temporaire : le dossier
`data/` du dépôt n'est pas modifié (le script le vérifie).

- Date : 2026-12-03
- Commit mesuré : `78ac78e`
- Node : v22.21.0
- Machine : AMD Ryzen 5 Microsoft Surface (R) Edition, 12 threads, 15 Go, Windows_NT 10.0.26300
- Lighthouse 13.6.0, Chrome 158.0.0.0, médiane de 3 exécutions

### Lignes de code

| Fichier | Lignes |
|---|---|
| `public/css/style.css` | 135 |
| `public/css/style2.css` | 9 |
| `public/js/scripts.js` | 97 |
| `server.js` | 529 |

### Pages

| Page | Mode | Requêtes | dont en erreur | Poids transféré | FCP | LCP | Load observé |
|---|---|---|---|---|---|---|---|
| accueil | desktop | 29 | 0 | 2062 Ko | 0.28 s | 0.28 s | 0.13 s |
| accueil | mobile | 29 | 0 | 2062 Ko | 0.94 s | 0.94 s | 0.12 s |
| catalogue | desktop | 36 | 0 | 5884 Ko | 0.28 s | 2.77 s | 0.21 s |
| catalogue | mobile | 36 | 0 | 5884 Ko | 0.97 s | 34.50 s | 0.16 s |
| produit | desktop | 27 | 0 | 966 Ko | 0.28 s | 1.24 s | 0.12 s |
| produit | mobile | 27 | 0 | 966 Ko | 0.94 s | 6.52 s | 0.14 s |
| panier | desktop | 27 | 0 | 398 Ko | 0.28 s | 0.28 s | 0.12 s |
| panier | mobile | 27 | 0 | 398 Ko | 0.93 s | 0.93 s | 0.10 s |

### Lighthouse (score sur 100)

| Page | Mode | Performance | Accessibilité | Bonnes pratiques |
|---|---|---|---|---|
| accueil | desktop | 100 | 43 | 92 |
| accueil | mobile | 100 | 43 | 88 |
| catalogue | desktop | 85 | 43 | 92 |
| catalogue | mobile | 75 | 43 | 88 |
| produit | desktop | 97 | 45 | 92 |
| produit | mobile | 77 | 45 | 88 |
| panier | desktop | 100 | 45 | 92 |
| panier | mobile | 100 | 45 | 88 |

### Tests et avertissements

- Fichiers de test dans le commit : 0
- Avertissements Node après une première requête : aucun avec Node 22.21.0 ; avec Node 24.23.0, 1 avertissement `DEP0169` (`url.parse`), vérifié avec `SKIP_LIGHTHOUSE=1 npx -p node@24 node scripts/measure.js`

### Lecture des chiffres

- Le catalogue pèse environ 5,7 Mo (5884 Ko), presque entièrement des photos ; sur mobile
  simulé, son LCP atteint 34,5 s.
- L'accessibilité est le score le plus faible (43 a 45 sur 100).
- Les temps "FCP" et "LCP" sont simulés par Lighthouse (réseau et processeur bridés en
  mobile) ; "Load observé" est le temps réel en local, sans bride.
- Panier mesuré avec le cookie `1:1:29.7804|4:2:5.8604`.

## Après : état final

Mesures produites par `node scripts/measure.js dc4bf52` : même script, même machine et mêmes
conditions que « Avant », sur le dernier commit de `main` avec toutes les PR fusionnées.

- Date : 2026-12-14
- Commit mesuré : `dc4bf52`
- Node : v22.21.0
- Machine : AMD Ryzen 5 Microsoft Surface (R) Edition, 12 threads, 15 Go, Windows_NT 10.0.26300
- Lighthouse 13.6.0, Chrome 158.0.0.0, médiane de 3 exécutions

### Avant / après

| Mesure | Avant (`78ac78e`) | Après (`dc4bf52`) |
|---|---|---|
| Poids transféré, accueil | 2062 Ko | 96 Ko |
| Poids transféré, catalogue | 5884 Ko | 161 Ko |
| Poids transféré, fiche produit | 966 Ko | 77 Ko |
| Poids transféré, panier | 398 Ko | 68 Ko |
| Requêtes, accueil / catalogue / fiche / panier | 29 / 36 / 27 / 27 | 13 / 20 / 11 / 10 |
| LCP mobile simulé, catalogue | 34,50 s | 0,78 s |
| Lighthouse performance, catalogue mobile | 75 | 100 |
| Lighthouse accessibilité (8 mesures) | 43 à 45 | 100 |
| Lighthouse bonnes pratiques (8 mesures) | 88 à 92 | 92 à 96 |
| Fichiers de test | 0 | 38 |
| Tests | 0 | 582 |
| Couverture de `lib/` par les tests (instructions / branches) | sans objet | 97,95 % / 96,05 % |
| Avertissements Node (Node 22 et 24) | `DEP0169` avec Node 24 | aucun |

### Détail des pages

| Page | Mode | Requêtes | dont en erreur | Poids transféré | FCP | LCP | Load observé |
|---|---|---|---|---|---|---|---|
| accueil | desktop | 13 | 1 | 96 Ko | 0.22 s | 0.42 s | 0.11 s |
| accueil | mobile | 13 | 1 | 96 Ko | 0.77 s | 0.77 s | 0.13 s |
| catalogue | desktop | 20 | 1 | 161 Ko | 0.27 s | 0.51 s | 0.10 s |
| catalogue | mobile | 20 | 1 | 161 Ko | 0.78 s | 0.78 s | 0.07 s |
| produit | desktop | 11 | 1 | 77 Ko | 0.22 s | 0.40 s | 0.08 s |
| produit | mobile | 11 | 1 | 77 Ko | 0.82 s | 0.82 s | 0.15 s |
| panier | desktop | 10 | 1 | 68 Ko | 0.23 s | 0.38 s | 0.13 s |
| panier | mobile | 10 | 1 | 68 Ko | 0.86 s | 0.86 s | 0.20 s |

| Page | Mode | Performance | Accessibilité | Bonnes pratiques |
|---|---|---|---|---|
| accueil | desktop | 100 | 100 | 96 |
| accueil | mobile | 100 | 100 | 92 |
| catalogue | desktop | 100 | 100 | 96 |
| catalogue | mobile | 100 | 100 | 96 |
| produit | desktop | 100 | 100 | 96 |
| produit | mobile | 100 | 100 | 92 |
| panier | desktop | 100 | 100 | 96 |
| panier | mobile | 100 | 100 | 92 |

### Lignes de code

| Fichier | Avant | Après |
|---|---|---|
| `public/css/style.css` | 135 | 349 |
| `public/css/style2.css` | 9 | supprimé |
| `public/js/scripts.js` | 97 | supprimé |
| `server.js` | 529 | 1293 |

### Lecture des chiffres

- Le gain de poids vient des images (#52) et de la compression (#57) : le catalogue passe de
  5,7 Mo à 161 Ko, et son LCP mobile simulé de 34,5 s à 0,78 s.
- L'accessibilité passe de 43 à 45 à 100 sur les huit mesures (#53, #54, #56).
- **`server.js` grossit de 529 à 1293 lignes.** Une part vient du code ajouté (admin en POST avec
  session, validation, stock, pages), mais une autre du reformatage de Prettier (#51), qui
  répartit sur plusieurs lignes ce qui tenait sur une. Le découpage en modules (#46) n'est pas
  fait ; seuls `lib/cart.js`, `lib/config.js` et quelques autres sont sortis.
- Chaque page affiche **une requête en erreur** (0 avant) : `/favicon.ico`, désormais en 404
  depuis #39 alors qu'il répondait 200 à tout avant. Ce n'est pas une régression réelle.
- Le script ne compte que `server.js`, `style.css` et les scripts du navigateur : les fichiers
  de `lib/` ne sont pas dans le tableau des lignes.
- **Tests** : 582 tests, dont 575 passent sur la machine de mesure (Windows). Les 7 échecs sont
  des problèmes de portabilité des tests, pas du code : `path.resolve` et les séparateurs `\`
  de Windows dans `configuration.test.js` et `stockage.test.js`. L'intégration continue (Linux)
  est verte.
- **Couverture** : mesurée avec `@vitest/coverage-v8` installé dans une copie jetable de `main`
  (`--no-save`), aucune dépendance n'est ajoutée au dépôt. Elle ne porte que sur les modules
  importés dans le process de test (`lib/`) : `server.js`, lancé en process enfant par le
  harnais, n'est pas couvert.

## Inventaire des problèmes

Constats faits sur le commit `78ac78e`. Les numéros de ligne renvoient à ce commit.
La gravité reprend celle de l'issue quand elle en indique une ; sinon elle est
estimée selon l'impact (argent ou données, puis fonctionnement, puis confort ou dette).

Rejouer les reproductions : `node scripts/repro-audit.js` (chaque cas tourne sur une
copie neuve du site). Le cas #47 est ignoré avant Node 24 ; pour le rejouer :
`npx -p node@24 node scripts/repro-audit.js`.

**Statut de vérification :** les cas #13 à #24, #26 à #35, #37 à #43, #47 et #86 ont été
reproduits par ce script (rédigé avec une IA) le 2026-12-03.

**Vérification à la main (Simon, 2026-12-14) :** douze cas ont été rejoués à la main, sans le script,
sur l'état initial (`git worktree add ../retroshop-initial 78ac78e`, `node server.js`), et ont donné
le résultat décrit dans le tableau :

| Gravité | Cas rejoués à la main |
|---|---|
| Critique | #14 (vingt mots de passe faux sans blocage, `pass=admin123` lisible dans les logs) |
| Haute | #13 (cookie `7:1:0.01`, total de 5,91 €), #15 (suppression d'une commande par un simple GET), #16 et #18 (script restitué tel quel), #20 et #21 (serveur arrêté), #33 (stock à -97) |
| Moyenne | #26 (prix `29.780399999999997`), #28 (1 + 1 donne 11), #31 (date `14/11/126`) |
| Basse | #39 (page inconnue en 200) |

Les autres problèmes de l'inventaire n'ont pas été rejoués à la main : ils reposent soit sur le script
ci-dessus, soit sur la lecture du code (preuve `fichier:ligne`), comme l'indique la colonne « Reproduction ».

### Critique (1)

| Problème | Preuve | Reproduction | Issue |
|---|---|---|---|
| Mot de passe admin en dur, passé dans l'URL, écrit dans les logs, essais illimités | `server.js:16`, `:190`, `:481` | 20 essais faux sans aucun blocage ; `pass=admin123` visible dans la console | [#14](https://github.com/AirKyzzZ/retroshop/issues/14) |

### Haute (11)

| Problème | Preuve | Reproduction | Issue |
|---|---|---|---|
| Le prix du panier vient du cookie | `server.js:91`, `:322` | Cookie `panier=7:1:0.01` : total 5,91 € pour un écran à 106 € | [#13](https://github.com/AirKyzzZ/retroshop/issues/13) |
| Actions admin en GET avec le mot de passe | `server.js:485-496`, `:500` | Un simple GET supprime une commande | [#15](https://github.com/AirKyzzZ/retroshop/issues/15) |
| XSS stockée (livre d'or) | `server.js:445` | Message `<script>alert(1)</script>` restitué tel quel | [#16](https://github.com/AirKyzzZ/retroshop/issues/16) |
| XSS via la commande (confirmation et admin) | `server.js:409`, `:500` | Nom `<script>…` restitué dans les deux pages | [#17](https://github.com/AirKyzzZ/retroshop/issues/17) |
| XSS réfléchie (recherche) | `server.js:423` | `?page=recherche&mot=<script>…` | [#18](https://github.com/AirKyzzZ/retroshop/issues/18) |
| XSS réfléchie par la quantité ajoutée au panier | `server.js:289`, `:294`, `:324` | `?page=ajout&id=3&qte=<script>alert(1)</script>` : le script ressort tel quel dans `?page=panier` | [#86](https://github.com/AirKyzzZ/retroshop/issues/86) |
| Produit inexistant : le serveur s'arrête | `server.js:294` | `?page=ajout&id=999&qte=1` : `TypeError`, process arrêté | [#20](https://github.com/AirKyzzZ/retroshop/issues/20) |
| Recherche : regex construite avec la saisie | `server.js:421` | `?page=recherche&mot=(` : `SyntaxError`, process arrêté | [#21](https://github.com/AirKyzzZ/retroshop/issues/21) |
| Commandes perdues : crashs et écriture JSON non atomique | `server.js:35`, `:44`, `:458` | Constat dans le code ; les deux crashs ci-dessus tuent le process. Perte d'une écriture en cours non reproduite | [#36](https://github.com/AirKyzzZ/retroshop/issues/36) |
| Stock jamais vérifié, devient négatif | `server.js:271`, `:382` | Commande de 100 modems (3 en stock) : stock à -97 | [#33](https://github.com/AirKyzzZ/retroshop/issues/33) |
| Codes promo cumulables à l'infini | `server.js:344-351` | Remise de 160 % : total négatif | [#29](https://github.com/AirKyzzZ/retroshop/issues/29) |

### Moyenne (16)

| Problème | Preuve | Reproduction | Issue |
|---|---|---|---|
| Commande sans aucune validation | `server.js:368-406` | Commande sans nom ni adresse enregistrée | [#19](https://github.com/AirKyzzZ/retroshop/issues/19) |
| Commande avec panier vide | `server.js:368-406` | Commande sans ligne, total 5,90 € | [#35](https://github.com/AirKyzzZ/retroshop/issues/35) |
| Corps POST sans limite de taille | `server.js:370`, `:452` | Message de 5 Mo accepté et écrit sur disque | [#22](https://github.com/AirKyzzZ/retroshop/issues/22) |
| Quantités concaténées | `server.js:289` | 1 + 1 donne 11 | [#28](https://github.com/AirKyzzZ/retroshop/issues/28) |
| Prix non arrondis | `server.js:62-64` | Accueil : `29.780399999999997 €` | [#26](https://github.com/AirKyzzZ/retroshop/issues/26) |
| Tri par prix alphabétique | `server.js:240-245` | `tri=prix` : 17.90 avant 9.9 | [#27](https://github.com/AirKyzzZ/retroshop/issues/27) |
| Seuil de livraison gratuite incohérent | `server.js:15`, `:142`, `:330` | 45 € paie le port malgré le bandeau « 40 € » ; 51 € - 10 % ne le paie pas | [#30](https://github.com/AirKyzzZ/retroshop/issues/30) |
| TVA à 19,6 % | `server.js:12`, `:473` | 24,90 € HT affiché 29,78 € TTC | [#40](https://github.com/AirKyzzZ/retroshop/issues/40) |
| Date de commande fausse | `server.js:395`, `:457` | Date enregistrée `3/11/126` pour un 3 décembre 2026 | [#31](https://github.com/AirKyzzZ/retroshop/issues/31) |
| Identifiants de commande dupliqués | `server.js:394` | Supprimer la commande 1 puis commander : ids `2,3,3` | [#37](https://github.com/AirKyzzZ/retroshop/issues/37) |
| Accents cassés (UTF-8 / Latin-1) | `server.js:107-112`, `:372` | `nom=Ren%E9` stocké avec le caractère U+FFFD | [#38](https://github.com/AirKyzzZ/retroshop/issues/38) |
| Port, taux et chemins en dur, relatifs au dossier courant | `server.js:11-17`, `:21`, `:30` | Constat dans le code (le README impose de lancer depuis le dossier) | [#45](https://github.com/AirKyzzZ/retroshop/issues/45) |
| Photos et bannière surdimensionnées | `public/img/produits/*.jpg` (491 à 573 Ko), `banniere.png` (350 Ko) | Catalogue : 5884 Ko (voir « Avant ») | [#52](https://github.com/AirKyzzZ/retroshop/issues/52) |
| Pas de doctype ni de viewport, tableau fixe de 780 px | `server.js:125-140` | Lecture du HTML servi | [#53](https://github.com/AirKyzzZ/retroshop/issues/53) |
| Mise en page par tableaux, inutilisable sur mobile | `server.js:140-176` | Largeur fixe `WIDTH=780` | [#55](https://github.com/AirKyzzZ/retroshop/issues/55) |
| Accessibilité faible | `server.js:146-156` | Lighthouse accessibilité : 43 à 45 / 100 | [#56](https://github.com/AirKyzzZ/retroshop/issues/56) |

### Basse (18)

| Problème | Preuve | Reproduction | Issue |
|---|---|---|---|
| Cookies sans `HttpOnly`, aucun en-tête de sécurité | `server.js:103`, `:351` | `Set-Cookie: panier=…; path=/` | [#24](https://github.com/AirKyzzZ/retroshop/issues/24) |
| Fichiers inutiles servis | `server.js:200-214` | `/img/old/photo_vacances_2003.bmp` et `/old/frames.html` répondent 200 | [#23](https://github.com/AirKyzzZ/retroshop/issues/23) |
| Recherche en prix HT | `server.js:430` | Modem à 19,90 € en recherche, 23,80 € ailleurs | [#32](https://github.com/AirKyzzZ/retroshop/issues/32) |
| Compteur de visites incrémenté par les fichiers statiques | `server.js:188-189` | Deux fichiers statiques : compteur +2 | [#34](https://github.com/AirKyzzZ/retroshop/issues/34) |
| Pages introuvables en 200 | `server.js:514-524` | `?page=nexistepas` et `/son/fond.mid` répondent 200 | [#39](https://github.com/AirKyzzZ/retroshop/issues/39) |
| Formulaire de contact sans destinataire | `server.js:466` | Envoi : page « Erreur 404 » | [#41](https://github.com/AirKyzzZ/retroshop/issues/41) |
| Livre d'or sans validation | `server.js:454-458` | Message vide enregistré | [#42](https://github.com/AirKyzzZ/retroshop/issues/42) |
| Accueil : crash avec moins de 3 produits | `server.js:229-230` | Catalogue réduit à 2 produits : process arrêté | [#43](https://github.com/AirKyzzZ/retroshop/issues/43) |
| API dépréciées (`url.parse`, `escape`, `getYear`) | `server.js:77`, `:103`, `:184`, `:395` | Avertissement DEP0169 avec Node 24 (pas avec Node 22) | [#47](https://github.com/AirKyzzZ/retroshop/issues/47) |
| Fichiers et code morts | `OLD/`, `public/old/`, `public/img/old/`, `server.js:13` | Constat dans le dépôt | [#48](https://github.com/AirKyzzZ/retroshop/issues/48) |
| Données de démo et d'exécution mélangées | `data/compteur.txt`, `server.js:189` | `compteur.txt` versionné et réécrit à chaque requête | [#49](https://github.com/AirKyzzZ/retroshop/issues/49) |
| Calcul du panier (total, remise, port) écrit deux fois | `server.js:327-331`, `:387-391` | Constat dans le code : page panier et validation de commande | [#12](https://github.com/AirKyzzZ/retroshop/issues/12) |
| `server.js` monolithique | `server.js:183-526` | 529 lignes, un seul callback | [#46](https://github.com/AirKyzzZ/retroshop/issues/46) |
| Montants en flottants, prix en chaînes | `data/produits.json`, `server.js:62-64` | Cause de #26 et #27 | [#50](https://github.com/AirKyzzZ/retroshop/issues/50) |
| Ni linter ni formateur | `package.json` | Constat | [#51](https://github.com/AirKyzzZ/retroshop/issues/51) |
| Balises obsolètes et JavaScript IE | `server.js:138`, `:142`, `:156`, `:170` | Constat dans le code | [#54](https://github.com/AirKyzzZ/retroshop/issues/54) |
| Pas de cache ni de compression | `server.js:211` | Seul `Content-Type` est envoyé | [#57](https://github.com/AirKyzzZ/retroshop/issues/57) |
| Prix encore affichés en francs | `server.js:66-68`, `:254`, `:270`, `:332` | Constat | [#58](https://github.com/AirKyzzZ/retroshop/issues/58) |

### Connus, hors périmètre (2)

| Problème | Preuve | Reproduction | Issue |
|---|---|---|---|
| Données personnelles et ancien mot de passe dans l'historique Git | commits `ba2d29e`, `3547b90` | `git show ba2d29e:server.js` : `ADMIN_PASS = "test"` | [#25](https://github.com/AirKyzzZ/retroshop/issues/25) |
| Ni HTTPS ni paiement par carte | `server.js:6`, `:183`, `:226` | Serveur HTTP seul, paiement par chèque | [#44](https://github.com/AirKyzzZ/retroshop/issues/44) |

## Risques connus non traités

### Données personnelles et ancien mot de passe dans l'historique Git ([#25](https://github.com/AirKyzzZ/retroshop/issues/25))

- **Constat :** `data/commandes.json` (noms, e-mails, adresses) est commité depuis `3547b90`.
  L'ancien mot de passe admin `test` est visible dans `ba2d29e`, et son remplaçant dans les
  commits suivants.
- **Décision :** non traité. L'historique n'est pas réécrit.
- **Raison :** l'énoncé impose de conserver l'historique, et les données d'exemple sont fictives.
- **En production réelle :** changer le mot de passe (tout mot de passe passé par Git est
  considéré comme compromis), sortir `data/` du dépôt, purger l'historique et prévenir les
  personnes concernées.
- **Suite :** le remplacement des données par un jeu d'exemple séparé des données d'exécution est
  suivi dans [#49](https://github.com/AirKyzzZ/retroshop/issues/49).

### HTTPS et paiement par carte : hors périmètre ([#44](https://github.com/AirKyzzZ/retroshop/issues/44))

Les deux sont demandés dans `OLD/NOTES.txt`.

- **HTTPS — non traité.** Il dépend du déploiement (nom de domaine, certificat, hébergement), hors
  de portée du projet. Conséquence : le mot de passe admin, les cookies et les données de commande
  circulent en clair. **Piste :** un reverse proxy qui termine le TLS (Caddy ou nginx avec
  Let's Encrypt) devant le serveur Node, puis cookies `Secure` et en-tête
  `Strict-Transport-Security`.
- **Paiement par carte — non traité.** Un paiement réel demande un contrat avec un prestataire et
  des obligations PCI DSS. Le paiement par chèque est conservé. **Piste :** un prestataire de
  paiement avec page hébergée (Stripe Checkout, ou l'offre de la banque), pour que les numéros de
  carte ne passent jamais par le serveur.

## Images redimensionnées ([#52](https://github.com/AirKyzzZ/retroshop/issues/52))

| Fichier | Avant | Après |
|---|---|---|
| Photos produits (10) | 1000×750, 490 à 573 Ko chacune | 400×300 (×2 de l'affichage), JPEG qualité 80 (mozjpeg), 8 à 9 Ko |
| Bannière | PNG 1600×176, 350 Ko | WebP 1560×176 (×2 de 780×88), 50 Ko |

Conversion faite une fois avec `sharp` 0.34, hors du projet (aucune dépendance ajoutée). Les
originaux restent dans l'historique Git (`git show 78ac78e:public/img/produits/p1.jpg`).

Mesure avec `npm run measure -- HEAD` sur la branche de ce ticket, le 2026-12-03, même
machine et mêmes conditions que « Avant » (la compression de #57 est incluse) :

| Page et mode | Poids avant | Poids après | LCP avant | LCP après |
|---|---|---|---|---|
| accueil desktop | 2062 Ko | 115 Ko | 0.28 s | 0.28 s |
| accueil mobile | 2062 Ko | 115 Ko | 0.94 s | 0.93 s |
| catalogue desktop | 5884 Ko | 178 Ko | 2.77 s | 0.53 s |
| catalogue mobile | 5884 Ko | 178 Ko | 34.50 s | 2.23 s |
| produit desktop | 966 Ko | 96 Ko | 1.24 s | 0.51 s |
| produit mobile | 966 Ko | 96 Ko | 6.52 s | 1.85 s |
| panier desktop | 398 Ko | 89 Ko | 0.28 s | 0.28 s |
| panier mobile | 398 Ko | 89 Ko | 0.93 s | 0.94 s |

Le catalogue passe de 5884 Ko à 178 Ko. La requête en erreur désormais signalée par page
est `/favicon.ico`, qui n'existe pas et répond 404 depuis #39.

## Mise en page responsive ([#55](https://github.com/AirKyzzZ/retroshop/issues/55))

Les tableaux de présentation sont remplacés par grid et flexbox, et la navigation en boutons
image par du texte. Les tableaux restants sont des tableaux de données (panier, administration).

Dans Chrome en émulation mobile de 375 px, la largeur du document passe de 781 px (page
dézoomée) à 375 px sur les dix écrans vérifiés : accueil, catalogue, fiche produit, panier,
commande, recherche, livre d'or, contact, connexion et tableau de bord admin. Aucun
défilement horizontal, aucune erreur JavaScript.

Les trois colonnes s'empilent à partir de 780 px, la largeur du site. Vérifié sur accueil,
catalogue, fiche produit et panier à 375, 601, 640, 700, 780, 781, 800 et 1000 px : aucun
défilement horizontal, aucun prix du catalogue coupé (colonne de texte du catalogue : 166 px au
plus étroit).

| Page | Avant (375 px) | Après (375 px) |
|---|---|---|
| accueil | ![accueil avant](docs/captures/accueil-avant.png) | ![accueil après](docs/captures/accueil-apres.png) |
| catalogue | ![catalogue avant](docs/captures/catalogue-avant.png) | ![catalogue après](docs/captures/catalogue-apres.png) |
| panier | ![panier avant](docs/captures/panier-avant.png) | ![panier après](docs/captures/panier-apres.png) |

## Accessibilité de base (#56)

### Corrections

- `ALT` sur toutes les images : texte du bouton pour la navigation, nom du produit pour les
  photos, texte du badge pour les logos, `ALT=""` pour les images décoratives (spacer, panneau
  travaux).
- `LABEL` associé à chaque champ (commande, livre d'or, quantité, code promo, recherche, admin) ;
  le champ de stock de l'admin a un label lisible par les lecteurs d'écran seulement.
- `<HTML LANG="fr">`, lien d'évitement « Aller au contenu » visible au focus clavier, contour de
  focus de 3 px sur les liens et les champs.
- Contraste AA (4,5:1) du texte, ratios WCAG calculés par `test/accessibilite.test.js` :

| Texte | Fond | Avant | Après |
|---|---|---|---|
| erreurs `.rouge` | contenu `#003399` | `#ff0000` : 2,7 | `#ff9999` : 5,3 |
| bandeau et « promo du jour » blanc | `#ff0000` → `#b00000` | 4,0 | 7,4 |
| bandeau et « promo du jour » jaune | `#ff0000` → `#b00000` | 3,7 | 6,9 |
| lien survolé | jaune `#ffff00` | `#ff0000` : 3,7 | `#990000` : 8,3 |

Les autres couples (texte blanc, liens jaunes et orange, vert, gris du pied de page) passaient
déjà et sont vérifiés par le même test.

### Lighthouse accessibilité (score sur 100)

| Page | Avant (état initial, desktop) | Après |
|---|---|---|
| accueil | 43 | à mesurer |
| catalogue | 43 | à mesurer |
| produit | 45 | à mesurer |
| panier | 45 | à mesurer |

Colonne « Après » à remplir avec `npm run measure` (Lighthouse 13.6.0, même méthode que
l'état initial). Elle n'a pas été mesurée dans la session qui a fait #56 : le téléchargement
de Lighthouse par `npx` y était bloqué.
