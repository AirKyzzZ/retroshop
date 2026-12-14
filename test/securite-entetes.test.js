// Cookies HttpOnly + SameSite et en-tetes de securite (#24).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';
import { jetonCommande } from './helpers/commande.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

const get = (chemin, options) => fetch(server.url + chemin, { redirect: 'manual', ...options });

function verifierCookies(res) {
  const cookies = res.headers.getSetCookie();
  expect(cookies.length).toBeGreaterThan(0);
  for (const c of cookies) {
    expect(c).toMatch(/; HttpOnly/);
    expect(c).toMatch(/; SameSite=Lax/);
    expect(c).toMatch(/; Path=\//);
  }
}

describe('cookies', () => {
  it('panier : HttpOnly et SameSite=Lax', async () => {
    verifierCookies(await get('/?page=ajout&id=1&qte=1'));
  });

  it("suppression d'une ligne : HttpOnly et SameSite=Lax", async () => {
    verifierCookies(await get('/?page=suppr&id=1', { headers: { Cookie: 'panier=1:1:29.7804' } }));
  });

  it('remise : HttpOnly et SameSite=Lax', async () => {
    verifierCookies(await get('/?page=code&code=NOEL10'));
  });

  it('commande validee : tous les cookies HttpOnly et SameSite=Lax', async () => {
    const res = await get('/?page=valider', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: 'panier=1:1:29.7804' },
      body: new URLSearchParams({
        nom: 'A',
        email: 'a@b.fr',
        adresse: '1 rue',
        cp: '59000',
        ville: 'Lille',
        jeton: await jetonCommande(server.url),
      }).toString(),
    });
    expect(res.status).toBe(303);
    verifierCookies(res);
  });
});

describe('en-tetes de securite', () => {
  it.each([
    '/?page=accueil',
    '/?page=panier',
    '/?page=ajout&id=1&qte=1',
    '/css/style.css',
    '/img/new.gif',
    '/../server.js',
    '/inexistant',
  ])('%s', async (chemin) => {
    const res = await get(chemin);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('same-origin');
    expect(res.headers.get('content-security-policy')).toBe(
      "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
    );
  });
});
