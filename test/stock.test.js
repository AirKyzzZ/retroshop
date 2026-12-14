import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';
import { connexionAdmin } from './helpers/admin.js';
import { commander } from './helpers/commande.js';

let server;

beforeEach(async () => {
  server = await startServer({ env: { ADMIN_PASSWORD: 'admin123' } });
});
afterEach(() => stopServer(server));

function get(chemin, cookie = '') {
  return fetch(server.url + chemin, { redirect: 'manual', headers: { cookie } });
}

function valider(cookie) {
  return commander(server.url, cookie);
}

function fichier(nom) {
  return path.join(server.dir, 'data', nom);
}

function lire(nom) {
  return JSON.parse(fs.readFileSync(fichier(nom), 'utf8'));
}

function stock(id) {
  return lire('produits.json').find((p) => p.id === id).stock;
}

function fixerStock(id, valeur) {
  const produits = lire('produits.json');
  produits.find((p) => p.id === id).stock = valeur;
  fs.writeFileSync(fichier('produits.json'), JSON.stringify(produits));
}

describe('ajout au panier', () => {
  it('accepte le stock exact', async () => {
    expect((await get('/?page=ajout&id=8&qte=3')).status).toBe(302);
  });

  it('accepte plus de 99 exemplaires si le stock le permet', async () => {
    expect((await get('/?page=ajout&id=4&qte=120')).status).toBe(302);
  });

  it.each([
    ['/?page=ajout&id=8&qte=4', ''],
    ['/?page=ajout&id=8&qte=1', 'panier=8:3'],
  ])('refuse %s avec le cookie "%s"', async (chemin, cookie) => {
    const res = await get(chemin, cookie);
    expect(res.status).toBe(409);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(await res.text()).toContain('Stock insuffisant : 3 disponible(s).');
  });

  it('refuse un produit en rupture', async () => {
    fixerStock(8, 0);
    expect((await get('/?page=ajout&id=8&qte=1')).status).toBe(409);
  });
});

describe('validation', () => {
  it('accepte le stock exact', async () => {
    expect((await valider('panier=8:3')).status).toBe(303);
    expect(stock(8)).toBe(0);
  });

  it.each(['panier=8:4', 'panier=8:2|8:2', 'panier=3:1|8:4'])('refuse %s sans rien enregistrer', async (cookie) => {
    const res = await valider(cookie);
    expect(res.status).toBe(409);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(await res.text()).toContain('Stock insuffisant pour Modem 56K externe : 3 disponible(s).');
    expect(lire('commandes.json')).toHaveLength(3);
    expect(stock(8)).toBe(3);
    expect(stock(3)).toBe(25);
  });

  it('gere un ancien stock enregistre en texte', async () => {
    fixerStock(8, '3');
    expect((await valider('panier=8:1')).status).toBe(303);
    expect(stock(8)).toBe(2);
  });
});

describe('affichage', () => {
  it.each([0, -8, '0', 'abc', '<script>alert(1)</script>'])('un stock de %s affiche une rupture', async (valeur) => {
    fixerStock(8, valeur);
    const html = await (await get('/?page=produit&id=8')).text();
    expect(html).toContain('RUPTURE DE STOCK');
    expect(html).not.toContain('EN STOCK');
    expect(html).not.toContain('alert(1)');
  });

  it('le panier signale une ligne au-dela du stock', async () => {
    const html = await (await get('/?page=panier', 'panier=8:4')).text();
    expect(html).toContain('Stock insuffisant pour Modem 56K externe : 3 disponible(s).');
  });
});

describe('stock admin', () => {
  const saisir = async (val) => {
    const session = await connexionAdmin(server, 'admin123');
    return fetch(server.url + '/?page=admin', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: session.cookie },
      body: new URLSearchParams({ csrf: session.csrf, action: 'stock', id: '8', val }).toString(),
    });
  };

  it.each([
    ['0', 0],
    ['12', 12],
  ])('enregistre %s en entier', async (val, attendu) => {
    await saisir(val);
    expect(stock(8)).toBe(attendu);
  });

  it.each(['', '-1', '1.5', 'abc', '1e3', '<script>alert(1)</script>'])('refuse "%s"', async (val) => {
    const html = await (await saisir(val)).text();
    expect(html).toContain('Stock invalide');
    expect(html).not.toContain('alert(1)');
    expect(stock(8)).toBe(3);
  });
});
