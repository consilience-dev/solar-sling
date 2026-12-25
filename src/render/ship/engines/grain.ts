import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGFormat,
} from 'three';
import { makeRng } from '@/core/prng';

const TUNING = { size: 128, seed: 417, octaves: [4, 8, 16, 32], fall: 0.52 };

let grain: DataTexture | null = null;

/** Two soft noises in one small picture that repeats, spread evenly from 0 to 1. Made once and shared by all engines. */
export function borrowGrain(): DataTexture {
  if (grain) return grain;
  const { size, seed, octaves, fall } = TUNING;
  const rng = makeRng(seed);
  const data = new Uint8Array(size * size * 2);
  const smooth = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
  for (const channel of [0, 1]) {
    const sum = new Float32Array(size * size);
    octaves.forEach((cells, o) => {
      const knots = Array.from({ length: cells * cells }, () => rng.range(-1, 1));
      const knot = (x: number, y: number) => knots[(y % cells) * cells + (x % cells)]!;
      for (let i = 0; i < sum.length; i++) {
        const [x, y] = [((i % size) / size) * cells, (Math.floor(i / size) / size) * cells];
        const [ix, iy] = [Math.floor(x), Math.floor(y)];
        const [fx, fy] = [smooth(x - ix), smooth(y - iy)];
        const top = knot(ix, iy) * (1 - fx) + knot(ix + 1, iy) * fx;
        const low = knot(ix, iy + 1) * (1 - fx) + knot(ix + 1, iy + 1) * fx;
        sum[i]! += (top * (1 - fy) + low * fy) * fall ** o;
      }
    });
    // By rank, so that every value is as common as any other.
    const order = Array.from(sum.keys()).sort((a, b) => sum[a]! - sum[b]!);
    order.forEach((i, rank) => {
      data[2 * i + channel] = Math.round((rank / (order.length - 1)) * 255);
    });
  }
  grain = new DataTexture(data, size, size, RGFormat);
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.magFilter = LinearFilter;
  grain.minFilter = LinearMipmapLinearFilter;
  grain.generateMipmaps = true;
  grain.needsUpdate = true;
  return grain;
}
