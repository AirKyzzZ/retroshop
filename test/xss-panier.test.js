import fs from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

const CHARGE = '<script>alert(1)</script>';
const ECHAPPEE = '&lt;script&gt;alert(1)&lt;/script&gt;';

let server;

afterEach(async () => {
  await stopServer(server);
  server = undefined;
});

async function demarrer(champs = {}) {
  const produits = JSON.parse(fs.readFileSync(new URL('./fixtures/data/produits.json', import.meta.url), 'utf8'));
  Object.assign(
    produits.find((p) => p.id === 3),
    champs,
  );
  server = await startServer({ donnees: { 'produits.json': JSON.stringify(produits) } });
}

async function panier(cookie) {
  return (await fetch(server.url + '/?page=panier', { headers: { cookie } })).text();
}

describe('XSS du panier', () => {
  it("la quantite de l'issue est refusee et ne ressort pas", async () => {
    await demarrer();
    const res = await fetch(server.url + '/?page=ajout&id=3&qte=' + encodeURIComponent(CHARGE), { redirect: 'manual' });
    expect(res.status).toBe(400);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(await res.text()).not.toContain(CHARGE);
  });

  it.each(['panier=3:' + CHARGE, 'panier=' + CHARGE + ':1', 'panier=3:1:' + CHARGE])(
    'le cookie %s ne ressort pas',
    async (cookie) => {
      await demarrer();
      expect(await panier(cookie)).not.toContain('alert(1)');
    },
  );

  it('le nom du produit est echappe dans la ligne et dans le message de stock', async () => {
    await demarrer({ nom: CHARGE, stock: 1 });
    const html = await panier('panier=3:2');
    expect(html).not.toContain(CHARGE);
    expect(html.split(ECHAPPEE)).toHaveLength(3);
  });

  it("l'id du produit est echappe dans le lien de suppression", async () => {
    await demarrer({ id: '"><b>x' });
    const html = await panier('panier="><b>x:1');
    expect(html).toContain('id=&quot;&gt;&lt;b&gt;x');
    expect(html).not.toContain('"><b>x');
  });
});
