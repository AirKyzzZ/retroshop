import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

const html = async (chemin) => (await fetch(server.url + chemin)).text();

describe('mise en page sans tableaux de presentation', () => {
  it.each([
    '/',
    '/?page=catalogue',
    '/?page=produit&id=1',
    '/?page=commande',
    '/?page=recherche&mot=a',
    '/?page=livredor',
    '/?page=contact',
    '/?page=mentions',
    '/?page=panier',
  ])('%s : aucun tableau ni largeur fixe de 780 px', async (chemin) => {
    const page = await html(chemin);
    expect(page).not.toMatch(/<TABLE/i);
    expect(page).not.toMatch(/<TABLE[^>]*WIDTH=780/i);
    expect(page).toContain('<DIV CLASS="colonnes">');
  });

  it('le panier rempli garde un tableau de donnees, dans un conteneur defilant', async () => {
    const res = await fetch(server.url + '/?page=panier', { headers: { Cookie: 'panier=1%3A1%3A29.78' } });
    const page = await res.text();
    expect(page.match(/<TABLE/g)).toHaveLength(1);
    expect(page).toContain('<DIV CLASS="tableau"><TABLE');
    expect(page).toContain('CLASS="lien-commander">Commander</A>');
  });

  it("une recherche sans resultat n'ouvre pas de liste vide", async () => {
    const page = await html('/?page=recherche&mot=zzzz');
    expect(page).toContain('Aucun resultat.');
    expect(page).not.toContain('liste-produits');
    expect(await html('/?page=recherche&mot=Modem')).toContain('<UL CLASS="liste-produits">');
  });

  it('la navigation est en texte et non en boutons image', async () => {
    const page = await html('/');
    const nav = page.slice(page.indexOf('<NAV'), page.indexOf('</NAV>'));
    for (const libelle of ['Accueil', 'Catalogue', 'Mon panier', 'Recherche', "Livre d'or", 'Contact']) {
      expect(nav).toContain('>' + libelle + '</A>');
    }
    expect(nav).not.toMatch(/<IMG/i);
    expect(page).not.toMatch(/nav_\w+\.gif/);
  });

  it('la feuille de style adapte la page aux petits ecrans', async () => {
    const css = await html('/css/style.css');
    expect(css).toContain('@media (max-width: 780px)');
    expect(css).toContain('.lien-commander:hover');
    expect(css).toMatch(/display: grid/);
  });
});
