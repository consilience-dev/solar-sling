import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module without type declarations
import { checkSource } from './boundaries.mjs';

const fixtures = join(import.meta.dirname, 'fixtures', 'boundaries');
const list = (kind: string) =>
  readdirSync(join(fixtures, kind), { recursive: true, encoding: 'utf8' }).filter((f) =>
    f.endsWith('.ts'),
  );
const check = (kind: string, file: string) =>
  checkSource(file, readFileSync(join(fixtures, kind, file), 'utf8'));
const cli = (...args: string[]) =>
  spawnSync(process.execPath, [join(import.meta.dirname, 'check-boundaries.mjs'), ...args]).status;

describe('boundary checker', () => {
  it.each(list('bad'))('rejects %s with exactly one problem', (file) => {
    expect(check('bad', file)).toHaveLength(1);
  });
  it.each(list('good'))('accepts %s', (file) => {
    expect(check('good', file)).toEqual([]);
  });
  it('sets the exit code', () => {
    expect(cli(join(fixtures, 'bad'))).toBe(1);
    expect(cli(join(fixtures, 'good'))).toBe(0);
    expect(cli()).toBe(0);
  });
});
