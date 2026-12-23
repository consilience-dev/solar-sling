import { DataTexture, NearestFilter, RedFormat, RepeatWrapping, UnsignedByteType } from 'three';
import { makeRng } from '@/core/prng';

const TUNING = {
  size: 64,
  sigma: 1.5,
  /** The kernel is negligible beyond this many pixels. */
  reach: 6,
  initialShare: 0.1,
  seed: 0x51e9,
};

/** Void-and-cluster ranks (Ulichney 1993), tileable. Each of 0..size²-1 appears once. */
export function blueNoiseRanks(size = TUNING.size, seed = TUNING.seed): Uint16Array {
  const n = size * size;
  const { reach, sigma } = TUNING;
  const width = 2 * reach + 1;
  const kernel = new Float64Array(width * width);
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++)
      kernel[(y + reach) * width + x + reach] = Math.exp(-(x * x + y * y) / (2 * sigma * sigma));

  const on = new Uint8Array(n);
  const energy = new Float64Array(n);
  const set = (i: number, value: 0 | 1) => {
    on[i] = value;
    const sign = value ? 1 : -1;
    const cx = i % size;
    const cy = (i - cx) / size;
    for (let y = 0; y < width; y++) {
      const row = ((cy + y - reach + size) % size) * size;
      for (let x = 0; x < width; x++)
        energy[row + ((cx + x - reach + size) % size)]! += sign * kernel[y * width + x]!;
    }
  };
  /** The densest set pixel, or the emptiest clear one. */
  const extreme = (value: 0 | 1): number => {
    let best = -1;
    for (let i = 0; i < n; i++) {
      if (on[i] !== value) continue;
      if (best < 0 || (value ? energy[i]! > energy[best]! : energy[i]! < energy[best]!)) best = i;
    }
    return best;
  };

  const rng = makeRng(seed);
  const ones = Math.floor(n * TUNING.initialShare);
  for (let placed = 0; placed < ones; ) {
    const i = rng.int(0, n - 1);
    if (on[i]) continue;
    set(i, 1);
    placed++;
  }
  for (let guard = 0; guard < n; guard++) {
    const cluster = extreme(1);
    set(cluster, 0);
    const gap = extreme(0);
    set(gap, 1);
    if (gap === cluster) break;
  }

  const ranks = new Uint16Array(n);
  const start = on.slice();
  for (let rank = ones - 1; rank >= 0; rank--) {
    const i = extreme(1);
    set(i, 0);
    ranks[i] = rank;
  }
  start.forEach((v, i) => {
    if (v) set(i, 1);
  });
  for (let rank = ones; rank < n; rank++) {
    const i = extreme(0);
    set(i, 1);
    ranks[i] = rank;
  }
  return ranks;
}

/** 64 x 64 single-channel blue noise. Read it with texelFetch(uBlueNoise, pixel & 63, 0).r. */
export function makeBlueNoiseTexture(): DataTexture {
  const { size } = TUNING;
  const ranks = blueNoiseRanks();
  const data = Uint8Array.from(ranks, (r) => Math.floor((r * 256) / ranks.length));
  const texture = new DataTexture(data, size, size, RedFormat, UnsignedByteType);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}
