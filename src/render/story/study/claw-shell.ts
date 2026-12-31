import { type BufferGeometry, Vector3 } from 'three';
import { outline, type Section } from './hull';
import { Skin } from './shell';

/** The smooth body of the enemy: the same cross-sections as before, but with rounded edges that catch the sun. */
const TUNING = {
  /** How much of a side its two round corners take, and in how many steps each turns. */
  round: 0.24,
  steps: 5,
  /** Rows between two sections. */
  rows: 6,
  /** How an end closes: how far in along the length, as a share of its girth, and how much smaller it is there. */
  cap: [
    [0, 0],
    [0, 0.84],
    [0.012, 0.95],
    [0.05, 1],
  ],
} as const;

/** The outline of a section with its corners rounded. Every section gives the same number of points. */
function rounded(s: Section): [number, number][] {
  const all = outline(s);
  const { round, steps } = TUNING;
  const out: [number, number][] = [];
  all.forEach((q, i) => {
    const [p, r] = [all[(i + all.length - 1) % all.length]!, all[(i + 1) % all.length]!];
    const k = round;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const [a, b, c] = [
        (1 - t) ** 2 * k,
        (1 - t) ** 2 * (1 - k) + 2 * t * (1 - t) + t * t * (1 - k),
        t * t * k,
      ];
      out.push([p[0] * a + q[0] * b + r[0] * c, p[1] * a + q[1] * b + r[1] * c]);
    }
  });
  out.push(out[0]!);
  return out;
}

/** The section at a place between others, counted from the first: a curve that passes through all of them. */
function through(sections: readonly Section[]): (k: number) => Section {
  const last = sections.length - 1;
  return (k: number): Section => {
    const i = Math.min(last - 1, Math.floor(k));
    const t = k - i;
    const mix = (f: (q: Section) => number) => {
      const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((j) =>
        f(sections[Math.min(last, Math.max(0, j))]!),
      ) as [number, number, number, number];
      const y = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
      // Kept between its two ends, so that a step does not swing out.
      return Math.min(Math.max(y, Math.min(b, c)), Math.max(b, c));
    };
    const line = (f: (q: Section) => number) => f(sections[i]!) * (1 - t) + f(sections[i + 1]!) * t;
    return {
      ...{ z: line((q) => q.z), w: mix((q) => q.w), t: mix((q) => q.t), b: mix((q) => q.b) },
      ...{ cut: mix((q) => q.cut ?? 0.35), slope: mix((q) => q.slope ?? 0.7) },
      ...{ x: mix((q) => q.x ?? 0), y: mix((q) => q.y ?? 0) },
    };
  };
}
/** The section of a body at `z`. */
export function sectionOf(sections: readonly Section[], z: number): Section {
  let i = 0;
  while (i < sections.length - 2 && z > sections[i + 1]!.z) i++;
  const [a, b] = [sections[i]!, sections[i + 1]!];
  return through(sections)(i + (z - a.z) / (b.z - a.z));
}

/** A smooth body through cross-sections, which says of itself what it is made of. */
export function soft(
  sections: readonly Section[],
  kind: number,
  lot: number,
  tone = 1,
): BufferGeometry {
  const last = sections.length - 1;
  const at = through(sections);
  const many = last * TUNING.rows;
  const rows: { s: Section; small: number; move: number }[] = [];
  const [first, end] = [at(0), at(last)];
  const thick = (s: Section) => Math.min(s.w, (s.t + s.b) / 2);
  for (const [inward, small] of TUNING.cap)
    rows.push({ s: first, small, move: inward * thick(first) * 2 });
  for (let i = 1; i < many; i++) rows.push({ s: at((i / many) * last), small: 1, move: 0 });
  for (const [inward, small] of [...TUNING.cap].reverse())
    rows.push({ s: end, small, move: -inward * thick(end) * 2 });
  const points = rows.map(({ s, small, move }) => {
    const [x, y] = [s.x ?? 0, (s.y ?? 0) + (s.t - s.b) / 2];
    return rounded(s).map(
      ([px, py]) => new Vector3(x + (px - x) * small, y + (py - y) * small, s.z + move),
    );
  });
  // Across is measured where it is thickest, so that rows of details run on.
  const widest = rows.reduce((w, r, i) => (r.s.w > rows[w]!.s.w ? i : w), 0);
  const across = [0];
  for (let j = 1; j < points[0]!.length; j++)
    across.push(across[j - 1]! + points[widest]![j]!.distanceTo(points[widest]![j - 1]!));
  const to = new Skin();
  to.grid(
    points,
    (i, j) => {
      // On the flat ends it is measured inward, so that nothing smears there.
      const { s, small, move } = rows[i]!;
      const inward = small < 1 && move === 0 ? (1 - small) * thick(s) : 0;
      return [points[i]![j]!.z + (i < rows.length / 2 ? -inward : inward), across[j]!];
    },
    { lot, kind, tone },
    null,
    true,
  );
  const g = to.done();
  // Told by its corners which way is out.
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  let out = 0;
  for (let i = 0; i < p.count; i++) {
    const s = Math.min(1, Math.max(0, (p.getZ(i) - first.z) / (end.z - first.z)));
    const mid = (first.y ?? 0) * (1 - s) + (end.y ?? 0) * s;
    out += p.getX(i) * n.getX(i) + (p.getY(i) - mid) * n.getY(i);
  }
  return out < 0 ? turned(g, true) : g;
}

/** Turns each face round, and with `both` its normals too. */
export function turned(g: BufferGeometry, both = false): BufferGeometry {
  for (const [name, a] of Object.entries(g.attributes)) {
    const [k, size] = [a.array as Float32Array, a.itemSize];
    for (let i = 0; i < k.length; i += size * 3)
      for (let j = 0; j < size; j++)
        [k[i + size + j], k[i + 2 * size + j]] = [k[i + 2 * size + j]!, k[i + size + j]!];
    if (both && name === 'normal') for (let i = 0; i < k.length; i++) k[i] = -k[i]!;
  }
  return g;
}
