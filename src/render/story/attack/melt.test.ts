import { describe, expect, it } from 'vitest';
import { drops } from './melt';
import { CUT, CUT_FACE, cutTime, PIECES } from './script';

describe('the liquid metal of the cut', () => {
  const all = drops();

  it('is the same every time', () => {
    expect(drops()).toEqual(all);
  });

  it('begins at the edge that the beam has just cut, never before it', () => {
    for (const d of all) {
      expect(d.when).toBeGreaterThanOrEqual(cutTime(0));
      expect(d.when).toBeLessThan(cutTime(1) + 1);
      expect(Math.abs(d.root.clone().sub(CUT.from).dot(CUT_FACE))).toBeLessThan(1);
      expect(d.piece).toBeGreaterThanOrEqual(0);
      expect(d.piece).toBeLessThan(PIECES.length);
    }
  });

  it('joins both edges by strings: two halves that meet in one place and snap together', () => {
    const strings = all.filter((d) => d.flies === 0);
    expect(strings.length % 2).toBe(0);
    for (let i = 0; i < strings.length; i += 2) {
      const [a, b] = [strings[i]!, strings[i + 1]!];
      expect(a.tip.distanceTo(b.tip)).toBeLessThan(1e-9);
      expect(a.snaps).toBe(b.snaps);
      const side = (d: typeof a) => Math.sign(d.root.clone().sub(CUT.from).dot(CUT_FACE));
      expect(side(a)).toBe(-side(b));
    }
  });
});
