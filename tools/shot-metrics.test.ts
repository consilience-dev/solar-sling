import { describe, expect, it } from 'vitest';
import { judge, measure } from './shot-metrics.mjs';

const pixels = (...rgb: [number, number, number][]) =>
  Uint8Array.from(rgb.flatMap(([r, g, b]) => [r, g, b, 255]));

describe('shot metrics', () => {
  it('measures luma, coverage and clipping', () => {
    const m = measure(pixels([0, 0, 0], [255, 255, 255]));
    expect(m.luma).toBeCloseTo(0.5, 6);
    expect(m.lumaStd).toBeCloseTo(0.5, 6);
    expect(m.coverage).toBe(0.5);
    expect(m.clipped).toBe(0.5);
  });
  it('fails each violated expectation and passes satisfied ones', () => {
    const m = measure(pixels([0, 0, 0], [255, 255, 255]));
    expect(judge(m, { minLuma: 0.4, maxLuma: 0.6, minCoverage: 0.5, maxClipped: 0.5 })).toEqual([]);
    expect(
      judge(m, { minLuma: 0.6, maxLuma: 0.4, minCoverage: 0.6, maxClipped: 0.1 }),
    ).toHaveLength(4);
  });
  it('fails on the error colour and on misspelt expectations', () => {
    expect(judge(measure(pixels([255, 0, 255])))).toHaveLength(1);
    expect(judge(measure(pixels([9, 9, 9])), { minLumma: 1 } as object)).toHaveLength(1);
  });
});
