# Support de l'oral

Graphe 3D des tickets du chantier, pour l'audit oral. Chaque sphère est une issue : couleur = qui l'a faite, anneau = fusionnée sur `main`, taille = gravité. Un clic ouvre le constat, la reproduction, la PR et la ligne du carnet.

Ce dossier est indépendant du site : ses dépendances (React, `react-force-graph-3d`, three.js, Vite) ne touchent ni `server.js` ni le `package.json` racine.

## Lancer

```
cd support
npm ci
npm run dev
```

Puis ouvrir l'adresse affichée par Vite. `npm run build` produit une version statique dans `dist/`, à servir avec `npm run preview`.

## Diaporama

Ouvrir `/diapo.html` à la même adresse. La page affiche les diapos de `oral/` et en ajoute deux : la comparaison avant / après en deuxième position (`diapo.html#avant-apres`, curseur à glisser) et le graphe, utilisable en direct, en quatrième (`diapo.html#graphe`).

Les captures de `src/diapos/` montrent le catalogue sur le commit d'origine `78ac78e` et sur `main`, en 900 px et en 390 px de large.

- Flèches ou télécommande (Page préc. / Page suiv.) : changer de diapo, y compris depuis le graphe.
- Notes du présentateur : bouton « Notes » ou `N`. Plein écran : bouton ou `F`. Début / Fin : première et dernière diapo.

## Mettre à jour les données

```
npm run data
```

Le script lit les issues et les PR avec `gh` (il faut être connecté), puis `CARNET.md`, `AUDIT.md` et le rapport d'audit dans l'historique Git, et réécrit `src/data.json`. À relancer après les fusions, avant l'oral.

## Pendant l'oral

- « Rejouer le chantier » : la carte se remplit dans l'ordre réel des issues, des PR et des fusions.
- « Par étape » / « Par personne » : les mêmes tickets regroupés selon la mission ou selon l'équipe, avec les piles de PR.
- « Erreurs de l'IA » : ne garde en couleur que les tickets dont la ligne du carnet relève une erreur de l'IA.
- « Ticket # » : ouvre un ticket par son numéro. L'adresse `#t-16` ouvre directement le ticket 16.
- Clic sur 2004 : l'historique hérité. Clic sur 2026 ou « Bilan » : mesures avant/après, équipe, erreurs de l'IA.
