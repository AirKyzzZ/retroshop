// Recherche : terme reaffiche sans injection (#18), sous-chaine sans regex (#21).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

async function chercher(mot) {
  const res = await fetch(server.url + '/?page=recherche&mot=' + encodeURIComponent(mot));
  return { status: res.status, html: Buffer.from(await res.arrayBuffer()).toString('latin1') };
}

// identifiants des produits trouves, dans l'ordre d'affichage
function trouves(html) {
  return [...html.matchAll(/<B><A HREF="\/\?page=produit&id=(\d+)">/g)].map((m) => Number(m[1]));
}

describe('recherche et XSS', () => {
  it('le terme cherche est echappe a l\'affichage', async () => {
    const { html } = await chercher('<script>alert(1)</script>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('Resultats pour : <B>&lt;script&gt;alert(1)&lt;/script&gt;</B>');
  });

  it('un guillemet ne sort pas du texte', async () => {
    const { html } = await chercher('"><img src=x onerror=alert(1)>');
    expect(html).not.toContain('<img src=x');
  });
});

describe('recherche sans regex (#21)', () => {
  it('une parenthese seule ne fait pas tomber le serveur', async () => {
    const r = await chercher('(');
    expect(r.status).toBe(200);
    expect(trouves(r.html)).toEqual([4, 5]);
    expect((await chercher('Modem')).status).toBe(200);
  });

  it('les caracteres speciaux sont cherches tels quels', async () => {
    expect(trouves((await chercher('.*')).html)).toEqual([]);
    expect(trouves((await chercher('2.1')).html)).toEqual([10]);
    expect(trouves((await chercher('3"1/2')).html)).toEqual([4]);
  });

  it('un motif de ReDoS repond tout de suite', async () => {
    const debut = Date.now();
    const r = await chercher('(a+)+$');
    expect(r.status).toBe(200);
    expect(Date.now() - debut).toBeLessThan(1000);
  });

  it('chaine vide : formulaire seul, pas de resultats', async () => {
    const { status, html } = await chercher('');
    expect(status).toBe(200);
    expect(html).not.toContain('Resultats pour');
  });

  it.each([
    ['un accent seul', '\u0301'],
    ['des espaces', '   '],
  ])('%s ne trouve rien (et pas tout le catalogue)', async (_, mot) => {
    const { status, html } = await chercher(mot);
    expect(status).toBe(200);
    expect(trouves(html)).toEqual([]);
    expect(html).toContain('Aucun resultat.');
  });

  it('insensible a la casse et aux accents', async () => {
    expect(trouves((await chercher('CLÉ')).html)).toEqual([1]);
    expect(trouves((await chercher('écran')).html)).toEqual([7]);
  });

  it('terme borne a 50 caracteres', async () => {
    const { status, html } = await chercher('a'.repeat(500));
    expect(status).toBe(200);
    expect(html).toContain('<B>' + 'a'.repeat(50) + '</B>');
    expect(html).not.toContain('a'.repeat(51));
  });
});
