MEGASHOP 2000
=============

![tests](https://github.com/AirKyzzZ/retroshop/actions/workflows/test.yml/badge.svg)

Boutique en ligne d'informatique (materiel pas cher).

Pour lancer le site :

    node server.js

puis aller sur http://localhost:8080

La commande peut etre lancee depuis n'importe quel dossier. Variables
d'environnement facultatives :

- `PORT` : port d'ecoute (defaut 8080)
- `DATA_DIR` : dossier des donnees (defaut `data/` du site)

Les autres reglages (TVA, frais de port, codes promo...) sont dans
`lib/config.js`.

Pages : accueil, catalogue, panier, commande, livre d'or, contact, recherche.
Administration : voir avec Jean-Michel.

Le site est optimise pour Internet Explorer 6 en 800x600.

Sauvegardes : copier le dossier data/ de temps en temps (clef USB).

(voir aussi OLD/NOTES.txt)

Version 0.0.7 - FINALE

Plus touche depuis 2 ans. Si ca plante : redemarrer le PC.
