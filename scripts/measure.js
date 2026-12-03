#!/usr/bin/env node
// Mesure l'etat du site a un commit donne, sans toucher au dossier data/ du depot.
//
//   node scripts/measure.js [ref]          (ref par defaut : etat initial 78ac78e)
//
// Le commit est extrait dans un dossier temporaire, le serveur y est lance, puis
// Lighthouse (version fixee ci-dessous, telechargee par npx) charge chaque page.
// Prerequis : Node 22.19+, Git, Chrome, port 8080 libre.
// Variables : RUNS=3 (executions par page, on garde la mediane),
//             SKIP_LIGHTHOUSE=1 (lignes de code, tests et avertissements seulement).
'use strict';

const { execFileSync, execSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const LIGHTHOUSE = 'lighthouse@13.6.0';
const PORT = 8080;
const BASE = 'http://127.0.0.1:' + PORT;
const ROOT = path.resolve(__dirname, '..');
const REF = process.argv[2] || '78ac78e';
const RUNS = Number(process.env.RUNS || 3);

// panier de reference : une cle USB et deux boites de disquettes
const PANIER = 'panier=' + encodeURIComponent('1:1:29.7804|4:2:5.8604');

const PAGES = [
  { nom: 'accueil', chemin: '/?page=accueil' },
  { nom: 'catalogue', chemin: '/?page=catalogue' },
  { nom: 'produit', chemin: '/?page=produit&id=1' },
  { nom: 'panier', chemin: '/?page=panier', cookie: PANIER },
];

function git(...args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

function empreinte(dossier) {
  const h = crypto.createHash('sha256');
  for (const nom of fs.readdirSync(dossier).sort()) {
    h.update(nom).update(fs.readFileSync(path.join(dossier, nom)));
  }
  return h.digest('hex');
}

function extraire(ref, dest) {
  // autocrlf=false : memes octets que dans le depot, quelle que soit la machine
  execFileSync(
    'git',
    ['-c', 'core.autocrlf=false', 'archive', '--format=tar', '-o', path.join(dest, 'site.tar'), ref],
    { cwd: ROOT },
  );
  execFileSync('tar', ['-xf', 'site.tar'], { cwd: dest });
  fs.rmSync(path.join(dest, 'site.tar'));
}

function compterLignes(dest, fichiers) {
  return fichiers
    .filter((f) => f === 'server.js' || /^public\/.*\.(js|css)$/.test(f))
    .map((f) => {
      const contenu = fs.readFileSync(path.join(dest, f), 'utf8');
      const lignes = contenu.split('\n').length - (contenu.endsWith('\n') ? 1 : 0);
      return { fichier: f, lignes };
    });
}

function portOuvert() {
  return new Promise((resolve) => {
    const s = net.connect({ port: PORT, host: '127.0.0.1' });
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => resolve(false));
  });
}

async function demarrer(dossier) {
  if (await portOuvert()) throw new Error('Le port ' + PORT + ' est deja utilise.');
  // stdout ignore : execSync bloque ce process pendant Lighthouse, un tube non lu
  // finirait par se remplir et figer le serveur au milieu de la serie
  const child = spawn(process.execPath, ['server.js'], { cwd: dossier, stdio: ['ignore', 'ignore', 'pipe'] });
  const logs = { stderr: '' };
  child.stderr.on('data', (d) => {
    logs.stderr += d;
  });
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error('Serveur arrete :\n' + logs.stderr);
    if (await portOuvert()) return { child, logs };
    await new Promise((r) => setTimeout(r, 50));
  }
  child.kill();
  throw new Error('Le serveur ne repond pas.');
}

function mediane(valeurs) {
  const v = [...valeurs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function lighthouse(page, mode, tmp) {
  const sortie = path.join(tmp, 'lh.json');
  fs.rmSync(sortie, { force: true });
  const args = [
    '--output=json',
    '--output-path="' + sortie + '"',
    '--quiet',
    '--only-categories=performance,accessibility,best-practices',
    '--chrome-flags="--headless=new"',
  ];
  if (mode === 'desktop') args.push('--preset=desktop');
  if (page.cookie) {
    const entetes = path.join(tmp, 'entetes.json');
    fs.writeFileSync(entetes, JSON.stringify({ Cookie: page.cookie }));
    args.push('--extra-headers="' + entetes + '"');
  }
  try {
    execSync('npx --yes ' + LIGHTHOUSE + ' "' + BASE + page.chemin + '" ' + args.join(' '), {
      cwd: tmp,
      stdio: 'pipe',
    });
  } catch (e) {
    // sous Windows, Lighthouse peut echouer en nettoyant le profil Chrome
    // alors que le rapport est deja ecrit
    if (!fs.existsSync(sortie)) throw e;
  }
  const r = JSON.parse(fs.readFileSync(sortie, 'utf8'));
  if (r.runtimeError) throw new Error(r.runtimeError.message);
  const requetes = r.audits['network-requests'].details.items.filter((i) => i.url.startsWith('http'));
  const score = (c) => Math.round(r.categories[c].score * 100);
  return {
    version: r.lighthouseVersion,
    chrome: (r.environment.hostUserAgent.match(/Chrome\/([\d.]+)/) || [])[1],
    requetes: requetes.length,
    echecs: requetes.filter((i) => i.statusCode >= 400).length,
    poids: requetes.reduce((s, i) => s + i.transferSize, 0),
    performance: score('performance'),
    accessibilite: score('accessibility'),
    pratiques: score('best-practices'),
    fcp: r.audits['first-contentful-paint'].numericValue,
    lcp: r.audits['largest-contentful-paint'].numericValue,
    load: r.audits.metrics.details.items[0].observedLoad,
  };
}

function tableau(entetes, lignes) {
  return [
    '| ' + entetes.join(' | ') + ' |',
    '|' + entetes.map(() => '---').join('|') + '|',
    ...lignes.map((l) => '| ' + l.join(' | ') + ' |'),
  ].join('\n');
}

async function main() {
  const commit = git('rev-parse', '--short', REF);
  const donneesAvant = empreinte(path.join(ROOT, 'data'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'megashop-mesure-'));
  const site = path.join(tmp, 'site');
  fs.mkdirSync(site);
  let serveur;
  try {
    extraire(commit, site);
    const fichiers = git('ls-tree', '-r', '--name-only', commit).split('\n');

    serveur = await demarrer(site);
    await (await fetch(BASE + PAGES[0].chemin)).arrayBuffer();
    await new Promise((r) => setTimeout(r, 300));
    const avertissements = serveur.logs.stderr.split('\n').filter((l) => /Warning/.test(l));

    const resultats = [];
    let outils;
    if (!process.env.SKIP_LIGHTHOUSE) {
      for (const page of PAGES) {
        for (const mode of ['desktop', 'mobile']) {
          const essais = [];
          for (let i = 0; i < RUNS; i++) {
            process.stderr.write(page.nom + ' ' + mode + ' ' + (i + 1) + '/' + RUNS + '\n');
            essais.push(lighthouse(page, mode, tmp));
          }
          const r = { page: page.nom, mode };
          for (const cle of [
            'requetes',
            'echecs',
            'poids',
            'performance',
            'accessibilite',
            'pratiques',
            'fcp',
            'lcp',
            'load',
          ]) {
            r[cle] = mediane(essais.map((e) => e[cle]));
          }
          outils = essais[0];
          resultats.push(r);
        }
      }
    }

    const tests = fichiers.filter((f) => /\.(test|spec)\.[cm]?js$/.test(f));
    const sec = (ms) => (ms / 1000).toFixed(2) + ' s';
    const sortie = [];
    sortie.push('- Date : ' + new Date().toISOString().slice(0, 10));
    sortie.push('- Commit mesure : `' + commit + '`');
    sortie.push('- Node : ' + process.version);
    sortie.push(
      '- Machine : ' +
        os.cpus()[0].model.trim() +
        ', ' +
        os.cpus().length +
        ' threads, ' +
        Math.round(os.totalmem() / 2 ** 30) +
        ' Go, ' +
        os.type() +
        ' ' +
        os.release(),
    );
    if (outils) {
      sortie.push(
        '- Lighthouse ' + outils.version + ', Chrome ' + outils.chrome + ', mediane de ' + RUNS + ' executions',
      );
    }
    sortie.push('', '### Lignes de code', '');
    sortie.push(
      tableau(
        ['Fichier', 'Lignes'],
        compterLignes(site, fichiers).map((l) => ['`' + l.fichier + '`', l.lignes]),
      ),
    );
    if (resultats.length) {
      sortie.push('', '### Pages', '');
      sortie.push(
        tableau(
          ['Page', 'Mode', 'Requetes', 'dont en erreur', 'Poids transfere', 'FCP', 'LCP', 'Load observe'],
          resultats.map((r) => [
            r.page,
            r.mode,
            r.requetes,
            r.echecs,
            Math.round(r.poids / 1024) + ' Ko',
            sec(r.fcp),
            sec(r.lcp),
            sec(r.load),
          ]),
        ),
      );
      sortie.push('', '### Lighthouse (score sur 100)', '');
      sortie.push(
        tableau(
          ['Page', 'Mode', 'Performance', 'Accessibilite', 'Bonnes pratiques'],
          resultats.map((r) => [r.page, r.mode, r.performance, r.accessibilite, r.pratiques]),
        ),
      );
    }
    sortie.push('', '### Tests et avertissements', '');
    sortie.push('- Fichiers de test dans le commit : ' + tests.length);
    sortie.push('- Avertissements Node apres une premiere requete : ' + (avertissements.length || 'aucun'));
    for (const a of avertissements) sortie.push('  - `' + a.trim() + '`');
    console.log(sortie.join('\n'));

    if (empreinte(path.join(ROOT, 'data')) !== donneesAvant) {
      throw new Error('data/ a ete modifie pendant la mesure !');
    }
    process.stderr.write('data/ du depot inchange.\n');
  } finally {
    if (serveur && serveur.child.exitCode === null) {
      const fin = new Promise((r) => serveur.child.once('exit', r));
      serveur.child.kill();
      await fin;
    }
    try {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (e) {
      process.stderr.write('Dossier temporaire non supprime : ' + tmp + '\n');
    }
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
