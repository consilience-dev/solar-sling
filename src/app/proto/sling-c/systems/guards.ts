/**
 * Rocks that stand where a careless release leads. Most lines beside the good ones end at the rim or in the heat of
 * the star soon enough. These rocks close some of the long ones.
 */
import type { HazardSpec, Rng } from '@/contracts';
import { atan2, cos, hypot, PI, sin, TAU } from '@/core';
import { rockAt } from '../sim/rocks';
import type { ProtoSystem } from '../types';
import { beaten, type Line, place, ringsOf, waysOf } from './fair';

const DEG = PI / 180;

const TUNING = {
  /** How far off the aim the lines are that count, degrees. */
  off: [-25, -20, -15, 15, 20, 25],
  /** Longest way without meeting anything, su: three seconds of a fast ship. */
  long: 350,
  /** A rock stands at least this far along a line, and this far from the next choice on it, su. */
  from: 70,
  every: 14,
  radius: 6.5,
  damage: 1,
  /** Room to the lines of both ways, and to rings within `stay` seconds, su and s. */
  lane: 9,
  ring: 6,
  stay: [0, 20, 40, 60],
  walk: 6,
  /** The ship's own radius, su. */
  ship: 1.5,
  /** Places along the rim from which the way to the nearest world stays open, and room beside it, su. */
  rim: 48,
  rescue: 4,
};

interface Spot {
  x: number;
  y: number;
}

const beside = (line: Line, { x, y }: Spot): { along: number; off: number } => {
  const dx = x - line.x;
  const dy = y - line.y;
  return { along: dx * line.ux + dy * line.uy, off: Math.abs(dx * line.uy - dy * line.ux) };
};

function turned(line: Line, degrees: number): Line {
  const c = cos(degrees * DEG);
  const s = sin(degrees * DEG);
  return { ...line, ux: line.ux * c - line.uy * s, uy: line.ux * s + line.uy * c };
}

/** Whether a ship on `line` meets no ring, no heat and no rim for longer than it should. */
function isLong(s: ProtoSystem, line: Line): boolean {
  const sun = place(s, 0, line.t);
  const heat = s.spec.bodies[0]!.heat!.radius;
  const rings = ringsOf(s)
    .filter(({ id }) => id !== line.from)
    .map(({ id, ring }) => ({ ...place(s, id, line.t), ring }));
  const rocks = s.spec.hazards.flatMap((h) => {
    if (h.kind !== 'belt') return [];
    const about = place(s, h.body, line.t);
    return h.rocks.map((rock) => {
      const { x, y } = rockAt(h, rock, line.t);
      return { x: about.x + x, y: about.y + y, radius: rock.radius };
    });
  });
  for (let d = 0; d <= TUNING.long; d += TUNING.walk) {
    const x = line.x + line.ux * d;
    const y = line.y + line.uy * d;
    if (hypot(x, y) >= s.spec.radius || hypot(x - sun.x, y - sun.y) < heat) return false;
    if (rings.some((a) => hypot(x - a.x, y - a.y) < a.ring)) return false;
    if (rocks.some((a) => hypot(x - a.x, y - a.y) < a.radius + TUNING.ship)) return false;
  }
  return true;
}

/** The lines beside the good ones that go on for too long, and how many were looked at. */
export function longWays(s: ProtoSystem): { lines: Line[]; tried: number } {
  const all = waysOf(s).flatMap((aim) => TUNING.off.map((degrees) => turned(aim, degrees)));
  return { lines: all.filter((line) => isLong(s, line)), tried: all.length };
}

/** From places all along the rim straight to the nearest world: a ship thrown back by the wall can save itself. */
function rescues(s: ProtoSystem): Array<Line & { length: number }> {
  const t = TUNING.stay[1]!;
  const rings = ringsOf(s).map(({ id }) => place(s, id, t));
  return Array.from({ length: TUNING.rim }, (_, i) => {
    const angle = (i * TAU) / TUNING.rim;
    const x = s.spec.radius * cos(angle);
    const y = s.spec.radius * sin(angle);
    const far = (p: Spot) => hypot(p.x - x, p.y - y);
    const near = rings.reduce((a, b) => (far(b) < far(a) ? b : a));
    const length = far(near);
    return { from: -1, x, y, ux: (near.x - x) / length, uy: (near.y - y) / length, t, length };
  });
}

/** Up to `count` rocks, each where it closes the most lines that are still open. */
export function guard(s: ProtoSystem, rng: Rng, count: number): HazardSpec | null {
  const t = TUNING;
  if (count <= 0) return null;
  const good = [
    ...beaten(s).map((line) => ({ ...line, room: t.radius + t.lane })),
    ...rescues(s).map((line) => ({ ...line, room: t.radius + t.rescue })),
  ];
  let open = longWays(s).lines;
  const rings = ringsOf(s).flatMap(({ id, ring }) =>
    t.stay.map((time) => ({ ...place(s, id, time), ring })),
  );
  const isFree = (p: Spot) =>
    rings.every((a) => hypot(p.x - a.x, p.y - a.y) > a.ring + t.radius + t.ring) &&
    good.every((line) => {
      const { along, off } = beside(line, p);
      return along < 0 || along > line.length || off > line.room;
    });
  const spots: Spot[] = [];
  for (const line of open)
    for (let d = t.from; d < t.long; d += t.every) {
      const p = { x: line.x + line.ux * d, y: line.y + line.uy * d };
      if (isFree(p)) spots.push(p);
    }
  const closes = (p: Spot, line: Line) => {
    const { along, off } = beside(line, p);
    return along > 0 && along < t.long && off < t.radius;
  };
  const chosen: Spot[] = [];
  while (chosen.length < count) {
    let best: Spot | null = null;
    let most = 0;
    for (const p of spots) {
      const n = open.reduce((sum, line) => sum + (closes(p, line) ? 1 : 0), 0);
      if (n > most) {
        most = n;
        best = p;
      }
    }
    if (!best) break;
    const taken = best;
    chosen.push(taken);
    open = open.filter((line) => !closes(taken, line));
  }
  if (chosen.length === 0) return null;
  const sun = place(s, 0, 0);
  const rocks = chosen.map(({ x, y }) => ({
    r: hypot(x - sun.x, y - sun.y),
    angle0: atan2(y - sun.y, x - sun.x),
    radius: t.radius * rng.range(0.9, 1.1),
  }));
  return {
    kind: 'belt',
    body: 0,
    rRef: rocks[0]!.r,
    angVelRef: 0,
    dir: 1,
    damage: t.damage,
    rocks,
  };
}
