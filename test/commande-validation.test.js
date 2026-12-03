// Validation de la commande a l'entree (#19).
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, stopServer } from './helpers/server.js';
import { jetonCommande } from './helpers/commande.js';

let server;

beforeAll(async () => {
  server = await startServer();
});
afterAll(() => stopServer(server));

const lire = (fichier) => JSON.parse(fs.readFileSync(path.join(server.dir, 'data', fichier), 'utf8'));
const valide = {
  nom: 'Jean Dupont',
  email: 'jean@exemple.fr',
  adresse: '1 rue de la Paix',
  cp: '59000',
  ville: 'Lille',
};

async function commander(champs) {
  const res = await fetch(server.url + '/?page=valider', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: 'panier=1:1:29.7804' },
    body: new URLSearchParams({ ...champs, jeton: await jetonCommande(server.url) }).toString(),
  });
  return {
    status: res.status,
    cookies: res.headers.getSetCookie(),
    html: Buffer.from(await res.arrayBuffer()).toString('utf8'),
  };
}

describe('validation de la commande', () => {
  it.each([
    ['nom', '', 'Nom : champ obligatoire'],
    ['email', 'pas-un-email', 'Email : adresse e-mail invalide'],
    ['adresse', 'x'.repeat(201), 'Adresse : 200 caracteres maximum'],
    ['cp', '590', 'Code postal : 5 chiffres attendus'],
    ['ville', '', 'Ville : champ obligatoire'],
  ])("%s invalide : refusee avec un message, rien n'est enregistre", async (champ, valeur, message) => {
    const commandes = lire('commandes.json').length;
    const stock = lire('produits.json')[0].stock;
    const r = await commander({ ...valide, [champ]: valeur });
    expect(r.status).toBe(400);
    expect(r.html).toContain(message);
    expect(lire('commandes.json')).toHaveLength(commandes);
    expect(lire('produits.json')[0].stock).toBe(stock);
    expect(r.cookies.join()).not.toContain('panier=;');
  });

  it('la saisie est conservee (et echappee) dans le formulaire', async () => {
    const r = await commander({ ...valide, nom: 'Jean "le grand"', email: 'faux' });
    expect(r.html).toContain('VALUE="Jean &quot;le grand&quot;"');
    expect(r.html).toContain('VALUE="faux"');
    expect(r.html).toContain('VALUE="1 rue de la Paix"');
  });

  it('commande valide : enregistree avec les valeurs nettoyees', async () => {
    const r = await commander({ ...valide, nom: '  Jean Dupont  ' });
    expect(r.status).toBe(303);
    expect(lire('commandes.json').at(-1)).toMatchObject(valide);
  });

  it("le formulaire vide de la page commande n'affiche pas d'erreur", async () => {
    const res = await fetch(server.url + '/?page=commande');
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).not.toContain('champ obligatoire');
    expect(html).toContain('NAME=nom');
  });
});
