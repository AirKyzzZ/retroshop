# Brief : comprendre RetroShop de bout en bout

À lire avant l'oral du 15 décembre, environ 15 minutes. Chacun de nous trois doit pouvoir expliquer **n'importe quelle partie** du dépôt, y compris celle des autres.

1. [L'oral en bref](#1-loral-en-bref)
2. [Le projet en une minute](#2-le-projet-en-une-minute)
3. [Ce qu'on a fait, dans l'ordre](#3-ce-quon-a-fait-dans-lordre)
4. [Comment le site marche](#4-comment-le-site-marche)
5. [Le code à savoir expliquer](#5-le-code-à-savoir-expliquer)
6. [Que se passe-t-il avec cette entrée ?](#6-que-se-passe-t-il-avec-cette-entrée-)
7. [Comment on a travaillé avec l'IA](#7-comment-on-a-travaillé-avec-lia)
8. [Ce qui n'est pas fait](#8-ce-qui-nest-pas-fait)
9. [Qui a fait quoi](#9-qui-a-fait-quoi)
10. [Avant d'entrer](#10-avant-dentrer)

## 1. L'oral en bref

**On ne présente rien.** Le professeur ouvre le dépôt, le carnet et l'application au hasard et pose des questions. On peut s'appuyer sur le dépôt, le carnet, le bilan ou un support.

La note : 10 points pour le livrable, 10 points pour l'oral (maîtrise du code, esprit critique envers l'IA, justification des choix, clarté des réponses).

| Question donnée en exemple par l'énoncé | Où trouver la réponse |
|---|---|
| Expliquez ce que fait cette fonction | [Section 5](#5-le-code-à-savoir-expliquer) |
| Quelle demande a produit ce code ? | `git blame`, puis le numéro `#N` du commit, puis la ligne `#N` de `CARNET.md` |
| Qu'avez-vous rejeté et pourquoi ? | [Section 7](#7-comment-on-a-travaillé-avec-lia) |
| Comment savez-vous que cela fonctionne ? | `npm test`, la CI, et les mesures d'`AUDIT.md` |
| Que se passe-t-il avec cette entrée ? | [Section 6](#6-que-se-passe-t-il-avec-cette-entrée-) |
| Qu'est-ce que l'IA a le plus mal fait ? | [Section 7](#7-comment-on-a-travaillé-avec-lia) |

Si on ne sait pas, on le dit et on ouvre le code. C'est mieux que d'inventer.

## 2. Le projet en une minute

MEGASHOP 2000 est une boutique en ligne écrite en 2004 que personne n'osait plus toucher. La mission : **la sauver sans la casser**, sans tout réécrire, en gardant l'historique Git.

Au départ : aucun test, le mot de passe admin `admin123` écrit dans le code, un prix de panier lu dans un cookie que le client pouvait modifier, et des requêtes toutes simples capables d'arrêter le serveur.

| | Avant | Après |
|---|---|---|
| Poids de la page catalogue | 5884 Ko | 161 Ko |
| Affichage du catalogue sur mobile (LCP simulé) | 34,5 s | 0,78 s |
| Accessibilité (Lighthouse) | 43 à 45 | 100 |
| Tests automatisés | 0 | 582 |
| Problèmes critiques ou hauts corrigés | | 12 sur 12 |
| Lignes de `server.js` | 529 | 1293 |

La dernière ligne est la plus gênante, il faut savoir l'expliquer : on a ajouté du code (sessions admin, validation, stock) et Prettier a réparti sur plusieurs lignes ce qui tenait sur une. Le découpage du fichier (#46) n'est pas fait.

## 3. Ce qu'on a fait, dans l'ordre

L'énoncé impose six étapes, on les a suivies.

1. **Mesurer.** `scripts/measure.js` relève le poids, les temps et les scores Lighthouse. `AUDIT.md` classe 48 problèmes par gravité.
2. **Poser un filet.** On a écrit des tests qui décrivent le site *tel qu'il était*, bugs compris. Un bug connu est marqué `current behaviour`.
3. **Corriger.** Un ticket par problème, avec un test rouge d'abord, puis vert. Quand on corrige un bug, on inverse son test `current behaviour`.
4. **Assainir.** Calculs et réglages sortis dans `lib/`, code mort supprimé, ESLint et Prettier.
5. **Moderniser.** Images compressées, affichage mobile, accessibilité, HTML5.
6. **Mesurer à nouveau.** Même script, même machine : voir `AUDIT.md` et `RAPPORT.md`.

## 4. Comment le site marche

Un seul programme Node.js, `server.js`, sans framework ni dépendance à l'exécution. Il reçoit la requête, lit des fichiers JSON et renvoie du HTML. Il n'y a pas de base de données.

```mermaid
flowchart LR
  N[Navigateur] -->|requête| S[server.js]
  S -->|"chemin autre que /"| F["public/ : images, CSS"]
  S -->|"/?page=..."| P[La page demandée]
  P --> L["lib/ : calculs et contrôles"]
  P <--> D["data/ : fichiers JSON"]
  P -->|HTML| N
```

| Fichier | Rôle |
|---|---|
| `server.js` | Reçoit les requêtes, choisit la page, construit le HTML |
| `lib/cart.js` | Calcule le panier : prix, remise, port, total, stock manquant |
| `lib/config.js` | Réglages : port, TVA 20 %, port à 5,90 €, offert dès 50 €, codes promo |
| `lib/validation.js` | Contrôle les formulaires de commande et du livre d'or |
| `lib/stockage.js` | Lit et écrit les fichiers JSON sans risque de fichier à moitié écrit |
| `lib/html.js` | `escapeHtml`, la protection contre les XSS |
| `lib/statique.js` | Empêche de sortir du dossier `public/` |
| `lib/cookies.js`, `lib/dates.js`, `lib/format.js` | Cookies, dates, montants à deux décimales |
| `data/` | Produits, commandes, livre d'or, compteur de visites |
| `test/` | 38 fichiers de tests |
| `support/` | Graphe 3D des tickets, indépendant du site |

### Passer une commande

```mermaid
sequenceDiagram
  participant C as Client
  participant S as server.js
  participant D as data/
  C->>S: Ajouter au panier
  S->>D: Le produit existe ? Assez de stock ?
  S-->>C: Cookie panier = id:quantité
  C->>S: Ouvrir le formulaire
  S-->>C: Formulaire avec un jeton à usage unique
  C->>S: Envoyer la commande
  S->>S: 1. jeton 2. saisie 3. panier 4. stock
  S->>D: Enregistre la commande, puis le stock
  S-->>C: Redirection vers la confirmation
```

Trois idées à retenir :

- **Le cookie ne contient que l'identifiant et la quantité.** Le prix est toujours relu dans `data/produits.json`.
- **Le jeton ne sert qu'une fois.** Un double clic ne crée pas deux commandes.
- **On redirige après l'envoi** (Post/Redirect/Get). Appuyer sur F5 recharge la confirmation, pas la commande.

### Se connecter à l'administration

Le mot de passe vient de la variable `ADMIN_PASSWORD`, sinon l'administration est désactivée. Il est envoyé par formulaire, jamais dans l'adresse. Le serveur ouvre une session d'une heure et donne un cookie que JavaScript ne peut pas lire. Chaque action exige en plus un jeton anti-CSRF, pour qu'un autre site ne puisse pas agir à notre place. Après 5 échecs depuis une même adresse IP, il faut attendre 15 minutes.

## 5. Le code à savoir expliquer

**`computeCart` (`lib/cart.js`)** : reçoit les lignes du cookie, les produits et le code promo. Elle ignore les lignes invalides, regroupe les doublons, calcule le sous-total TTC, applique la remise, puis le port sur le montant *après* remise. C'est une fonction pure : elle ne lit ni n'écrit rien, donc elle se teste facilement. Avant, ce calcul était copié à deux endroits (#12).

**`escapeHtml` (`lib/html.js`)** : remplace `& < > " '` par leur version HTML. Un message `<script>` s'affiche comme du texte au lieu de s'exécuter (#16, #17, #18, #86).

**`writeJson` (`lib/stockage.js`)** : écrit dans un fichier `.tmp`, puis le renomme. Si le serveur s'arrête pendant l'écriture, l'ancien fichier reste intact (#36).

**`consommerJeton` (`server.js`)** : vérifie qu'un jeton de formulaire existe, le supprime, et dit s'il avait moins de 2 heures. Le second envoi ne le trouve plus et reçoit une erreur 409 (#35).

**`memeSecret` (`server.js`)** : compare deux secrets en temps constant. Avec une comparaison ordinaire, le temps de réponse pourrait révéler combien de caractères sont justes. On compare des empreintes SHA-256 parce que `timingSafeEqual` exige deux valeurs de même longueur (#14).

**`connexion` et `actionAdmin` (`server.js`)** : la première gère le mot de passe et le blocage, la seconde vérifie la session et le jeton CSRF avant de toucher aux données (#15).

**`cheminStatique` (`lib/statique.js`)** : transforme une adresse en fichier de `public/`. Elle refuse les fichiers cachés et tout chemin qui sort du dossier (#23).

**`proteger` (`server.js`)** : entoure le traitement d'un `try/catch`. Une erreur imprévue donne une page 500 au lieu d'arrêter le site (#36).

**`startServer` (`test/helpers/server.js`)** : lance le vrai serveur sur une copie jetable du site, avec des données fixes. Les tests ne touchent jamais à `data/` (#8).

## 6. Que se passe-t-il avec cette entrée ?

Réponses vérifiées sur le site le 14 décembre.

| Entrée | Avant | Maintenant |
|---|---|---|
| Ajouter le produit 999, qui n'existe pas | Le serveur s'arrête | 404, produit inconnu |
| Ajouter une quantité `abc` ou `-1` | Acceptée | 400, quantité invalide |
| Ajouter plus que le stock | Stock négatif | 409, stock insuffisant |
| Cookie `panier=7:1:0.01` | Écran payé 0,01 € hors port | Prix du catalogue : 106,80 € |
| Chercher `(` | Le serveur s'arrête | Recherche normale |
| Chercher `<script>alert(1)</script>` | Le script s'exécute | Affiché comme du texte |
| Utiliser `NOEL10` onze fois | Total négatif | Un seul code : 106,80 € devient 96,12 € |
| Envoyer deux fois la même commande | Deux commandes | 303, puis 409 |
| Commander avec un panier vide | Commande à 5,90 € | 400, panier vide |
| Envoyer un message de 20 Ko au livre d'or | Accepté | 413, trop volumineux |
| Supprimer une commande par un lien admin | Supprimée, avec le mot de passe dans l'adresse | 405, il faut un formulaire |
| Se tromper 6 fois de mot de passe | Essais illimités | 401 cinq fois, puis 429 |
| Ouvrir une page inconnue | 200 | 404 |

Les codes : 400 saisie invalide, 401 mauvais mot de passe, 403 interdit, 404 introuvable, 405 mauvaise méthode, 409 conflit, 413 trop gros, 429 trop d'essais.

## 7. Comment on a travaillé avec l'IA

**Outil** : Claude Code, avec Opus 5.5 (Maxime, Maël) et Sonnet 5.5 (Simon). Les règles données à l'IA sont dans `AGENTS.md`.

**La boucle** : un ticket, une branche, un test qui échoue, le correctif, les tests verts, une PR relue par un autre membre, une ligne dans `CARNET.md`.

**Ses erreurs les plus parlantes**, et comment on les a vues :

| Erreur de l'IA | Comment on l'a vue |
|---|---|
| Un test de sécurité qui ne testait rien : les `\` disparaissaient de la chaîne (#47) | Relecture de Maël |
| Une faille XSS corrigée qui revient en résolvant un conflit (#15 sur #17) | Les tests de sécurité |
| Deux tests effacés en modifiant un fichier (#28) | 128 tests au lieu des 130 attendus |
| Un mauvais diagnostic : Chrome accusé, alors que la sortie du serveur n'était jamais lue (#6) | Le premier correctif ne changeait rien |
| Une promesse inventée dans la page Contact : « nous répondons sous 48h » (#41) | Relecture avant le commit |
| Des PR déclarées prêtes sans vérifier leur branche cible | Erreurs de GitHub à la fusion |

**Ce qu'on a écarté** : la promesse « sous 48h » (#41), la fausse alerte « cette PR supprime la CI » (#72), la reprise automatique de Chrome qui cachait la vraie cause (#6), et la limite de 99 articles choisie par l'IA, remplacée par le vrai stock (#13, puis #33).

**La leçon** : un test vert ne prouve rien tant qu'on ne l'a pas vu rouge, et une affirmation de l'IA se vérifie par une commande.

## 8. Ce qui n'est pas fait

L'énoncé n'oblige pas à tout traiter, mais il faut dire pourquoi.

| Ticket | Ce qui manque | Situation |
|---|---|---|
| #46 | Découper `server.js` | Gros changement, risqué juste avant le rendu. `lib/` en est le début |
| #49 | Séparer les données de démo | `data/` change quand on utilise le site. `DATA_DIR` permet déjà de travailler ailleurs |
| #50 | Stocker les prix en centimes | L'affichage est arrondi (#26), mais les calculs restent en nombres à virgule |
| #44 | HTTPS et carte bancaire | Dépend de l'hébergement et d'un prestataire |
| #25 | Données dans l'ancien historique Git | L'énoncé demande de garder l'historique, les données sont fictives |

**Les limites du code actuel**, à dire franchement si on nous pousse :

- Les sessions et les jetons sont en mémoire : redémarrer le serveur déconnecte l'administrateur.
- La commande est écrite avant le stock. Un arrêt entre les deux laisserait une commande sans stock mis à jour.
- Supprimer la dernière commande libère son numéro, qui sera réutilisé.
- Le blocage admin se fait par adresse IP. Derrière un proxy, tout le monde partagerait la même.
- Le nom et la description des produits ne sont pas échappés partout. Ils viennent de `data/produits.json`, que le site ne permet pas de modifier, sauf le stock.
- La couverture de 97,95 % ne concerne que `lib/`. `server.js` est testé par de vraies requêtes, mais sa couverture n'est pas mesurée.
- 7 tests échouent sous Windows à cause des chemins de fichiers. La CI tourne sous Linux et elle est verte.

## 9. Qui a fait quoi

| Membre | Thème | Tickets |
|---|---|---|
| **Maxime** | Panier, prix, stock, fiabilité des données | #1 #2 #10 #12 #13 #20 #26 #27 #28 #29 #30 #32 #33 #36 #37 #40 #62 #86 #124 |
| **Simon** | Mesures, CI, administration, images, mobile | #3 #4 #5 #6 #7 #8 #9 #14 #15 #25 #39 #44 #47 #52 #53 #55 #57 #59 #60 |
| **Maël** | XSS, validation, configuration, accessibilité, nettoyage | #11 #16 #17 #18 #19 #21 #22 #23 #24 #31 #34 #35 #38 #41 #42 #43 #45 #48 #51 #54 #56 #58 |

Le bilan (#61) est commun. **Pour réviser, lisez d'abord les tickets des deux autres** : ce sont ceux qu'on sait le moins expliquer.

## 10. Avant d'entrer

```sh
git switch main && git pull
npm ci
npm test                                  # site arrêté, 582 tests verts
ADMIN_PASSWORD='un-mot-de-passe' npm start
```

Dans un second terminal, pour le graphe des tickets : `cd support && npm ci && npm run dev`.

À garder ouverts : le site, la page admin connectée, `CARNET.md`, `AUDIT.md`, ce brief et le graphe. Chacun vérifie qu'il sait :

- [ ] raconter le parcours d'une commande sans regarder
- [ ] expliquer `computeCart`, `escapeHtml`, `consommerJeton` et `memeSecret`
- [ ] retrouver dans le carnet la demande qui a produit une ligne de code
- [ ] citer deux erreurs de l'IA et comment on les a vues
- [ ] dire pourquoi #46, #49 et #50 ne sont pas faits
