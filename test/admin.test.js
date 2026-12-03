import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

const MDP = 'un mot de passe de test';

function admin(server, pass) {
  const url = server.url + '/?page=admin' + (pass === undefined ? '' : '&pass=' + encodeURIComponent(pass));
  return fetch(url);
}

describe('sans ADMIN_PASSWORD', () => {
  let server;
  beforeAll(async () => {
    server = await startServer({ env: { ADMIN_PASSWORD: '' } });
  });
  afterAll(() => stopServer(server));

  it.each([undefined, '', 'admin123', 'undefined'])('refuse l\'administration (pass=%s)', async (pass) => {
    const res = await admin(server, pass);
    const html = await res.text();
    expect(res.status).toBe(503);
    expect(html).toContain('Administration desactivee');
    expect(html).not.toContain('Commandes');
  });
});

describe('avec ADMIN_PASSWORD', () => {
  let server;
  beforeAll(async () => {
    server = await startServer({ env: { ADMIN_PASSWORD: MDP } });
  });
  afterAll(() => stopServer(server));

  it('demande le mot de passe dans un champ masque', async () => {
    const html = await (await admin(server)).text();
    expect(html).toContain('TYPE=password NAME=pass');
    expect(html).not.toContain('Commandes');
  });

  it.each(['faux', 'admin123', MDP + 'x'])('refuse un mauvais mot de passe (%s)', async (pass) => {
    const html = await (await admin(server, pass)).text();
    expect(html).not.toContain('Commandes');
  });

  it('accepte le bon mot de passe', async () => {
    const res = await admin(server, MDP);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Commandes');
  });

  it('n\'ecrit ni le mot de passe ni le panier dans les logs', async () => {
    await admin(server, 'secret-a-ne-pas-journaliser');
    await fetch(server.url + '/?page=ajout&id=1&qte=1', { redirect: 'manual' });
    await new Promise((r) => setTimeout(r, 100));
    expect(server.logs.stdout).toContain('GET / page=admin');
    expect(server.logs.stdout).not.toContain('secret-a-ne-pas-journaliser');
    expect(server.logs.stdout).not.toContain('pass=');
    expect(server.logs.stdout).not.toContain('DEBUG');
  });

  it('le code ne contient plus de mot de passe', () => {
    expect(fs.readFileSync('server.js', 'utf8')).not.toContain('admin123');
    expect(fs.readFileSync('.env.example', 'utf8')).toMatch(/^ADMIN_PASSWORD=\s*$/m);
  });
});

describe('limite de tentatives', () => {
  let server;
  beforeAll(async () => {
    server = await startServer({ env: { ADMIN_PASSWORD: MDP } });
  });
  afterAll(() => stopServer(server));

  it('un succes remet le compteur a zero', async () => {
    for (let i = 0; i < 4; i++) expect((await admin(server, 'faux')).status).toBe(200);
    expect((await admin(server, MDP)).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await admin(server, 'faux')).status).toBe(200);
    expect((await admin(server, MDP)).status).toBe(200);
  });

  it('bloque apres 5 echecs, meme avec le bon mot de passe', async () => {
    for (let i = 0; i < 5; i++) await admin(server, 'faux');
    const res = await admin(server, MDP);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await res.text()).not.toContain('Commandes');
  });

  it('n\'empeche pas le reste du site de fonctionner', async () => {
    expect((await fetch(server.url + '/')).status).toBe(200);
  });
});
