import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { escapeHtml } = createRequire(import.meta.url)('../lib/html.js');

describe('escapeHtml', () => {
  it.each([
    ['&', '&amp;'],
    ['<', '&lt;'],
    ['>', '&gt;'],
    ['"', '&quot;'],
    ["'", '&#39;'],
    ['<script>alert("x")</script>', '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'],
    ['&lt;', '&amp;lt;'],
    ['texte simple', 'texte simple'],
  ])('%s', (entree, attendu) => {
    expect(escapeHtml(entree)).toBe(attendu);
  });

  it('convertit les nombres en texte', () => {
    expect(escapeHtml(42)).toBe('42');
  });

  it('undefined et null donnent une chaine vide', () => {
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(null)).toBe('');
  });
});
