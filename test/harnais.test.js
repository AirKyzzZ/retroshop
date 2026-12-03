import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

describe('harnais de test', () => {
  let server;
  const compteurDepot = () => fs.readFileSync('test/fixtures/data/compteur.txt', 'utf8');
  let avant;

  beforeAll(async () => {
    avant = compteurDepot();
    server = await startServer();
  });
  afterAll(() => stopServer(server));

  it('le vrai serveur repond', async () => {
    const res = await fetch(server.url + '/?page=accueil');
    expect(res.status).toBe(200);
  });

  it('demarre sur le jeu de donnees fixe, pas sur data/', () => {
    const lire = (dossier) => fs.readFileSync(path.join(dossier, 'produits.json'), 'utf8');
    expect(lire(path.join(server.dir, 'data'))).toBe(lire('test/fixtures/data'));
  });

  it('seule la copie des donnees est modifiee', async () => {
    await fetch(server.url + '/?page=contact');
    const copie = fs.readFileSync(path.join(server.dir, 'data/compteur.txt'), 'utf8');
    expect(Number(copie)).toBeGreaterThan(Number(avant));
    expect(compteurDepot()).toBe(avant);
  });
});
