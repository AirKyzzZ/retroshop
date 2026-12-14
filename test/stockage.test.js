import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readJson, writeJson } from '../lib/stockage.js';
import { startServer, stopServer } from './helpers/server.js';
import { commander } from './helpers/commande.js';

describe('writeJson', () => {
  let dir;
  let fichier;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stockage-'));
    fichier = path.join(dir, 'a.json');
    fs.writeFileSync(fichier, '[1]');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('remplace le contenu sans laisser de fichier temporaire', () => {
    writeJson(fichier, [{ nom: 'é' }]);
    expect(readJson(fichier)).toEqual([{ nom: 'é' }]);
    expect(fs.readdirSync(dir)).toEqual(['a.json']);
  });

  it("garde l'ancien contenu si l'ecriture est interrompue", () => {
    const ecrire = fs.writeFileSync;
    vi.spyOn(fs, 'writeFileSync').mockImplementation((f, contenu) => {
      ecrire(f, contenu.slice(0, 2));
      throw new Error('disque plein');
    });
    expect(() => writeJson(fichier, [1, 2, 3])).toThrow('disque plein');
    expect(readJson(fichier)).toEqual([1]);
    expect(fs.readdirSync(dir)).toEqual(['a.json']);
  });

  it("garde l'ancien contenu si le renommage echoue", () => {
    vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('refuse');
    });
    expect(() => writeJson(fichier, [1, 2, 3])).toThrow('refuse');
    expect(readJson(fichier)).toEqual([1]);
    expect(fs.readdirSync(dir)).toEqual(['a.json']);
  });

  it('nomme le fichier illisible', () => {
    fs.writeFileSync(fichier, '[1');
    expect(() => readJson(fichier)).toThrow(fichier);
  });
});

describe('demarrage', () => {
  let server;

  afterEach(async () => {
    await stopServer(server);
    server = undefined;
  });

  it.each([
    ['produits.json', '[{"id": 1'],
    ['commandes.json', '[{"id": 1'],
    ['livredor.json', '[{"id": 1'],
    ['produits.json', '{}'],
    ['commandes.json', '{}'],
    ['livredor.json', '{}'],
  ])('%s contenant %s arrete le serveur avec une erreur claire', async (nom, contenu) => {
    let erreur;
    try {
      server = await startServer({ donnees: { [nom]: contenu } });
    } catch (e) {
      erreur = e;
    }
    expect(erreur?.message).toMatch(new RegExp('Fichier illisible : .*data[/\\\\]' + nom.replace('.', '\\.')));
  });
});

describe('ordre des ecritures', () => {
  let server;

  afterEach(() => stopServer(server));

  it('le stock ne bouge pas si la commande ne peut pas etre enregistree', async () => {
    server = await startServer();
    const produits = path.join(server.dir, 'data/produits.json');
    const avant = fs.readFileSync(produits, 'utf8');
    fs.mkdirSync(path.join(server.dir, 'data/commandes.json.tmp'));
    const res = await commander(server.url, 'panier=3:1');
    expect(res.status).toBe(500);
    expect(fs.readFileSync(produits, 'utf8')).toBe(avant);
  });
});
