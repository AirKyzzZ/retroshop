// Plus aucun prix en francs (#58).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

describe('prix en francs', () => {
  it.each(['/?page=accueil', '/?page=catalogue', '/?page=produit&id=1', '/?page=panier', '/?page=recherche&mot=a'])(
    '%s n\'affiche que des euros',
    async (chemin) => {
      const html = await (await fetch(server.url + chemin, { headers: { Cookie: 'panier=1:2:29.7804' } })).text();
      expect(html).not.toMatch(/\d F\)|\d F</);
      expect(html).not.toMatch(/soit [\d.]+ F/);
      expect(html).toContain('&euro;');
    },
  );
});
