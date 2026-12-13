// Recherche : terme reaffiche sans injection (#18).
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
