// Corps POST limite (#22) : au-dela de 10 Ko, 413 et rien n'est enregistre.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

const lire = (fichier) => JSON.parse(fs.readFileSync(path.join(server.dir, 'data', fichier), 'utf8'));

function poster(page, corps, cookie) {
  return fetch(server.url + '/?page=' + page, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) },
    body: corps,
  });
}

describe('taille du corps POST', () => {
  it("livre d'or : 413 au-dela de 10 Ko, rien n'est ajoute", async () => {
    const avant = lire('livredor.json').length;
    const res = await poster('livredor_ajout', 'nom=a&message=' + 'x'.repeat(11 * 1024));
    expect(res.status).toBe(413);
    expect(lire('livredor.json')).toHaveLength(avant);
  });

  it('commande : 413 au-dela de 10 Ko, aucune commande creee', async () => {
    const avant = lire('commandes.json').length;
    const res = await poster('valider', 'nom=' + 'x'.repeat(11 * 1024), 'panier=1:1:29.7804');
    expect(res.status).toBe(413);
    expect(lire('commandes.json')).toHaveLength(avant);
  });

  it('un corps sous la limite est lu et traite', async () => {
    // 5 Ko : lu en entier, puis refuse par la validation du livre d'or (#42), pas par la limite
    const res = await poster('livredor_ajout', 'nom=a&message=' + 'x'.repeat(5 * 1024));
    expect(res.status).toBe(400);
    const ok = await poster('livredor_ajout', 'nom=a&message=' + 'x'.repeat(1000));
    expect(ok.status).toBe(302);
  });

  it('le serveur repond encore apres un corps trop gros', async () => {
    await poster('livredor_ajout', 'x'.repeat(200 * 1024)).catch(() => {});
    const res = await fetch(server.url + '/?page=accueil');
    expect(res.status).toBe(200);
  });

  it('un caractere UTF-8 coupe entre deux paquets est recolle avant decodage', async () => {
    // "é" = C3 A9 et "è" = C3 A8 : chaque caractere est coupe entre deux paquets
    const paquets = ['nom=Ren\xc3', '\xa9&message=Tr\xc3', '\xa8s'].map((p) => Buffer.from(p, 'latin1'));
    const taille = paquets.reduce((n, p) => n + p.length, 0);
    const port = Number(new URL(server.url).port);
    const reponse = await new Promise((resolve, reject) => {
      const s = net.connect(port, '127.0.0.1', async () => {
        s.write(
          'POST /?page=livredor_ajout HTTP/1.1\r\nHost: x\r\nConnection: close\r\n' +
            'Content-Type: application/x-www-form-urlencoded\r\nContent-Length: ' +
            taille +
            '\r\n\r\n',
        );
        for (const p of paquets) {
          s.write(p);
          await new Promise((r) => setTimeout(r, 50));
        }
      });
      let texte = '';
      s.on('data', (d) => (texte += d));
      s.on('end', () => resolve(texte));
      s.on('error', reject);
    });
    expect(reponse).toMatch(/^HTTP\/1\.1 302/);
    expect(lire('livredor.json').at(-1)).toMatchObject({ nom: 'René', message: 'Très' });
  });
});
