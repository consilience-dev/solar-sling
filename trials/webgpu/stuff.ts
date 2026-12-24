/**
 * The materials of the ground, made from numbers: rock, sand and grit, each a square that repeats without a seam. Every
 * dot holds the slope to both sides, the height, and how bright it is.
 */
export const STUFF = { size: 1024, layers: 4 };

/** Dots along a side of the noise that dust takes its shape from. */
export const DUST_NOISE = 64;

const TUNING = {
  /** Heights are a share of the square's side. A slope of `steepest` fills the whole range of a byte. */
  steepest: [1.1, 0.8, 1.1, 1.2] as const,
  rock: { high: 0.055, warp: 0.05, cracks: 0.02 },
  sand: { high: 0.011, ripples: 23, bend: 0.045, waves: 0.03 },
  land: { high: 0.06, warp: 0.09 },
  grit: { high: 0.012, stones: [17, 37, 71, 131] as const, share: 0.36 },
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function lot(x: number, y: number, seed: number): number {
  let n = Math.imul(x + 7919 * seed, 1597334673) ^ Math.imul(y + 104729 * seed, -482951495);
  n = Math.imul(n ^ (n >>> 15), -2048144777);
  n = Math.imul(n ^ (n >>> 13), -1028477379);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const round = (i: number, period: number) => ((i % period) + period) % period;

/** Smooth noise about 0 that repeats after `period` cells. */
function noise(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const corner = (i: number, j: number) => {
    const a = lot(round(ix + i, period), round(iy + j, period), seed) * 6.2831853;
    return Math.cos(a) * (fx - i) + Math.sin(a) * (fy - j);
  };
  return 1.5 * mix(mix(corner(0, 0), corner(1, 0), ux), mix(corner(0, 1), corner(1, 1), ux), uy);
}
function hills(x: number, y: number, first: number, count: number, seed: number, gain = 0.5) {
  let sum = 0;
  let high = 1;
  for (let i = 0, p = first; i < count; i++, p *= 2, high *= gain)
    sum += high * noise(x * p, y * p, p, seed + i);
  return sum;
}
function ridges(x: number, y: number, first: number, count: number, seed: number) {
  let sum = 0;
  let high = 1;
  let on = 1;
  for (let i = 0, p = first; i < count; i++, p *= 2, high *= 0.5) {
    const r = (1 - Math.min(1, Math.abs(noise(x * p, y * p, p, seed + i)) * 1.7)) ** 2;
    sum += high * r * on;
    on = Math.min(1, r * 1.6);
  }
  return sum;
}
/** The distances to the nearest and the second nearest point of a net, and the lot of the nearest. */
function net(x: number, y: number, period: number, seed: number, out: number[]): void {
  const ix = Math.floor(x * period);
  const iy = Math.floor(y * period);
  let [a, b, own] = [9, 9, 0];
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = round(ix + i, period);
      const cy = round(iy + j, period);
      const dx = ix + i + 0.15 + 0.7 * lot(cx, cy, seed) - x * period;
      const dy = iy + j + 0.15 + 0.7 * lot(cx, cy, seed + 1) - y * period;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < a) {
        b = a;
        a = d;
        own = lot(cx, cy, seed + 2);
      } else if (d < b) b = d;
    }
  out[0] = a;
  out[1] = b;
  out[2] = own;
}

const near = [0, 0, 0];
type Kind = (x: number, y: number) => readonly [high: number, tone: number];

const rock: Kind = (x, y) => {
  const { high, warp, cracks } = TUNING.rock;
  const wx = x + warp * hills(x, y, 3, 3, 11);
  const wy = y + warp * hills(x, y, 3, 3, 23);
  const r = ridges(wx, wy, 4, 7, 31);
  const body = hills(wx, wy, 2, 4, 47);
  net(wx, wy, 7, 61, near);
  const split = step(0, 0.09, near[1]! - near[0]!);
  const block = near[2]!;
  net(wx, wy, 19, 71, near);
  const small = step(0, 0.12, near[1]! - near[0]!);
  const h =
    high * (0.62 * r + 0.5 * body + 0.32 * (block - 0.5)) -
    cracks * (1 - split) * 0.8 -
    cracks * 0.3 * (1 - small);
  return [h, 0.5 + 0.28 * body + 0.2 * (block - 0.5) - 0.16 * (1 - split)];
};
const sand: Kind = (x, y) => {
  const { high, ripples, bend, waves } = TUNING.sand;
  const off = bend * hills(x, y, 2, 4, 101) * ripples;
  const p = y * ripples + off + 2 * x;
  const f = p - Math.floor(p);
  // A long back and a short, steep lee side.
  const wave = f < 0.72 ? f / 0.72 : (1 - f) / 0.28;
  const strong = step(-0.35, 0.4, noise(x * 4, y * 4, 4, 131));
  const body = hills(x, y, 2, 5, 141);
  const fine = hills(x, y, 64, 3, 151);
  const h = high * wave * wave * (0.15 + 0.85 * strong) + waves * 0.5 * body + 0.0006 * fine;
  return [h, 0.5 + 0.22 * body + 0.1 * (wave - 0.5) * strong + 0.06 * fine];
};
const grit: Kind = (x, y) => {
  const { high, stones, share } = TUNING.grit;
  let h = 0.25 * high * hills(x, y, 4, 6, 201, 0.6);
  let tone = 0.42 + 0.12 * hills(x, y, 8, 5, 221);
  for (const [i, p] of stones.entries()) {
    net(x, y, p, 231 + 10 * i, near);
    const own = near[2]!;
    if (own > share) continue;
    const wide = 0.16 + (0.3 * own) / share;
    const d = near[0]! / wide;
    if (d >= 1) continue;
    const up = ((Math.sqrt(1 - d * d) * wide) / p) * 0.8;
    if (up > h) {
      h = Math.max(h, up);
      tone = 0.34 + 0.5 * lot(Math.round(own * 1e6), i, 5);
    }
  }
  return [h, tone];
};

/** Land from afar: worn ridges with gullies between them, and streaks of darker sand. It has no single stones. */
const land: Kind = (x, y) => {
  const { high, warp } = TUNING.land;
  const wx = x + warp * hills(x, y, 2, 5, 301);
  const wy = y + warp * hills(x, y, 2, 5, 311);
  const r = ridges(wx, wy, 3, 8, 321);
  const body = hills(wx, wy, 2, 7, 341, 0.55);
  const streak = hills(wx + 0.5 * y, wy, 3, 6, 361, 0.6);
  return [high * (0.55 * r + 0.75 * body), 0.5 + 0.3 * streak + 0.1 * (r - 0.8)];
};

/** All squares, one after another, four bytes to the dot. */
export function makeStuff(): Uint8Array<ArrayBuffer> {
  const { size, layers } = STUFF;
  const out = new Uint8Array(size * size * 4 * layers);
  [rock, sand, grit, land].forEach((kind, layer) => {
    const heights = new Float32Array(size * size);
    const tones = new Float32Array(size * size);
    let low = Infinity;
    let top = -Infinity;
    for (let j = 0, n = 0; j < size; j++)
      for (let i = 0; i < size; i++, n++) {
        const [h, t] = kind(i / size, j / size);
        heights[n] = h;
        tones[n] = t;
        low = Math.min(low, h);
        top = Math.max(top, h);
      }
    const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
    const k = size / 2 / TUNING.steepest[layer]!;
    for (let j = 0, n = 0; j < size; j++)
      for (let i = 0; i < size; i++, n++) {
        const row = j * size;
        const dx = heights[row + ((i + 1) % size)]! - heights[row + ((i + size - 1) % size)]!;
        const dy =
          heights[((j + 1) % size) * size + i]! - heights[((j + size - 1) % size) * size + i]!;
        const at = 4 * (layer * size * size + n);
        out[at] = byte(0.5 + 0.5 * dx * k);
        out[at + 1] = byte(0.5 + 0.5 * dy * k);
        out[at + 2] = byte((heights[n]! - low) / (top - low));
        out[at + 3] = byte(tones[n]!);
      }
  });
  return out;
}

/** Soft noise in a box that repeats to all sides, 0 to 1. Dust banks take their shape from it. */
export function makeNoise(n: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(n * n * n);
  const heights = new Float32Array(n * n * n);
  const ease = (f: number) => f * f * (3 - 2 * f);
  for (let period = 4, high = 1, seed = 1; period <= 32; period *= 2, high *= 0.52, seed++)
    for (let k = 0, m = 0; k < n; k++)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++, m++) {
          const [x, y, z] = [(i * period) / n, (j * period) / n, (k * period) / n];
          const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
          const [fx, fy, fz] = [ease(x - ix), ease(y - iy), ease(z - iz)];
          const at = (a: number, b: number, c: number) =>
            lot(
              round(ix + a, period) + 97 * round(iz + c, period),
              round(iy + b, period),
              400 + seed,
            );
          const level = (c: number) =>
            mix(mix(at(0, 0, c), at(1, 0, c), fx), mix(at(0, 1, c), at(1, 1, c), fx), fy);
          heights[m]! += high * (mix(level(0), level(1), fz) - 0.5);
        }
  for (let m = 0; m < out.length; m++)
    out[m] = Math.max(0, Math.min(255, Math.round(255 * (0.5 + 0.62 * heights[m]!))));
  return out;
}
