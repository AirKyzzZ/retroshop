# Audit de MEGASHOP 2000

## Avant : etat initial

Mesures produites par `npm run measure` (`scripts/measure.js`) sur le dernier commit
avant nos changements. Le commit est extrait dans un dossier temporaire : le dossier
`data/` du depot n'est pas modifie (le script le verifie).

- Date : 2026-12-03
- Commit mesure : `78ac78e`
- Node : v22.21.0
- Machine : AMD Ryzen 5 Microsoft Surface (R) Edition, 12 threads, 15 Go, Windows_NT 10.0.26300
- Lighthouse 13.6.0, Chrome 158.0.0.0, mediane de 3 executions

### Lignes de code

| Fichier | Lignes |
|---|---|
| `public/css/style.css` | 135 |
| `public/css/style2.css` | 9 |
| `public/js/scripts.js` | 97 |
| `server.js` | 529 |

### Pages

| Page | Mode | Requetes | dont en erreur | Poids transfere | FCP | LCP | Load observe |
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

| Page | Mode | Performance | Accessibilite | Bonnes pratiques |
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
- Avertissements Node apres une premiere requete : aucun avec Node 22.21.0 ; avec Node 24.23.0, 1 avertissement `DEP0169` (`url.parse`), verifie avec `SKIP_LIGHTHOUSE=1 npx -p node@24 node scripts/measure.js`

### Lecture des chiffres

- Le catalogue pese environ 5,7 Mo (5884 Ko), presque entierement des photos ; sur mobile
  simule, son LCP atteint 34,5 s.
- L'accessibilite est le score le plus faible (43 a 45 sur 100).
- Les temps "FCP" et "LCP" sont simules par Lighthouse (reseau et processeur brides en
  mobile) ; "Load observe" est le temps reel en local, sans bride.
- Panier mesure avec le cookie `1:1:29.7804|4:2:5.8604`.
