import { describe, expect, it } from 'vitest';
import { collectShots, loadShots } from './registry';

const def = (id: string) => ({ id, setup: () => {} });

describe('shot discovery', () => {
  it('accepts single definitions and arrays', () => {
    const found = collectShots({ 'a.shot.ts': def('a'), 'b.shot.ts': [def('b1'), def('b2')] });
    expect([...found.shots.keys()]).toEqual(['a', 'b1', 'b2']);
    expect(found.problems).toEqual([]);
  });
  it('reports a duplicate id with both files and keeps the first shot', () => {
    const first = def('x');
    const found = collectShots({ 'a.shot.ts': first, 'b.shot.ts': [def('x'), def('y')] });
    expect(found.shots.get('x')).toBe(first);
    expect(found.shots.has('y')).toBe(true);
    expect(found.problems).toEqual([
      { file: 'b.shot.ts', message: "shot id 'x' is taken by a.shot.ts" },
    ]);
  });
  it('isolates files that do not export shots', () => {
    const bad = { 'c.shot.ts': undefined, 'd.shot.ts': [{ id: 'd' }], 'e.shot.ts': [] };
    const found = collectShots({ ...bad, 'f.shot.ts': def('f') });
    expect(found.problems.map((p) => p.file)).toEqual(Object.keys(bad));
    expect([...found.shots.keys()]).toEqual(['f']);
  });
  it('names a file that throws while loading and keeps the others', async () => {
    const { shots, problems } = await loadShots({
      'a.shot.ts': () => Promise.reject(new Error('boom')),
      'b.shot.ts': async () => def('b'),
    });
    expect([...shots.keys()]).toEqual(['b']);
    expect(problems).toEqual([{ file: 'a.shot.ts', message: 'threw while loading: Error: boom' }]);
  });
  it('finds the shots in the source tree without problems', async () => {
    const { shots, problems } = await loadShots();
    expect(shots.has('smoke-gradient')).toBe(true);
    expect(problems).toEqual([]);
  });
});
