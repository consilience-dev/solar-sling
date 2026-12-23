import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { makeRng } from '@/core/prng';

const TUNING = { tile: 128, seed: 7331, octaves: 5, frequency: 2.6, warp: 0.55 };

/** Repeatable value noise on a lattice of random numbers. */
function makeNoise(seed: number) {
  const n = 64;
  const lattice = new Float32Array(n * n);
  const rng = makeRng(seed);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng.float();
  const at = (x: number, y: number) => lattice[(y & (n - 1)) * n + (x & (n - 1))]!;
  const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = smooth(x - xi);
    const v = smooth(y - yi);
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
    const low = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
    return top + (low - top) * v;
  };
  return (x: number, y: number, ridged: boolean) => {
    let sum = 0;
    let amp = 0.5;
    let total = 0;
    let [px, py] = [x, y];
    for (let i = 0; i < TUNING.octaves; i++) {
      const v = noise(px, py);
      sum += amp * (ridged ? (1 - Math.abs(2 * v - 1)) ** 2 : v);
      total += amp;
      amp *= 0.5;
      [px, py] = [1.62 * px + 1.21 * py + 11.3, -1.21 * px + 1.62 * py + 5.7];
    }
    return sum / total;
  };
}

/** Four painted cloud pieces, 2 x 2. r = density, g = height for shading, b = bright filaments. */
export function makePuffTexture(): DataTexture {
  const { tile, frequency, warp } = TUNING;
  const size = tile * 2;
  const data = new Uint8Array(size * size * 4);
  const fbm = makeNoise(TUNING.seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const id = Math.floor(x / tile) + 2 * Math.floor(y / tile);
      const u = ((x % tile) + 0.5) / tile - 0.5;
      const v = ((y % tile) + 0.5) / tile - 0.5;
      const px = u * frequency * 2 + id * 13.7;
      const py = v * frequency * 2 + id * 5.3;
      const wx = px + warp * 4 * (fbm(px + 3.1, py, false) - 0.5);
      const wy = py + warp * 4 * (fbm(px, py + 7.7, false) - 0.5);
      const body = fbm(wx, wy, false);
      const vein = fbm(wx * 1.3 + 9, wy * 1.3, true);
      const r = 2 * Math.sqrt(u * u + v * v);
      const edge = Math.min(1, Math.max(0, (1 - r) / 0.75));
      const falloff = edge * edge * (3 - 2 * edge);
      const density = Math.min(1, Math.max(0, (body - 0.62 + 0.55 * falloff) * 3)) * falloff;
      const k = (y * size + x) * 4;
      data[k] = 255 * density;
      data[k + 1] = 255 * Math.min(1, body);
      data[k + 2] = 255 * Math.min(1, vein ** 3 * 1.6) * density;
      data[k + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
