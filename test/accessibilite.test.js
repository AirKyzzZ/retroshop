// Accessibilite de base (#56) : alt, labels, langue, contraste AA, focus visible.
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
  'admin&pass=admin123',
];

const html = async (page) =>
  (await fetch(server.url + '/?page=' + page, { headers: { Cookie: 'panier=1:1:29.7804' } })).text();

describe.each(PAGES)('?page=%s', (page) => {
  it('chaque image a un attribut alt', async () => {
    const images = (await html(page)).match(/<IMG\b[^>]*>/gi) || [];
    expect(images.length).toBeGreaterThan(0);
    for (const img of images) {
      expect(img).toMatch(/\bALT="[^"]*"/i);
    }
  });

  it('chaque champ saisissable a un label associe', async () => {
    const texte = await html(page);
    const champs = [...texte.matchAll(/<(INPUT|TEXTAREA|SELECT)\b[^>]*>/gi)]
      .map((m) => m[0])
      .filter((c) => !/TYPE=["']?(hidden|submit)/i.test(c));
    for (const champ of champs) {
      const id = champ.match(/\bID=["']?([\w-]+)/i);
      expect(id, champ).not.toBeNull();
      expect(texte).toMatch(new RegExp('<LABEL[^>]*FOR=["\']?' + id[1] + '["\'\\s>]', 'i'));
    }
  });

  it('la langue de la page est declaree', async () => {
    expect(await html(page)).toMatch(/<HTML LANG="fr">/i);
  });

  it("un lien d'evitement mene au contenu", async () => {
    const texte = await html(page);
    expect(texte).toContain('<A HREF="#contenu" CLASS="evitement">Aller au contenu</A>');
    expect(texte).toMatch(/ID="contenu"/);
  });
});

describe('images de navigation', () => {
  it('les boutons du menu ont le texte du bouton en alt', async () => {
    const texte = await html('accueil');
    for (const [image, alt] of [
      ['nav_accueil', 'Accueil'],
      ['nav_catalogue', 'Catalogue'],
      ['nav_panier', 'Mon panier'],
      ['nav_recherche', 'Recherche'],
      ['nav_livredor', "Livre d'or"],
      ['nav_contact', 'Contact'],
    ]) {
      expect(texte).toMatch(new RegExp('<IMG SRC="/img/' + image + '\\.gif"[^>]*ALT="' + alt + '"'));
    }
  });

  it('les images decoratives ont un alt vide', async () => {
    expect(await html('accueil')).toMatch(/<IMG SRC="\/img\/spacer\.gif"[^>]*ALT=""/);
  });

  it('les photos produits ont le nom du produit en alt', async () => {
    expect(await html('catalogue')).toMatch(/<IMG SRC="\/img\/produits\/p1\.jpg"[^>]*ALT="Cle USB 128 Mo"/);
  });
});

// --- contraste WCAG 2.x ---
function luminance(hex) {
  const [r, g, b] = hex
    .replace('#', '')
    .match(/../g)
    .map((c) => parseInt(c, 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

describe('contraste AA (4,5:1) des couleurs de texte utilisees', () => {
  const css = fs.readFileSync('public/css/style.css', 'utf8');
  const couleur = (classe) => css.match(new RegExp('\\.' + classe + ' \\{\\s*color: (#[0-9a-f]{6})', 'i'))[1];
  const FONDS = { contenu: '#003399', colonnes: '#000066', promo: '#b00000' };

  it.each([
    ['texte principal', '#ffffff', FONDS.contenu],
    ['lien', '#ffff00', FONDS.contenu],
    ['lien visite', '#ff9900', FONDS.contenu],
    ['.vert sur le contenu', () => couleur('vert'), FONDS.contenu],
    ['.jaune sur le contenu', () => couleur('jaune'), FONDS.contenu],
    ['.rouge (erreurs) sur le contenu', () => couleur('rouge'), FONDS.contenu],
    ['.gris (pied de page) sur les colonnes', () => couleur('gris'), FONDS.colonnes],
    ['.jaune sur les colonnes', () => couleur('jaune'), FONDS.colonnes],
    ['bandeau et promo : blanc sur rouge', '#ffffff', FONDS.promo],
    ['bandeau et promo : jaune sur rouge', '#ffff00', FONDS.promo],
    ['lien survole', '#990000', '#ffff00'],
    ['lien sur la promo', '#ffff00', FONDS.promo],
    ['lien visite sur la promo', () => css.match(/\.promo A:visited \{\s*color: (#[0-9a-f]{6})/i)[1], FONDS.promo],
  ])('%s', (_, texte, fond) => {
    expect(contraste(typeof texte === 'function' ? texte() : texte, fond)).toBeGreaterThanOrEqual(4.5);
  });

  it('les fonds rouges du HTML sont assez sombres', async () => {
    const texte = await html('accueil');
    expect(texte).not.toMatch(/BGCOLOR=#FF0000/i);
    expect(texte).toMatch(/BGCOLOR=#B00000/);
  });

  it("l'encadre promo du jour porte la classe qui eclaircit ses liens visites", async () => {
    expect(await html('accueil')).toMatch(
      /<TABLE [^>]*CLASS="promo"[^>]*BGCOLOR=#B00000|<TABLE [^>]*BGCOLOR=#B00000[^>]*CLASS="promo"/,
    );
  });

  it('le survol des liens utilise le rouge fonce', () => {
    expect(css).toMatch(/A:hover \{\s*color: #990000;/);
  });
});

describe('navigation au clavier', () => {
  it('le focus est visible', () => {
    const css = fs.readFileSync('public/css/style.css', 'utf8');
    expect(css).toMatch(/:focus[^{]*\{[^}]*outline: 3px solid/);
  });
});
