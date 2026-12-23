/**
 * Deterministic maths for sim and gen: the same bits on every JS engine.
 *
 * ECMAScript leaves the precision of Math.sin, Math.exp and friends to the engine, so two browsers can
 * disagree in the last bit and a seeded run then drifts apart. IEEE 754 fixes + - * / and sqrt exactly,
 * so everything here is built from those, plus floor/round/abs/min/max and typed-array bit views.
 *
 * Each function reduces its argument to a small interval and sums a Taylor series there, with enough
 * terms that the truncation error is below double rounding. Edge cases (infinities, overflow,
 * out-of-domain input giving NaN) follow native Math, except that sin(-0) is +0.
 */
import type { DMathApi } from '@/contracts/core-api';

export const PI = Math.PI;
export const TAU = 2 * Math.PI;

const HALF_PI = PI / 2;
const QUARTER_PI = PI / 4;
const TWO_OVER_PI = 2 / PI;
const LN2 = Math.LN2;
const SQRT2 = Math.SQRT2;

// pi/2 and ln 2 split into parts whose sum has extra precision. All but the last part end in zero bits, so
// multiplying them by |n| < 2^20 is exact and the reduced argument stays accurate when x is close to a
// multiple. tan needs the third part of pi/2, because next to its poles it magnifies any error.
const HALF_PI_HI = 1.5707963267341256;
const HALF_PI_MID = 6.077100506303966e-11;
const HALF_PI_LO = 2.0222662487959506e-21;
const LN2_HI = 0.6931471803691238;
const LN2_LO = 1.9082149292705877e-10;

/** Beyond this the split reduction is no longer exact, so angles are first folded by whole turns. */
const TRIG_EXACT_LIMIT = 1e6;

// ---------------------------------------------------------------- trigonometry

/** sin on [-pi/4, pi/4]. */
function sinKernel(r: number): number {
  const z = r * r;
  return (
    r +
    r *
      z *
      (-1 / 6 +
        z *
          (1 / 120 +
            z *
              (-1 / 5040 +
                z *
                  (1 / 362880 +
                    z * (-1 / 39916800 + z * (1 / 6227020800 + z * (-1 / 1307674368000)))))))
  );
}

/** cos on [-pi/4, pi/4]. */
function cosKernel(r: number): number {
  const z = r * r;
  return (
    1 -
    0.5 * z +
    z *
      z *
      (1 / 24 +
        z *
          (-1 / 720 +
            z *
              (1 / 40320 +
                z *
                  (-1 / 3628800 +
                    z * (1 / 479001600 + z * (-1 / 87178291200 + z * (1 / 20922789888000)))))))
  );
}

/** Brings a huge angle under TRIG_EXACT_LIMIT. Accuracy falls with |x|, but the result stays bounded. */
function foldTurns(x: number): number {
  let r = x;
  while (Math.abs(r) > TRIG_EXACT_LIMIT) r -= TAU * Math.round(r / TAU);
  return r;
}

const isInfinite = (x: number): boolean => x === Infinity || x === -Infinity;

/** sin(x + quarterTurns * pi/2). */
function sinShifted(x: number, quarterTurns: number): number {
  if (isInfinite(x)) return NaN;
  const a = Math.abs(x) > TRIG_EXACT_LIMIT ? foldTurns(x) : x;
  const n = Math.round(a * TWO_OVER_PI);
  const r = a - n * HALF_PI_HI - n * HALF_PI_MID - n * HALF_PI_LO;
  switch ((n + quarterTurns) & 3) {
    case 0:
      return sinKernel(r);
    case 1:
      return cosKernel(r);
    case 2:
      return -sinKernel(r);
    default:
      return -cosKernel(r);
  }
}

export function sin(x: number): number {
  return Math.abs(x) <= QUARTER_PI ? sinKernel(x) : sinShifted(x, 0);
}

export function cos(x: number): number {
  return Math.abs(x) <= QUARTER_PI ? cosKernel(x) : sinShifted(x, 1);
}

export function tan(x: number): number {
  return sin(x) / cos(x);
}

/** atan(i / 8). */
const ATAN_EIGHTHS = [
  0, 0.12435499454676144, 0.24497866312686414, 0.35877067027057225, 0.4636476090008061,
  0.5585993153435624, 0.6435011087932844, 0.7188299996216245, 0.7853981633974483,
] as const;

/** atan on [0, 1]: subtract the nearest tabulated angle, leaving a tangent of at most 1/16. */
function atanUnit(t: number): number {
  const i = Math.round(t * 8);
  const c = i / 8;
  const s = (t - c) / (1 + t * c);
  const z = s * s;
  const series =
    s +
    s *
      z *
      (-1 / 3 + z * (1 / 5 + z * (-1 / 7 + z * (1 / 9 + z * (-1 / 11 + z * (1 / 13 - z / 15))))));
  return ATAN_EIGHTHS[i]! + series;
}

const isNegative = (x: number): boolean => x < 0 || (x === 0 && 1 / x < 0);

export function atan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  let a: number;
  if (ax === ay) a = ax === 0 ? 0 : QUARTER_PI;
  else if (ay < ax) a = atanUnit(ay / ax);
  else a = HALF_PI - atanUnit(ax / ay);
  if (isNegative(x)) a = PI - a;
  return isNegative(y) ? -a : a;
}

/** NaN outside [-1, 1], as native. */
export function asin(x: number): number {
  return atan2(x, Math.sqrt((1 - x) * (1 + x)));
}

/** NaN outside [-1, 1], as native. */
export function acos(x: number): number {
  return atan2(Math.sqrt((1 - x) * (1 + x)), x);
}

// ---------------------------------------------------------------- exponentials and logarithms

const MIN_EXPONENT = -1074;
const MAX_EXPONENT = 1023;
/** Exact powers of two, 2^MIN_EXPONENT to 2^MAX_EXPONENT. */
const POW2 = new Float64Array(MAX_EXPONENT - MIN_EXPONENT + 1);
POW2[-MIN_EXPONENT] = 1;
for (let k = 1; k <= MAX_EXPONENT; k++) POW2[k - MIN_EXPONENT] = POW2[k - 1 - MIN_EXPONENT]! * 2;
for (let k = -1; k >= MIN_EXPONENT; k--) POW2[k - MIN_EXPONENT] = POW2[k + 1 - MIN_EXPONENT]! / 2;

const EXP_OVERFLOW = 709.782712893384;
const EXP_UNDERFLOW = -745.1332191019412;

export function exp(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x > EXP_OVERFLOW) return Infinity;
  if (x < EXP_UNDERFLOW) return 0;
  const k = Math.round(x / LN2);
  const r = x - k * LN2_HI - k * LN2_LO;
  const tail =
    1 / 5040 +
    r *
      (1 / 40320 +
        r *
          (1 / 362880 +
            r * (1 / 3628800 + r * (1 / 39916800 + r * (1 / 479001600 + r * (1 / 6227020800))))));
  const e =
    1 +
    r * (1 + r * (1 / 2 + r * (1 / 6 + r * (1 / 24 + r * (1 / 120 + r * (1 / 720 + r * tail))))));
  // 2^1024 is not representable, although e * 2^1024 with e < 1 can be.
  if (k > MAX_EXPONENT) return e * 2 * POW2[k - 1 - MIN_EXPONENT]!;
  if (k < MIN_EXPONENT) return (e / 2) * POW2[k + 1 - MIN_EXPONENT]!;
  return e * POW2[k - MIN_EXPONENT]!;
}

/** Largest argument of `atanhSeries`: (sqrt 2 - 1) / (sqrt 2 + 1), the bound that `log` produces. */
const ATANH_SERIES_LIMIT = 0.1715728752538099;

/** atanh(s) - s for |s| <= ATANH_SERIES_LIMIT. */
function atanhTail(s: number): number {
  const z = s * s;
  const high = 1 / 13 + z * (1 / 15 + z * (1 / 17 + z * (1 / 19 + z * (1 / 21 + z / 23))));
  return s * z * (1 / 3 + z * (1 / 5 + z * (1 / 7 + z * (1 / 9 + z * (1 / 11 + z * high)))));
}

const F64 = new Float64Array(1);
const U32 = new Uint32Array(F64.buffer);
F64[0] = 1;
/** Index in U32 of the word that holds the sign and exponent (depends on byte order). */
const HIGH_WORD = U32[1] === 0 ? 0 : 1;
const MIN_NORMAL = 2.2250738585072014e-308;
const TWO_54 = 18014398509481984;

export function log(x: number): number {
  if (Number.isNaN(x) || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return Infinity;
  let k = 0;
  if (x < MIN_NORMAL) {
    F64[0] = x * TWO_54;
    k = -54;
  } else {
    F64[0] = x;
  }
  // x = 2^k * m with m in [sqrt(1/2), sqrt 2), then log m = 2 atanh((m - 1) / (m + 1)).
  const word = U32[HIGH_WORD]!;
  k += (word >>> 20) - 1023;
  U32[HIGH_WORD] = (word & 0x000fffff) | 0x3ff00000;
  let m = F64[0]!;
  if (m >= SQRT2) {
    m *= 0.5;
    k += 1;
  }
  const s = (m - 1) / (m + 1);
  return k * LN2_HI + (2 * s + (2 * atanhTail(s) + k * LN2_LO));
}

/** Up to this exponent repeated squaring is at least as accurate as exp(y log x), and faster. */
const POW_SQUARING_LIMIT = 64;

export function pow(x: number, y: number): number {
  const isInteger = Math.floor(y) === y;
  if (isInteger && Math.abs(y) <= POW_SQUARING_LIMIT) {
    let result = 1;
    let base = x;
    for (let n = Math.abs(y); n > 0; n = Math.floor(n / 2)) {
      if (n % 2 === 1) result *= base;
      base *= base;
    }
    return y < 0 ? 1 / result : result;
  }
  if (x < 0) {
    if (!isInteger && x !== -Infinity) return NaN;
    const magnitude = exp(y * log(-x));
    const isOdd = isInteger && Math.floor(y / 2) * 2 !== y;
    return isOdd ? -magnitude : magnitude;
  }
  return exp(y * log(x));
}

// ---------------------------------------------------------------- hyperbolics

/** Below this, (e^x - e^-x) / 2 would cancel, so sinh and tanh use the series. */
const SINH_SERIES_LIMIT = 1;
/** Above this, e^x may overflow while sinh and cosh still fit. */
const HYPERBOLIC_SPLIT = 709;
/** tanh rounds to 1 from here on. */
const TANH_SATURATION = 22;
/** From here on sqrt(x^2 + 1) rounds to x. */
const ASINH_LARGE = 268435456;

/** sinh on [-1, 1]. */
function sinhSeries(x: number): number {
  const z = x * x;
  const high =
    1 / 39916800 +
    z *
      (1 / 6227020800 +
        z * (1 / 1307674368000 + z * (1 / 355687428096000 + z / 121645100408832000)));
  return x + x * z * (1 / 6 + z * (1 / 120 + z * (1 / 5040 + z * (1 / 362880 + z * high))));
}

export function sinh(x: number): number {
  const a = Math.abs(x);
  if (a <= SINH_SERIES_LIMIT) return sinhSeries(x);
  let s: number;
  if (a > HYPERBOLIC_SPLIT) {
    const h = exp(a / 2);
    s = (h / 2) * h;
  } else {
    const e = exp(a);
    s = (e - 1 / e) / 2;
  }
  return x < 0 ? -s : s;
}

export function cosh(x: number): number {
  const a = Math.abs(x);
  if (a > HYPERBOLIC_SPLIT) {
    const h = exp(a / 2);
    return (h / 2) * h;
  }
  const e = exp(a);
  return (e + 1 / e) / 2;
}

export function tanh(x: number): number {
  const a = Math.abs(x);
  if (a <= SINH_SERIES_LIMIT) {
    const s = sinhSeries(x);
    return s / Math.sqrt(1 + s * s);
  }
  const t = a > TANH_SATURATION ? 1 : 1 - 2 / (exp(2 * a) + 1);
  return x < 0 ? -t : t;
}

export function asinh(x: number): number {
  const a = Math.abs(x);
  if (a <= ATANH_SERIES_LIMIT) {
    const s = x / Math.sqrt(1 + x * x);
    return s + atanhTail(s);
  }
  const w = a > ASINH_LARGE ? log(a) + LN2 : log(a + Math.sqrt(a * a + 1));
  return x < 0 ? -w : w;
}

/** Infinite at +-1 and NaN beyond, as native. */
export function atanh(x: number): number {
  const a = Math.abs(x);
  if (a <= ATANH_SERIES_LIMIT) return x + atanhTail(x);
  const w = 0.5 * log((1 + a) / (1 - a));
  return x < 0 ? -w : w;
}

// ---------------------------------------------------------------- helpers

export const hypot = (x: number, y: number): number => Math.sqrt(x * x + y * y);

/** Wrap an angle to (-PI, PI]. */
export function wrapPi(a: number): number {
  if (a > -PI && a <= PI) return a;
  const r = a + TAU * Math.floor((PI - a) / TAU);
  // Rounding can land a hair outside the interval, and both ends mean the same angle.
  return r > PI || r <= -PI ? PI : r;
}

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A zero-width edge (e0 === e1) is a step. */
export function smoothstep(e0: number, e1: number, x: number): number {
  if (e0 === e1) return x < e0 ? 0 : 1;
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

const dmath: DMathApi = {
  sin,
  cos,
  tan,
  atan2,
  asin,
  acos,
  exp,
  log,
  pow,
  sinh,
  cosh,
  tanh,
  asinh,
  atanh,
  hypot,
  wrapPi,
  clamp,
  lerp,
  smoothstep,
};
export default dmath;
