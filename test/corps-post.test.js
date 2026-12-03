// Corps POST limite (#22) : au-dela de 10 Ko, 413 et rien n'est enregistre.
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

const lire = (fichier) => JSON.parse(fs.readFileSync(path.join(server.dir, 'data', fichier), 'utf8'));

function poster(page, corps, cookie) {
  return fetch(server.url + '/?page=' + page, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) },
    body: corps,
  });
}

describe('taille du corps POST', () => {
  it('livre d\'or : 413 au-dela de 10 Ko, rien n\'est ajoute', async () => {
    const avant = lire('livredor.json').length;
    const res = await poster('livredor_ajout', 'nom=a&message=' + 'x'.repeat(11 * 1024));
    expect(res.status).toBe(413);
    expect(lire('livredor.json')).toHaveLength(avant);
  });

  it('commande : 413 au-dela de 10 Ko, aucune commande creee', async () => {
    const avant = lire('commandes.json').length;
    const res = await poster('valider', 'nom=' + 'x'.repeat(11 * 1024), 'panier=1:1:29.7804');
    expect(res.status).toBe(413);
    expect(lire('commandes.json')).toHaveLength(avant);
  });

  it('un corps sous la limite est accepte', async () => {
    const res = await poster('livredor_ajout', 'nom=a&message=' + 'x'.repeat(5 * 1024));
    expect(res.status).toBe(302);
  });

  it('le serveur repond encore apres un corps trop gros', async () => {
    await poster('livredor_ajout', 'x'.repeat(200 * 1024)).catch(() => {});
    const res = await fetch(server.url + '/?page=accueil');
    expect(res.status).toBe(200);
  });
});
