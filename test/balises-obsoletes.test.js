// Balises obsoletes et JavaScript IE-only (#54).
import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

const PAGES = [
  'accueil',
  'catalogue',
  'produit&id=1',
  'panier',
  'commande',
  'recherche&mot=a',
  'livredor',
  'contact',
  'mentions',
  'admin',
  'confirmation',
  'inexistante',
];

const OBSOLETES = [/<FONT\b/i, /<CENTER\b/i, /<MARQUEE\b/i, /<BLINK\b/i, /<BGSOUND\b/i];
const API_IE = [
  /document\.write/,
  /setHomePage/,
  /AddFavorite/,
  /behavior/i,
  /oncontextmenu/i,
  /setTimeout\(\s*["']/,
  /window\.status/,
  /document\.layers/,
];

describe('HTML servi', () => {
  it.each(PAGES)('?page=%s : plus de balise obsolete ni de JavaScript IE', async (page) => {
    const html = await (
      await fetch(server.url + '/?page=' + page, { headers: { Cookie: 'panier=1:1:29.7804' } })
    ).text();
    for (const motif of [...OBSOLETES, ...API_IE]) {
      expect(html).not.toMatch(motif);
    }
  });

  it('le bandeau promo est conserve en HTML/CSS', async () => {
    const html = await (await fetch(server.url + '/?page=accueil')).text();
    expect(html).toContain('PROMO NOEL : -10% avec le code NOEL10');
    expect(html).toContain('Paiement par cheque accepte');
  });

  it('la date du jour est ecrite par le serveur', async () => {
    const html = await (await fetch(server.url + '/?page=accueil')).text();
    expect(html).toMatch(new RegExp('Nous sommes le [a-z]+ \\d{1,2} [a-z]+ ' + new Date().getFullYear()));
  });

  it('le formulaire de commande est verifie par le navigateur sans script', async () => {
    const html = await (await fetch(server.url + '/?page=commande')).text();
    expect(html).not.toMatch(/onSubmit/i);
    expect(html).toMatch(/NAME=email[^>]*TYPE=email|TYPE=email[^>]*NAME=email/i);
    expect(html.match(/ REQUIRED/gi)).toHaveLength(5);
  });
});

describe('sources', () => {
  const sources = [
    'server.js',
    'public/css/style.css',
    ...(fs.existsSync('public/js') ? fs.readdirSync('public/js').map((f) => 'public/js/' + f) : []),
  ];

  it.each(sources)('%s', (fichier) => {
    const texte = fs.readFileSync(fichier, 'utf8');
    for (const motif of [
      ...OBSOLETES,
      ...API_IE,
      /filter\s*:/,
      /scrollbar-/,
      /cursor:\s*hand/,
      /text-decoration:\s*blink/,
    ]) {
      expect(texte).not.toMatch(motif);
    }
  });
});

describe('couleur des liens', () => {
  it("un SPAN dans un lien garde la couleur du lien, comme l'ancien FONT sans couleur", async () => {
    // la regle "TD, TH, P, DIV, SPAN, LI { color: blanc }" s'appliquait aussi aux SPAN
    // poses dans les liens : "Ajouter" passait de jaune a blanc. A SPAN (0,0,2) l'emporte
    // sur SPAN (0,0,1) ; une classe de couleur (.vert, .rouge) l'emporte encore sur A SPAN.
    const html = await (await fetch(server.url + '/?page=catalogue')).text();
    expect(html).toMatch(/<A HREF="\/\?page=ajout[^>]*><SPAN[^>]*>Ajouter<\/SPAN><\/A>/);
    const css = fs.readFileSync('public/css/style.css', 'utf8');
    expect(css).toMatch(/(^|\n)A SPAN \{\s*color: inherit;\s*\}/);
  });
});
