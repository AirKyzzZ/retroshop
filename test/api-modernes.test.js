import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

const { lireCookies } = createRequire(import.meta.url)('../lib/cookies.js');

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

const get = (chemin, cookie) =>
  fetch(server.url + chemin, {
    redirect: 'manual',
    headers: cookie ? { Cookie: cookie } : {},
  });

// requete sans la normalisation d'URL faite par fetch
const statutBrut = (chemin) =>
  new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port: new URL(server.url).port, path: chemin }, (res) => {
        res.resume();
        resolve(res.statusCode);
      })
      .on('error', reject);
  });

describe('cookies', () => {
  it("garde le panier d'une requete a la suivante", async () => {
    const ajout = await get('/?page=ajout&id=1&qte=2');
    const cookie = ajout.headers.get('set-cookie').split(';')[0];
    expect(cookie).toBe('panier=1%3A2'); // le prix n'est plus dans le cookie depuis #13
    const html = await (await get('/?page=panier', cookie)).text();
    expect(html).toContain('Cle USB 128 Mo');
  });

  it('accepte plusieurs espaces avant le nom', async () => {
    const html = await (await get('/?page=panier', 'a=1;    panier=1%3A1%3A5')).text();
    expect(html).toContain('Cle USB 128 Mo');
  });

  it('ne coupe pas une valeur contenant "="', () => {
    expect(lireCookies('panier=1:1:5=x; remise=10')).toEqual({ panier: '1:1:5=x', remise: '10' });
  });

  it('garde tel quel un cookie mal encode et ignore un morceau sans "="', () => {
    expect(lireCookies('remise=%E9; x=%; sansvaleur; a=%C3%A9')).toEqual({ remise: '%E9', x: '%', a: '\u00e9' });
  });

  it('survit a un encodage invalide', async () => {
    expect((await get('/?page=panier', 'remise=%E9; x=%; sansvaleur')).status).toBe(200);
    expect((await get('/')).status).toBe(200);
  });
});

describe('URL et formulaires', () => {
  it.each(['/../server.js', '/%2e%2e/server.js', '/img/..%2f..%2fserver.js', String.raw`/img\..\..\server.js`])(
    '%s ne sort pas de public/',
    async (chemin) => {
      expect([403, 404]).toContain(await statutBrut(chemin));
    },
  );

  it('accepte une requete avec une URL complete', async () => {
    expect(await statutBrut('http://exemple.test/?page=contact')).toBe(200);
    expect(await statutBrut('http://exemple.test/css/style.css')).toBe(200);
  });

  it.each(['http://[', 'ftp://exemple.test/', 'x:../server.js'])('refuse %s sans tomber', async (cible) => {
    expect(await statutBrut(cible)).toBe(400);
    expect((await get('/')).status).toBe(200);
  });

  it("decode les formulaires POST et ecrit l'annee sur quatre chiffres", async () => {
    await fetch(server.url + '/?page=livredor_ajout', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'nom=Jean+Test&message=a%3Db%26c',
    });
    const message = JSON.parse(fs.readFileSync(server.dir + '/data/livredor.json', 'utf8')).pop();
    expect(message.nom).toBe('Jean Test');
    expect(message.message).toBe('a=b&c');
    // date en ISO 8601 depuis #31 : l'annee vient en premier
    expect(message.date.split('-')[0]).toBe(String(new Date().getFullYear()));
  });
});

describe('API depreciees', () => {
  it('le code ne les utilise plus', () => {
    // public/js/scripts.js a disparu avec #54 : on lit les scripts qui restent
    const scripts = fs.existsSync('public/js') ? fs.readdirSync('public/js').map((f) => 'public/js/' + f) : [];
    const code = ['server.js', ...scripts].map((f) => fs.readFileSync(f, 'utf8')).join('');
    expect(code).not.toMatch(/url\.parse|querystring|\bunescape\(|\bescape\(|getYear/);
  });

  it('aucun avertissement Node apres des requetes', async () => {
    await get('/?page=catalogue');
    expect(server.logs.stderr).toBe('');
  });
});
