import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SEUIL_GRATUIT } from '../lib/cart.js';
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
  return Number(html.match(/TOTAL A PAYER : (-?\d+,\d{2}) &euro;/)[1].replace(',', '.'));
}

describe('panier', () => {
  it('est ajoute dans le cookie puis redirige vers le panier', async () => {
    const res = await get('/?page=ajout&id=3&qte=2');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/?page=panier');
    expect(cookieRecu(res)).toBe('panier=3:2');
  });

  it('garde les lignes deja presentes', async () => {
    const res = await get('/?page=ajout&id=3&qte=1', 'panier=7:1');
    expect(cookieRecu(res)).toBe('panier=7:1|3:1');
  });

  it('affiche le nom, la quantite et le sous-total de chaque ligne', async () => {
    const html = await panierHtml('panier=3:2|7:1');
    expect(html).toContain('Tapis de souris Dragon');
    expect(html).toContain('Ecran CRT 17 pouces');
    expect(html).toContain('<TD>6,00 &euro;</TD>');
    expect(html).toContain('Sous-total : 112,80 &euro;');
  });

  it('supprime uniquement la ligne demandee', async () => {
    const res = await get('/?page=suppr&id=3', 'panier=3:2|7:1');
    expect(res.status).toBe(302);
    expect(cookieRecu(res)).toBe('panier=7:1');
  });

  it('supprime la ligne meme si le cookie porte un id avec un zero devant', async () => {
    const res = await get('/?page=suppr&id=3', 'panier=03:1|7:1');
    expect(cookieRecu(res)).toBe('panier=7:1');
  });

  it('est vide apres suppression de la derniere ligne', async () => {
    const res = await get('/?page=suppr&id=3', 'panier=3:2');
    expect(cookieRecu(res)).toBe('panier=');
    expect(await panierHtml('panier=')).toContain('Votre panier est vide');
  });

  it('deux ajouts du meme produit additionnent les quantites', async () => {
    const res = await get('/?page=ajout&id=3&qte=1', 'panier=3:1');
    expect(cookieRecu(res)).toBe('panier=3:2');
  });

  it("une quantite illisible dans le cookie est remplacee par l'ajout", async () => {
    const res = await get('/?page=ajout&id=3&qte=2', 'panier=3:abc');
    expect(cookieRecu(res)).toBe('panier=3:2');
  });
});

describe('frais de port et remise', () => {
  it.each([
    ['5:2', 48.86],
    ['5:3', 64.44],
  ])('le panier %s donne %s a payer', async (ligne, total) => {
    expect(totalAffiche(await panierHtml('panier=' + ligne))).toBeCloseTo(total);
  });

  it('le seuil de gratuite est teste apres la remise', async () => {
    expect(totalAffiche(await panierHtml('panier=1:1|5:1; remise=NOEL10'))).toBe(52.12);
  });

  it('les messages annoncent le meme seuil que le calcul', async () => {
    const html = await (await get('/?page=accueil')).text();
    expect(html).toContain('Livraison GRATUITE des ' + SEUIL_GRATUIT + ' euros');
    expect(html.match(/livraison gratuite/gi)).toHaveLength(1);
  });

  it('la remise ne porte pas sur les frais de port', async () => {
    const html = await panierHtml('panier=3:2; remise=NOEL10');
    expect(html).toContain('Remise : 10 %');
    expect(totalAffiche(html)).toBe(11.3);
  });
});

describe('codes promo', () => {
  it.each([
    ['NOEL10', 'remise=NOEL10'],
    ['BIENVENUE5', 'remise=BIENVENUE5'],
  ])('%s est enregistre dans le cookie', async (code, cookie) => {
    const res = await get('/?page=code&code=' + code);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/?page=panier&promo=ok');
    expect(cookieRecu(res)).toBe(cookie);
  });

  it.each(['INCONNU', 'noel10', '', '__proto__', 'constructor'])('le code "%s" est inconnu', async (code) => {
    const res = await get('/?page=code&code=' + code, 'remise=NOEL10');
    expect(res.headers.get('location')).toBe('/?page=panier&promo=inconnu');
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it('un code deja applique est signale', async () => {
    const res = await get('/?page=code&code=NOEL10', 'remise=NOEL10');
    expect(res.headers.get('location')).toBe('/?page=panier&promo=deja');
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it('un autre code remplace le premier', async () => {
    const res = await get('/?page=code&code=BIENVENUE5', 'remise=NOEL10');
    expect(cookieRecu(res)).toBe('remise=BIENVENUE5');
  });

  it.each([
    ['ok', 'Code promo applique.'],
    ['inconnu', 'Code promo inconnu.'],
    ['deja', 'Ce code promo est deja applique.'],
  ])('le panier affiche le message %s', async (promo, message) => {
    const html = await (await get('/?page=panier&promo=' + promo, 'panier=3:1')).text();
    expect(html).toContain(message);
  });

  it("un message inconnu n'est pas affiche", async () => {
    const html = await (await get('/?page=panier&promo=%3Cscript%3Ealert(1)%3C/script%3E', 'panier=3:1')).text();
    expect(html).not.toContain('alert(1)');
    expect(html).not.toContain('undefined');
  });

  it.each(['110', '10', '-50', 'abc', '__proto__'])(
    'un cookie remise force a %s ne donne aucune remise',
    async (remise) => {
      const html = await panierHtml('panier=7:1; remise=' + remise);
      expect(html).toContain('Remise : 0 %');
      expect(totalAffiche(html)).toBe(106.8);
      await valider('panier=7:1; remise=' + remise);
      expect(lire('commandes.json')[3].total).toBeCloseTo(106.8);
    },
  );
});

describe('validation de la commande', () => {
  it('enregistre la commande', async () => {
    const res = await valider('panier=3:2|7:1; remise=NOEL10');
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
        { id: '3', qte: 2, prix: 3 },
        { id: '7', qte: 1, prix: 106.8 },
      ],
      total: 101.52,
      statut: 'nouvelle',
    });
  });

  it('decremente uniquement le stock des produits commandes', async () => {
    const avant = lire('produits.json');
    await valider('panier=3:2|7:1');
    const attendu = { 3: 23, 7: 4 };
    for (const p of avant) {
      expect(stock(p.id)).toBe(attendu[p.id] ?? p.stock);
    }
  });

  it('redirige vers la confirmation, qui affiche la commande, et vide le panier et la remise (#35)', async () => {
    const res = await valider('panier=3:2; remise=NOEL10', { redirect: 'manual' });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/?page=confirmation');
    const cookies = res.headers.getSetCookie();
    expect(cookies.map((c) => c.split(';')[0]).slice(0, 2)).toEqual(['panier=', 'remise=0']);
    const html = await (await get('/?page=confirmation', cookies.map((c) => c.split(';')[0]).join('; '))).text();
    expect(html).toContain('Merci Client Test !');
    expect(html).toContain('commande n&deg;4');
    expect(html).toContain('Montant : <B>11,30 &euro;</B>');
  });

  it('date la commande du jour en ISO 8601 (#31)', async () => {
    const jours = [new Date()];
    await valider('panier=3:1');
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
});
