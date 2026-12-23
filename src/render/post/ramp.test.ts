import { describe, expect, it } from 'vitest';
import { blueNoiseRanks } from '../core/blueNoise';
import { analyseRamp } from './ramp';

const W = 640;
const H = 64;
const ramp = (dither: (x: number, y: number) => number) => {
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      data.fill(Math.round(10 + (12 * x) / W + dither(x, y)), (y * W + x) * 4, (y * W + x) * 4 + 4);
  return data;
};

describe('analyseRamp', () => {
  it('flags a plain 8-bit ramp', () => {
    const r = analyseRamp(
      ramp(() => 0),
      W,
      H,
    );
    expect(r.steps).toBeLessThan(14);
    expect(r.longestBand).toBeGreaterThan(40);
  });
  it('passes the same ramp with blue-noise dither', () => {
    const ranks = blueNoiseRanks();
    const r = analyseRamp(
      ramp((x, y) => ranks[(y % 64) * 64 + (x % 64)]! / 4096 - 0.5),
      W,
      H,
    );
    expect(r.steps).toBeGreaterThan(10 * r.span);
    expect(r.longestBand).toBeLessThan(4);
  });
});
