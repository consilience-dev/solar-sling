import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';
import { BILGE, DECK, KEEL, type Rib, SHOULDER, type Tone } from './armour';
import { KIND } from './look';

/**
 * Smooth armour: large curved plates that run over a hull's sections, each its own solid with rounded edges, so that the
 * light runs along it and the edges catch the sun. Each corner says how far along and across it lies, for skin.glsl.
 */
const TUNING = {
  /** How far to each side of a rib two stretches of hull flow into each other. */
  flows: 0.55,
  /** How far a plate swells in the middle, as a share of its width. */
  swell: 0.045,
  /** How round its edges are, and how wide the joint between two plates. */
  round: 0.045,
  gap: 0.028,
  /** No face is longer than this along the ship, and so many lie across a plate. */
  face: 0.55,
  across: 5,
  /** Steps in a rounded edge. */
  steps: 3,
  /** Plates: how long, and how often. The short ones are bands for service, set lower and of metal. */
  long: { share: 0.62, size: [3.1, 4.5] },
  middle: { share: 0.2, size: [1.5, 2.4] },
  band: { size: [0.32, 0.6], lower: 0.055 },
  /** How far the cut between two plates leans. */
  lean: 0.16,
  /** How finely it looks for where a colour begins. */
  looks: 0.1,
  /** Plates wider than this may be split along the ship, that often. */
  wide: 1.05,
  split: 0.4,
} as const;

/** Triangles with a normal, a colour and a skin at each corner. */
export class Skin {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly c: number[] = [];
  private readonly s: number[] = [];
  /** Adds a grid of points. Its normals are the mean of the faces round each point, turned to look along `way`. */
  grid(
    points: readonly (readonly Vector3[])[],
    skin: (i: number, j: number) => readonly [number, number],
    look: { lot: number; kind: number; tone: Tone | ((i: number, j: number) => Tone) },
    way: Vector3 | null,
    closed = false,
  ): void {
    const [rows, wide] = [points.length, points[0]!.length];
    const n = points.map((r) => r.map(() => new Vector3()));
    const [a, b] = [new Vector3(), new Vector3()];
    for (let i = 0; i + 1 < rows; i++)
      for (let j = 0; j + 1 < wide; j++) {
        const [p, q, r, s] = [
          points[i]![j]!,
          points[i]![j + 1]!,
          points[i + 1]![j]!,
          points[i + 1]![j + 1]!,
        ];
        a.subVectors(s, p).cross(b.subVectors(r, q));
        for (const [u, v] of [
          [i, j],
          [i, j + 1],
          [i + 1, j],
          [i + 1, j + 1],
        ] as const)
          n[u]![v]!.add(a);
      }
    if (closed)
      for (const r of n) {
        r[0]!.add(r[wide - 1]!);
        r[wide - 1]!.copy(r[0]!);
      }
    const sum = n.flat().reduce((t, v) => t.add(v), new Vector3());
    const isTurned = way ? sum.dot(way) < 0 : false;
    for (const r of n) for (const v of r) v.normalize().multiplyScalar(isTurned ? -1 : 1);
    const put = (i: number, j: number) => {
      const [v, m] = [points[i]![j]!, n[i]![j]!];
      this.p.push(v.x, v.y, v.z);
      this.n.push(m.x, m.y, m.z);
      const t = typeof look.tone === 'function' ? look.tone(i, j) : look.tone;
      if (typeof t === 'number') this.c.push(t, t, t);
      else this.c.push(...t);
      this.s.push(...skin(i, j), look.lot, look.kind);
    };
    for (let i = 0; i + 1 < rows; i++)
      for (let j = 0; j + 1 < wide; j++) {
        const faces = [
          [
            [i, j],
            [i, j + 1],
            [i + 1, j + 1],
          ],
          [
            [i, j],
            [i + 1, j + 1],
            [i + 1, j],
          ],
        ] as const;
        for (const [x, y, z] of faces) {
          put(...x);
          put(...(isTurned ? z : y));
          put(...(isTurned ? y : z));
        }
      }
  }
  /** Adds a grid whose every face is flat and has hard edges: angular plates and boxes. `isTurned`: its faces look the other way. */
  facets(
    points: readonly (readonly Vector3[])[],
    skin: (i: number, j: number) => readonly [number, number],
    look: { lot: number; kind: number; tone: (i: number, j: number) => number },
    isTurned: boolean,
  ): void {
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i + 1 < points.length; i++)
      for (let j = 0; j + 1 < points[0]!.length; j++) {
        const corners: [number, number][] = [
          [i, j],
          [i, j + 1],
          [i + 1, j + 1],
          [i + 1, j],
        ];
        const at = corners.map(([x, y]) => points[x]![y]!);
        a.subVectors(at[2]!, at[0]!).cross(b.subVectors(at[1]!, at[3]!));
        if (a.lengthSq() < 1e-10) continue;
        a.normalize();
        if (isTurned) a.negate();
        for (const t of [
          [0, 1, 2],
          [0, 2, 3],
        ]) {
          const [x, y, z] = t as [number, number, number];
          b.subVectors(at[z]!, at[x]!).cross(c.subVectors(at[y]!, at[x]!));
          if (b.lengthSq() < 1e-10) continue;
          b.normalize();
          if (isTurned) b.negate();
          // A face that is bent is two; one that is only a little twisted stays one.
          const n = b.dot(a) > 0.965 ? a : b;
          for (const k of isTurned ? [x, z, y].reverse() : [x, z, y]) {
            const [p, q] = corners[k]!;
            const tone = look.tone(p, q);
            this.p.push(at[k]!.x, at[k]!.y, at[k]!.z);
            this.n.push(n.x, n.y, n.z);
            this.c.push(tone, tone, tone);
            this.s.push(...skin(p, q), look.lot, look.kind);
          }
        }
      }
  }
  /** A body turned about a line from `at` along `way`: how far along and how far out, `sides` wide. Smooth all round. */
  turned(
    line: readonly (readonly [number, number])[],
    at: Vector3,
    way: Vector3,
    look: { lot: number; kind: number; tone: Tone | ((i: number, j: number) => Tone) },
    {
      sides = 40,
      wide = [1, 1] as readonly [number, number],
      corner = 2,
      inside = false,
      from = 0,
      to = Math.PI * 2,
      skin = undefined as ((i: number, j: number) => readonly [number, number]) | undefined,
    } = {},
  ): void {
    const z = way.clone().normalize();
    const x = new Vector3(0, 1, 0).cross(z);
    if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
    x.normalize();
    const y = z.clone().cross(x);
    const points = line.map(([l, r]) =>
      Array.from({ length: sides + 1 }, (_, j) => {
        const a = from + ((to - from) * j) / sides;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const round = (Math.abs(c) ** corner + Math.abs(s) ** corner) ** (-1 / corner);
        return at
          .clone()
          .addScaledVector(z, l)
          .addScaledVector(x, c * round * r * wide[0])
          .addScaledVector(y, s * round * r * wide[1]);
      }),
    );
    // Told by its first face which way is out.
    const mid = Math.floor(line.length / 2);
    const isWhole = to - from > 6.28;
    const probe = new Skin();
    probe.grid(points, () => [0, 0], { ...look, tone: 1 }, null, isWhole);
    let out = 0;
    const [v, n] = [new Vector3(), new Vector3()];
    for (let i = 0; i < probe.p.length; i += 3) {
      v.fromArray(probe.p, i).sub(at);
      v.addScaledVector(z, -v.dot(z));
      out += v.dot(n.fromArray(probe.n, i));
    }
    const flips = out < 0 !== inside;
    this.grid(
      flips ? points.map((r) => [...r].reverse()) : points,
      skin ??
        ((i, j) => [line[i]![0], ((flips ? sides - j : j) / sides) * (to - from) * line[mid]![1]]),
      look,
      null,
      isWhole,
    );
  }
  get size(): number {
    return this.p.length / 9;
  }
  /** `mirror`: on the other side of the ship, still looking out. */
  done(mirror = false): BufferGeometry {
    const [p, n, c, s] = [this.p, this.n, this.c, this.s].map((k) => [...k]) as [
      number[],
      number[],
      number[],
      number[],
    ];
    if (mirror) {
      for (const k of [p, n]) for (let i = 0; i < k.length; i += 3) k[i] = -k[i]!;
      for (const [k, size] of [
        [p, 3],
        [n, 3],
        [c, 3],
        [s, 4],
      ] as const)
        for (let i = 0; i < k.length; i += size * 3)
          for (let j = 0; j < size; j++)
            [k[i + size + j], k[i + 2 * size + j]] = [k[i + 2 * size + j]!, k[i + size + j]!];
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new Float32BufferAttribute(n, 3));
    g.setAttribute('color', new Float32BufferAttribute(c, 3));
    g.setAttribute('aPlate', new Float32BufferAttribute(s, 4));
    return g;
  }
}

/** The hull's section at a place along it. Two stretches flow into each other round each rib. */
export function sectionAt(ribs: readonly Rib[], z: number): Rib {
  const keys = ['top', 't', 'w', 'hi', 'lo', 'keel', 'b'] as const;
  const last = ribs.length - 1;
  const straight = (at: number): Rib => {
    let i = 0;
    while (i < last - 1 && at > ribs[i + 1]!.z) i++;
    const [a, b] = [ribs[i]!, ribs[i + 1]!];
    const k = Math.min(1, Math.max(0, (at - a.z) / (b.z - a.z)));
    const out = { ...a, z: at };
    for (const key of keys) out[key] = a[key] + (b[key] - a[key]) * k;
    return out;
  };
  // Near a rib: the curve that leaves one stretch and joins the next without a corner.
  for (let i = 1; i < last; i++) {
    const [a, r, b] = [ribs[i - 1]!, ribs[i]!, ribs[i + 1]!];
    const reach = Math.min(TUNING.flows, (r.z - a.z) / 2, (b.z - r.z) / 2);
    if (Math.abs(z - r.z) >= reach) continue;
    const [p, q] = [straight(r.z - reach), straight(r.z + reach)];
    const k = (z - r.z + reach) / (2 * reach);
    const out = { ...r, z };
    for (const key of keys)
      out[key] = p[key] * (1 - k) ** 2 + 2 * r[key] * k * (1 - k) + q[key] * k * k;
    return out;
  }
  return straight(z);
}
const strips = (r: Rib) =>
  [
    [0, r.t],
    [r.top, r.t],
    [r.w, r.hi],
    [r.w, r.lo],
    [r.keel, r.b],
    [0, r.b],
  ] as const;
/** A place on a strip: how far along the ship, and 0 to 1 across. With it, the way out of the hull there. */
export function onStrip(
  ribs: readonly Rib[],
  strip: number,
  z: number,
  v: number,
): { at: Vector3; out: Vector3; down: Vector3; wide: number } {
  const all = strips(sectionAt(ribs, z));
  const [a, b] = [all[strip]!, all[strip + 1]!];
  const down = new Vector3(b[0] - a[0], b[1] - a[1], 0);
  const wide = down.length();
  down.normalize();
  const at = new Vector3(a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, z);
  return { at, out: new Vector3(-down.y, down.x, 0), down, wide };
}

export interface Plate {
  strip: number;
  z: readonly [number, number];
  v: readonly [number, number];
  thick: number;
  kind: number;
  tone: Tone;
  lot: number;
  /** How far its two ends lean. */
  lean?: readonly [number, number];
}
/** One curved plate on a hull. */
export function plate(ribs: readonly Rib[], q: Plate, to: Skin): void {
  const { round, steps, face, across, swell } = TUNING;
  const middle = onStrip(ribs, q.strip, (q.z[0] + q.z[1]) / 2, 0.5);
  const wide = middle.wide * (q.v[1] - q.v[0]);
  const long = q.z[1] - q.z[0];
  if (wide < 0.05 || long < 0.05) return;
  const r = Math.min(round, q.thick * 0.9, wide * 0.3, long * 0.3);
  // Steps from an edge inward: how far in, and how far below the plate's top.
  const rim: [number, number][] = [[0, q.thick]];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    rim.push([r * (1 - Math.cos(a)), r * (1 - Math.sin(a))]);
  }
  const line = (length: number, many: number) => {
    const inner = length - 2 * r;
    return [
      ...rim,
      ...Array.from({ length: many - 1 }, (_, i) => [r + (inner * (i + 1)) / many, 0]),
      ...[...rim].reverse().map(([d, low]) => [length - d, low]),
    ] as [number, number][];
  };
  const rows = line(long, Math.max(1, Math.round(long / face)));
  const cols = line(wide, wide > 0.25 ? across : 2);
  const [lean0, lean1] = q.lean ?? [0, 0];
  const points = rows.map(([dz, lowZ]) =>
    cols.map(([dv, lowV]) => {
      const share = dv / wide;
      const k = dz / long;
      const z = q.z[0] + dz + (lean0 * (1 - k) + lean1 * k) * (share - 0.5);
      const { at, out } = onStrip(ribs, q.strip, z, q.v[0] + (q.v[1] - q.v[0]) * share);
      const high = Math.max(0, q.thick - lowZ - lowV) + swell * wide * 4 * share * (1 - share);
      return at.addScaledVector(out, high - 0.01);
    }),
  );
  to.grid(
    points,
    (i, j) => [q.z[0] + rows[i]![0], cols[j]![0]],
    { lot: q.lot, kind: q.kind, tone: q.tone },
    middle.out,
  );
}

export interface Shell {
  /** Which ribs it runs between, and the strips it covers. */
  from: number;
  to: number;
  strips: readonly number[];
  /** All plates are this much shorter: for the small houses on the hull. */
  small?: number;
  /** A colour by place. Plates end where it begins and ends. */
  paint?: (at: Vector3) => Tone | undefined;
}
/** Covers a hull with smooth plates: long ones that nothing interrupts, a few shorter ones, and narrow bands between. */
export function shell(ribs: readonly Rib[], c: Shell, rng: Rng, side: 1 | -1, to: Skin): void {
  const { long, middle, band, gap, lean, wide, split } = TUNING;
  const small = c.small ?? 1;
  const [start, end] = [ribs[c.from]!.z, ribs[c.to]!.z];
  for (const strip of c.strips) {
    const painted = (z: number) => {
      const p = onStrip(ribs, strip, z, 0.5).at;
      p.x *= side;
      return c.paint?.(p);
    };
    const stops: number[] = [];
    for (let z = start + 0.4; z < end - 0.4; z += TUNING.looks)
      if (painted(z) !== painted(z + TUNING.looks)) stops.push(z + TUNING.looks / 2);
    stops.push(end);
    let z = start;
    let before = 0;
    let wasBand = true;
    for (const stop of stops)
      while (z < stop - 1e-6) {
        const roll = rng.float();
        const isBand: boolean = !wasBand && strip !== KEEL && roll > long.share + middle.share;
        const size: readonly number[] = isBand
          ? band.size
          : roll < long.share
            ? long.size
            : middle.size;
        let next: number = z + rng.range(size[0]!, size[1]!) * small;
        // What would be left over is given to this one.
        if (stop - next < 0.9 * small) next = stop;
        if (next === stop && next - z > 4.6 * small) next = (z + stop) / 2;
        const isEnd = next === stop;
        const tip = isEnd ? 0 : lean * small * (rng.float() < 0.6 ? 1 : -1);
        const at = onStrip(ribs, strip, (z + next) / 2, 0.5);
        const paint = painted((z + next) / 2);
        const plain = rng.range(0.93, 1.03);
        const high = strip === SHOULDER ? 0.13 : strip === DECK ? 0.09 : 0.11;
        const put = (v: readonly [number, number], kind: number, tone: Tone, thick: number) =>
          plate(
            ribs,
            {
              ...{ strip, z: [z + gap / 2, next - gap / 2], v, kind, tone, thick },
              ...{ lot: rng.float(), lean: [before, tip] },
            },
            to,
          );
        const g = gap / Math.max(0.1, at.wide) / 2;
        if (isBand) put([g, 1 - g], KIND.titanium, rng.range(0.8, 1), high - band.lower);
        else if (strip === DECK && small === 1) {
          // Along the back runs a sunken lane of machinery, with pale plates to both sides.
          put([0, 0.42 - g], KIND.graphite, 1.3, 0.03);
          put([0.42 + g, 1 - g], paint ? KIND.coat : KIND.ceramic, paint ?? plain, high);
        } else {
          const kind = paint
            ? KIND.coat
            : strip === KEEL || (strip === BILGE && rng.float() < 0.35)
              ? KIND.titanium
              : KIND.ceramic;
          const tone = paint ?? plain;
          if (at.wide > wide && rng.float() < split && !paint) {
            const k = rng.range(0.3, 0.7);
            put([g, k - g], kind, tone, high);
            put([k + g, 1 - g], kind, plain * rng.range(0.96, 1.03), high);
          } else put([g, 1 - g], kind, tone, high);
        }
        [z, before, wasBand] = [next, tip, isBand];
      }
  }
}
