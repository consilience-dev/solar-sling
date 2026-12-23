import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { makeRng } from '@/core/prng';

/**
 * The turbulent gas of every disc and jet as one tiling texture: x is the angle around the hole, y
 * the radius. Baked once, so the shader needs no noise loops and distant discs do not shimmer.
 * r = fine streaks, g = broad clouds, b = bright filaments, a = hot knots.
 */
export const GAS_SIZE = { width: 512, height: 256 } as const;

const TUNING = {
  seed: 7219,
  /** Lattice cells around and across, per octave, with weights. More cells across means streaks. */
  streaks: [
    [3, 14, 1],
    [6, 34, 0.8],
    [11, 72, 0.6],
    [19, 110, 0.35],
  ],
  clouds: [
    [2, 4, 1],
    [5, 9, 0.6],
    [11, 19, 0.35],
    [24, 40, 0.2],
  ],
  filaments: [
    [4, 9, 1],
    [8, 22, 0.55],
    [15, 47, 0.3],
  ],
  knots: [[9, 13, 1]],
  /** How far the clouds push the finer layers around, in texture units. */
  warp: { around: 0.05, across: 0.045 },
  filamentPower: 3,
  knotPower: 7,
} as const;

type Octaves = ReadonlyArray<readonly [number, number, number]>;
type Field = (x: number, y: number) => number;

/** Periodic gradient noise over the unit square, roughly -1..1. */
function lattice(cellsX: number, cellsY: number, seed: number): Field {
  const rng = makeRng(seed);
  const gx = new Float32Array(cellsX * cellsY);
  const gy = new Float32Array(cellsX * cellsY);
  for (let i = 0; i < gx.length; i++) {
    const a = rng.range(0, 2 * Math.PI);
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const wrap = (v: number, n: number) => ((v % n) + n) % n;
  return (x, y) => {
    const px = x * cellsX;
    const py = y * cellsY;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;
    const x0 = wrap(ix, cellsX);
    const x1 = wrap(ix + 1, cellsX);
    const y0 = wrap(iy, cellsY) * cellsX;
    const y1 = wrap(iy + 1, cellsY) * cellsX;
    const u = fade(fx);
    const a = gx[y0 + x0]! * fx + gy[y0 + x0]! * fy;
    const b = gx[y0 + x1]! * (fx - 1) + gy[y0 + x1]! * fy;
    const c = gx[y1 + x0]! * fx + gy[y1 + x0]! * (fy - 1);
    const d = gx[y1 + x1]! * (fx - 1) + gy[y1 + x1]! * (fy - 1);
    const top = a + (b - a) * u;
    return 1.5 * (top + (c + (d - c) * u - top) * fade(fy));
  };
}

function layers(octaves: Octaves, seed: number, shape: (n: number) => number): Field {
  const parts = octaves.map(([nx, ny, weight], i) => ({ at: lattice(nx, ny, seed + i), weight }));
  return (x, y) => {
    let sum = 0;
    for (const { at, weight } of parts) sum += weight * shape(at(x, y));
    return sum;
  };
}

/** Raw bytes, separate from the texture so that tests can read them. */
export function gasPixels(): Uint8Array<ArrayBuffer> {
  const { width, height } = GAS_SIZE;
  const { seed, warp } = TUNING;
  const plain = (n: number) => n;
  const ridge = (n: number) => (1 - Math.min(1, Math.abs(n) * 1.6)) ** 2;
  const clouds = layers(TUNING.clouds, seed, plain);
  const push = layers(TUNING.clouds, seed + 50, plain);
  const fields: Field[] = [
    layers(TUNING.streaks, seed + 100, plain),
    clouds,
    layers(TUNING.filaments, seed + 200, ridge),
    layers(TUNING.knots, seed + 300, plain),
  ];
  const values = fields.map(() => new Float32Array(width * height));
  for (let j = 0, k = 0; j < height; j++) {
    for (let i = 0; i < width; i++, k++) {
      const x = i / width;
      const y = j / height;
      const sx = x + warp.around * push(x, y);
      const sy = y + warp.across * clouds(x, y);
      for (let c = 0; c < 4; c++) values[c]![k] = c === 1 ? clouds(x, y) : fields[c]!(sx, sy);
    }
  }
  const powers = [1, 1, TUNING.filamentPower / 2, TUNING.knotPower];
  const out = new Uint8Array(width * height * 4);
  values.forEach((field, c) => {
    // Stretch the middle 98% over the full range, whatever the sum of the octaves came to.
    const sorted = Float32Array.from(field).sort();
    const lo = sorted[Math.floor(sorted.length * 0.01)]!;
    const hi = sorted[Math.floor(sorted.length * 0.99)]!;
    for (let k = 0; k < field.length; k++) {
      const v = Math.min(1, Math.max(0, (field[k]! - lo) / (hi - lo)));
      out[k * 4 + c] = Math.round(255 * v ** powers[c]!);
    }
  });
  return out;
}

export function makeGasTexture(): DataTexture {
  const { width, height } = GAS_SIZE;
  const texture = new DataTexture(gasPixels(), width, height, RGBAFormat, UnsignedByteType);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
