import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';

/**
 * The skin of molten steel, made once: large cracks, small cracks, spots and wear. It repeats without a seam. The same
 * pattern as on all other melting metal of the film.
 */
const TUNING = {
  dots: 512,
  large: 8,
  small: 22,
  /** How wide the lines of the cracks are, as a share of a cell. */
  wide: [0.085, 0.07],
  bent: 0.17,
} as const;

const chance = (i: number, k: number) => {
  const v = Math.abs(Math.imul(i * 7919 + k * 104729 + 1, 0x5bd1e995) ^ (i * 31 + k)) % 100003;
  return v / 100003;
};
const step = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
const wrap = (a: number, k: number) => ((a % k) + k) % k;

function soft(k: number, seed: number, x: number, y: number): number {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [step(0, 1, x - ix), step(0, 1, y - iy)];
  const h = (a: number, b: number) => chance(wrap(b, k) * k + wrap(a, k), seed);
  const row = (b: number) => h(ix, b) * (1 - fx) + h(ix + 1, b) * fx;
  return row(iy) * (1 - fy) + row(iy + 1) * fy;
}
const layers = (list: [number, number][], seed: number) => (u: number, v: number) =>
  list.reduce((sum, [k, w], i) => sum + w * soft(k, seed + i, u * k, v * k), 0);

/** How much farther the second cell is than the first: 0 on a crack. */
function crack(k: number, seed: number, u: number, v: number): number {
  const [x, y] = [u * k, v * k];
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  let [a, b] = [9, 9];
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const at = wrap(iy + j, k) * k + wrap(ix + i, k);
      const d = Math.hypot(ix + i + chance(at, seed) - x, iy + j + chance(at, seed + 1) - y);
      if (d < a) [a, b] = [d, a];
      else if (d < b) b = d;
    }
  return b - a;
}

export function moltenMarks(): Uint8Array {
  const { dots, large, small, wide, bent } = TUNING;
  const out = new Uint8Array(dots * dots * 4);
  const bend = [
    layers(
      [
        [5, 0.6],
        [11, 0.4],
      ],
      40,
    ),
    layers(
      [
        [6, 0.6],
        [13, 0.4],
      ],
      50,
    ),
  ] as const;
  const spots = layers(
    [
      [28, 0.55],
      [59, 0.28],
      [120, 0.17],
    ],
    60,
  );
  const wear = layers(
    [
      [7, 0.55],
      [15, 0.28],
      [31, 0.17],
    ],
    70,
  );
  for (let y = 0; y < dots; y++)
    for (let x = 0; x < dots; x++) {
      const [u, v] = [x / dots, y / dots];
      const [bu, bv] = [u + (bend[0](u, v) - 0.5) * bent, v + (bend[1](u, v) - 0.5) * bent];
      const w = wear(u, v);
      const big = 1 - step(0, wide[0], crack(large, 1, bu, bv));
      const fine = (1 - step(0, wide[1], crack(small, 3, bu, bv))) * step(0.35, 0.6, w);
      out.set(
        [big, fine, spots(u, v), w].map((a) => Math.round(a * 255)),
        (y * dots + x) * 4,
      );
    }
  return out;
}

let made: DataTexture | null = null;
export function marksTexture(): DataTexture {
  if (made) return made;
  made = new DataTexture(moltenMarks(), TUNING.dots, TUNING.dots);
  Object.assign(made, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter });
  Object.assign(made, {
    minFilter: LinearMipmapLinearFilter,
    generateMipmaps: true,
    anisotropy: 8,
  });
  made.needsUpdate = true;
  return made;
}
