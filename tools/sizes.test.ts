import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAPS } from '@/pieces';
import { filesOf, loadsOf, sizesOf } from './sizes.mjs';

const MANIFEST = {
  'index.html': { file: 'index.js', imports: ['_shared'], dynamicImports: ['a.ts'] },
  'page.ts': { file: 'page.js', css: ['page.css'], imports: ['index.html', '_shared'] },
  _shared: { file: 'shared.js' },
  'a.ts': { file: 'a.js', imports: ['_maps', '_shared'], assets: ['a.png'] },
  'b.ts': { file: 'b.js', imports: ['_maps'] },
  _maps: { file: 'maps.js', imports: ['_maps'] },
};
const BYTES: Record<string, number> = { 'a.js': 1, 'a.png': 10, 'b.js': 100, 'maps.js': 1000 };

describe('the size of a pick', () => {
  it('is all that comes with it, less what the page has already', () => {
    const loads = [
      ['a', 'a.ts'],
      ['b', 'b.ts'],
      ['page', 'page.ts'],
    ];
    const sizes = sizesOf(MANIFEST, ['index.html', 'page.ts'], loads, (f: string) => BYTES[f] ?? 0);
    expect(sizes).toEqual({ a: 1011, b: 1100, page: 0 });
  });

  it('is not guessed for a file that the build does not have', () => {
    expect(() => filesOf(MANIFEST, ['gone.ts'])).toThrow('gone.ts');
  });

  it('is found for every map on the list', () => {
    const text = readFileSync(join(import.meta.dirname, '../src/pieces/maps.ts'), 'utf8');
    const loads = loadsOf(text);
    expect(loads.map(([id]) => id)).toEqual(MAPS.map(({ id }) => id));
    for (const [, source] of loads)
      expect(() => readFileSync(join(import.meta.dirname, '..', source!)), source).not.toThrow();
  });
});
