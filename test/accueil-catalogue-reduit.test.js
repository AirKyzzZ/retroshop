// L'accueil avec moins de 3 produits (#43) : un serveur par taille de catalogue.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

const produits = JSON.parse(fs.readFileSync('test/fixtures/data/produits.json', 'utf8'));

describe('accueil avec un catalogue reduit', () => {
  it.each([0, 1, 2])("%i produit(s) : la page s'affiche", async (n) => {
    const server = await startServer({ donnees: { 'produits.json': JSON.stringify(produits.slice(0, n)) } });
    try {
      const res = await fetch(server.url + '/?page=accueil');
      const html = await res.text();
      expect(res.status).toBe(200);
      expect(html).toContain('Bienvenue sur MEGASHOP 2000');
      const vedettes = [
        ...html.matchAll(/<TD ALIGN=center VALIGN=top WIDTH=33%><A HREF="\/\?page=produit&id=(\d+)">/g),
      ].map((m) => Number(m[1]));
      expect(vedettes).toEqual(produits.slice(0, n).map((p) => p.id));
      if (n === 0) {
        expect(html).toContain('Aucun produit pour le moment');
      }
      // le serveur est toujours debout
      expect((await fetch(server.url + '/?page=contact')).status).toBe(200);
    } finally {
      await stopServer(server);
    }
  });
});
