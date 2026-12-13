# MEGASHOP 2000

![tests](https://github.com/AirKyzzZ/retroshop/actions/workflows/test.yml/badge.svg)

Boutique en ligne de matériel informatique écrite en 2004, reprise pour le module « Coder avec l'IA générative » (sujet 3, « Sauver RetroShop »). Le site est un serveur Node.js sans dépendance d'exécution, qui stocke ses données dans des fichiers JSON.

## Prérequis

- Node.js 22.12 ou plus récent (voir `engines` dans `package.json`)
- npm, fourni avec Node.js

## Installer et lancer

```sh
npm ci
npm start
```

Le site répond sur http://localhost:8080.

## Administration

Le mot de passe est lu dans la variable d'environnement `ADMIN_PASSWORD`. Sans elle, l'administration est désactivée (réponse 503).

Avec un fichier `.env` (copie de `.env.example`, jamais commité) :

```sh
cp .env.example .env
node --env-file=.env server.js
```

Ou pour une seule session :

```sh
ADMIN_PASSWORD='un-mot-de-passe-long' npm start            # Linux, macOS
$env:ADMIN_PASSWORD='un-mot-de-passe-long'; npm start      # PowerShell
```

La connexion se fait par formulaire POST et ouvre une session d'une heure. Les actions sont protégées par un jeton anti-CSRF. Après 5 échecs depuis la même adresse IP, il faut attendre 15 minutes.

## Tests

```sh
npm test
```

Arrêter le site avant : les tests lancent leur propre serveur sur une copie isolée de `data/`. Ils tournent aussi en CI à chaque push et à chaque PR.

## Données de démo

Les fichiers de `data/` sont versionnés et servent de jeu d'exemple. Le site les modifie quand on commande, qu'on écrit dans le livre d'or ou qu'on passe par l'administration. Pour revenir à l'état de démo :

```sh
git checkout -- data/
```

## Mesures

```sh
npm run measure            # état initial (commit 78ac78e)
npm run measure -- HEAD    # état actuel
```

Le script extrait le commit dans un dossier temporaire et passe chaque page dans Lighthouse. Il lui faut Node 22.19 ou plus, Git, Chrome et le port 8080 libre. `SKIP_LIGHTHOUSE=1` se limite aux lignes de code, aux tests et aux avertissements.

## Documents du projet

- [`AUDIT.md`](AUDIT.md) : état initial et inventaire des problèmes par gravité
- [`RAPPORT.md`](RAPPORT.md) : rapport d'audit avant/après
- [`CARNET.md`](CARNET.md) : carnet de bord de l'usage de l'IA, ticket par ticket
- [`BILAN.md`](BILAN.md) : bilan critique et note sur l'usage de l'IA
- [`AGENTS.md`](AGENTS.md) : instructions pour les agents IA (stack, commandes, conventions, interdits)
