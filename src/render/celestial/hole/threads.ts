import {
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RepeatWrapping,
  RGBAFormat,
} from 'three';
import { makeRng } from '@/core/prng';

/** One row for each thread of gas: how bright it is round its ring, in four finenesses, about 0. */

export const THREADS = { around: 512, rows: 256 } as const;

const TUNING = {
  seed: 4127,
  /** Bright and dark places round the ring for each channel, and how much half as large ones add. */
  cells: [3, 5, 8, 13],
  finer: 0.45,
  /** How far the brightness strays from its mean, on average. */
  spread: 0.25,
};

export function threadValues(): Float32Array {
  const { around, rows } = THREADS;
  const { cells, finer, spread, seed } = TUNING;
  const rng = makeRng(seed);
  const out = new Float32Array(around * rows * 4);
  cells.forEach((count, channel) => {
    let sum = 0;
    for (let row = 0; row < rows; row++) {
      for (const [n, k] of [
        [count, 1],
        [2 * count, finer],
      ] as const) {
        const slope = Array.from({ length: n }, () => rng.range(-1, 1));
        const high = Array.from({ length: n }, () => rng.range(-0.5, 0.5));
        for (let i = 0; i < around; i++) {
          const x = (i / around) * n;
          const a = Math.floor(x);
          const f = x - a;
          const b = (a + 1) % n;
          const s = f * f * f * (f * (f * 6 - 15) + 10);
          const from = high[a]! + slope[a]! * f;
          out[(row * around + i) * 4 + channel]! +=
            k * (from + (high[b]! + slope[b]! * (f - 1) - from) * s);
        }
      }
      for (let i = 0; i < around; i++) sum += out[(row * around + i) * 4 + channel]! ** 2;
    }
    const gain = spread / Math.sqrt(sum / (around * rows));
    for (let i = channel; i < out.length; i += 4) out[i]! *= gain;
  });
  return out;
}

export function makeThreads(): DataTexture {
  const { around, rows } = THREADS;
  const data = Uint16Array.from(threadValues(), (v) => DataUtils.toHalfFloat(v));
  const texture = new DataTexture(data, around, rows, RGBAFormat, HalfFloatType);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
