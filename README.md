MEGASHOP 2000
=============

![tests](https://github.com/AirKyzzZ/retroshop/actions/workflows/test.yml/badge.svg)

Boutique en ligne d'informatique (materiel pas cher).

Pour lancer le site :

    node server.js

puis aller sur http://localhost:8080

ATTENTION : il faut lancer la commande DEPUIS le dossier du site, sinon il
ne trouve pas les fichiers data/ et ca plante.

Pages : accueil, catalogue, panier, commande, livre d'or, contact, recherche.
Administration
--------------

Le mot de passe est lu dans la variable d'environnement ADMIN_PASSWORD.
Sans elle, l'administration est desactivee.

Avec un fichier .env (copie de .env.example, jamais commite) :

    node --env-file=.env server.js

Ou pour une seule session :

    ADMIN_PASSWORD='un-mot-de-passe-long' npm start          (Linux, macOS)
    $env:ADMIN_PASSWORD='un-mot-de-passe-long'; npm start    (PowerShell)

Apres 5 echecs depuis la meme adresse IP, il faut attendre 15 minutes.

Le site est optimise pour Internet Explorer 6 en 800x600.

Sauvegardes : copier le dossier data/ de temps en temps (clef USB).

(voir aussi OLD/NOTES.txt)

Version 0.0.7 - FINALE

Plus touche depuis 2 ans. Si ca plante : redemarrer le PC.
