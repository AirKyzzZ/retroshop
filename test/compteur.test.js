// Compteur de visites illisible (#34) : un serveur par cas, sur un compteur.txt choisi.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

describe('compteur illisible (#34)', () => {
  it.each([['vide', ''], ['corrompu', 'abc'], ['negatif', '-5']])('fichier %s : repart de 0 sans planter (premier visiteur : n°1)', async (_, contenu) => {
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
