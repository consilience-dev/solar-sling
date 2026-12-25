import { clamp, lerp } from '@/core/dmath';
import type { Dir, Point } from '../flight/index';
import { placeAt } from './orbit';
import type { Disc, Mist, Pull } from './types';

/**
 * What a course does to anything in it, as functions of its data and a place alone. Nothing here knows of a ship,
 * its engine or the score, so it can move into a map layer as it is.
 */

type Place = Readonly<Point>;

/** Mist that carries a pilot who has never flown: with thrust held the ship settles near 140 cu/s. */
export const MIST: Readonly<Omit<Mist, 'tube' | 'holes'>> = {
  drag: 0.85,
  pull: 140,
  fuel: 2,
  edge: 60,
};

/** How thick a mist is at a place, 0 to 1. */
export function thicknessAt({ edge, tube, disc, holes }: Mist, at: Place): number {
  // Depth inside the nearest skin.
  let depth = edge;
  if (tube) depth = Math.min(depth, tube.radius - nearestOn(tube.line, at).distance);
  if (disc) {
    const { high, distance } = inDisc(disc, at);
    depth = Math.min(depth, disc.half - Math.abs(high), disc.outer - distance);
    if (disc.inner > 0) depth = Math.min(depth, distance - disc.inner);
  }
  for (const hole of holes ?? []) {
    depth = Math.min(depth, nearestOn([hole], at).distance - hole.radius);
  }
  if (depth <= 0) return 0;
  return smooth(depth / edge);
}

/** How the gas of a mist moves at a place, cu/s. `out` is filled and returned. */
export function flowAt({ tube, disc, flow }: Mist, at: Place, out: Dir): Dir {
  out.fill(0);
  if (disc) {
    const { off, distance } = inDisc(disc, at);
    if (distance === 0) return out;
    const { round, inward } = roundAt(disc.rounds, distance);
    const [nx, ny, nz] = disc.normal;
    out[0] = ((ny * off[2] - nz * off[1]) * round - off[0] * inward) / distance;
    out[1] = ((nz * off[0] - nx * off[2]) * round - off[1] * inward) / distance;
    out[2] = ((nx * off[1] - ny * off[0]) * round - off[2] * inward) / distance;
  } else if (tube && flow) {
    const { index, share } = nearestOn(tube.line, at);
    const from = headingAt(tube.line, index);
    const to = headingAt(tube.line, index + 1);
    for (let i = 0; i < 3; i++) out[i] = lerp(from[i]!, to[i]!, share);
    const start = flow[index] ?? 0;
    scale(out, lerp(start, flow[index + 1] ?? start, smooth(share)));
  }
  return out;
}

/** The gas round a place: what several bodies of it make together. */
export interface Gas {
  thick: number;
  drag: number;
  pull: number;
  fuel: number;
  flow: Dir;
}

/** Null where there is none. */
export function gasAt(mist: readonly Mist[], at: Place): Gas | null {
  let gas: Gas | null = null;
  let sum = 0;
  for (const m of mist) {
    const thick = thicknessAt(m, at);
    if (thick === 0) continue;
    const flow = flowAt(m, at, [0, 0, 0]);
    const { drag, pull, fuel } = m;
    sum += thick;
    if (!gas) {
      gas = { thick, drag, pull, fuel, flow };
      continue;
    }
    const share = thick / sum;
    gas.thick = Math.max(gas.thick, thick);
    gas.drag = lerp(gas.drag, drag, share);
    gas.pull = lerp(gas.pull, pull, share);
    gas.fuel = lerp(gas.fuel, fuel, share);
    for (let i = 0; i < 3; i++) gas.flow[i] = lerp(gas.flow[i]!, flow[i]!, share);
  }
  return gas;
}

/** How it moves on the whole. Where the mist thins out there is ever more of the gas of the stream, which rests. */
export function flowOf(gas: Gas | null): Dir {
  if (!gas) return [0, 0, 0];
  const { flow, thick } = gas;
  return [flow[0] * thick, flow[1] * thick, flow[2] * thick];
}

export const streamAt = (mist: readonly Mist[], at: Place): Dir => flowOf(gasAt(mist, at));

const middle: Dir = [0, 0, 0];

/**
 * Adds the pull of a heavy thing at a place to `out`, cu/s². `v` is how fast the ship goes, which only a spinning hole
 * asks for.
 */
export function addPull(p: Pull, at: Place, out: Dir, t = 0, v?: Readonly<Dir>): void {
  const { pull, near, fade, reach, horizon = 0, whirl } = p;
  placeAt(p, t, middle);
  const dx = middle[0] - at.x;
  const dy = middle[1] - at.y;
  const dz = middle[2] - at.z;
  const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (far === 0 || far >= reach) return;
  const share = far <= near ? 1 : (near - horizon) / (far - horizon);
  const left = far > fade ? smooth((reach - far) / (reach - fade)) : 1;
  const force = (pull * share * share * left) / far;
  out[0] += dx * force;
  out[1] += dy * force;
  out[2] += dz * force;
  if (whirl && v) addWhirl([-dx, -dy, -dz], Math.max(far, near), left, whirl, v, out);
}

/** The Lense-Thirring push at `r` from a spinning hole, `whirl` being 2 G J / c². */
function addWhirl(r: Dir, far: number, left: number, w: Dir, v: Readonly<Dir>, out: Dir): void {
  const along = (3 * (r[0] * w[0] + r[1] * w[1] + r[2] * w[2])) / (far * far);
  const by = left / (far * far * far);
  // 3 (r . w) (r x v) / r² + v x w, over r³
  const a: Dir = [w[0] - along * r[0], w[1] - along * r[1], w[2] - along * r[2]];
  out[0] += (v[1] * a[2] - v[2] * a[1]) * by;
  out[1] += (v[2] * a[0] - v[0] * a[2]) * by;
  out[2] += (v[0] * a[1] - v[1] * a[0]) * by;
}

/** Pulls a velocity toward that of the gas, by its rate and cap. */
export function dragToward(v: Dir, { flow, drag, pull, thick }: Gas, dt: number): void {
  const x = v[0] - flow[0];
  const y = v[1] - flow[1];
  const z = v[2] - flow[2];
  const speed = Math.sqrt(x * x + y * y + z * z);
  const lost = Math.min(1, drag * dt, speed > 0 ? (pull * dt) / speed : 0) * thick;
  v[0] -= x * lost;
  v[1] -= y * lost;
  v[2] -= z * lost;
}

function smooth(f: number): number {
  return f * f * (3 - 2 * f);
}

/** A place seen from a disc: how high over its plane, and how far and which way from its axis. */
function inDisc(
  { x, y, z, normal: n }: Disc,
  at: Place,
): { high: number; off: Dir; distance: number } {
  const dx = at.x - x;
  const dy = at.y - y;
  const dz = at.z - z;
  const high = dx * n[0] + dy * n[1] + dz * n[2];
  const off: Dir = [dx - high * n[0], dy - high * n[1], dz - high * n[2]];
  return { high, off, distance: Math.sqrt(off[0] * off[0] + off[1] * off[1] + off[2] * off[2]) };
}

function roundAt(rounds: Disc['rounds'], distance: number): { round: number; inward: number } {
  const next = rounds.findIndex((r) => r.at > distance);
  if (next === 0) return rounds[0]!;
  if (next < 0) return rounds.at(-1) ?? { round: 0, inward: 0 };
  const a = rounds[next - 1]!;
  const b = rounds[next]!;
  const f = (distance - a.at) / (b.at - a.at);
  return { round: lerp(a.round, b.round, f), inward: lerp(a.inward, b.inward, f) };
}

/** The way a line goes at one of its points: halfway between its two sides, so that a flow has no kinks. */
function headingAt(line: readonly Point[], index: number): Dir {
  const at = line[Math.min(index, line.length - 1)]!;
  const before = line[index - 1];
  const after = line[index + 1];
  const way: Dir = [0, 0, 0];
  if (before) addUnit(way, before, at);
  if (after) addUnit(way, at, after);
  return scale(way, 1);
}

function addUnit(way: Dir, from: Point, to: Point): void {
  const step = scale([to.x - from.x, to.y - from.y, to.z - from.z], 1);
  for (let i = 0; i < 3; i++) way[i] = way[i]! + step[i]!;
}

/** Gives a vector a length. One without any stays so. */
function scale(a: Dir, length: number): Dir {
  const now = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  const by = now > 0 ? length / now : 0;
  a[0] *= by;
  a[1] *= by;
  a[2] *= by;
  return a;
}

/** The nearest place on a line of points: how far, on which stretch, and at what share of it. */
function nearestOn(
  line: readonly Point[],
  { x, y, z }: Place,
): { distance: number; index: number; share: number } {
  let nearest = Number.POSITIVE_INFINITY;
  let index = 0;
  let share = 0;
  for (let i = 0; i < Math.max(1, line.length - 1); i++) {
    const a = line[i]!;
    const b = line[i + 1] ?? a;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const long = dx * dx + dy * dy + dz * dz;
    const along = (x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz;
    const f = long > 0 ? clamp(along / long, 0, 1) : 0;
    const ex = x - a.x - dx * f;
    const ey = y - a.y - dy * f;
    const ez = z - a.z - dz * f;
    const off = ex * ex + ey * ey + ez * ez;
    if (off >= nearest) continue;
    nearest = off;
    index = i;
    share = f;
  }
  return { distance: Math.sqrt(nearest), index, share };
}
