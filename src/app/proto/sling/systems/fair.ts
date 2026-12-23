/** Looks a finished system over before anyone flies it: rings apart, every aim open, rocks out of the way. */
import { atan2, hypot, wrapPi } from '@/core';
import { transit } from '@/sim';
import { rockAt } from '../sim/rocks';
import type { ProtoSystem } from '../types';

const { bodyState } = transit.transitSim;

const TUNING = {
  /** Seconds of system time that are looked at, and the step. */
  stay: 90,
  rocks: 60,
  step: 5,
  /** Room between two rings, and between a ring and the rim, su. */
  gap: 3,
  /** A ring may reach this far into the hot zone, as a share of its radius. */
  intoHeat: 0.15,
  /** No rock comes closer to the middle of a ring than this share of its radius. */
  clear: 0.75,
  /** A ship let go along the motion is this far beside the middle of its world, as a share of the ring. */
  beside: 0.42,
  /** It has to come this deep into the next ring, as a share of the radius, */
  depth: 0.8,
  /** and to stay this far from the hot zone, su. */
  berth: 8,
  /** Seconds after which a ship at an ordinary pace is at the first world and at each next one. */
  at: { start: 1.5, step: 4 },
  /** Step along a line, su. */
  walk: 4,
  /** Rocks keep this far from the lines of the safe way for this many seconds, su and s. */
  lane: 10,
  laneFor: 35,
};

type At = { x: number; y: number; vx: number; vy: number; radius: number };
const place = (s: ProtoSystem, id: number, t: number): At =>
  bodyState(s.spec, id, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });

const ringsOf = (s: ProtoSystem) =>
  s.spec.bodies.flatMap((b) => (b.anchor ? [{ id: b.id, ring: b.anchor.ringRadius }] : []));

function ringsApart(s: ProtoSystem): boolean {
  const { gap, intoHeat, stay, step } = TUNING;
  const rings = ringsOf(s);
  const heat = s.spec.bodies[0]!.heat!.radius;
  for (let t = 0; t <= stay; t += step) {
    const sun = place(s, 0, t);
    const spots = rings.map(({ id, ring }) => ({ ...place(s, id, t), ring }));
    for (const [i, a] of spots.entries()) {
      if (hypot(a.x, a.y) + a.ring + gap > s.spec.radius) return false;
      if (hypot(a.x - sun.x, a.y - sun.y) < heat + (1 - intoHeat) * a.ring) return false;
      for (const b of spots.slice(i + 1))
        if (hypot(a.x - b.x, a.y - b.y) < a.ring + b.ring + gap) return false;
    }
  }
  return true;
}

function rocksClear(s: ProtoSystem): boolean {
  const rings = ringsOf(s);
  for (const h of s.spec.hazards) {
    if (h.kind !== 'belt') continue;
    for (let t = 0; t <= TUNING.rocks; t++) {
      const sun = place(s, h.body, t);
      const spots = rings.map(({ id, ring }) => ({ ...place(s, id, t), ring }));
      for (const rock of h.rocks) {
        const { x, y } = rockAt(h, rock, t);
        for (const a of spots)
          if (hypot(a.x - sun.x - x, a.y - sun.y - y) - rock.radius < TUNING.clear * a.ring)
            return false;
      }
    }
  }
  return true;
}

interface Line {
  from: number;
  x: number;
  y: number;
  /** Direction, of length 1. */
  ux: number;
  uy: number;
  t: number;
}

/** Follows a ship along `line`. True when the first ring it meets is that of `to`, or when it goes out of the gate. */
function leads(s: ProtoSystem, line: Line, to: number | 'gate'): boolean {
  const { berth, depth, walk } = TUNING;
  const sun = place(s, 0, line.t);
  const heat = s.spec.bodies[0]!.heat!.radius;
  const rings = ringsOf(s)
    .filter(({ id }) => id !== line.from)
    .map(({ id, ring }) => ({ ...place(s, id, line.t), id, ring }));
  for (let d = 0; ; d += walk) {
    const x = line.x + line.ux * d;
    const y = line.y + line.uy * d;
    if (hypot(x, y) >= s.spec.radius) {
      const off = Math.abs(wrapPi(atan2(x, y) - s.gate.bearing));
      return to === 'gate' && off < depth * s.gate.half;
    }
    if (hypot(x - sun.x, y - sun.y) < heat + berth) return false;
    for (const a of rings) {
      if (hypot(x - a.x, y - a.y) >= a.ring) continue;
      // How far beside its middle the whole line passes.
      const beside = Math.abs((a.x - line.x) * line.uy - (a.y - line.y) * line.ux);
      return a.id === to && beside < depth * a.ring;
    }
  }
}

/** The lines on which a ship leaves world `from` when it lets go along the motion, on either side of it. */
function aims(s: ProtoSystem, from: number, k: number): Line[] {
  const t = TUNING.at.start + TUNING.at.step * k;
  const p = place(s, from, t);
  const speed = hypot(p.vx, p.vy);
  const ux = p.vx / speed;
  const uy = p.vy / speed;
  const beside = TUNING.beside * s.spec.bodies[from]!.anchor!.ringRadius;
  return [-beside, beside].map((b) => ({ from, x: p.x - uy * b, y: p.y + ux * b, ux, uy, t }));
}

function lineTo(s: ProtoSystem, from: number, to: number): Line {
  const t = TUNING.at.start;
  const p = place(s, from, t);
  const q = place(s, to, t);
  const d = hypot(q.x - p.x, q.y - p.y);
  return { from, x: p.x, y: p.y, ux: (q.x - p.x) / d, uy: (q.y - p.y) / d, t };
}

/** Whether rocks keep off the stretch that a line runs inside the rim. */
function staysOpen(s: ProtoSystem, line: Line): boolean {
  const { lane, laneFor, walk } = TUNING;
  for (const h of s.spec.hazards) {
    if (h.kind !== 'belt') continue;
    for (let t = 0; t <= laneFor; t++) {
      const sun = place(s, h.body, t);
      for (const rock of h.rocks) {
        const at = rockAt(h, rock, t);
        const x = sun.x + at.x - line.x;
        const y = sun.y + at.y - line.y;
        const along = x * line.ux + y * line.uy;
        const beside = Math.abs(x * line.uy - y * line.ux);
        if (along > -walk && beside < rock.radius + lane) return false;
      }
    }
  }
  return true;
}

/**
 * True when a system can be flown as it promises: from every world the aim leads to the next one of its way or to the
 * gate, the safe way is free of rocks, and from the start there is an open line to the fast way too.
 */
export function isFair(s: ProtoSystem): boolean {
  const ids = (...roles: string[]) =>
    s.bodies.flatMap((b, id) => (b?.role && roles.includes(b.role) ? [id] : []));
  const safe = ids('start', 'outer');
  const fast = ids('inner');
  const goes = (way: number[], first: number) =>
    way.every((id, k) =>
      aims(s, id, k + first).every((line) => leads(s, line, way[k + 1] ?? 'gate')),
    );
  return (
    ringsApart(s) &&
    goes(safe, 0) &&
    goes(fast, 1) &&
    leads(s, lineTo(s, safe[0]!, fast[0]!), fast[0]!) &&
    safe.every((id, k) => aims(s, id, k).every((line) => staysOpen(s, line))) &&
    rocksClear(s)
  );
}
