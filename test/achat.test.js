import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';
import { jetonCommande } from './helpers/commande.js';

let server;

beforeEach(async () => {
  server = await startServer();
});
afterEach(() => stopServer(server));

function get(chemin, cookie = '') {
  return fetch(server.url + chemin, { redirect: 'manual', headers: { cookie } });
}

async function panierHtml(cookie) {
  return (await get('/?page=panier', cookie)).text();
}

async function valider(cookie, options = {}) {
  const jeton = await jetonCommande(server.url);
  return fetch(server.url + '/?page=valider', {
    method: 'POST',
    ...options,
    headers: { cookie },
    body: new URLSearchParams({
      nom: 'Client Test',
      email: 'client@example.test',
      adresse: '1 rue du Test',
      cp: '59000',
      ville: 'LILLE',
      jeton,
    }),
  });
}

function lire(nom) {
  return JSON.parse(fs.readFileSync(path.join(server.dir, 'data', nom), 'utf8'));
}

function stock(id) {
  return lire('produits.json').find((p) => p.id === id).stock;
}

function cookieRecu(res) {
  const [brut] = res.headers.getSetCookie();
  return unescape(brut.split(';')[0]);
}

function totalAffiche(html) {
  return Number(html.match(/TOTAL A PAYER : (\S+) &euro;/)[1]);
}

describe('panier', () => {
  it('est ajoute dans le cookie puis redirige vers le panier', async () => {
    const res = await get('/?page=ajout&id=3&qte=2');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/?page=panier');
    expect(cookieRecu(res)).toBe('panier=3:2:2.9899999999999998');
  });

  it('garde les lignes deja presentes', async () => {
    const res = await get('/?page=ajout&id=3&qte=1', 'panier=7:1:100');
    expect(cookieRecu(res)).toMatch(/^panier=7:1:100\|3:1:2\.98/);
  });

  it('affiche le nom, la quantite et le sous-total de chaque ligne', async () => {
    const html = await panierHtml('panier=3:2:10|7:1:5');
    expect(html).toContain('Tapis de souris Dragon');
    expect(html).toContain('Ecran CRT 17 pouces');
    expect(html).toContain('<FONT SIZE=2>20</FONT>');
    expect(html).toContain('Sous-total : 25 &euro;');
  });

  it('supprime uniquement la ligne demandee', async () => {
    const res = await get('/?page=suppr&id=3', 'panier=3:2:10|7:1:5');
    expect(res.status).toBe(302);
    expect(cookieRecu(res)).toBe('panier=7:1:5');
  });

  it('est vide apres suppression de la derniere ligne', async () => {
    const res = await get('/?page=suppr&id=3', 'panier=3:2:10');
    expect(cookieRecu(res)).toBe('panier=');
    expect(await panierHtml('panier=')).toContain('Votre panier est vide');
  });

  it('current behaviour: deux ajouts concatenent les quantites (1 + 1 = 11)', async () => {
    const res = await get('/?page=ajout&id=3&qte=1', 'panier=3:1:10');
    expect(cookieRecu(res)).toBe('panier=3:11:10');
  });

  it('current behaviour: une quantite absente est stockee comme undefined', async () => {
    const res = await get('/?page=ajout&id=3');
    expect(cookieRecu(res)).toMatch(/^panier=3:undefined:/);
  });

  it('current behaviour: le prix du cookie est utilise pour le total', async () => {
    expect(totalAffiche(await panierHtml('panier=7:1:0.01'))).toBeCloseTo(5.91);
  });
});

describe('frais de port et remise', () => {
  it.each([
    [49.99, 55.89],
    [50.01, 50.01],
  ])('un sous-total de %s donne %s a payer', async (prix, total) => {
    expect(totalAffiche(await panierHtml('panier=7:1:' + prix))).toBeCloseTo(total);
  });

  it('current behaviour: le port est paye a 50 euros pile', async () => {
    expect(totalAffiche(await panierHtml('panier=7:1:50'))).toBeCloseTo(55.9);
  });

  it('current behaviour: le seuil de gratuite est teste avant la remise', async () => {
    expect(totalAffiche(await panierHtml('panier=7:1:51; remise=10'))).toBeCloseTo(45.9);
  });

  it('la remise ne porte pas sur les frais de port', async () => {
    const html = await panierHtml('panier=7:1:20; remise=10');
    expect(html).toContain('Remise : 10 %');
    expect(totalAffiche(html)).toBeCloseTo(23.9);
  });
});

describe('codes promo', () => {
  it.each([
    ['NOEL10', 'remise=10'],
    ['BIENVENUE5', 'remise=5'],
    ['INCONNU', 'remise=0'],
    ['noel10', 'remise=0'],
  ])('%s donne %s', async (code, cookie) => {
    const res = await get('/?page=code&code=' + code);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/?page=panier');
    expect(cookieRecu(res)).toBe(cookie);
  });

  it('current behaviour: un code se cumule avec lui-meme', async () => {
    const res = await get('/?page=code&code=NOEL10', 'remise=10');
    expect(cookieRecu(res)).toBe('remise=20');
  });

  it('current behaviour: la remise peut rendre le total negatif', async () => {
    const html = await panierHtml('panier=7:1:106.444; remise=110');
    expect(totalAffiche(html)).toBeCloseTo(-10.6444);
  });
});

describe('validation de la commande', () => {
  it('enregistre la commande', async () => {
    const res = await valider('panier=3:2:10|7:1:40; remise=10');
    expect(res.status).toBe(200);
    expect(lire('commandes.json')).toHaveLength(4);
    expect(lire('commandes.json')[3]).toMatchObject({
      id: 4,
      nom: 'Client Test',
      email: 'client@example.test',
      adresse: '1 rue du Test',
      cp: '59000',
      ville: 'LILLE',
      lignes: [
        { id: '3', qte: '2', prix: '10' },
        { id: '7', qte: '1', prix: '40' },
      ],
      total: 54,
      statut: 'nouvelle',
    });
  });

  it('decremente uniquement le stock des produits commandes', async () => {
    const avant = lire('produits.json');
    await valider('panier=3:2:10|7:1:40');
    const attendu = { 3: 23, 7: 4 };
    for (const p of avant) {
      expect(stock(p.id)).toBe(attendu[p.id] ?? p.stock);
    }
  });

  it('redirige vers la confirmation, qui affiche la commande, et vide le panier et la remise (#35)', async () => {
    const res = await valider('panier=3:2:10; remise=10', { redirect: 'manual' });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/?page=confirmation');
    const cookies = res.headers.getSetCookie();
    expect(cookies.map((c) => c.split(';')[0]).slice(0, 2)).toEqual(['panier=', 'remise=0']);
    const html = await (await get('/?page=confirmation', cookies.map((c) => c.split(';')[0]).join('; '))).text();
    expect(html).toContain('Merci Client Test !');
    expect(html).toContain('commande n&deg;4');
    expect(html).toContain('Montant : <B>23.9 &euro;</B>');
  });

  it('date la commande du jour en ISO 8601 (#31)', async () => {
    const jours = [new Date()];
    await valider('panier=3:1:10');
    jours.push(new Date());
    const deux = (n) => String(n).padStart(2, '0');
    const attendues = jours.map((d) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`);
    expect(attendues).toContain(lire('commandes.json')[3].date);
  });

  it('un panier vide est refuse (#35)', async () => {
    const res = await valider('');
    expect(res.status).toBe(400);
    expect(lire('commandes.json')).toHaveLength(3);
  });

  it('current behaviour: le stock devient negatif', async () => {
    await valider('panier=8:11:10');
    expect(stock(8)).toBe(-8);
  });

  it('current behaviour: une quantite negative augmente le stock', async () => {
    await valider('panier=8:-3:10');
    expect(stock(8)).toBe(6);
    expect(lire('commandes.json')[3].total).toBeCloseTo(-24.1);
  });
});
