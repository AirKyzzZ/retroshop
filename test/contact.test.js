// Contact (#41) : plus de formulaire vers un script inexistant, l'adresse e-mail est affichee.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

describe('page contact', () => {
  it('n\'a plus de formulaire mort', async () => {
    const html = await (await fetch(server.url + '/?page=contact')).text();
    expect(html).not.toMatch(/<FORM/i);
    expect(html).not.toContain('formmail');
  });

  it('invite a ecrire a l\'adresse e-mail affichee', async () => {
    const html = await (await fetch(server.url + '/?page=contact')).text();
    expect(html).toContain('Pour nous ecrire');
    expect(html).toContain('<A HREF="mailto:jm@megashop2000.fr">jm@megashop2000.fr</A>');
  });
});

describe('aucune page ne poste vers un script inexistant', () => {
  it.each(['accueil', 'catalogue', 'produit&id=1', 'panier', 'commande', 'recherche', 'livredor', 'contact', 'admin'])(
    '?page=%s',
    async (page) => {
      const html = await (await fetch(server.url + '/?page=' + page)).text();
      const actions = [...html.matchAll(/<FORM ACTION="([^"]+)"/gi)].map((m) => m[1]);
      for (const action of actions) {
        expect(action).toMatch(/^\/(\?page=[a-z_]+)?$/);
      }
    },
  );
});
