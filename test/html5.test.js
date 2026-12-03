import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer({ env: { ADMIN_PASSWORD: 'mot-de-passe-de-test' } });
});
afterAll(() => stopServer(server));

describe('balisage HTML5 de base', () => {
  it.each([
    '/',
    '/?page=catalogue',
    '/?page=produit&id=1',
    '/?page=panier',
    '/?page=commande',
    '/?page=recherche',
    '/?page=livredor',
    '/?page=contact',
    '/?page=mentions',
    '/?page=admin',
    '/nexistepas',
  ])('%s : doctype, langue, encodage et viewport', async (chemin) => {
    const res = await fetch(server.url + chemin);
    const html = Buffer.from(await res.arrayBuffer()).toString('utf8');
    expect(html.startsWith('<!doctype html>\n<html lang="fr">\n<head>\n<meta charset="utf-8">\n')).toBe(true);
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html.trimEnd().endsWith('</body>\n</html>')).toBe(true);
    expect(html.match(/<!doctype/gi)).toHaveLength(1);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
  });
});
