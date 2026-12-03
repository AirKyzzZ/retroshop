import fs from 'node:fs';
import http from 'node:http';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
  // plus aucune page HTML statique dans public/ depuis #48, ni de script depuis #54 :
  // on en pose dans la copie
  fs.writeFileSync(server.dir + '/public/page.html', '<p>page</p>');
  fs.mkdirSync(server.dir + '/public/js');
  fs.writeFileSync(server.dir + '/public/js/scripts.js', 'var a = 1;');
});
afterAll(() => stopServer(server));

// http.get et non fetch : on veut les octets tels qu'ils circulent
function brut(chemin, accepte) {
  return new Promise((resolve, reject) => {
    const headers = accepte === undefined ? {} : { 'Accept-Encoding': accepte };
    http
      .get({ host: '127.0.0.1', port: 8080, path: chemin, headers }, (res) => {
        const morceaux = [];
        res.on('data', (d) => morceaux.push(d));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, octets: Buffer.concat(morceaux) }));
      })
      .on('error', reject);
  });
}

describe('en-tetes des fichiers statiques', () => {
  it.each([
    ['/css/style.css', 'text/css; charset=utf-8', 'public, max-age=3600'],
    ['/js/scripts.js', 'text/javascript; charset=utf-8', 'public, max-age=3600'],
    ['/img/new.gif', 'image/gif', 'public, max-age=604800'],
    ['/img/produits/p1.jpg', 'image/jpeg', 'public, max-age=604800'],
    ['/img/banniere.webp', 'image/webp', 'public, max-age=604800'],
    ['/page.html', 'text/html; charset=utf-8', 'no-cache'],
  ])('%s : type et cache', async (chemin, type, cache) => {
    const r = await brut(chemin);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe(type);
    expect(r.headers['cache-control']).toBe(cache);
    expect(Number(r.headers['content-length'])).toBe(r.octets.length);
  });
});

describe('compression', () => {
  const original = () => fs.readFileSync(server.dir + '/public/css/style.css');

  it.each([
    ['gzip', 'gzip', zlib.gunzipSync],
    ['gzip, deflate, br', 'br', zlib.brotliDecompressSync],
    ['br;q=0, gzip;q=0.5', 'gzip', zlib.gunzipSync],
  ])('Accept-Encoding "%s" donne %s', async (accepte, encodage, decompresser) => {
    const r = await brut('/css/style.css', accepte);
    expect(r.headers['content-encoding']).toBe(encodage);
    expect(r.headers.vary).toBe('Accept-Encoding');
    expect(r.octets.length).toBeLessThan(original().length);
    expect(decompresser(r.octets).equals(original())).toBe(true);
  });

  it.each([undefined, 'identity', 'gzip;q=0'])('pas de compression avec Accept-Encoding=%s', async (accepte) => {
    const r = await brut('/css/style.css', accepte);
    expect(r.headers['content-encoding']).toBeUndefined();
    expect(r.octets.equals(original())).toBe(true);
  });

  it('ne recompresse pas les images', async () => {
    const r = await brut('/img/produits/p1.jpg', 'gzip, br');
    expect(r.headers['content-encoding']).toBeUndefined();
  });
});
