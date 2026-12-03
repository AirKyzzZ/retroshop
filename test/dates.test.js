import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { dateIso, afficherDate } = createRequire(import.meta.url)('../lib/dates.js');

describe('dateIso', () => {
  it('formate une date fixe en AAAA-MM-JJ (mois de 1 a 12)', () => {
    expect(dateIso(new Date(2026, 9, 30, 15, 0))).toBe('2026-10-30');
    expect(dateIso(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(dateIso(new Date(2004, 11, 31, 23, 59))).toBe('2004-12-31');
  });

  it('sans argument, prend la date du jour', () => {
    expect(dateIso()).toBe(dateIso(new Date()));
  });
});

describe('afficherDate', () => {
  it.each([
    ['2026-10-30', '30/10/2026'],
    ['2026-01-05', '05/01/2026'],
    ['15/9/104', '15/10/2004'],
    ['3/8/104', '03/09/2004'],
    ['30/10/126', '30/11/2026'],
    ['quelque chose', 'quelque chose'],
    [undefined, ''],
  ])('%s -> %s', (entree, attendu) => {
    expect(afficherDate(entree)).toBe(attendu);
  });
});

describe('date du pied de page (public/js/scripts.js)', () => {
  it('dateDuJour affiche l\'annee sur 4 chiffres', async () => {
    const fs = await import('node:fs');
    const vm = await import('node:vm');
    const code = fs.readFileSync(new URL('../public/js/scripts.js', import.meta.url), 'utf8');
    const contexte = { document: {}, window: {}, navigator: {}, Date, Array };
    vm.runInNewContext(code, contexte);
    const annee = String(new Date().getFullYear());
    expect(contexte.dateDuJour()).toMatch(new RegExp(' ' + annee + '$'));
  });
});
