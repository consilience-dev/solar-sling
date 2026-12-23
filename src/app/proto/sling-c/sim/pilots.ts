/** Simulated players for the prototype, to measure systems and numbers with. Deterministic. */
import { DT, ShipMode } from '@/contracts';
import { asin, atan2, clamp, cos, hypot, sin, wrapPi } from '@/core/dmath';
import { BODY_STRIDE, X, Y } from '@/sim/transit/bodies';
import type { SimState } from '@/sim/transit/state';
import type { ProtoInput, ProtoState, ProtoSystem, RunState } from '../types';
import { leadsTo } from './predict';
import { cloneState, enterSystem, leaveSystem } from './state';
import { step } from './step';

/**
 * - straight: never holds, never steers.
 * - blind: lets go at any moment in gold or red, whatever the arrow says, and never steers.
 * - greedy: lets go at the end of gold, whatever the arrow says, and steers for the nearest world that still pays.
 * - casual: at some moment decides to go for the next green and meets it roughly. Steers when that went wrong.
 * - steady: the same with a better hand.
 * - first: meets the first green from gold on, exactly, and never steers.
 * - green: meets the first green at MAX, exactly, and never steers.
 * - sharp: meets the first green at MAX closely, with boosts on the line. Steers when that went wrong.
 */
export const PILOTS = [
  'straight',
  'blind',
  'greedy',
  'casual',
  'steady',
  'first',
  'green',
  'sharp',
] as const;
export type Pilot = (typeof PILOTS)[number];

interface Hands {
  /** Goes for the first green after this moment of the hold, or lets go right then. Seconds, from and to. */
  from: [number, number];
  /** Meets the middle of green this closely, seconds. null = does not look at the arrow. */
  miss: number | null;
  steers: boolean;
  boosts: boolean;
}

const HANDS: Record<Pilot, Hands | null> = {
  straight: null,
  blind: { from: [0.7, 2.2], miss: null, steers: false, boosts: false },
  greedy: { from: [1.4, 1.4], miss: null, steers: true, boosts: false },
  casual: { from: [0.5, 2], miss: 0.1, steers: true, boosts: false },
  steady: { from: [0.5, 2], miss: 0.05, steers: true, boosts: false },
  first: { from: [0.7, 0.7], miss: 0, steers: false, boosts: false },
  green: { from: [1.8, 1.8], miss: 0, steers: false, boosts: false },
  sharp: { from: [1.8, 1.8], miss: 0.04, steers: true, boosts: true },
};

const TUNING = {
  /** Without green a pilot lets go this long before the snap. */
  giveUp: 0.03,
  /** Off course by less than this nobody steers, rad. */
  slack: 0.05,
  /** Ticks between two looks at where the ship is going. */
  look: 12,
  /** Distance kept from a hot zone when steering past it, su. */
  berth: 10,
  /** Bodies further off course than this are not aimed at, rad. */
  ahead: 1.9,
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
  /** Drops and orbs taken. */
  pickups: { fuel: number; boost: number };
  /** Seconds into this system at which 90% was crossed, or null. */
  rungAt: number | null;
  /** Rungs crossed when leaving. */
  rungs: number;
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

/** Seconds from now to the middle of the next green of this hold, or null when none comes before the snap. */
function nextGreen(s: ProtoState): number | null {
  const ahead = cloneState(s);
  let start: number | null = null;
  for (let i = 1; ; i++) {
    step(ahead, { hold: true, boost: false, steer: 0 });
    const isGreen = ahead.mode === ShipMode.Tethered && ahead.hold.leadsTo !== null;
    if (isGreen) start ??= i;
    else if (start !== null) return ((start + i - 1) / 2) * DT;
    if (ahead.mode !== ShipMode.Tethered) return null;
  }
}

/** Flies one system. `random` gives numbers from 0 to 1. */
export function flySystem(
  system: ProtoSystem,
  run: RunState,
  pilot: Pilot,
  random: () => number,
): Flight {
  const s = enterSystem(system, run);
  const hands = HANDS[pilot];
  const found = {
    maxSlings: 0,
    snaps: 0,
    firstGrab: Number.POSITIVE_INFINITY,
    longestWait: 0,
    dry: 0,
  };
  const pickups = { fuel: 0, boost: 0 };
  const hits: string[] = [];
  let rungAt: number | null = null;
  let since = 0;
  /** Second of the hold from which the pilot wants to go, and the tick in which it lets go. */
  let wants = 0;
  let letGoAt: number | null = null;
  let rest = false;
  let isLost = false;
  for (let i = 0; i < TUNING.patience / DT && s.outcome === null; i++) {
    const input: ProtoInput = { hold: false, boost: false, steer: 0 };
    const now = i * DT;
    if (hands && s.mode === ShipMode.Tethered) {
      const { time, left, used } = s.hold;
      if (letGoAt === null && time >= wants) {
        const wait = hands.miss === null ? 0 : nextGreen(s);
        if (wait === null) letGoAt = Number.POSITIVE_INFINITY;
        else letGoAt = i + Math.round((wait + (random() * 2 - 1) * (hands.miss ?? 0)) / DT);
      }
      input.hold = (letGoAt === null || i < letGoAt) && left > TUNING.giveUp;
      input.boost = hands.boosts && !used && time < 1 && s.res.boost >= 1 && i % 60 === 0;
    } else if (hands) {
      // Letting go of the key for a moment is what allows the next grab after a snap or a hit.
      input.hold = !rest;
      if (hands.steers) {
        if (i % TUNING.look === 0)
          isLost = hands.miss === null || leadsTo(s, s.w, s.bearing) === null;
        const off = wrapPi(target(s) - s.bearing);
        if (isLost && Math.abs(off) > TUNING.slack) input.steer = clamp(off * 4, -1, 1);
      }
    }
    step(s, input);
    rest = false;
    for (const e of s.log) {
      if (e.type === 'grab') {
        found.firstGrab = Math.min(found.firstGrab, now);
        found.longestWait = Math.max(found.longestWait, now - since);
        const [from, to] = hands!.from;
        // A used world pays nothing for waiting: on with the first green.
        wants = e.used && hands!.miss !== null ? 0 : from + random() * (to - from);
        letGoAt = null;
      }
      if (e.type === 'release' && e.max) found.maxSlings += 1;
      if (e.type === 'pickup') pickups[e.kind] += 1;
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
    pickups,
    rungAt,
    rungs: s.rungs,
  };
}
