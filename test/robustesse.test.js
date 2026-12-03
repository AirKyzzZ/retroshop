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

function fichier(nom) {
  return path.join(server.dir, 'data', nom);
}

async function serveurDebout() {
  expect((await get('/?page=accueil')).status).toBe(200);
}

describe('produit inexistant', () => {
  it.each(['/?page=ajout&id=999&qte=1', '/?page=ajout&qte=1', '/?page=ajout'])('%s repond 404', async (chemin) => {
    const res = await get(chemin);
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('Produit inconnu');
    await serveurDebout();
  });

  it("un id inconnu deja dans le cookie ne fait pas passer l'ajout", async () => {
    expect((await get('/?page=ajout&id=999&qte=1', 'panier=999:1')).status).toBe(404);
    await serveurDebout();
  });

  it('le panier ignore la ligne inconnue et garde les autres', async () => {
    const html = await (await get('/?page=panier', 'panier=999:1|3:2')).text();
    expect(html).toContain('Tapis de souris Dragon');
    expect(html).toContain('Sous-total : 5.9799999999999995 &euro;');
    await serveurDebout();
  });

  it.each(['panier=999:1', 'panier=abc', 'panier=|'])('le cookie %s donne un panier vide', async (cookie) => {
    const res = await get('/?page=panier', cookie);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Votre panier est vide');
    await serveurDebout();
  });

  it("la commande n'enregistre pas la ligne inconnue", async () => {
    await valider('panier=999:1|3:2');
    const commande = JSON.parse(fs.readFileSync(fichier('commandes.json'), 'utf8'))[3];
    expect(commande.lignes).toEqual([{ id: '3', qte: 2, prix: 2.9899999999999998 }]);
    expect(commande.total).toBeCloseTo(11.88);
  });
});

describe('filet global', () => {
  it('une exception pendant une requete GET repond 500', async () => {
    fs.writeFileSync(fichier('livredor.json'), '{');
    const res = await get('/?page=livredor');
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('SyntaxError');
    await serveurDebout();
  });

  it.each(['valider', 'livredor_ajout'])('une exception pendant le POST %s repond 500', async (page) => {
    fs.writeFileSync(fichier('commandes.json'), '{');
    fs.writeFileSync(fichier('livredor.json'), '{');
    const corps = page == 'valider' ? COMMANDE + '&jeton=' + (await jetonCommande(server.url)) : 'nom=a&message=b';
    // panier non vide (#35) : la commande va jusqu'a la lecture de commandes.json
    const res = await fetch(server.url + '/?page=' + page, {
      method: 'POST',
      headers: { cookie: 'panier=3:1' },
      body: corps,
    });
    expect(res.status).toBe(500);
    await serveurDebout();
  });
});
