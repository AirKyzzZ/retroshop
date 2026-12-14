import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatMontant } from '../lib/format.js';
import { startServer, stopServer } from './helpers/server.js';
import { connexionAdmin } from './helpers/admin.js';

describe('formatMontant', () => {
  it.each([
    [29.780399999999997, '29,78'],
    ['19.9', '19,90'],
    [0, '0,00'],
    [5.9, '5,90'],
    [1.005, '1,01'],
    [49.995, '50,00'],
    [-10.6444, '-10,64'],
    [-0.001, '0,00'],
    [1234.5, '1234,50'],
  ])('%s donne %s', (montant, attendu) => {
    expect(formatMontant(montant)).toBe(attendu);
  });
});

describe('montants affiches', () => {
  let server;
  let admin;

  beforeAll(async () => {
    server = await startServer({ env: { ADMIN_PASSWORD: 'admin123' } });
    admin = await connexionAdmin(server, 'admin123');
  });
  afterAll(() => stopServer(server));

  it.each([
    '/?page=accueil',
    '/?page=catalogue',
    '/?page=produit&id=1',
    '/?page=recherche&mot=Modem',
    '/?page=panier',
    '/?page=admin',
  ])("%s n'affiche que des montants a deux decimales", async (chemin) => {
    const res = await fetch(server.url + chemin, {
      headers: { cookie: 'panier=1:3|3:2|7:1; remise=BIENVENUE5; ' + admin.cookie },
    });
    const html = await res.text();
    expect(html).toMatch(/\d,\d{2} &euro;/);
    expect(html).not.toMatch(/\d\.\d+\s*(&euro;|F\b|<\/FONT>)/);
    expect(html).not.toMatch(/\d,\d{3,}/);
  });
});
