// Configuration centralisee (#45) : chemins relatifs a server.js, PORT et
// DATA_DIR surchargeables, constantes metier dans lib/config.js.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

const require = createRequire(import.meta.url);
const RACINE = path.resolve(import.meta.dirname, '..');

function chargerConfig(env) {
  const chemin = require.resolve('../lib/config.js');
  const sauvegarde = { PORT: process.env.PORT, DATA_DIR: process.env.DATA_DIR };
  delete process.env.PORT;
  delete process.env.DATA_DIR;
  Object.assign(process.env, env);
  delete require.cache[chemin];
  try {
    return require(chemin);
  } finally {
    for (const [k, v] of Object.entries(sauvegarde)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    delete require.cache[chemin];
  }
}

describe('lib/config.js', () => {
  it('valeurs par defaut inchangees', () => {
    const c = chargerConfig({});
    expect(c.PORT).toBe(8080);
    expect(c.DATA_DIR).toBe(path.join(RACINE, 'data'));
    expect(c.PUBLIC_DIR).toBe(path.join(RACINE, 'public'));
    expect(c.TVA).toBe(20);
    expect(c.FRAIS_PORT).toBe(5.9);
    expect(c.SEUIL_GRATUIT).toBe(50);
    expect(c.CODES_PROMO).toEqual({ NOEL10: 10, BIENVENUE5: 5 });
  });

  it("PORT et DATA_DIR surchargeables par variable d'environnement", () => {
    const c = chargerConfig({ PORT: '9000', DATA_DIR: '/tmp/ailleurs' });
    expect(c.PORT).toBe(9000);
    expect(c.DATA_DIR).toBe(path.resolve('/tmp/ailleurs')); // chemin absolu de la machine (C:\tmp\ailleurs sous Windows)
  });

  it('DATA_DIR relatif : resolu depuis le dossier courant', () => {
    expect(chargerConfig({ DATA_DIR: 'mes-donnees' }).DATA_DIR).toBe(path.resolve('mes-donnees'));
  });

  it('PORT invalide : port par defaut', () => {
    expect(chargerConfig({ PORT: 'abc' }).PORT).toBe(8080);
    for (const port of ['0', '-1', '70000', '65536', '1e4', '80.5', '8080abc', ' ']) {
      expect(chargerConfig({ PORT: port }).PORT, 'PORT=' + port).toBe(8080);
    }
    expect(chargerConfig({ PORT: '65535' }).PORT).toBe(65535);
  });
});

describe('serveur lance depuis un autre dossier', () => {
  it('trouve ses donnees et ses fichiers statiques', async () => {
    const server = await startServer({ cwd: os.tmpdir() });
    try {
      const accueil = await fetch(server.url + '/?page=accueil');
      expect(accueil.status).toBe(200);
      expect(await accueil.text()).toContain('Cle USB 128 Mo');
      expect((await fetch(server.url + '/css/style.css')).status).toBe(200);
      expect(fs.readFileSync(path.join(server.dir, 'data/compteur.txt'), 'utf8')).not.toBe(
        fs.readFileSync('test/fixtures/data/compteur.txt', 'utf8'),
      );
    } finally {
      await stopServer(server);
    }
  });
});

describe("variables d'environnement", () => {
  it('DATA_DIR : le serveur lit et ecrit dans ce dossier', async () => {
    const autre = fs.mkdtempSync(path.join(os.tmpdir(), 'megashop-data-'));
    fs.cpSync('test/fixtures/data', autre, { recursive: true });
    const produits = JSON.parse(fs.readFileSync(path.join(autre, 'produits.json'), 'utf8'));
    produits[0].nom = 'Produit du DATA_DIR';
    fs.writeFileSync(path.join(autre, 'produits.json'), JSON.stringify(produits));
    const server = await startServer({ env: { DATA_DIR: autre } });
    try {
      expect(await (await fetch(server.url + '/?page=accueil')).text()).toContain('Produit du DATA_DIR');
      expect(fs.readFileSync(path.join(autre, 'compteur.txt'), 'utf8')).not.toBe(
        fs.readFileSync('test/fixtures/data/compteur.txt', 'utf8'),
      );
    } finally {
      await stopServer(server);
      fs.rmSync(autre, { recursive: true, force: true });
    }
  });

  it('PORT : le serveur ecoute sur le port demande', async () => {
    const server = await startServer({ port: 8093 });
    try {
      expect(server.url).toBe('http://127.0.0.1:8093');
      expect((await fetch(server.url + '/?page=accueil')).status).toBe(200);
    } finally {
      await stopServer(server);
    }
  });
});
