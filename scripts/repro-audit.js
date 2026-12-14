#!/usr/bin/env node
// Reproduit les problemes listes dans AUDIT.md sur l'etat initial du site.
//
//   node scripts/repro-audit.js [ref]      (ref par defaut : 78ac78e)
//
// Chaque cas demarre le serveur sur une copie neuve du commit, dans un dossier
// temporaire : data/ du depot n'est jamais touche. Port 8080 libre requis.
// Le cas #47 (avertissement DEP0169) est ignore avant Node 24 ; pour le rejouer :
//   npx -p node@24 node scripts/repro-audit.js
'use strict';

const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const REF = process.argv[2] || '78ac78e';
const BASE = 'http://127.0.0.1:8080';
const MDP = 'admin123'; // le mot de passe en dur de l'etat initial

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function portOuvert() {
  return new Promise((resolve) => {
    const s = net.connect({ port: 8080, host: '127.0.0.1' });
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => resolve(false));
  });
}

async function avecServeur(modele, preparer, scenario) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megashop-repro-'));
  fs.cpSync(modele, dir, { recursive: true });
  if (preparer) preparer(dir);
  if (await portOuvert()) throw new Error('Le port 8080 est deja utilise.');
  const child = spawn(process.execPath, ['server.js'], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  const ctx = { dir, child, logs: '' };
  child.stdout.on('data', (d) => {
    ctx.logs += d;
  });
  child.stderr.on('data', (d) => {
    ctx.logs += d;
  });
  ctx.json = (nom) => JSON.parse(fs.readFileSync(path.join(dir, 'data', nom), 'utf8'));
  ctx.get = async (chemin, options = {}) => {
    const res = await fetch(BASE + chemin, { redirect: 'manual', ...options });
    const html = Buffer.from(await res.arrayBuffer()).toString('latin1');
    return { status: res.status, headers: res.headers, html };
  };
  ctx.post = (chemin, corps, cookie) =>
    ctx.get(chemin, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) },
      body: typeof corps === 'string' ? corps : new URLSearchParams(corps).toString(),
    });
  try {
    for (let i = 0; i < 100 && !(await portOuvert()); i++) await pause(50);
    return await scenario(ctx);
  } finally {
    if (child.exitCode === null) {
      const fin = new Promise((r) => child.once('exit', r));
      child.kill();
      await fin;
    }
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

// requete qui doit faire tomber le process
async function plante(ctx, chemin, options) {
  await ctx.get(chemin, options).catch(() => {});
  await pause(500);
  const erreur = (ctx.logs.match(/^\w*Error.*$/m) || [''])[0];
  return [ctx.child.exitCode !== null, 'process arrete (code ' + ctx.child.exitCode + ') ' + erreur];
}

const panier = (s) => ({ headers: { Cookie: 'panier=' + encodeURIComponent(s) } });
const aPayer = (html) => (html.match(/TOTAL A PAYER : (\S+)/) || [])[1];
const frais = (html) => (html.match(/Frais de port : (\S+)/) || [])[1];

const CAS = [
  [
    13,
    'prix pris dans le cookie',
    async (c) => {
      const r = await c.get('/?page=panier', panier('7:1:0.01'));
      return [aPayer(r.html) === '5.91', 'cookie 7:1:0.01 (ecran a 106 euros) -> total ' + aPayer(r.html)];
    },
  ],
  [
    14,
    "mot de passe en dur, dans les logs, sans limite d'essais",
    async (c) => {
      const statuts = [];
      for (let i = 0; i < 20; i++) statuts.push((await c.get('/?page=admin&pass=faux' + i)).status);
      const r = await c.get('/?page=admin&pass=' + MDP);
      await pause(100);
      const ok = r.html.includes('Commandes') && c.logs.includes('pass=' + MDP) && statuts.every((s) => s === 200);
      return [ok, '20 essais faux sans blocage, mot de passe visible dans la console'];
    },
  ],
  [
    15,
    'actions admin en GET',
    async (c) => {
      const avant = c.json('commandes.json').length;
      await c.get('/?page=admin&pass=' + MDP + '&action=supprimer&id=1');
      const apres = c.json('commandes.json').length;
      return [apres === avant - 1, 'un simple GET supprime une commande (' + avant + ' -> ' + apres + ')'];
    },
  ],
  [
    16,
    "XSS stockee (livre d'or)",
    async (c) => {
      await c.post('/?page=livredor_ajout', { nom: 'x', message: '<script>alert(1)</script>' });
      const r = await c.get('/?page=livredor');
      return [r.html.includes('<script>alert(1)</script>'), 'balise script restituee telle quelle'];
    },
  ],
  [
    17,
    'XSS via la commande',
    async (c) => {
      const r = await c.post('/?page=valider', { nom: '<script>alert(2)</script>' });
      const a = await c.get('/?page=admin&pass=' + MDP);
      const s = '<script>alert(2)</script>';
      return [r.html.includes(s) && a.html.includes(s), "script execute en confirmation et dans l'admin"];
    },
  ],
  [
    18,
    'XSS reflechie (recherche)',
    async (c) => {
      const r = await c.get('/?page=recherche&mot=' + encodeURIComponent('<script>alert(3)</script>'));
      return [r.html.includes('<script>alert(3)</script>'), 'parametre mot recopie sans echappement'];
    },
  ],
  [
    86,
    'XSS reflechie par la quantite du panier',
    async (c) => {
      const s = '<script>alert(4)</script>';
      const ajout = await c.get('/?page=ajout&id=3&qte=' + encodeURIComponent(s));
      const cookie = ajout.headers.get('set-cookie').split(';')[0];
      const r = await c.get('/?page=panier', { headers: { Cookie: cookie } });
      return [r.html.includes(s), 'quantite recopiee sans echappement dans le panier'];
    },
  ],
  [
    19,
    'commande sans validation',
    async (c) => {
      const avant = c.json('commandes.json').length;
      await c.post('/?page=valider', { email: 'pas-un-email' });
      return [c.json('commandes.json').length === avant + 1, 'commande sans nom ni adresse enregistree'];
    },
  ],
  [20, 'produit inexistant : crash', (c) => plante(c, '/?page=ajout&id=999&qte=1')],
  [21, 'recherche "(" : crash', (c) => plante(c, '/?page=recherche&mot=(')],
  [
    22,
    'corps POST sans limite',
    async (c) => {
      await c.post('/?page=livredor_ajout', 'nom=x&message=' + 'a'.repeat(5 * 1024 * 1024));
      const taille = fs.statSync(path.join(c.dir, 'data/livredor.json')).size;
      return [taille > 5e6, 'message de 5 Mo accepte et ecrit (livredor.json : ' + taille + ' octets)'];
    },
  ],
  [
    23,
    'fichiers inutiles servis',
    async (c) => {
      const a = await c.get('/img/old/photo_vacances_2003.bmp');
      const b = await c.get('/old/frames.html');
      return [a.status === 200 && b.status === 200, 'photo personnelle et ancienne version du site accessibles'];
    },
  ],
  [
    24,
    "cookies sans HttpOnly, pas d'en-tetes de securite",
    async (c) => {
      const r = await c.get('/?page=ajout&id=1&qte=1');
      const p = await c.get('/');
      const cookie = r.headers.get('set-cookie');
      const ok =
        !/httponly/i.test(cookie) &&
        !p.headers.get('content-security-policy') &&
        !p.headers.get('x-content-type-options');
      return [ok, 'Set-Cookie: ' + cookie];
    },
  ],
  [
    26,
    'prix non arrondis',
    async (c) => {
      const r = await c.get('/');
      return [r.html.includes('29.780399999999997'), 'accueil : 29.780399999999997 euros'];
    },
  ],
  [
    27,
    'tri par prix alphabetique',
    async (c) => {
      const r = await c.get('/?page=catalogue&tri=prix');
      const ids = [...r.html.matchAll(/<B><A HREF="\/\?page=produit&id=(\d+)">/g)].map((m) => m[1]);
      return [ids[0] === '5' && ids[ids.length - 1] === '9', 'ordre des id : ' + ids.join(',')];
    },
  ],
  [
    28,
    'quantites concatenees',
    async (c) => {
      const r = await c.get('/?page=ajout&id=1&qte=1', panier('1:1:29.78'));
      const s = decodeURIComponent(r.headers.get('set-cookie'));
      return [s.includes('1:11:'), '1 + 1 -> ' + s.split(';')[0]];
    },
  ],
  [
    29,
    'codes promo cumulables',
    async (c) => {
      const r = await c.get('/?page=code&code=NOEL10', { headers: { Cookie: 'remise=150' } });
      const p = await c.get('/?page=panier', { headers: { Cookie: 'panier=1%3A1%3A29.78; remise=160' } });
      return [
        r.headers.get('set-cookie').startsWith('remise=160') && Number(aPayer(p.html)) < 0,
        'remise 160 % -> total ' + aPayer(p.html),
      ];
    },
  ],
  [
    30,
    'seuil de livraison gratuite incoherent',
    async (c) => {
      const a = await c.get('/?page=panier', panier('1:1:45'));
      const b = await c.get('/?page=panier', { headers: { Cookie: 'panier=1%3A1%3A51; remise=10' } });
      return [
        frais(a.html) === '5.9' && frais(b.html) === '0' && a.html.includes('des 40 euros'),
        'bandeau a 40, 45 euros paie le port, 51 - 10 % = ' + aPayer(b.html) + ' ne le paie pas',
      ];
    },
  ],
  [
    31,
    'date de commande fausse',
    async (c) => {
      await c.post('/?page=valider', { nom: 'x' });
      const date = c.json('commandes.json').pop().date;
      return [/\/1\d\d$/.test(date), 'date enregistree : ' + date];
    },
  ],
  [
    32,
    'recherche en HT',
    async (c) => {
      const r = await c.get('/?page=recherche&mot=Modem');
      return [r.html.includes('<B>19.9 &euro;</B>'), 'modem a 19.9 en recherche, 23.80 ailleurs'];
    },
  ],
  [
    33,
    'stock negatif',
    async (c) => {
      await c.post('/?page=valider', { nom: 'x' }, 'panier=8%3A100%3A23.8');
      const stock = c.json('produits.json').find((p) => p.id === 8).stock;
      return [stock < 0, 'stock du modem apres commande de 100 : ' + stock];
    },
  ],
  [
    34,
    'compteur de visites incremente par les fichiers',
    async (c) => {
      const lire = () => Number(fs.readFileSync(path.join(c.dir, 'data/compteur.txt'), 'utf8'));
      const avant = lire();
      await c.get('/css/style.css');
      await c.get('/img/new.gif');
      return [lire() === avant + 2, 'deux fichiers statiques -> +' + (lire() - avant)];
    },
  ],
  [
    35,
    'commande avec panier vide',
    async (c) => {
      await c.post('/?page=valider', { nom: 'x' });
      const cmd = c.json('commandes.json').pop();
      return [cmd.lignes.length === 0 && cmd.total === 5.9, 'commande sans ligne, total ' + cmd.total];
    },
  ],
  [
    37,
    'identifiants de commande dupliques',
    async (c) => {
      await c.get('/?page=admin&pass=' + MDP + '&action=supprimer&id=1');
      await c.post('/?page=valider', { nom: 'x' });
      const ids = c.json('commandes.json').map((x) => x.id);
      return [new Set(ids).size < ids.length, 'identifiants : ' + ids.join(',')];
    },
  ],
  [
    38,
    'accents casses',
    async (c) => {
      // un navigateur encode le formulaire d'une page latin1 en %E9
      await c.post('/?page=livredor_ajout', 'nom=Ren%E9&message=ok');
      const nom = c.json('livredor.json').pop().nom;
      return [nom.includes('\uFFFD'), 'saisie "Ren%E9" enregistree : ' + JSON.stringify(nom)];
    },
  ],
  [
    39,
    'pages introuvables en 200',
    async (c) => {
      const a = await c.get('/?page=nexistepas');
      const b = await c.get('/son/fond.mid');
      return [a.status === 200 && b.status === 200, 'page et fichier inconnus -> ' + a.status + ' / ' + b.status];
    },
  ],
  [
    40,
    'TVA a 19,6 %',
    async (c) => {
      const r = await c.get('/?page=mentions');
      return [r.html.includes('TVA a 19,6 %'), '24.9 HT affiche 29.78 TTC'];
    },
  ],
  [
    41,
    'formulaire de contact sans destinataire',
    async (c) => {
      const r = await c.post('/cgi-bin/formmail.pl', { message: 'bonjour' });
      return [r.html.includes('Erreur 404'), "envoi -> page d'erreur"];
    },
  ],
  [
    42,
    "livre d'or sans validation",
    async (c) => {
      const avant = c.json('livredor.json').length;
      await c.post('/?page=livredor_ajout', '');
      return [c.json('livredor.json').length === avant + 1, 'message vide enregistre'];
    },
  ],
  [
    43,
    'accueil avec moins de 3 produits',
    (c) => plante(c, '/'),
    (dir) => {
      const f = path.join(dir, 'data/produits.json');
      fs.writeFileSync(f, JSON.stringify(JSON.parse(fs.readFileSync(f, 'utf8')).slice(0, 2)));
    },
  ],
  [
    47,
    'API depreciee',
    async (c) => {
      await c.get('/');
      await pause(200);
      return [c.logs.includes('DEP0169'), 'avertissement DEP0169 (url.parse) apres une requete'];
    },
    null,
    24,
  ], // l'avertissement n'existe qu'a partir de Node 24
];

async function main() {
  const modele = fs.mkdtempSync(path.join(os.tmpdir(), 'megashop-ref-'));
  const majeure = Number(process.versions.node.split('.')[0]);
  let echecs = 0;
  let ignores = 0;
  try {
    execFileSync(
      'git',
      ['-c', 'core.autocrlf=false', 'archive', '--format=tar', '-o', path.join(modele, 'site.tar'), REF],
      { cwd: ROOT },
    );
    execFileSync('tar', ['-xf', 'site.tar'], { cwd: modele });
    fs.rmSync(path.join(modele, 'site.tar'));
    for (const [issue, titre, scenario, preparer, nodeMin] of CAS) {
      if (nodeMin && majeure < nodeMin) {
        ignores++;
        console.log('IGNORE       #' + issue + ' ' + titre + ' : demande Node ' + nodeMin + ' ou plus');
        continue;
      }
      const [reproduit, detail] = await avecServeur(modele, preparer, scenario);
      if (!reproduit) echecs++;
      console.log((reproduit ? 'REPRODUIT    ' : 'NON REPRODUIT') + ' #' + issue + ' ' + titre + ' : ' + detail);
    }
  } finally {
    fs.rmSync(modele, { recursive: true, force: true });
  }
  console.log(
    '\n' +
      (CAS.length - ignores - echecs) +
      '/' +
      (CAS.length - ignores) +
      ' problemes reproduits sur ' +
      REF +
      (ignores ? ' (' + ignores + ' ignore avec Node ' + process.versions.node + ')' : ''),
  );
  if (echecs) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
