// XSS via la commande (#17) : les champs saisis sont echappes a l'affichage,
// sur la confirmation comme dans l'administration.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

const CHARGE = '<script>alert(1)</script>';

async function commander(champs) {
  const res = await fetch(server.url + '/?page=valider', {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: 'panier=1:1:29.7804',
    },
    body: new URLSearchParams(champs).toString(),
  });
  return { status: res.status, html: Buffer.from(await res.arrayBuffer()).toString('latin1') };
}

const champsPieges = {
  nom: 'Jean ' + CHARGE,
  email: 'jean@test.fr',
  adresse: CHARGE,
  cp: '59000',
  ville: CHARGE,
};

describe('commande et XSS', () => {
  it('la confirmation echappe le nom saisi', async () => {
    const { html } = await commander(champsPieges);
    expect(html).not.toContain(CHARGE);
    expect(html).toContain('Merci Jean &lt;script&gt;alert(1)&lt;/script&gt; !');
  });

  it('un e-mail piege est refuse a l\'entree (#19), sans etre reinjecte', async () => {
    const r = await commander({ ...champsPieges, email: 'x"><img src=x onerror=alert(2)>@test.fr' });
    expect(r.status).toBe(400);
    expect(r.html).not.toContain('<img src=x');
  });

  it('l\'admin echappe le nom de la commande', async () => {
    const res = await fetch(server.url + '/?page=admin&pass=admin123');
    const html = Buffer.from(await res.arrayBuffer()).toString('latin1');
    expect(html).not.toContain(CHARGE);
    expect(html).toContain('Jean &lt;script&gt;alert(1)&lt;/script&gt; (jean@test.fr)');
  });

  it('l\'admin echappe un stock saisi', async () => {
    await fetch(server.url + '/?page=admin&pass=admin123&action=stock&id=1&val=' + encodeURIComponent(CHARGE));
    const res = await fetch(server.url + '/?page=admin&pass=admin123');
    const html = Buffer.from(await res.arrayBuffer()).toString('latin1');
    expect(html).not.toContain(CHARGE);
  });

  it('la fiche produit echappe un stock saisi dans l\'admin', async () => {
    await fetch(server.url + '/?page=admin&pass=admin123&action=stock&id=1&val=' + encodeURIComponent(CHARGE));
    const res = await fetch(server.url + '/?page=produit&id=1');
    const html = Buffer.from(await res.arrayBuffer()).toString('latin1');
    expect(html).not.toContain(CHARGE);
    expect(html).toContain('(&lt;script&gt;alert(1)&lt;/script&gt; disponibles)');
  });
});
