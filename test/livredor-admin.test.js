// Tests de caracterisation : livre d'or, administration et compteur de visites.
// Ils figent le comportement ACTUEL. Les tests "current behaviour: ..." decrivent
// un bug connu ; le ticket de correction correspondant doit les inverser.
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

async function page(chemin, options) {
  const res = await fetch(server.url + chemin, { redirect: 'manual', ...options });
  const octets = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, html: octets.toString('latin1') };
}

function poster(chemin, champs) {
  return page(chemin, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(champs).toString(),
  });
}

const lireDonnees = (fichier) => JSON.parse(fs.readFileSync(path.join(server.dir, 'data', fichier), 'utf8'));

// date telle que le serveur l'ecrit aujourd'hui : mois 0-11, annee - 1900
function dateServeur() {
  const d = new Date();
  return d.getDate() + '/' + d.getMonth() + '/' + (d.getFullYear() - 1900);
}

describe('livre d\'or', () => {
  it('affiche les messages du plus recent au plus ancien', async () => {
    const { html } = await page('/?page=livredor');
    const ordre = ['Mme Lefebvre', 'xX_Kevin_Xx', 'Gaston59'].map((nom) => html.indexOf(nom));
    expect(ordre.every((i) => i > 0)).toBe(true);
    expect([...ordre].sort((a, b) => a - b)).toEqual(ordre);
  });

  it('POST livredor_ajout enregistre le message puis redirige vers le livre d\'or', async () => {
    const r = await poster('/?page=livredor_ajout', { nom: 'Testeur', message: 'Bonjour le livre' });
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/?page=livredor');

    const entrees = lireDonnees('livredor.json');
    expect(entrees).toHaveLength(4);
    expect(entrees[3]).toEqual({ nom: 'Testeur', message: 'Bonjour le livre', date: dateServeur() });

    const { html } = await page('/?page=livredor');
    expect(html).toContain('Testeur - ' + dateServeur());
    expect(html).toContain('Bonjour le livre');
    expect(html.indexOf('Testeur')).toBeLessThan(html.indexOf('Mme Lefebvre'));
  });

  it.each([
    [{ nom: '', message: '' }, 'Nom : champ obligatoire'],
    [{ nom: 'Paul', message: '   ' }, 'Message : champ obligatoire'],
    [{ nom: 'x'.repeat(51), message: 'Bonjour' }, 'Nom : 50 caracteres maximum'],
    [{ nom: 'Paul', message: 'x'.repeat(1001) }, 'Message : 1000 caracteres maximum'],
  ])('message invalide refuse avec une erreur (#42) : %o', async (champs, erreur) => {
    const avant = lireDonnees('livredor.json').length;
    const r = await poster('/?page=livredor_ajout', champs);
    expect(r.status).toBe(400);
    expect(r.html).toContain(erreur);
    expect(lireDonnees('livredor.json')).toHaveLength(avant);
  });

  it('la saisie refusee est conservee dans le formulaire (#42)', async () => {
    const r = await poster('/?page=livredor_ajout', { nom: 'Paul "P"', message: '' });
    expect(r.html).toContain('VALUE="Paul &quot;P&quot;"');
    const r2 = await poster('/?page=livredor_ajout', { nom: '', message: 'mon <b>texte</b>' });
    expect(r2.html).toContain('>mon &lt;b&gt;texte&lt;/b&gt;</TEXTAREA>');
  });

  it('les espaces de bord sont retires a l\'enregistrement (#42)', async () => {
    await poster('/?page=livredor_ajout', { nom: '  Zoe  ', message: '  Coucou  ' });
    expect(lireDonnees('livredor.json').at(-1)).toMatchObject({ nom: 'Zoe', message: 'Coucou' });
  });

  it('le nom et le message sont echappes a l\'affichage (#16)', async () => {
    await poster('/?page=livredor_ajout', { nom: '<i>pirate</i>', message: '<script>alert(1)</script>' });
    const { html } = await page('/?page=livredor');
    expect(html).not.toContain('<i>pirate</i>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;i&gt;pirate&lt;/i&gt;');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('administration', () => {
  it('sans mot de passe : formulaire, aucune commande', async () => {
    const { status, html } = await page('/?page=admin');
    expect(status).toBe(200);
    expect(html).toContain('Mot de passe');
    expect(html).not.toContain('Martine LEROY');
  });

  it('mauvais mot de passe : formulaire, aucune commande', async () => {
    const { html } = await page('/?page=admin&pass=mauvais');
    expect(html).toContain('Mot de passe');
    expect(html).not.toContain('Martine LEROY');
  });

  it('bon mot de passe (en GET) : commandes et stock', async () => {
    const { html } = await page('/?page=admin&pass=admin123');
    expect(html).not.toContain('NAME=pass SIZE=10');
    expect(html).toContain('Martine LEROY (martine.leroy@wanadoo.fr)');
    expect(html).toContain('Sophie BERNARD');
    expect(html).toContain('<FONT SIZE=1>Cle USB 128 Mo</FONT></TD><TD><FONT SIZE=1>14</FONT>');
  });

  it('current behaviour: le mot de passe est recopie dans les liens et ecrit dans les logs', async () => {
    const { html } = await page('/?page=admin&pass=admin123');
    expect(html).toContain('/?page=admin&pass=admin123&action=supprimer&id=1');
    expect(html).toContain('NAME=pass VALUE=admin123');
    expect(server.logs.stdout).toContain('pass=admin123');
  });

  it('les champs des commandes sont echappes dans l\'admin (#17)', async () => {
    const { html } = await page('/?page=admin&pass=admin123');
    expect(html).not.toContain('<b>DUPONT</b>');
    expect(html).toContain('&lt;b&gt;DUPONT&lt;/b&gt; Christophe');
  });

  it('action stock : remplace le stock par la valeur saisie (stockee en texte)', async () => {
    await page('/?page=admin&pass=admin123&action=stock&id=1&val=7');
    const produit = lireDonnees('produits.json').find((p) => p.id === 1);
    expect(produit.stock).toBe('7');
  });

  it('action supprimer : retire la commande', async () => {
    const { html } = await page('/?page=admin&pass=admin123&action=supprimer&id=2');
    expect(lireDonnees('commandes.json').map((c) => c.id)).toEqual([1, 3]);
    expect(html).not.toContain('DUPONT');
  });

  it('current behaviour: une action sans mot de passe est ignoree', async () => {
    await page('/?page=admin&action=supprimer&id=1');
    expect(lireDonnees('commandes.json').map((c) => c.id)).toEqual([1, 3]);
  });
});

describe('compteur de visites', () => {
  const compteur = () => Number(fs.readFileSync(path.join(server.dir, 'data/compteur.txt'), 'utf8'));

  it('affiche la valeur du fichier dans le pied de page', async () => {
    const { html } = await page('/?page=contact');
    expect(html).toContain('Vous etes le visiteur n&deg;<BR><B>' + compteur() + '</B>');
  });

  it('current behaviour: chaque requete compte, fichiers statiques compris', async () => {
    const avant = compteur();
    await page('/?page=contact');
    await page('/css/style.css');
    await page('/img/bg.gif');
    await page('/page-inexistante');
    expect(compteur()).toBe(avant + 4);
  });
});
