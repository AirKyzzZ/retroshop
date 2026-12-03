// Commande : panier vide refuse, Post/Redirect/Get (#35).
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

const lire = (fichier) => JSON.parse(fs.readFileSync(path.join(server.dir, 'data', fichier), 'utf8'));
const valide = { nom: 'Jean Dupont', email: 'jean@exemple.fr', adresse: '1 rue de la Paix', cp: '59000', ville: 'Lille' };

function poster(cookie) {
  return fetch(server.url + '/?page=valider', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) },
    body: new URLSearchParams(valide).toString(),
  });
}

// cookies "nom=valeur" poses par une reponse, a renvoyer tels quels
const cookiesDe = (res) => res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

describe('commande et panier vide', () => {
  it('sans panier : refusee avec un message clair, rien n\'est enregistre', async () => {
    const avant = lire('commandes.json').length;
    const res = await poster();
    const html = await res.text();
    expect(res.status).toBe(400);
    expect(html).toContain('Votre panier est vide');
    expect(lire('commandes.json')).toHaveLength(avant);
  });

  it('panier vide (cookie vide) : refusee aussi', async () => {
    const avant = lire('commandes.json').length;
    const res = await poster('panier=');
    expect(res.status).toBe(400);
    expect(lire('commandes.json')).toHaveLength(avant);
  });
});

describe('Post/Redirect/Get', () => {
  it('une commande valide redirige en 303 vers la confirmation et vide le panier', async () => {
    const res = await poster('panier=1:1:29.7804');
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/?page=confirmation');
    const cookies = res.headers.getSetCookie().join('\n');
    expect(cookies).toMatch(/^panier=;/m);
    expect(cookies).toMatch(/^remise=0;/m);
  });

  it('la confirmation affiche la derniere commande du client, et la recharger ne cree rien', async () => {
    const avant = lire('commandes.json').length;
    const res = await poster('panier=1:1:29.7804');
    const id = lire('commandes.json').at(-1).id;
    expect(lire('commandes.json')).toHaveLength(avant + 1);

    for (let i = 0; i < 2; i++) {
      const conf = await fetch(server.url + res.headers.get('location'), { headers: { Cookie: cookiesDe(res) } });
      const html = await conf.text();
      expect(conf.status).toBe(200);
      expect(html).toContain('Merci Jean Dupont !');
      expect(html).toContain('Votre commande n&deg;' + id);
    }
    expect(lire('commandes.json')).toHaveLength(avant + 1);
  });

  it('rejouer le POST apres la commande (F5) ne cree pas une seconde commande', async () => {
    const premier = await poster('panier=1:1:29.7804');
    const avant = lire('commandes.json').length;
    // le navigateur renvoie le POST avec les cookies recus : panier vide
    const rejoue = await poster(cookiesDe(premier));
    expect(rejoue.status).toBe(400);
    expect(lire('commandes.json')).toHaveLength(avant);
  });

  it('sans commande recente, la confirmation ne montre rien de personnel', async () => {
    const res = await fetch(server.url + '/?page=confirmation');
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('Aucune commande recente');
    expect(html).not.toContain('Merci');
  });
});
