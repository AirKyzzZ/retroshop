// Commande : panier vide refuse, Post/Redirect/Get (#35).
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';
import { jetonCommande } from './helpers/commande.js';
import { actionAdmin, connexionAdmin } from './helpers/admin.js';

let server;

beforeAll(async () => {
  server = await startServer({ env: { ADMIN_PASSWORD: 'admin123' } });
});
afterAll(() => stopServer(server));

const lire = (fichier) => JSON.parse(fs.readFileSync(path.join(server.dir, 'data', fichier), 'utf8'));
const valide = {
  nom: 'Jean Dupont',
  email: 'jean@exemple.fr',
  adresse: '1 rue de la Paix',
  cp: '59000',
  ville: 'Lille',
};

async function poster(cookie, champs = valide, jeton) {
  return fetch(server.url + '/?page=valider', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) },
    body: new URLSearchParams({ ...champs, jeton: jeton ?? (await jetonCommande(server.url)) }).toString(),
  });
}

const confirmation = async (res) =>
  (await fetch(server.url + '/?page=confirmation', { headers: { Cookie: cookiesDe(res) } })).text();

// cookies "nom=valeur" poses par une reponse, a renvoyer tels quels
const cookiesDe = (res) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');

describe('commande et panier vide', () => {
  it("sans panier : refusee avec un message clair, rien n'est enregistre", async () => {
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
    const jeton = await jetonCommande(server.url);
    await poster('panier=1:1:29.7804', valide, jeton);
    const avant = lire('commandes.json').length;
    // le navigateur renvoie le meme POST, meme jeton, avec l'ancien panier
    const rejoue = await poster('panier=1:1:29.7804', valide, jeton);
    expect(rejoue.status).toBe(409);
    expect(await rejoue.text()).toContain('deja ete envoye');
    expect(lire('commandes.json')).toHaveLength(avant);
  });

  it("deux POST simultanes du meme formulaire ne creent qu'une commande", async () => {
    const avant = lire('commandes.json').length;
    const jeton = await jetonCommande(server.url);
    const statuts = (await Promise.all([1, 2].map(() => poster('panier=1:1:29.7804', valide, jeton)))).map(
      (r) => r.status,
    );
    expect(statuts.sort()).toEqual([303, 409]);
    expect(lire('commandes.json')).toHaveLength(avant + 1);
  });

  it('un POST sans jeton ou avec un jeton inconnu est refuse', async () => {
    const avant = lire('commandes.json').length;
    expect((await poster('panier=1:1:29.7804', valide, '')).status).toBe(409);
    expect((await poster('panier=1:1:29.7804', valide, 'abc123')).status).toBe(409);
    expect(lire('commandes.json')).toHaveLength(avant);
  });

  it('un formulaire refuse en propose un nouveau jeton, et la saisie corrigee passe', async () => {
    const refus = await poster('panier=1:1:29.7804', { ...valide, cp: 'abc' });
    expect(refus.status).toBe(400);
    const nouveau = (await refus.text()).match(/NAME=jeton VALUE="([0-9a-f]+)"/)[1];
    expect((await poster('panier=1:1:29.7804', valide, nouveau)).status).toBe(303);
  });

  it('la confirmation garde la commande du client meme si son numero est reutilise', async () => {
    const alice = await poster('panier=1:1:29.7804', { ...valide, nom: 'Alice Martin' });
    const id = lire('commandes.json').at(-1).id;
    await actionAdmin(server, await connexionAdmin(server, 'admin123'), { action: 'supprimer', id: String(id) });
    await poster('panier=1:1:29.7804', { ...valide, nom: 'Bob Durand' });
    expect(lire('commandes.json').at(-1)).toMatchObject({ id, nom: 'Bob Durand' });
    const html = await confirmation(alice);
    expect(html).toContain('Merci Alice Martin !');
    expect(html).not.toContain('Bob');
  });

  it('un panier sans aucune ligne lisible (panier=|) est refuse comme vide', async () => {
    const avant = lire('commandes.json').length;
    const res = await poster('panier=%7C');
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('Votre panier est vide');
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
