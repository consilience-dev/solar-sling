/**
 * The shape of a star that another one pulls at: the surface on which the pulls of both and the push outward of the
 * turning add up to the same everywhere (Roche). Lengths are in radii of a ball of the same size. The other star is at
 * (apart, 0, 0) with `ratio` times the mass, and they turn about z.
 */
export interface Shape {
  apart: number;
  ratio: number;
  /** Of the sum, on the surface. */
  level: number;
  /** The farthest point of the surface. */
  farthest: number;
  /** The surface ends here toward the other star. Two that share a skin meet at this place. */
  neck: number;
}

const TUNING = { turns: 40, rings: 24, corners: 32, rounds: 40, over: 0.985, lap: 1.02 };

export function sumAt(x: number, y: number, z: number, apart: number, ratio: number): number {
  const spin = (1 + ratio) / apart ** 3;
  const middle = (apart * ratio) / (1 + ratio);
  return (
    1 / Math.hypot(x, y, z) +
    ratio / Math.hypot(x - apart, y, z) +
    0.5 * spin * ((x - middle) ** 2 + y * y)
  );
}

/** From the middle toward the other star, the place where the two pulls cancel. */
export function saddle(apart: number, ratio: number): number {
  let [lo, hi] = [0.01 * apart, 0.99 * apart];
  const slope = (x: number) =>
    sumAt(x + 1e-5 * apart, 0, 0, apart, ratio) - sumAt(x - 1e-5 * apart, 0, 0, apart, ratio);
  for (let i = 0; i < TUNING.turns; i++) {
    const x = (lo + hi) / 2;
    if (slope(x) < 0) lo = x;
    else hi = x;
  }
  return (lo + hi) / 2;
}

/** How far out the surface is on the way to a place, which is seen from the middle in the axes of the shape. */
export function surfaceTo(
  { level, farthest, apart, ratio }: Shape,
  x: number,
  y: number,
  z: number,
) {
  const far = Math.hypot(x, y, z);
  if (far === 0) return farthest;
  return outTo(level, [x / far, y / far, z / far], farthest, apart, ratio);
}

/** How far out the surface is in a direction. */
function outTo(level: number, dir: readonly number[], most: number, apart: number, ratio: number) {
  let [lo, hi] = [1e-3, most];
  for (let i = 0; i < TUNING.rounds; i++) {
    const r = (lo + hi) / 2;
    if (sumAt(dir[0]! * r, dir[1]! * r, dir[2]! * r, apart, ratio) > level) lo = r;
    else hi = r;
  }
  return lo;
}

/**
 * The surface that holds as much as a ball of radius 1, or the largest there is before the star flows over. With
 * `isShared` it does flow over, and is one skin with the other star's: cut where the two pulls cancel.
 */
export function shapeOf(apart: number, ratio: number, isShared = false): Shape {
  const { rings, corners, rounds } = TUNING;
  const neck = saddle(apart, ratio);
  const spill = sumAt(neck, 0, 0, apart, ratio);
  const dirs: number[][] = [];
  for (let i = 0; i < rings; i++)
    for (let k = 0; k < corners; k++) {
      const x = -1 + (2 * i + 1) / rings;
      const s = Math.sqrt(1 - x * x);
      const a = (2 * Math.PI * k) / corners;
      dirs.push([x, s * Math.cos(a), s * Math.sin(a)]);
    }
  const holds = (level: number) =>
    dirs.reduce((sum, d) => sum + outTo(level, d, neck, apart, ratio) ** 3, 0) / dirs.length;
  let level = spill * (isShared ? TUNING.over : 1.0005);
  if (!isShared && holds(level) > 1) {
    let [lo, hi] = [level, 3 + 2 * ratio + spill];
    for (let i = 0; i < rounds; i++) {
      level = (lo + hi) / 2;
      if (holds(level) > 1) lo = level;
      else hi = level;
    }
  }
  if (!isShared) {
    const farthest = outTo(level, [1, 0, 0], neck, apart, ratio);
    return { apart, ratio, level, farthest, neck: 2 * farthest };
  }
  // The widest place of the cut.
  let [lo, hi] = [0, neck / 2];
  for (let i = 0; i < rounds; i++) {
    const y = (lo + hi) / 2;
    if (sumAt(neck, y, 0, apart, ratio) > level) lo = y;
    else hi = y;
  }
  // Each goes a little into the other, so that no slit shows between them.
  const end = neck * TUNING.lap;
  return { apart, ratio, level, farthest: Math.hypot(end, lo) * TUNING.lap, neck: end };
}
