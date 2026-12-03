// Tout le site en UTF-8 (#38) : en-tetes, <meta charset>, corps POST, donnees.
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';
import { jetonCommande } from './helpers/commande.js';
import { connexionAdmin } from './helpers/admin.js';

let server;

beforeAll(async () => {
  server = await startServer({ env: { ADMIN_PASSWORD: 'admin123' } });
});
afterAll(() => stopServer(server));

const lire = (fichier) => JSON.parse(fs.readFileSync(path.join(server.dir, 'data', fichier), 'utf8'));
const TEXTE = 'Café à 5 € 🎉 Noël';

function poster(page, champs, cookie) {
  return fetch(server.url + '/?page=' + page, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) },
    body: new URLSearchParams(champs).toString(),
  });
}

describe('UTF-8', () => {
  it('les pages sont annoncees en UTF-8 (en-tete et meta)', async () => {
    const res = await fetch(server.url + '/?page=accueil');
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await res.text()).toContain('<meta charset="utf-8">');
  });

  it("livre d'or : é, € et emoji stockes et reaffiches intacts", async () => {
    await poster('livredor_ajout', { nom: 'René', message: TEXTE });
    expect(lire('livredor.json').at(-1)).toMatchObject({ nom: 'René', message: TEXTE });
    const html = await (await fetch(server.url + '/?page=livredor')).text();
    expect(html).toContain('René - ');
    expect(html).toContain(TEXTE);
    expect(html).not.toContain('�');
  });

  it('commande : é, € et emoji stockes et reaffiches intacts', async () => {
    const res = await poster(
      'valider',
      {
        nom: 'Hélène 🎉',
        email: 'helene@exemple.fr',
        adresse: '3 allée des Peupliers',
        cp: '59000',
        ville: 'Villeneuve-d’Ascq',
        jeton: await jetonCommande(server.url),
      },
      'panier=1:1:29.7804',
    );
    expect(lire('commandes.json').at(-1)).toMatchObject({
      nom: 'Hélène 🎉',
      adresse: '3 allée des Peupliers',
      ville: 'Villeneuve-d’Ascq',
    });
    const cookies = res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
    const conf = await (await fetch(server.url + res.headers.get('location'), { headers: { Cookie: cookies } })).text();
    expect(conf).toContain('Merci Hélène 🎉 !');
    const { html: admin } = await connexionAdmin(server, 'admin123');
    expect(admin).toContain('Hélène 🎉 (helene@exemple.fr)');
  });

  it("recherche : un emoji a la limite des 50 caracteres n'est pas coupe en deux", async () => {
    const mot = 'a'.repeat(49) + '🎉🎉';
    const html = await (await fetch(server.url + '/?page=recherche&mot=' + encodeURIComponent(mot))).text();
    expect(html).toContain('Resultats pour : <B>' + 'a'.repeat(49) + '🎉</B>');
    expect(html).not.toContain('\uFFFD');
  });

  it('recherche : un terme accentue est reaffiche intact', async () => {
    const html = await (await fetch(server.url + '/?page=recherche&mot=' + encodeURIComponent('clé'))).text();
    expect(html).toContain('Resultats pour : <B>clé</B>');
  });
});
