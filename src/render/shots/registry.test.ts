import { describe, expect, it } from 'vitest';
import { collectShots, shots } from './registry';

const def = (id: string) => ({ id, setup: () => {} });

describe('shot discovery', () => {
  it('accepts single definitions and arrays', () => {
    const map = collectShots({ 'a.shot.ts': def('a'), 'b.shot.ts': [def('b1'), def('b2')] });
    expect([...map.keys()]).toEqual(['a', 'b1', 'b2']);
  });
  it('names the file on a duplicate id or a missing default export', () => {
    expect(() => collectShots({ 'a.shot.ts': def('x'), 'b.shot.ts': def('x') })).toThrow(
      "b.shot.ts: shot id 'x'",
    );
    expect(() => collectShots({ 'c.shot.ts': undefined })).toThrow('c.shot.ts');
  });
  it('finds the shots in the source tree', () => {
    expect(shots.has('smoke-gradient')).toBe(true);
  });
});
