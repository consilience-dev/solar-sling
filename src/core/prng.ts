/**
 * Seeded randomness: sfc32 state filled by splitmix32.
 * Give every feature its own stream, e.g. `makeRng(derive(seed, 'system', nodeId))`.
 */
import type { Rng } from '@/contracts/core-api';
import { cos, log, TAU } from './dmath';

function splitmix32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x9e3779b9) | 0;
    let t = s ^ (s >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    return (t ^ (t >>> 15)) >>> 0;
  };
}

/** Child seed for a named sub-stream. Labels are type-tagged, so `1` and `'1'` differ. */
export function derive(seed: number, ...labels: Array<string | number>): number {
  let h = splitmix32(seed)();
  for (const label of labels) {
    const text = typeof label === 'number' ? `n${label}` : `s${label}`;
    for (let i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    }
    h = splitmix32(h)();
  }
  return h >>> 0;
}

/** 32-bit FNV-1a over UTF-16 code units. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export function makeRng(seed: number): Rng {
  const next = splitmix32(seed);
  let a = next() | 0;
  let b = next() | 0;
  let c = next() | 0;
  let d = next() | 0;

  const u32 = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
  const float = (): number => u32() / 4294967296;
  const int = (lo: number, hi: number): number => lo + Math.floor(float() * (hi - lo + 1));

  return {
    u32,
    float,
    int,
    range: (lo, hi) => lo + float() * (hi - lo),
    chance: (p) => float() < p,
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new Error('pick from an empty array');
      return items[int(0, items.length - 1)] as T;
    },
    weighted: (weights) => {
      let total = 0;
      for (const w of weights) total += w;
      if (!(total > 0)) throw new Error('weighted needs a positive total weight');
      let r = float() * total;
      let last = 0;
      for (let i = 0; i < weights.length; i++) {
        const w = weights[i]!;
        if (w <= 0) continue;
        if (r < w) return i;
        r -= w;
        last = i;
      }
      return last;
    },
    normal: (mean = 0, sd = 1) => {
      const radius = Math.sqrt(-2 * log(1 - float()));
      return mean + sd * radius * cos(TAU * float());
    },
    shuffle: <T>(items: T[]): T[] => {
      for (let i = items.length - 1; i > 0; i--) {
        const j = int(0, i);
        const held = items[i] as T;
        items[i] = items[j] as T;
        items[j] = held;
      }
      return items;
    },
    // Derived from the original seed, so the result does not depend on how far this stream has run.
    fork: (label) => makeRng(derive(seed, 'fork', label)),
  };
}
