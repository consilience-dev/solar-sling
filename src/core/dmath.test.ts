import { describe, expect, it } from 'vitest';
import { DMATH_GOLDEN, hashDmath } from './determinism';
import * as d from './dmath';
// Vite's ?raw gives the source text, so the purity rule below needs no file access.
import source from './dmath.ts?raw';
import { makeRng } from './prng';

const SAMPLES = 20_000;
const TOLERANCE = 1e-12;
const HALF_PI = Math.PI / 2;

/** Largest absolute error, or largest relative error, of `mine` against native `ref`. */
function worst(
  mine: (x: number) => number,
  ref: (x: number) => number,
  lo: number,
  hi: number,
  options: { relative?: boolean; logSpaced?: boolean; edges?: number[] } = {},
): number {
  const rng = makeRng(1234);
  const xs = [...(options.edges ?? [])];
  for (let i = 0; i < SAMPLES; i++) {
    xs.push(
      options.logSpaced ? Math.exp(rng.range(Math.log(lo), Math.log(hi))) : rng.range(lo, hi),
    );
  }
  let max = 0;
  for (const x of xs) {
    const want = ref(x);
    const scale = options.relative && want !== 0 ? Math.abs(want) : 1;
    const error = Math.abs(mine(x) - want) / scale;
    // A NaN must fail rather than lose the comparison.
    if (!(error <= max)) max = error;
  }
  return max;
}

const tiny = [0, 1e-300, -1e-300, 1e-17, -1e-17, 1e-9, -1e-9, 1e-4, -1e-4];
const quarterTurns = Array.from({ length: 12_001 }, (_, i) => (i - 6000) * HALF_PI);

describe('dmath accuracy against native Math', () => {
  it('sin and cos on [-1e4, 1e4]', () => {
    const edges = [...tiny, ...quarterTurns, Math.PI / 4, -Math.PI / 4];
    expect(worst(d.sin, Math.sin, -1e4, 1e4, { edges })).toBeLessThan(TOLERANCE);
    expect(worst(d.cos, Math.cos, -1e4, 1e4, { edges })).toBeLessThan(TOLERANCE);
    expect(worst(d.sin, Math.sin, -4, 4)).toBeLessThan(TOLERANCE);
    expect(worst(d.cos, Math.cos, -4, 4)).toBeLessThan(TOLERANCE);
  });

  it('tan on [-1e4, 1e4], relative because it is unbounded', () => {
    const edges = [...tiny, ...quarterTurns];
    expect(worst(d.tan, Math.tan, -1e4, 1e4, { edges, relative: true })).toBeLessThan(TOLERANCE);
  });

  it('asin and acos on [-1, 1]', () => {
    const edges = [...tiny, 1, -1, 0.5, -0.5, 1 - 1e-15, -1 + 1e-15];
    expect(worst(d.asin, Math.asin, -1, 1, { edges })).toBeLessThan(TOLERANCE);
    expect(worst(d.acos, Math.acos, -1, 1, { edges })).toBeLessThan(TOLERANCE);
  });

  it('atan2 in every quadrant and at every scale', () => {
    const rng = makeRng(77);
    let max = 0;
    for (let i = 0; i < SAMPLES; i++) {
      const scale = 10 ** rng.range(-8, 8);
      const y = rng.range(-1, 1) * scale;
      const x = rng.range(-1, 1);
      const error = Math.abs(d.atan2(y, x) - Math.atan2(y, x));
      if (!(error <= max)) max = error;
    }
    expect(max).toBeLessThan(TOLERANCE);
  });

  it('exp on [-40, 40], relative', () => {
    expect(worst(d.exp, Math.exp, -40, 40, { edges: tiny, relative: true })).toBeLessThan(
      TOLERANCE,
    );
  });

  it('log on [1e-12, 1e12]', () => {
    const edges = [1, 1 - 1e-16, 1 + 2e-16, 0.999, 1.001, 2, Math.SQRT2, Math.SQRT1_2, 1e-12, 1e12];
    expect(worst(d.log, Math.log, 1e-12, 1e12, { edges, logSpaced: true })).toBeLessThan(TOLERANCE);
    expect(worst(d.log, Math.log, 0.5, 2, { edges })).toBeLessThan(TOLERANCE);
  });

  it('hyperbolics on [-12, 12]', () => {
    const edges = [...tiny, 1, -1, 1 + 1e-15, 12, -12];
    const relative = true;
    expect(worst(d.sinh, Math.sinh, -12, 12, { edges, relative })).toBeLessThan(TOLERANCE);
    expect(worst(d.cosh, Math.cosh, -12, 12, { edges, relative })).toBeLessThan(TOLERANCE);
    expect(worst(d.tanh, Math.tanh, -12, 12, { edges })).toBeLessThan(TOLERANCE);
    expect(worst(d.asinh, Math.asinh, -12, 12, { edges })).toBeLessThan(TOLERANCE);
  });

  it('atanh on (-0.999999, 0.999999)', () => {
    const edges = [...tiny, 0.1715, 0.1716, -0.1715, -0.1716];
    expect(worst(d.atanh, Math.atanh, -0.999999, 0.999999, { edges })).toBeLessThan(TOLERANCE);
  });

  it('pow, relative, for fractional, integer and negative-base cases', () => {
    const rng = makeRng(5);
    const pairs: Array<[number, number]> = [
      [2, 10],
      [2, -10],
      [-3, 3],
      [-3, 4],
      [-1.001, 101],
      [-1.001, 100],
      [1.0001, 100_000],
      [0, 0],
      [0, 2.5],
      [10, 12],
      [0.5, 64],
    ];
    for (let i = 0; i < SAMPLES; i++) pairs.push([rng.range(0, 20), rng.range(-12, 12)]);
    for (let i = 0; i < SAMPLES; i++) pairs.push([rng.range(-20, 20), rng.int(-12, 12)]);
    let max = 0;
    for (const [x, y] of pairs) {
      const want = x ** y;
      const error = Math.abs(d.pow(x, y) - want) / (want === 0 ? 1 : Math.abs(want));
      if (!(error <= max)) max = error;
    }
    expect(max).toBeLessThan(TOLERANCE);
  });

  it('hypot', () => {
    expect(d.hypot(3, -4)).toBe(5);
  });
});

describe('dmath edge cases', () => {
  const special = [0, -0, 1, -1, 2, -2, 0.5, 1e300, -1e300, 5e-324, 800, -800, Infinity, -Infinity];
  const unary = {
    asin: [d.asin, Math.asin],
    acos: [d.acos, Math.acos],
    exp: [d.exp, Math.exp],
    log: [d.log, Math.log],
    sinh: [d.sinh, Math.sinh],
    cosh: [d.cosh, Math.cosh],
    tanh: [d.tanh, Math.tanh],
    asinh: [d.asinh, Math.asinh],
    atanh: [d.atanh, Math.atanh],
  } as const;

  /** Same class of result (NaN, infinite, signed zero), and equal to 1e-12 relative otherwise. */
  function expectLikeNative(got: number, want: number, label: string) {
    if (Number.isFinite(want) && want !== 0) {
      expect(Math.abs(got / want - 1), label).toBeLessThan(TOLERANCE);
    } else {
      expect(got, label).toBe(want);
    }
  }

  it('follows native for infinities, zeros, overflow and domain errors', () => {
    for (const [name, [mine, native]] of Object.entries(unary)) {
      for (const x of [...special, NaN]) expectLikeNative(mine(x), native(x), `${name}(${x})`);
    }
    for (const y of [...special, NaN]) {
      for (const x of [...special, NaN]) {
        expectLikeNative(d.atan2(y, x), Math.atan2(y, x), `atan2(${y}, ${x})`);
      }
    }
    for (const x of [0, 1, -1, 2, -2, 0.5, Infinity, -Infinity, NaN]) {
      for (const y of [0, 1, -1, 0.5, 3, 101, -101, Infinity, -Infinity, NaN]) {
        expectLikeNative(d.pow(x, y), x ** y, `pow(${x}, ${y})`);
      }
    }
  });

  it('exp and log cover the whole double range, including subnormals', () => {
    for (const x of [709.7, 709.78, -708, -720])
      expectLikeNative(d.exp(x), Math.exp(x), `exp ${x}`);
    expect(d.exp(-745)).toBe(5e-324);
    for (const x of [1.7e308, 1e-310, 5e-324]) expectLikeNative(d.log(x), Math.log(x), `log ${x}`);
  });

  it('keeps trig bounded for absurd angles and NaN for infinite ones', () => {
    for (const x of [1e7, -1e12, 1e100, 1e308]) {
      expect(Math.abs(d.sin(x))).toBeLessThanOrEqual(1);
      expect(d.sin(x) ** 2 + d.cos(x) ** 2).toBeCloseTo(1, 12);
    }
    for (const x of [Infinity, -Infinity, NaN]) {
      expect(d.sin(x)).toBeNaN();
      expect(d.cos(x)).toBeNaN();
      expect(d.tan(x)).toBeNaN();
    }
  });

  it('wrapPi stays inside (-PI, PI] and keeps the angle', () => {
    const rng = makeRng(8);
    const xs = [-d.PI, d.PI, 3 * d.PI, -3 * d.PI, d.PI + 4.5e-16, -d.PI + 4.5e-16, -d.PI - 4.5e-16];
    for (let i = 0; i < SAMPLES; i++) xs.push(rng.range(-1000, 1000));
    for (const x of xs) {
      const w = d.wrapPi(x);
      if (!(w > -d.PI && w <= d.PI)) throw new Error(`wrapPi(${x}) = ${w}`);
      if (!(Math.abs(Math.sin(w) - Math.sin(x)) < 1e-12)) throw new Error(`wrapPi(${x}) = ${w}`);
    }
  });

  it('smoothstep, clamp and lerp', () => {
    expect([-1, 0, 0.5, 1, 2].map((x) => d.smoothstep(0, 1, x))).toEqual([0, 0, 0.5, 1, 1]);
    expect([1, 2, 3].map((x) => d.smoothstep(2, 2, x))).toEqual([0, 1, 1]);
    expect([-5, 0.5, 5].map((x) => d.clamp(x, 0, 1))).toEqual([0, 0.5, 1]);
    expect(d.lerp(2, 4, 0.25)).toBe(2.5);
  });
});

describe('dmath determinism', () => {
  it('matches the committed output hashes', () => {
    expect(hashDmath()).toEqual(DMATH_GOLDEN);
  });

  // The boundary checker exempts dmath.ts from its native-maths ban, so the rule is enforced here.
  it('uses only exactly specified Math members', () => {
    const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const used = new Set([...code.matchAll(/\bMath\.(\w+)/g)].map((m) => m[1]));
    const allowed = ['PI', 'LN2', 'SQRT2', 'sqrt', 'abs', 'floor', 'round', 'min', 'max'];
    expect([...used].filter((name) => !allowed.includes(name!))).toEqual([]);
    expect(code).not.toContain('**');
  });
});
