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

// une saisie complete et valide (#19) : seul le panier change d'un test a l'autre
const COMMANDE = 'nom=Client&email=client%40test.fr&adresse=1+rue+des+Lilas&cp=59000&ville=Lille';

async function valider(cookie) {
  const jeton = await jetonCommande(server.url);
  return fetch(server.url + '/?page=valider', {
    method: 'POST',
    headers: { cookie },
    body: COMMANDE + '&jeton=' + jeton,
  });
}

function lire(nom) {
  return JSON.parse(fs.readFileSync(path.join(server.dir, 'data', nom), 'utf8'));
}

const INVALIDES = ['0', '-3', '1.5', '1e1', 'abc', '', 'undefined', 'Infinity', '100', '<script>alert(1)</script>'];

describe('prix relu cote serveur', () => {
  it("le cookie ne porte que l'id et la quantite", async () => {
    const res = await get('/?page=ajout&id=3&qte=2');
    expect(unescape(res.headers.getSetCookie()[0].split(';')[0])).toBe('panier=3:2');
  });

  it('un prix force dans le cookie est ignore dans le panier', async () => {
    const html = await (await get('/?page=panier', 'panier=7:1:0.01')).text();
    expect(html).toContain('Sous-total : 106.444 &euro;');
  });

  it('un prix force dans le cookie est ignore dans la commande', async () => {
    await valider('panier=7:1:0.01');
    expect(lire('commandes.json')[3]).toMatchObject({ total: 106.444, lignes: [{ id: '7', qte: 1, prix: 106.444 }] });
  });
});

describe('quantite', () => {
  it.each(INVALIDES)('l\'ajout refuse la quantite "%s"', async (qte) => {
    const res = await get('/?page=ajout&id=3&qte=' + encodeURIComponent(qte));
    expect(res.status).toBe(400);
    expect(res.headers.getSetCookie()).toEqual([]);
    const html = await res.text();
    expect(html).toContain('Quantite invalide');
    expect(html).not.toContain('<script>alert');
  });

  it("l'ajout refuse une quantite absente", async () => {
    expect((await get('/?page=ajout&id=3')).status).toBe(400);
  });

  it.each(['1', '99'])("l'ajout accepte la quantite %s", async (qte) => {
    expect((await get('/?page=ajout&id=3&qte=' + qte)).status).toBe(302);
  });

  it.each(INVALIDES)('une ligne de cookie de quantite "%s" est ignoree', async (qte) => {
    const cookie = 'panier=' + escape('8:' + qte + '|3:2');
    const html = await (await get('/?page=panier', cookie)).text();
    expect(html).not.toContain('Modem 56K externe</FONT></TD>');
    expect(html).not.toContain('<script>alert');
    await valider(cookie);
    expect(lire('produits.json').find((p) => p.id === 8).stock).toBe(3);
    expect(lire('produits.json').find((p) => p.id === 3).stock).toBe(23);
    expect(lire('commandes.json')[3].lignes).toHaveLength(1);
  });
});
