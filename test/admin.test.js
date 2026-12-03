import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

const MDP = 'un mot de passe de test';
let server;

const demarrer = (mdp) => async () => {
  server = await startServer({ env: { ADMIN_PASSWORD: mdp } });
};
const arreter = () => stopServer(server);

function get(chemin, cookie) {
  return fetch(server.url + chemin, { redirect: 'manual', headers: cookie ? { Cookie: cookie } : {} });
}

function post(champs, cookie) {
  return fetch(server.url + '/?page=admin', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) },
    body: new URLSearchParams(champs).toString(),
  });
}

const commandes = () => JSON.parse(fs.readFileSync(path.join(server.dir, 'data/commandes.json'), 'utf8'));
const produits = () => JSON.parse(fs.readFileSync(path.join(server.dir, 'data/produits.json'), 'utf8'));

async function seConnecter() {
  const res = await post({ pass: MDP });
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const html = await (await get('/?page=admin', cookie)).text();
  const csrf = html.match(/NAME=csrf VALUE=([0-9a-f]+)/)[1];
  return { cookie, csrf, html };
}

describe('sans ADMIN_PASSWORD', () => {
  beforeAll(demarrer(''));
  afterAll(arreter);

  it("refuse l'affichage, la connexion et les actions", async () => {
    for (const res of [
      await get('/?page=admin'),
      await post({ pass: '' }),
      await post({ pass: 'admin123' }),
      await post({ action: 'supprimer', id: '1' }),
    ]) {
      expect(res.status).toBe(503);
      expect(res.headers.get('set-cookie')).toBeNull();
      expect(await res.text()).toContain('Administration desactivee');
    }
    expect(commandes()).toHaveLength(3);
  });
});

describe('connexion', () => {
  beforeAll(demarrer(MDP));
  afterAll(arreter);

  it('affiche un formulaire en POST avec un champ masque', async () => {
    const html = await (await get('/?page=admin')).text();
    expect(html).toContain('<FORM ACTION="/?page=admin" METHOD=POST ACCEPT-CHARSET="UTF-8">');
    expect(html).toContain('TYPE=password NAME=pass');
    expect(html).not.toContain('Commandes');
  });

  it('refuse un mauvais mot de passe', async () => {
    const res = await post({ pass: 'faux' });
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it("ignore un mot de passe passe dans l'URL", async () => {
    const html = await (await get('/?page=admin&pass=' + encodeURIComponent(MDP))).text();
    expect(html).not.toContain('Commandes');
  });

  it('ouvre une session avec un cookie HttpOnly et SameSite=Strict', async () => {
    const res = await post({ pass: MDP });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/?page=admin');
    const cookie = res.headers.get('set-cookie');
    expect(cookie).toMatch(/^admin=[0-9a-f]{64};/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
  });

  it('ne met le mot de passe ni dans le HTML, ni dans les URL, ni dans les logs', async () => {
    const { html } = await seConnecter();
    expect(html).toContain('Commandes');
    expect(html).not.toContain(MDP);
    expect(html).not.toContain(encodeURIComponent(MDP));
    expect(html).not.toContain('pass=');
    expect(server.logs.stdout).not.toContain(MDP);
    expect(server.logs.stdout).not.toContain('DEBUG');
  });

  it('refuse un cookie de session invente', async () => {
    const html = await (await get('/?page=admin', 'admin=' + 'a'.repeat(64))).text();
    expect(html).not.toContain('Commandes');
  });

  it('refuse un formulaire trop grand', async () => {
    expect((await post({ pass: 'x'.repeat(20000) })).status).toBe(413);
  });

  it('le code ne contient plus de mot de passe', () => {
    expect(fs.readFileSync('server.js', 'utf8')).not.toContain('admin123');
    expect(fs.readFileSync('.env.example', 'utf8')).toMatch(/^ADMIN_PASSWORD=\s*$/m);
  });
});

describe('actions', () => {
  beforeAll(demarrer(MDP));
  afterAll(arreter);

  it('refuse une action en GET, meme connecte', async () => {
    const { cookie, csrf } = await seConnecter();
    const res = await get('/?page=admin&action=supprimer&id=1&csrf=' + csrf, cookie);
    expect(res.status).toBe(405);
    expect(commandes()).toHaveLength(3);
  });

  it('refuse une action sans session', async () => {
    const { csrf } = await seConnecter();
    expect((await post({ action: 'supprimer', id: '1', csrf })).status).toBe(403);
    expect(commandes()).toHaveLength(3);
  });

  it('refuse une action sans jeton ou avec un mauvais jeton', async () => {
    const { cookie } = await seConnecter();
    const autre = await seConnecter();
    for (const champs of [{}, { csrf: '' }, { csrf: 'faux' }, { csrf: autre.csrf }]) {
      const res = await post({ action: 'supprimer', id: '1', ...champs }, cookie);
      expect(res.status).toBe(403);
    }
    expect(commandes()).toHaveLength(3);
  });

  it('accepte une action valide', async () => {
    const { cookie, csrf } = await seConnecter();
    expect((await post({ action: 'stock', id: '1', val: '7', csrf }, cookie)).status).toBe(302);
    expect(produits()[0].stock).toBe('7');
    expect((await post({ action: 'supprimer', id: '1', csrf }, cookie)).status).toBe(302);
    expect(commandes().map((c) => c.id)).toEqual([2, 3]);
  });

  it('la deconnexion invalide la session', async () => {
    const { cookie, csrf } = await seConnecter();
    await post({ action: 'deconnexion', csrf }, cookie);
    expect(await (await get('/?page=admin', cookie)).text()).not.toContain('Commandes');
  });
});

describe('limite de tentatives', () => {
  beforeAll(demarrer(MDP));
  afterAll(arreter);

  it('un succes remet le compteur a zero', async () => {
    for (let tour = 0; tour < 2; tour++) {
      for (let i = 0; i < 4; i++) expect((await post({ pass: 'faux' })).status).toBe(401);
      expect((await post({ pass: MDP })).status).toBe(302);
    }
  });

  it('bloque apres 5 echecs, meme avec le bon mot de passe', async () => {
    for (let i = 0; i < 5; i++) await post({ pass: 'faux' });
    const res = await post({ pass: MDP });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it("n'empeche pas le reste du site de fonctionner", async () => {
    expect((await get('/')).status).toBe(200);
  });
});

describe('formulaire admin et UTF-8', () => {
  beforeAll(demarrer('mot de passe accentue é'));
  afterAll(arreter);

  it('accepte un mot de passe non ASCII envoye en UTF-8', async () => {
    const res = await post({ pass: 'mot de passe accentue é' });
    expect(res.status).toBe(302);
    expect(res.headers.get('set-cookie')).toMatch(/^admin=/);
  });

  it('declare UTF-8 sur le formulaire de connexion', async () => {
    const html = await (await get('/?page=admin')).text();
    expect(html).toContain('METHOD=POST ACCEPT-CHARSET="UTF-8"');
  });

  it('compte la limite du formulaire en octets, pas en caracteres', async () => {
    // 5005 caracteres mais 10005 octets en UTF-8
    const res = await post({ pass: 'é'.repeat(5000) });
    expect(res.status).toBe(413);
  });
});
