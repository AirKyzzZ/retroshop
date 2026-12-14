import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';
import { actionAdmin, connexionAdmin } from './helpers/admin.js';

let server;

beforeEach(async () => {
  server = await startServer({ env: { ADMIN_PASSWORD: 'admin123' } });
});
afterEach(() => stopServer(server));

function fichier() {
  return path.join(server.dir, 'data', 'commandes.json');
}

function ids() {
  return JSON.parse(fs.readFileSync(fichier(), 'utf8')).map((c) => c.id);
}

function ecrireIds(liste) {
  const modele = JSON.parse(fs.readFileSync(fichier(), 'utf8'))[0];
  fs.writeFileSync(fichier(), JSON.stringify(liste.map((id) => ({ ...modele, id }))));
}

function commander() {
  return fetch(server.url + '/?page=valider', { method: 'POST', headers: { cookie: 'panier=3:1' }, body: 'nom=Client' });
}

async function supprimer(id) {
  return actionAdmin(server, await connexionAdmin(server, 'admin123'), { action: 'supprimer', id: String(id) });
}

describe('identifiant de commande', () => {
  it('reste unique apres une suppression', async () => {
    await supprimer(1);
    await commander();
    expect(ids()).toEqual([2, 3, 4]);
  });

  it('vaut 1 sans commande', async () => {
    ecrireIds([]);
    await commander();
    expect(ids()).toEqual([1]);
  });

  it('depasse le plus grand identifiant, meme dans le desordre ou en texte', async () => {
    ecrireIds([7, '9', 2]);
    await commander();
    expect(ids()).toEqual([7, '9', 2, 10]);
  });
});

describe('suppression', () => {
  it('supprime tous les doublons, meme consecutifs', async () => {
    ecrireIds([1, 2, 2, 3, 2]);
    await supprimer(2);
    expect(ids()).toEqual([1, 3]);
  });

  it('ignore un identifiant inconnu', async () => {
    await supprimer(99);
    expect(ids()).toEqual([1, 2, 3]);
  });
});
