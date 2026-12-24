/**
 * Where the light of the sky comes from for someone who hangs still beside a black hole without spin, in units of its
 * horizon radius. A ray stays in one plane, and all that matters is `seen`, the angle between it and the hole. What is
 * worked out here for a few hundred angles goes to the shaders as a table (lens.ts).
 */

const TUNING = {
  /** Steps along a ray, rad round the hole. */
  step: 0.04,
  /** No ray is followed farther round than this, rad. Light that went round so often is a line too thin to see. */
  longest: 14,
};

/** Light that comes nearer than this, as it would pass without the pull, never leaves. */
const EDGE = 1.5 * Math.sqrt(3);

/** Half the angle of the dark disc. More than a right angle within one and a half radii. */
export function darkAngle(r: number): number {
  const sine = Math.min(1, (EDGE * Math.sqrt(1 - 1 / r)) / r);
  return r < 1.5 ? Math.PI - Math.asin(sine) : Math.asin(sine);
}

/** How much bluer light from far away is there. */
export const depthShift = (r: number): number => 1 / Math.sqrt(1 - 1 / r);

/**
 * The angle between the hole and the place in the sky that the light at angle `seen` comes from. Below 0 the light has
 * come round the far side. The path is u'' = 1.5 u^2 - u with u = 1 / r, in the angle round the hole.
 */
export function sourceAngle(seen: number, r: number): number {
  const h = TUNING.step;
  let u = 1 / r;
  // Someone who hangs still there measures lengths along the radius longer than the map does.
  let w = (u * Math.sqrt(1 - u) * Math.cos(seen)) / Math.max(Math.sin(seen), 1e-7);
  const bend = (x: number) => x * (1.5 * x - 1);
  // Straight outward there is no angle to step in.
  if (Math.PI - seen < 1e-4) return seen;
  for (let round = 0; round < TUNING.longest; round += h) {
    const k1 = bend(u);
    const k2 = bend(u + 0.5 * h * w);
    const k3 = bend(u + 0.5 * h * w + 0.25 * h * h * k1);
    const k4 = bend(u + h * w + 0.5 * h * h * k2);
    const next = u + h * w + ((h * h) / 6) * (k1 + k2 + k3);
    const nextW = w + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    if (next <= 0) return Math.PI - (round + h * cross(u, next, h * w, h * nextW));
    if (next > 1) break;
    u = next;
    w = nextW;
  }
  return Math.PI - TUNING.longest;
}

/** The share of a step at which the cubic from `a` to `b` with these slopes passes 0. */
function cross(a: number, b: number, da: number, db: number): number {
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const t = (low + high) / 2;
    const s = 1 - t;
    const value =
      s * s * (1 + 2 * t) * a + t * t * (3 - 2 * t) * b + s * s * t * da - t * t * s * db;
    if (value > 0) low = t;
    else high = t;
  }
  return (low + high) / 2;
}

/** Columns of the table, and numbers in each of its two rows. */
export const COLUMNS = 256;
export const TABLE_SIZE = COLUMNS * 2 * 4;

/**
 * Fills the table for one distance.
 * Row 0, by the cube root of the way from the edge of the dark disc to straight outward: `sourceAngle`.
 * Row 1, by the angle of a star from the hole, 0 to pi: where it is seen and how many times brighter, then the same for
 * its second picture on the other side of the hole.
 */
export function fillTable(r: number, table: Float32Array): void {
  const dark = darkAngle(r);
  const last = COLUMNS - 1;
  const seenAt = (i: number) => dark + (Math.PI - dark) * (i / last) ** 3;
  for (let i = 0; i <= last; i++) table[i * 4] = sourceAngle(seenAt(Math.max(i, 0.5)), r);

  /** The angle at which light from `source` is seen, with its slope. Each goes on from the last one found. */
  const seek = (from: number) => {
    let i = from;
    return (source: number): [seen: number, slope: number] => {
      while (i > 0 && table[i * 4]! > source) i--;
      while (i < last - 1 && table[(i + 1) * 4]! < source) i++;
      const [a, b] = [table[i * 4]!, table[(i + 1) * 4]!];
      const [seenA, seenB] = [seenAt(i), seenAt(i + 1)];
      const slope = (seenB - seenA) / Math.max(b - a, 1e-9);
      return [seenA + slope * Math.min(Math.max(source - a, 0), b - a), slope];
    };
  };
  const first = seek(0);
  const second = seek(last - 1);
  for (let i = 0; i <= last; i++) {
    // Dead behind the hole a star is a whole ring, and its light has no end. A little beside it is enough.
    const source = Math.PI * Math.min(Math.max(i / last, 0.25 / last), 1 - 0.25 / last);
    const at = (COLUMNS + i) * 4;
    [first(source), second(-source)].forEach(([seen, slope], k) => {
      table[at + 2 * k] = i === last && k === 0 ? Math.PI : seen;
      table[at + 2 * k + 1] = (Math.sin(seen) * slope) / Math.sin(source);
    });
  }
}
