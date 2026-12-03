// XSS via la commande (#17) : les champs saisis sont echappes a l'affichage,
// sur la confirmation comme dans l'administration.
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';
import { jetonCommande } from './helpers/commande.js';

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
    body: new URLSearchParams({ ...champs, jeton: await jetonCommande(server.url) }).toString(),
  });
  if (res.status === 303) {
    // Post/Redirect/Get (#35) : la confirmation est sur la page suivante
    const cookies = res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
    const conf = await fetch(server.url + res.headers.get('location'), { headers: { Cookie: cookies } });
    return { status: conf.status, html: Buffer.from(await conf.arrayBuffer()).toString('utf8') };
  }
  return { status: res.status, html: Buffer.from(await res.arrayBuffer()).toString('utf8') };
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

  it("un e-mail piege est refuse a l'entree (#19), sans etre reinjecte", async () => {
    const r = await commander({ ...champsPieges, email: 'x"><img src=x onerror=alert(2)>@test.fr' });
    expect(r.status).toBe(400);
    expect(r.html).not.toContain('<img src=x');
  });

  it("l'admin echappe le nom de la commande", async () => {
    const res = await fetch(server.url + '/?page=admin&pass=admin123');
    const html = Buffer.from(await res.arrayBuffer()).toString('utf8');
    expect(html).not.toContain(CHARGE);
    expect(html).toContain('Jean &lt;script&gt;alert(1)&lt;/script&gt; (jean@test.fr)');
  });

  it("l'admin echappe l'e-mail d'une commande enregistree avant la validation (#19)", async () => {
    // une commande ancienne, ecrite avant que #19 refuse ces e-mails a l'entree
    const fichier = path.join(server.dir, 'data', 'commandes.json');
    const commandes = JSON.parse(fs.readFileSync(fichier, 'utf8'));
    commandes.push({ ...commandes[0], id: 99, nom: 'Ancien', email: 'x"><img src=x onerror=alert(2)>@test.fr' });
    fs.writeFileSync(fichier, JSON.stringify(commandes));
    const res = await fetch(server.url + '/?page=admin&pass=admin123');
    const html = Buffer.from(await res.arrayBuffer()).toString('latin1');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('Ancien (x&quot;&gt;&lt;img src=x onerror=alert(2)&gt;@test.fr)');
  });

  it("l'admin echappe un stock saisi", async () => {
    await fetch(server.url + '/?page=admin&pass=admin123&action=stock&id=1&val=' + encodeURIComponent(CHARGE));
    const res = await fetch(server.url + '/?page=admin&pass=admin123');
    const html = Buffer.from(await res.arrayBuffer()).toString('utf8');
    expect(html).not.toContain(CHARGE);
  });

  it("la fiche produit echappe un stock saisi dans l'admin", async () => {
    await fetch(server.url + '/?page=admin&pass=admin123&action=stock&id=1&val=' + encodeURIComponent(CHARGE));
    const res = await fetch(server.url + '/?page=produit&id=1');
    const html = Buffer.from(await res.arrayBuffer()).toString('latin1');
    expect(html).not.toContain(CHARGE);
    expect(html).toContain('(&lt;script&gt;alert(1)&lt;/script&gt; disponibles)');
  });
});
