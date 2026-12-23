import { makeRng } from '@/core';

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Tiling value noise from a seeded table: fast enough to paint a screen on the CPU. */
export function makeNoise(seed: number) {
  const size = 256;
  const table = new Float32Array(size * size);
  const rng = makeRng(seed);
  for (let i = 0; i < table.length; i++) table[i] = rng.float();
  const noise = (x: number, y: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let u = x - xi;
    let v = y - yi;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const x0 = xi & 255;
    const x1 = (xi + 1) & 255;
    const y0 = (yi & 255) << 8;
    const y1 = ((yi + 1) & 255) << 8;
    const top = table[y0 | x0]! + (table[y0 | x1]! - table[y0 | x0]!) * u;
    const low = table[y1 | x0]! + (table[y1 | x1]! - table[y1 | x0]!) * u;
    return top + (low - top) * v;
  };
  const fbm = (x: number, y: number): number =>
    noise(x, y) * 0.52 +
    noise(x * 2.1 + 17, y * 2.1 + 5) * 0.27 +
    noise(x * 4.3 + 41, y * 4.3 + 23) * 0.14 +
    noise(x * 8.7 + 7, y * 8.7 + 61) * 0.07;
  return { noise, fbm };
}
