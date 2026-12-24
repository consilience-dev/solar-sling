import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { follow, PATH, type Vec } from './path';

const eye: Vec = [0, 0, -40];
const aim = (b: number): Vec => {
  const s = b / 40;
  return [s, 0, Math.sqrt(1 - s * s)];
};
const one = [{ at: [0, 0, 0] as Vec, radius: 1 }];

describe('light past black holes', () => {
  it('makes the shadow of one hole as wide as it should be', () => {
    let [lo, hi] = [1, 5];
    for (let i = 0; i < 24; i++) {
      const b = (lo + hi) / 2;
      if (follow(eye, aim(b), one, 60)) hi = b;
      else lo = b;
    }
    // 3 sqrt(3) / 2 horizons, seen from 40 of them away.
    expect(lo / Math.sqrt(1 - 1 / 40)).toBeCloseTo(2.598, 1);
  });

  it('bends light that passes far off by twice the horizon over its distance', () => {
    const b = 15;
    const [x, , z] = follow([b, 0, -4000], [0, 0, 1], one, 4000)!;
    expect(-Math.atan2(x, z)).toBeCloseTo(2 / b, 1);
  });

  it('bends light toward two holes as toward one from afar', () => {
    const half = [
      { at: [0, 0.5, 0] as Vec, radius: 0.5 },
      { at: [0, -0.5, 0] as Vec, radius: 0.5 },
    ];
    const [a, b] = [one, half].map((holes) => follow([15, 0, -300], [0, 0, 1], holes, 300)![0]);
    expect(b! / a!).toBeCloseTo(1, 1);
  });

  it('is what the shader does', () => {
    const shader = readFileSync(new URL('./holes.frag.glsl', import.meta.url), 'utf8');
    for (const name of ['fine', 'least', 'wide'] as const) {
      expect(shader, name).toContain(String(PATH[name]));
    }
  });
});
