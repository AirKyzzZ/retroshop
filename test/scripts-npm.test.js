// Les scripts npm qui lancent un fichier (node ...) pointent vers un fichier present (#51).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { scripts } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

describe('scripts npm', () => {
  it('start, test, lint, format et measure sont definis', () => {
    expect(Object.keys(scripts)).toEqual(expect.arrayContaining(['start', 'test', 'lint', 'format', 'measure']));
  });

  it.each(Object.entries(scripts).filter(([, cmd]) => cmd.startsWith('node ')))(
    '%s lance un fichier present',
    (_, cmd) => {
      expect(fs.existsSync(path.join(ROOT, cmd.split(' ')[1]))).toBe(true);
    },
  );
});
