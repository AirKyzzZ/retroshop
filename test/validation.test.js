import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { validerCommande, validerMessage } = createRequire(import.meta.url)('../lib/validation.js');

const valide = {
  nom: 'Jean Dupont',
  email: 'jean.dupont@exemple.fr',
  adresse: '1 rue de la Paix',
  cp: '59000',
  ville: 'Lille',
};
const champsEnErreur = (f) => validerCommande(f).erreurs.map((e) => e.champ);

describe('validerCommande', () => {
  it('accepte une commande complete', () => {
    expect(validerCommande(valide)).toEqual({ valeurs: valide, erreurs: [] });
  });

  it('retire les espaces de bord', () => {
    expect(validerCommande({ ...valide, nom: '  Jean  ' }).valeurs.nom).toBe('Jean');
  });

  it.each(['nom', 'email', 'adresse', 'cp', 'ville'])('%s obligatoire', (champ) => {
    expect(champsEnErreur({ ...valide, [champ]: '   ' })).toEqual([champ]);
    expect(champsEnErreur({ ...valide, [champ]: undefined })).toEqual([champ]);
  });

  it.each([
    ['nom', 101],
    ['adresse', 201],
    ['ville', 101],
  ])('%s limite a %i - 1 caracteres', (champ, trop) => {
    expect(champsEnErreur({ ...valide, [champ]: 'a'.repeat(trop - 1) })).toEqual([]);
    expect(champsEnErreur({ ...valide, [champ]: 'a'.repeat(trop) })).toEqual([champ]);
  });

  it.each(['sans-arobase', 'a@b', '@exemple.fr', 'jean@', 'a b@c.fr', 'x"><img@a.fr', 'a@b@c.fr'])(
    'e-mail invalide : %s',
    (email) => {
      expect(champsEnErreur({ ...valide, email })).toEqual(['email']);
    },
  );

  it.each(['5900', '590000', 'ABCDE', '59 00'])('code postal invalide : %s', (cp) => {
    expect(champsEnErreur({ ...valide, cp })).toEqual(['cp']);
  });

  it('un champ envoye deux fois garde la premiere valeur', () => {
    expect(validerCommande({ ...valide, nom: ['Jean', 'Paul'] }).valeurs.nom).toBe('Jean');
  });

  it('message lisible par champ', () => {
    expect(validerCommande({ ...valide, email: 'x' }).erreurs).toEqual([
      { champ: 'email', message: 'Email : adresse e-mail invalide' },
    ]);
  });
});

describe('validerMessage', () => {
  it('accepte un message complet', () => {
    expect(validerMessage({ nom: ' Paul ', message: 'Bonjour' })).toEqual({
      valeurs: { nom: 'Paul', message: 'Bonjour' },
      erreurs: [],
    });
  });

  it('nom et message obligatoires', () => {
    expect(validerMessage({}).erreurs.map((e) => e.champ)).toEqual(['nom', 'message']);
  });

  it('longueurs max : nom 50, message 1000', () => {
    expect(validerMessage({ nom: 'a'.repeat(50), message: 'm'.repeat(1000) }).erreurs).toEqual([]);
    expect(validerMessage({ nom: 'a'.repeat(51), message: 'm'.repeat(1001) }).erreurs.map((e) => e.champ)).toEqual([
      'nom',
      'message',
    ]);
  });

  it('un saut de ligne envoye en CRLF compte pour 1, comme MAXLENGTH dans le navigateur', () => {
    const message = 'ab\r\n'.repeat(250); // 750 caracteres a l'ecran, 1000 octets avec CRLF
    const r = validerMessage({ nom: 'Paul', message });
    expect(r.erreurs).toEqual([]);
    expect(r.valeurs.message).toBe('ab\n'.repeat(249) + 'ab');
    expect(validerMessage({ nom: 'Paul', message: 'ab\r\n'.repeat(334) }).erreurs.map((e) => e.champ)).toEqual([
      'message',
    ]);
  });
});
