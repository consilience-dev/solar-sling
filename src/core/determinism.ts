/**
 * Cross-engine check for dmath. `hashDmath()` must equal `DMATH_GOLDEN` on every JS engine.
 * It is a normal module, not a test, so that the browser end-to-end run can call it too.
 */
import * as dmath from './dmath';
import { makeRng } from './prng';

const TUNING = { seed: 20261223, samples: 5000 };

type Sampler = (next: (lo: number, hi: number) => number) => number;

const SAMPLERS = {
  sin: (r) => dmath.sin(r(-1e4, 1e4)),
  cos: (r) => dmath.cos(r(-1e4, 1e4)),
  tan: (r) => dmath.tan(r(-1e4, 1e4)),
  atan2: (r) => dmath.atan2(r(-10, 10), r(-10, 10)),
  asin: (r) => dmath.asin(r(-1, 1)),
  acos: (r) => dmath.acos(r(-1, 1)),
  exp: (r) => dmath.exp(r(-40, 40)),
  log: (r) => dmath.log(dmath.exp(r(-27, 27))),
  pow: (r) => dmath.pow(r(0, 20), r(-8, 8)),
  sinh: (r) => dmath.sinh(r(-12, 12)),
  cosh: (r) => dmath.cosh(r(-12, 12)),
  tanh: (r) => dmath.tanh(r(-12, 12)),
  asinh: (r) => dmath.asinh(r(-100, 100)),
  atanh: (r) => dmath.atanh(r(-0.999999, 0.999999)),
  hypot: (r) => dmath.hypot(r(-100, 100), r(-100, 100)),
  wrapPi: (r) => dmath.wrapPi(r(-1e4, 1e4)),
} satisfies Record<string, Sampler>;

export type DmathHashes = Record<keyof typeof SAMPLERS, number>;

/** 32-bit FNV-1a over the bytes of each function's outputs. */
export function hashDmath(): DmathHashes {
  const view = new DataView(new ArrayBuffer(8));
  const result = {} as DmathHashes;
  for (const name of Object.keys(SAMPLERS) as Array<keyof DmathHashes>) {
    const { range } = makeRng(TUNING.seed);
    let h = 0x811c9dc5;
    for (let i = 0; i < TUNING.samples; i++) {
      view.setFloat64(0, SAMPLERS[name](range));
      for (let byte = 0; byte < 8; byte++) h = Math.imul(h ^ view.getUint8(byte), 0x01000193);
    }
    result[name] = h >>> 0;
  }
  return result;
}

/** Changing any of these changes every seeded run, so treat a mismatch as a bug, not as a stale value. */
export const DMATH_GOLDEN: DmathHashes = {
  sin: 3628130352,
  cos: 2839286498,
  tan: 3373208205,
  atan2: 2959941899,
  asin: 680944138,
  acos: 1071907891,
  exp: 2681986320,
  log: 1668201620,
  pow: 3551538913,
  sinh: 219122548,
  cosh: 3386831649,
  tanh: 507640058,
  asinh: 2994323285,
  atanh: 4107549770,
  hypot: 2670682350,
  wrapPi: 299113754,
};
