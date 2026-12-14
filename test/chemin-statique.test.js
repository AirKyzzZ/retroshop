// Controle du chemin des fichiers statiques (#23). fetch() normalise les "..",
// donc les requetes sont envoyees brutes avec node:http.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

const { cheminStatique } = createRequire(import.meta.url)('../lib/statique.js');

let server;

beforeAll(async () => {
  server = await startServer();
  // fichiers caches crees par le test (non versionnes)
  fs.writeFileSync(path.join(server.dir, 'public/.DS_Store'), 'secret');
  fs.mkdirSync(path.join(server.dir, 'public/.git'));
  fs.writeFileSync(path.join(server.dir, 'public/.git/config'), 'secret');
  fs.writeFileSync(path.join(server.dir, 'public-secret.txt'), 'secret');
});
afterAll(() => stopServer(server));

function brut(chemin) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: 8080, path: chemin }, (res) => {
      let corps = '';
      res.on('data', (d) => {
        corps += d;
      });
      res.on('end', () => resolve({ status: res.statusCode, corps }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('chemins refuses', () => {
  it.each([
    '/../server.js',
    '/%2e%2e/server.js',
    '/%2E%2E/%2e%2e/etc/passwd',
    '/css/../../server.js',
    '/css/%2e%2e/%2e%2e/server.js',
    '/..%2fserver.js',
    '/../public-secret.txt',
    '/%2e%2e%2fpublic-secret.txt',
    '/.DS_Store',
    '/%2eDS_Store',
    '/.git/config',
    '/img/../.DS_Store',
    '/css/style.css%00.png',
    '/%',
  ])('%s -> 403 ou 404, sans le contenu', async (chemin) => {
    const r = await brut(chemin);
    expect([403, 404]).toContain(r.status);
    expect(r.corps).not.toContain('secret');
    expect(r.corps).not.toContain('MEGASHOP 2000  -  serveur');
  });

  it('le serveur repond encore', async () => {
    expect((await brut('/?page=accueil')).status).toBe(200);
  });
});

describe('chemins autorises', () => {
  it.each(['/css/style.css', '/img/new.gif', '/img/produits/p1.jpg'])('%s -> 200', async (chemin) => {
    expect((await brut(chemin)).status).toBe(200);
  });

  it('un ".." qui reste sous public/ est deja resolu par la lecture de l\'URL (#47)', async () => {
    expect((await brut('/css/../css/style.css')).status).toBe(200);
  });
});

describe('cheminStatique', () => {
  const racine = path.resolve('/srv/site/public');
  it.each([
    ['/css/style.css', path.join(racine, 'css/style.css')],
    ['/img/a%20b.gif', path.join(racine, 'img/a b.gif')],
    ['/../server.js', null],
    ['/%2e%2e/server.js', null],
    ['/.DS_Store', null],
    ['/img/.cache/x.gif', null],
    ['/a%00b', null],
    ['/%E0%A4%A', null],
    ['/', null],
  ])('%s', (chemin, attendu) => {
    expect(cheminStatique(racine, chemin)).toBe(attendu);
  });
});
