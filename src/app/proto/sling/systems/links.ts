/**
 * Does letting go lead somewhere? For every direction in the bright window around a body, the line the ship leaves on
 * is followed to the first thing it meets.
 */
import type { SystemSpec } from '@/contracts';
import { atan2, cos, hypot, PI, sin } from '@/core';
import { transit } from '@/sim';
import type { SlingSystem } from './types';

const { bodyState } = transit.transitSim;

const TUNING = {
  /** The bright window reaches this far to either side of the body's motion, rad. */
  window: PI / 4,
  headings: 46,
  /** A ring counts as reached when the line cuts it this deep, as a share of its radius. */
  reach: 0.9,
  shipRadius: 1.5,
  /** Length of a step along the line, seconds of system time at `speed`. */
  dt: 0.05,
};

export type Met = 'gate' | 'rim' | 'star' | 'rock' | 'body' | number;

const state = () => ({ x: 0, y: 0, vx: 0, vy: 0, radius: 0 });

export interface Course {
  x: number;
  y: number;
  heading: number;
  t: number;
  /** su per second of system time. */
  speed: number;
  /** The body just left: its ring does not count until the ship is out of it. */
  from: number;
}

/** The first thing on a straight course: a ring (its body's id), or what stops the ship. */
export function firstMet({ spec, gate }: SlingSystem, c: Course): { met: Met; t: number } {
  const at = state();
  let { x, y, t } = c;
  let left = c.from;
  for (;;) {
    x += c.speed * TUNING.dt * cos(c.heading);
    y += c.speed * TUNING.dt * sin(c.heading);
    t += TUNING.dt;
    const hit = touches(spec, x, y, t);
    if (hit) return { met: hit, t };
    for (const b of spec.bodies) {
      if (!b.anchor) continue;
      bodyState(spec, b.id, t, at);
      const far = hypot(x - at.x, y - at.y);
      if (b.id === left) {
        if (far > b.anchor.ringRadius) left = -1;
      } else if (far < TUNING.reach * b.anchor.ringRadius) return { met: b.id, t };
    }
    if (hypot(x, y) < spec.radius) continue;
    const off = Math.abs(atan2(x, y) - gate.bearing);
    return { met: off < gate.halfWidth ? 'gate' : 'rim', t };
  }
}

/** What a ship at this place runs into, if anything. */
export function touches(
  spec: SystemSpec,
  x: number,
  y: number,
  t: number,
): 'star' | 'rock' | 'body' | null {
  const at = state();
  for (const b of spec.bodies) {
    bodyState(spec, b.id, t, at);
    const far = hypot(x - at.x, y - at.y) - TUNING.shipRadius;
    if (b.heat && far < b.heat.radius) return 'star';
    if (far < b.radius) return 'body';
  }
  for (const h of spec.hazards) {
    if (h.kind !== 'belt') continue;
    const out = hypot(x, y);
    for (const k of h.rocks) {
      if (Math.abs(out - k.r) > k.radius + TUNING.shipRadius) continue;
      const angle = k.angle0 + h.dir * h.angVelRef * (h.rRef / k.r) ** 1.5 * t;
      if (hypot(x - k.r * cos(angle), y - k.r * sin(angle)) < k.radius + TUNING.shipRadius)
        return 'rock';
    }
  }
  return null;
}

/** The course of a ship that lets go of body `from` in direction `i` of the window, `spin` +1 for counter-clockwise. */
export function courseAt(
  s: SlingSystem,
  from: number,
  t: number,
  speed: number,
  spin: 1 | -1,
  i: number,
): Course {
  const at = bodyState(s.spec, from, t, state());
  const { minRadius } = s.spec.bodies[from]!.anchor!;
  const share = (2 * i) / (TUNING.headings - 1) - 1;
  const heading = atan2(at.vy, at.vx) + TUNING.window * share;
  const x = at.x + spin * minRadius * sin(heading);
  const y = at.y - spin * minRadius * cos(heading);
  return { x, y, heading, t, speed, from };
}

/** For each direction in the window, from one edge to the other, what a ship meets that lets go there. */
export const windowOf = (
  s: SlingSystem,
  from: number,
  t: number,
  speed: number,
  spin: 1 | -1,
): Met[] =>
  Array.from(
    { length: TUNING.headings },
    (_, i) => firstMet(s, courseAt(s, from, t, speed, spin, i)).met,
  );
