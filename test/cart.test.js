import { describe, expect, it } from 'vitest';
import { computeCart, parseQuantity, shippingFor, ttc } from '../lib/cart.js';

const products = [
  { id: 3, nom: 'Tapis', prix: '2.5' },
  { id: 7, nom: 'Ecran', prix: '89.00' },
];

function ligne(id, qte) {
  return { id, qte };
}

describe('computeCart', () => {
  it('calcule les sous-totaux avec le prix du catalogue', () => {
    const cart = computeCart([ligne('3', '2'), ligne('7', '1')], products, undefined);
    expect(cart.lines.map((l) => l.subtotal)).toEqual([ttc('2.5') * 2, ttc('89.00')]);
    expect(cart.lines.map((l) => l.product)).toEqual(products);
    expect(cart.subtotal).toBeCloseTo(112.8);
  });

  it('ignore un prix fourni par le client', () => {
    const cart = computeCart([{ id: '7', qte: '1', prix: '0.01' }], products, undefined);
    expect(cart.lines[0].prix).toBe(ttc('89.00'));
  });

  it('ignore les lignes dont le produit est inconnu', () => {
    const cart = computeCart([ligne('999', '1'), ligne('3', '1')], products, undefined);
    expect(cart.lines.map((l) => l.id)).toEqual(['3']);
  });

  it('ignore les lignes dont la quantite est invalide', () => {
    expect(computeCart([ligne('3', '-3'), ligne('7', '0')], products, undefined).lines).toEqual([]);
  });

  it('regroupe les lignes du meme produit', () => {
    const cart = computeCart([ligne('3', '2'), ligne('03', '1')], products, undefined);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]).toMatchObject({ id: '3', qte: 3, subtotal: ttc('2.5') * 3 });
    expect(cart.subtotal).toBe(ttc('2.5') * 3);
  });

  it('signale les lignes au-dela du stock, doublons compris', () => {
    const cart = computeCart(
      [ligne('3', '2'), ligne('3', '2'), ligne('7', '1')],
      [
        { id: 3, prix: '2.5', stock: 3 },
        { id: 7, prix: '89.00', stock: 1 },
      ],
      undefined,
    );
    expect(cart.missing.map((l) => [l.id, l.qte])).toEqual([['3', 4]]);
  });

  it.each([
    [undefined, 0, 11.9],
    ['', 0, 11.9],
    ['0', 0, 11.9],
    ['10', 0, 11.9],
    ['constructor', 0, 11.9],
    ['NOEL10', 10, 11.3],
    ['BIENVENUE5', 5, 11.6],
  ])('une remise de %s donne %s %%', (promo, discount, total) => {
    const cart = computeCart([ligne('3', '2')], products, promo);
    expect(cart.discount).toBe(discount);
    expect(cart.total).toBeCloseTo(total);
  });

  it('un panier vide ne coute que le port', () => {
    expect(computeCart([], products, undefined)).toEqual({
      lines: [],
      missing: [],
      subtotal: 0,
      discount: 0,
      shipping: 5.9,
      total: 5.9,
    });
  });

  it('current behaviour: les montants ne sont pas arrondis', () => {
    expect(computeCart([ligne('3', '2')], [{ id: 3, prix: '1.005' }], undefined).subtotal).toBeCloseTo(2.412, 6);
  });

  it('ne modifie pas ses arguments', () => {
    const lines = [ligne('3', '2')];
    const copie = structuredClone({ lines, products });
    computeCart(lines, products, 'NOEL10');
    expect({ lines, products }).toEqual(copie);
  });
});

describe('ttc', () => {
  it.each([
    ['2.5', 3],
    ['89.00', 106.8],
    ['24.9', 29.88],
  ])('%s HT donne %s TTC a 20 %%', (ht, attendu) => {
    expect(ttc(ht)).toBeCloseTo(attendu, 10);
  });
});

describe('shippingFor', () => {
  it.each([
    [0, 5.9],
    [49.99, 5.9],
    [50, 0],
    [49.99999999999999, 0],
    [50.01, 0],
  ])('un montant de %s donne un port de %s', (montant, port) => {
    expect(shippingFor(montant)).toBe(port);
  });
});

describe('seuil de livraison apres remise', () => {
  const cher = [{ id: 1, prix: String(52 / 1.2) }];

  it('un panier au-dessus du seuil paie le port si la remise le fait passer dessous', () => {
    const cart = computeCart([ligne('1', '1')], cher, 'NOEL10');
    expect(cart.subtotal).toBeCloseTo(52);
    expect(cart.shipping).toBe(5.9);
    expect(cart.total).toBeCloseTo(52.7);
  });

  it('le port reste gratuit si le montant remise atteint le seuil', () => {
    const cart = computeCart([ligne('1', '1')], [{ id: 1, prix: String(60 / 1.2) }], 'NOEL10');
    expect(cart.shipping).toBe(0);
  });
});

describe('parseQuantity', () => {
  it.each([
    ['1', 1],
    ['999999', 999999],
    [2, 2],
  ])('%s est valide', (qte, n) => {
    expect(parseQuantity(qte)).toBe(n);
  });

  it.each(['0', '1000000', '-3', '1.5', '1e1', ' 2', 'abc', '', undefined])('%s est invalide', (qte) => {
    expect(parseQuantity(qte)).toBeNull();
  });
});
