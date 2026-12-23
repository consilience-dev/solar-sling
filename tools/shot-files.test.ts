import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listShotIds } from './shot-files.mjs';

let src = '';
const touch = (file: string) => {
  mkdirSync(dirname(join(src, file)), { recursive: true });
  writeFileSync(join(src, file), '');
};
beforeEach(() => {
  src = mkdtempSync(join(tmpdir(), 'shots-'));
});
afterEach(() => rmSync(src, { recursive: true }));

describe('listShotIds', () => {
  it('finds shots in render and app/shots only', () => {
    for (const f of [
      'render/ship/b.shot.ts',
      'app/shots/a.shot.tsx',
      'render/x.ts',
      'ui/c.shot.ts',
    ])
      touch(f);
    expect(listShotIds(src)).toEqual(['a', 'b']);
  });
  it('rejects two files with the same id', () => {
    touch('render/ship/a.shot.ts');
    touch('render/bodies/a.shot.ts');
    expect(() => listShotIds(src)).toThrow("duplicate shot id 'a'");
  });
});
