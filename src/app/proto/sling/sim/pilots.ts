/** Simulated players for the prototype, to measure systems and numbers with. Deterministic. */
import { DT, ShipMode } from '@/contracts';
import { asin, atan2, clamp, cos, hypot, sin, wrapPi } from '@/core/dmath';
import { BODY_STRIDE, X, Y } from '@/sim/transit/bodies';
import type { SimState } from '@/sim/transit/state';
import type { ProtoInput, ProtoState, ProtoSystem, RunState } from '../types';
import { enterSystem, leaveSystem } from './state';
import { step } from './step';

/**
 * - straight: never holds, never steers.
 * - blind: lets go at any moment in gold or red and never steers.
 * - casual: the same, but half the time waits for the window, and steers roughly.
 * - green: lets go on green at MAX, never steers and never boosts.
 * - early: lets go on the first green after gold, and steers.
 * - sharp: lets go on green once at MAX, with boosts on the line, and steers.
 */
export const PILOTS = ['straight', 'blind', 'casual', 'green', 'early', 'sharp'] as const;
export type Pilot = (typeof PILOTS)[number];

const TUNING = {
  /** The casual player lets go somewhere between these, seconds after the grab. */
  casual: { from: 0.7, to: 2.2, inWindow: 0.5, steerFrom: 0.25 },
  /** The good ones wait for green, or let go this long before the snap. */
  sharp: { giveUp: 0.03, steerFrom: 0.05 },
  /** Distance kept from a hot zone when steering past it, su. */
  berth: 10,
  /** Bodies further off course than this are not aimed at, rad. */
  ahead: 1.9,
  /** After this many holds a player has had enough of a system and makes for the gate. */
  enough: 5,
  /** Longest stay in one system, seconds. */
  patience: 90,
};

export interface Flight {
  run: RunState;
  outcome: ProtoState['outcome'];
  seconds: number;
  stars: number;
  gain: number;
  slings: number;
  maxSlings: number;
  snaps: number;
  hits: string[];
  /** Seconds with nothing left to steer with, and the fuel on leaving. */
  dry: number;
  fuel: number;
  /** Seconds until the first grab. */
  firstGrab: number;
  /** Longest time between two holds, or from the last one to the gate. */
  longestWait: number;
  pickups: number;
  /** Seconds into this system at which 90% was crossed, or null. */
  rungAt: number | null;
}

/** Bearing of the nearest world ahead that still pays, or of the gate. */
function target(s: ProtoState): number {
  const b = (s as unknown as SimState)._bodies;
  const { gate } = s.system;
  let best = atan2(
    s.spec.radius * sin(gate.bearing) - s.x,
    s.spec.radius * cos(gate.bearing) - s.y,
  );
  let nearest = Number.POSITIVE_INFINITY;
  if (s.tethers >= TUNING.enough) return around(s, best);
  s.system.bodies.forEach((extra, i) => {
    if (!extra || extra.value <= 0 || s.used[i] === 1) return;
    const dx = b[i * BODY_STRIDE + X]! - s.x;
    const dy = b[i * BODY_STRIDE + Y]! - s.y;
    const bearing = atan2(dx, dy);
    const d = hypot(dx, dy);
    if (Math.abs(wrapPi(bearing - s.bearing)) > TUNING.ahead || d >= nearest) return;
    nearest = d;
    best = bearing;
  });
  return around(s, best);
}

/** `bearing`, or the way past the edge of a hot zone that lies across it. */
function around(s: ProtoState, bearing: number): number {
  const b = (s as unknown as SimState)._bodies;
  for (const [i, { heat }] of s.spec.bodies.entries()) {
    if (heat === null) continue;
    const dx = b[i * BODY_STRIDE + X]! - s.x;
    const dy = b[i * BODY_STRIDE + Y]! - s.y;
    const d = hypot(dx, dy);
    const need = asin(Math.min(1, (heat.radius + TUNING.berth) / d));
    const off = wrapPi(bearing - atan2(dx, dy));
    if (Math.abs(off) < need) return atan2(dx, dy) + (off >= 0 ? need : -need);
  }
  return bearing;
}

/** Flies one system. `random` gives numbers from 0 to 1. */
export function flySystem(
  system: ProtoSystem,
  run: RunState,
  pilot: Pilot,
  random: () => number,
): Flight {
  const s = enterSystem(system, run);
  const { casual, sharp, patience } = TUNING;
  const found = {
    maxSlings: 0,
    snaps: 0,
    firstGrab: Number.POSITIVE_INFINITY,
    longestWait: 0,
    dry: 0,
  };
  const hits: string[] = [];
  let rungAt: number | null = null;
  let since = 0;
  let letGoAt = 0;
  let waits = false;
  let rest = false;
  for (let i = 0; i < patience / DT && s.outcome === null; i++) {
    const input: ProtoInput = { hold: false, boost: false, steer: 0 };
    const now = i * DT;
    if (s.mode === ShipMode.Tethered) {
      const { time, left, full, inWindow, used, leadsTo } = s.hold;
      if (pilot === 'casual' || pilot === 'blind') {
        input.hold = time < letGoAt || (waits && !inWindow && left > sharp.giveUp);
      } else {
        const ready = leadsTo !== null && (full || used || (pilot === 'early' && time > 0.7));
        input.hold = !ready && left > sharp.giveUp;
        input.boost = pilot === 'sharp' && !used && time < 1 && s.res.boost >= 1 && i % 60 === 0;
      }
    } else if (pilot !== 'straight') {
      // Letting go of the key for a moment is what allows the next grab after a snap or a hit.
      input.hold = !rest && (s.tethers < TUNING.enough || pilot === 'blind' || pilot === 'green');
      const off = wrapPi(target(s) - s.bearing);
      const slack = pilot === 'casual' ? casual.steerFrom : sharp.steerFrom;
      if (pilot !== 'blind' && pilot !== 'green' && Math.abs(off) > slack)
        input.steer = clamp(off * 4, -1, 1);
    }
    step(s, input);
    rest = false;
    for (const e of s.log) {
      if (e.type === 'grab') {
        found.firstGrab = Math.min(found.firstGrab, now);
        found.longestWait = Math.max(found.longestWait, now - since);
        letGoAt = casual.from + random() * (casual.to - casual.from);
        waits = pilot === 'casual' && random() < casual.inWindow;
      }
      if (e.type === 'release' && e.max) found.maxSlings += 1;
      if (e.type === 'snap') found.snaps += 1;
      if (e.type === 'hit') hits.push(e.cause);
      if (e.type === 'rung' && e.rung === 1) rungAt = now;
      if (e.type === 'snap' || e.type === 'hit') rest = true;
    }
    if (s.res.fuel <= 0) found.dry += DT;
    if (s.mode === ShipMode.Tethered) since = now;
  }
  const seconds = s.tick * DT;
  found.longestWait = Math.max(found.longestWait, seconds - since);
  const next = s.outcome === null ? { ...run, w: s.w } : leaveSystem(s);
  return {
    ...found,
    run: next,
    outcome: s.outcome,
    seconds,
    stars: s.outcome === 'exited' ? next.stars.at(-1)! : 0,
    gain: s.w - s.wEntry,
    slings: s.tethers,
    fuel: s.res.fuel,
    hits,
    pickups: s.pickupCount,
    rungAt,
  };
}
