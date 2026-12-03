// Compteur de visites illisible (#34) : un serveur par cas, sur un compteur.txt choisi.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

describe('compteur illisible (#34)', () => {
  it.each([
    ['vide', ''],
    ['corrompu', 'abc'],
    ['negatif', '-5'],
  ])('fichier %s : repart de 0 sans planter (premier visiteur : n°1)', async (_, contenu) => {
    const autre = await startServer({ donnees: { 'compteur.txt': contenu } }).catch((e) => e);
    try {
      expect(autre).not.toBeInstanceOf(Error);
      const res = await fetch(autre.url + '/?page=contact');
      const html = await res.text();
      expect(html).toContain('Vous etes le visiteur n&deg;<BR><B>1</B>');
      expect(fs.readFileSync(path.join(autre.dir, 'data/compteur.txt'), 'utf8')).toBe('1');
    } finally {
      await stopServer(autre);
    }
  });
});

describe('compteur et pages introuvables (#34)', () => {
  it('une page avec des fichiers absents (favicon, image) compte pour une visite', async () => {
    const autre = await startServer({ donnees: { 'compteur.txt': '10' } });
    try {
      await fetch(autre.url + '/?page=contact');
      await fetch(autre.url + '/favicon.ico');
      await fetch(autre.url + '/nimg.gif');
      await fetch(autre.url + '/?page=inconnue');
      expect(fs.readFileSync(path.join(autre.dir, 'data/compteur.txt'), 'utf8')).toBe('11');
    } finally {
      await stopServer(autre);
    }
  });

  it('un compteur impossible a ecrire ne fait pas tomber le serveur', async () => {
    const autre = await startServer({ donnees: { 'compteur.txt': '10' } });
    const fichier = path.join(autre.dir, 'data/compteur.txt');
    try {
      fs.chmodSync(fichier, 0o000);
      const res = await fetch(autre.url + '/?page=contact');
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('Vous etes le visiteur n&deg;<BR><B>11</B>');
      expect((await fetch(autre.url + '/?page=contact')).status).toBe(200);
      expect(autre.logs.stderr).toContain('compteur');
    } finally {
      fs.chmodSync(fichier, 0o644);
      await stopServer(autre);
    }
  });
});
