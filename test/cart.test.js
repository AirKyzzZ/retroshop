import { describe, expect, it } from 'vitest';
import { computeCart } from '../lib/cart.js';

const products = [
  { id: 3, nom: 'Tapis', prix: '2.5' },
  { id: 7, nom: 'Ecran', prix: '89.00' },
];

function ligne(id, qte, prix) {
  return { id, qte, prix };
}

describe('computeCart', () => {
  it('calcule les sous-totaux et retrouve les produits', () => {
    const cart = computeCart([ligne('3', '2', '10'), ligne('7', '1', '5')], products, undefined);
    expect(cart.lines.map((l) => l.subtotal)).toEqual([20, 5]);
    expect(cart.lines.map((l) => l.product)).toEqual(products);
    expect(cart.subtotal).toBe(25);
  });

  it('ignore les lignes dont le produit est inconnu', () => {
    const cart = computeCart([ligne('999', '1', '5'), ligne('3', '1', '10')], products, undefined);
    expect(cart.lines.map((l) => l.id)).toEqual(['3']);
    expect(cart.subtotal).toBe(10);
  });

  it.each([
    ['49.99', 5.9, 55.89],
    ['50.01', 0, 50.01],
  ])('un sous-total de %s donne un port de %s', (prix, shipping, total) => {
    const cart = computeCart([ligne('7', '1', prix)], products, undefined);
    expect(cart.shipping).toBe(shipping);
    expect(cart.total).toBeCloseTo(total);
  });

  it('current behaviour: le port est paye a 50 euros pile', () => {
    expect(computeCart([ligne('7', '1', '50')], products, undefined).shipping).toBe(5.9);
  });

  it.each([
    [undefined, 0, 25.9],
    ['', 0, 25.9],
    ['0', 0, 25.9],
    ['10', 10, 23.9],
    ['15', 15, 22.9],
  ])('une remise de %s donne %s %%', (promo, discount, total) => {
    const cart = computeCart([ligne('7', '1', '20')], products, promo);
    expect(cart.discount).toBe(discount);
    expect(cart.total).toBeCloseTo(total);
  });

  it('un panier vide ne coute que le port', () => {
    expect(computeCart([], products, undefined)).toEqual({
      lines: [], subtotal: 0, discount: 0, shipping: 5.9, total: 5.9,
    });
  });

  it('current behaviour: les montants ne sont pas arrondis', () => {
    const cart = computeCart([ligne('3', '3', '0.1')], products, undefined);
    expect(cart.subtotal).toBe(0.30000000000000004);
  });

  it('ne modifie pas ses arguments', () => {
    const lines = [ligne('3', '2', '10')];
    const copie = structuredClone({ lines, products });
    computeCart(lines, products, '10');
    expect({ lines, products }).toEqual(copie);
  });
});
