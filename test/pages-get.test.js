// Tests de caracterisation : ils figent le comportement ACTUEL des pages GET.
// Les tests "current behaviour: ..." decrivent un bug connu ; le ticket de
// correction correspondant doit les inverser.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer({ env: { ADMIN_PASSWORD: 'mot-de-passe-de-test' } });
});
afterAll(() => stopServer(server));

async function page(chemin, options) {
  const res = await fetch(server.url + chemin, options);
  const octets = Buffer.from(await res.arrayBuffer());
  return {
    status: res.status,
    type: res.headers.get('content-type'),
    html: octets.toString('latin1'),
    octets,
  };
}

// identifiants des fiches liees, dans l'ordre d'affichage (le lien du nom produit)
function ordreProduits(html) {
  return [...html.matchAll(/<B><A HREF="\/\?page=produit&id=(\d+)">/g)].map((m) => Number(m[1]));
}

describe('pages ?page=', () => {
  it.each([
    ['/', 'Bienvenue sur MEGASHOP 2000'],
    ['/index.html', 'Bienvenue sur MEGASHOP 2000'],
    ['/?page=accueil', 'Cle USB 128 Mo'],
    ['/?page=catalogue', 'Haut-parleurs 2.1 Bass Boost'],
    ['/?page=produit&id=1', 'Cle USB 128 Mo'],
    ['/?page=panier', 'Votre panier est vide'],
    ['/?page=commande', 'Valider la commande'],
    ['/?page=recherche', 'NAME=mot'],
    ['/?page=livredor', 'Gaston59'],
    ['/?page=contact', '12 rue des Lilas'],
    ['/?page=mentions', 'RCS Lille'],
    ['/?page=admin', 'Mot de passe'],
  ])('%s repond en HTML', async (chemin, contenu) => {
    const r = await page(chemin);
    expect(r.status).toBe(200);
    expect(r.type).toBe('text/html; charset=iso-8859-1');
    expect(r.html).toContain(contenu);
  });
});

describe('accueil', () => {
  it('affiche les trois premiers produits avec leur prix TTC', async () => {
    const { html } = await page('/?page=accueil');
    expect(html).toContain('Cle USB 128 Mo');
    expect(html).toContain('Souris optique 3 boutons PS/2');
    expect(html).toContain('Tapis de souris Dragon');
    expect(html).toContain('8,28 &euro; TTC');
  });

  it('prix TTC arrondis a deux decimales', async () => {
    const { html } = await page('/?page=accueil');
    expect(html).toContain('29,88 &euro; TTC');
  });
});

describe('catalogue', () => {
  it('liste les 10 produits dans l\'ordre du fichier, avec prix en euros et en francs', async () => {
    const { html } = await page('/?page=catalogue');
    expect(ordreProduits(html)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(html).toContain('106,80 &euro;');
    expect(html).toContain('(700,56 F)');
  });

  it('tri=prix trie par prix numerique croissant', async () => {
    const { html } = await page('/?page=catalogue&tri=prix');
    expect(ordreProduits(html)).toEqual([3, 4, 2, 9, 5, 8, 1, 6, 10, 7]);
  });

  it.each([
    ['stockage', [1]],
    ['peripheriques', [2, 3, 6, 7, 9, 10]],
    ['reseau', [8]],
    ['consommables', [4, 5]],
    ['inconnue', []],
  ])('cat=%s filtre les produits', async (cat, ids) => {
    const { status, html } = await page('/?page=catalogue&cat=' + cat);
    expect(status).toBe(200);
    expect(ordreProduits(html)).toEqual(ids);
  });

  it('combine le tri et le filtre', async () => {
    const { html } = await page('/?page=catalogue&tri=prix&cat=consommables');
    expect(ordreProduits(html)).toEqual([4, 5]);
  });
});

describe('fiche produit', () => {
  it('affiche le nom, le prix, les francs et le stock', async () => {
    const { html } = await page('/?page=produit&id=7');
    expect(html).toContain('Ecran CRT 17 pouces');
    expect(html).toContain('106,80 &euro; TTC');
    expect(html).toContain('soit 700,56 F');
    expect(html).toContain('(5 disponibles)');
  });

  it('signale un produit inconnu', async () => {
    const { status, html } = await page('/?page=produit&id=999');
    expect(status).toBe(200);
    expect(html).toContain('Produit inconnu');
  });
});

describe('recherche', () => {
  it('trouve un produit par son nom', async () => {
    const { html } = await page('/?page=recherche&mot=Modem');
    expect(html).toContain('Modem 56K externe');
    expect(ordreProduits(html)).toEqual([8]);
  });

  it('est sensible a la casse', async () => {
    const { html } = await page('/?page=recherche&mot=modem');
    expect(html).toContain('Aucun resultat.');
  });

  it('affiche le meme prix TTC que le catalogue', async () => {
    const recherche = (await page('/?page=recherche&mot=Modem')).html;
    const catalogue = (await page('/?page=catalogue')).html;
    const prix = (html) => html.match(/Modem 56K externe[\s\S]*?<B>([\d,]+) &euro;<\/B>/)[1];
    expect(prix(recherche)).toBe(prix(catalogue));
    expect(prix(recherche)).toMatch(/^\d+,\d{2}$/);
  });
});

describe('mentions legales', () => {
  it('annonce la TVA a 20 %', async () => {
    const { html } = await page('/?page=mentions');
    expect(html).toContain('TVA a 20 %');
    expect(html).not.toContain('19,6');
  });
});

describe('fichiers statiques', () => {
  it.each([
    ['/css/style.css', 'text/css; charset=utf-8'],
    ['/js/scripts.js', 'text/javascript; charset=utf-8'],
    ['/img/new.gif', 'image/gif'],
    ['/img/produits/p1.jpg', 'image/jpeg'],
    ['/img/banniere.webp', 'image/webp'],
  ])('%s est servi avec le type %s', async (chemin, type) => {
    const r = await page(chemin);
    expect(r.status).toBe(200);
    expect(r.type).toBe(type);
    expect(r.octets.length).toBeGreaterThan(0);
  });
});

describe('pages introuvables', () => {
  it.each([
    '/?page=nexistepas',
    '/nexistepas',
    '/img/absent.gif',
    '/son/fond.mid',
    '/img/curseur.cur',
    '/css/iepngfix.htc',
  ])('%s repond 404 avec la page d\'erreur', async (chemin) => {
    const r = await page(chemin);
    expect(r.status).toBe(404);
    expect(r.type).toBe('text/html; charset=iso-8859-1');
    expect(r.html).toContain('Erreur 404 - Page introuvable');
  });
});

describe('fichiers cites', () => {
  const PAGES = ['/', '/?page=catalogue', '/?page=produit&id=1', '/?page=panier', '/?page=contact'];

  it('tous les fichiers cites par les pages et la feuille de style existent', async () => {
    const sources = [(await page('/css/style.css')).html];
    for (const chemin of PAGES) sources.push((await page(chemin)).html);
    const refs = new Set();
    for (const s of sources) {
      for (const m of s.matchAll(/\/(?:img|css|js|son|old)\/[\w./-]+\.\w+/g)) refs.add(m[0]);
    }
    expect(refs.size).toBeGreaterThan(10);
    for (const ref of refs) {
      expect((await page(ref)).status, ref).toBe(200);
    }
  });
});
