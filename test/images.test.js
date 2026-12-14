import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

// dimensions lues dans le segment SOF d'un JPEG
function dimensions(jpeg) {
  let i = 2;
  while (i < jpeg.length) {
    const marqueur = jpeg[i + 1];
    if (marqueur >= 0xc0 && marqueur <= 0xc2) {
      return [jpeg.readUInt16BE(i + 7), jpeg.readUInt16BE(i + 5)];
    }
    i += 2 + jpeg.readUInt16BE(i + 2);
  }
  throw new Error('segment SOF introuvable');
}

const balises = async (chemin) => (await (await fetch(server.url + chemin)).text()).match(/<IMG [^>]*>/g);

describe('poids des images', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('p%i.jpg : 400x300 et moins de 40 Ko', (n) => {
    const octets = fs.readFileSync('public/img/produits/p' + n + '.jpg');
    expect(dimensions(octets)).toEqual([400, 300]);
    expect(octets.length).toBeLessThan(40 * 1024);
  });

  it('la banniere pese moins de 80 Ko', () => {
    expect(fs.statSync('public/img/banniere.webp').size).toBeLessThan(80 * 1024);
  });
});

describe('balises images', () => {
  it.each(['/', '/?page=catalogue', '/?page=produit&id=1', '/?page=recherche&mot=a'])(
    '%s : chaque image a width et height',
    async (chemin) => {
      for (const img of await balises(chemin)) {
        expect(img).toMatch(/WIDTH=\d+/);
        expect(img).toMatch(/HEIGHT=\d+/);
      }
    },
  );

  it.each(['/?page=catalogue', '/?page=recherche&mot=a'])(
    '%s : chargement differe a partir du 4e produit',
    async (chemin) => {
      const produits = (await balises(chemin)).filter((img) => img.includes('/img/produits/'));
      expect(produits.length).toBeGreaterThan(3);
      produits.forEach((img, rang) => expect(img.includes('LOADING=lazy'), img).toBe(rang >= 3));
    },
  );
});
