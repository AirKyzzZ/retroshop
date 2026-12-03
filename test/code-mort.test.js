// Fichiers et code morts (#48) : les suppressions ne cassent aucun lien.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

const PAGES = [
  'accueil',
  'catalogue',
  'produit&id=1',
  'panier',
  'commande',
  'recherche&mot=a',
  'livredor',
  'contact',
  'mentions',
  'admin',
];

// fichiers locaux cites par une page HTML ou une feuille de style
function fichiersCites(texte) {
  const liens = [
    ...texte.matchAll(/(?:SRC|HREF)="(\/[^"?#]*\.[a-z0-9]+)"/gi),
    ...texte.matchAll(/url\(["']?(\/[^"')]+)["']?\)/gi),
    ...texte.matchAll(/'(\/img\/[^']+)'/g),
  ].map((m) => m[1]);
  return [...new Set(liens)];
}

describe('aucun lien local casse', () => {
  it('chaque fichier cite par les pages et le CSS est servi', async () => {
    const cites = new Set();
    for (const page of PAGES) {
      const html = await (
        await fetch(server.url + '/?page=' + page, { headers: { Cookie: 'panier=1:1:29.7804' } })
      ).text();
      fichiersCites(html).forEach((f) => cites.add(f));
    }
    const css = await (await fetch(server.url + '/css/style.css')).text();
    fichiersCites(css).forEach((f) => cites.add(f));
    expect(cites.size).toBeGreaterThan(10);

    const casses = [];
    for (const fichier of cites) {
      const res = await fetch(server.url + fichier);
      const type = res.headers.get('content-type') || '';
      // un fichier absent renvoie la page 404 du site en HTML
      if (res.status !== 200 || (type.startsWith('text/html') && !fichier.endsWith('.html'))) casses.push(fichier);
    }
    // liens morts deja presents avant ce ticket, retires par #72 (Simon)
    expect(casses.filter((f) => !['/son/fond.mid', '/img/curseur.cur', '/css/iepngfix.htc'].includes(f))).toEqual([]);
  });
});

describe('fichiers supprimes', () => {
  it.each([
    '/old/frames.html',
    '/old/menu.html',
    '/old/haut.html',
    '/img/old/photo_vacances_2003.bmp',
    '/css/style2.css',
  ])("%s n'est plus servi", async (chemin) => {
    const res = await fetch(server.url + chemin);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(await res.text()).toContain('Page introuvable');
  });

  it("l'accueil ne propose plus la version a frames", async () => {
    const html = await (await fetch(server.url + '/?page=accueil')).text();
    expect(html).not.toContain('frames');
  });
});
