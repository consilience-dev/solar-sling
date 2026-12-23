/**
 * Deterministic maths for sim and gen.
 * TODO(F1): replace the native wrappers with implementations that match bit for bit across engines.
 */
export const PI = Math.PI;
export const TAU = 2 * Math.PI;

export const sin = (x: number): number => Math.sin(x);
export const cos = (x: number): number => Math.cos(x);
export const tan = (x: number): number => Math.tan(x);
export const atan2 = (y: number, x: number): number => Math.atan2(y, x);
export const asin = (x: number): number => Math.asin(x);
export const acos = (x: number): number => Math.acos(x);
export const exp = (x: number): number => Math.exp(x);
export const log = (x: number): number => Math.log(x);
export const sinh = (x: number): number => Math.sinh(x);
export const cosh = (x: number): number => Math.cosh(x);
export const tanh = (x: number): number => Math.tanh(x);
export const asinh = (x: number): number => Math.asinh(x);
export const atanh = (x: number): number => Math.atanh(x);
export const pow = (x: number, y: number): number => x ** y;
export const hypot = (x: number, y: number): number => Math.sqrt(x * x + y * y);

/** Wrap an angle to (-PI, PI]. */
export const wrapPi = (a: number): number => a - TAU * Math.ceil((a - PI) / TAU);
export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
