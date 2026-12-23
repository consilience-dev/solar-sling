/** Simulated players for the prototype, to measure systems and numbers with. Deterministic. */
import { DT, ShipMode } from '@/contracts';
import { atan2, clamp, cos, hypot, sin, wrapPi } from '@/core/dmath';
import { BODY_STRIDE, X, Y } from '@/sim/transit/bodies';
import type { SimState } from '@/sim/transit/state';
import type { ProtoInput, ProtoState, ProtoSystem, RunState } from '../types';
import { enterSystem, leaveSystem } from './state';
import { step } from './step';

export type Pilot = 'straight' | 'casual' | 'sharp';

const TUNING = {
  /** The casual player lets go somewhere between these, seconds after the grab. */
  casual: { from: 0.7, to: 2.2, inWindow: 0.5, steerFrom: 0.25 },
  /** The sharp one waits for MAX and for the middle of the window, within this angle. */
  sharp: { aim: 0.3, giveUp: 0.1, steerFrom: 0.05 },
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
  return best;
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
  const found = { maxSlings: 0, snaps: 0, firstGrab: Number.POSITIVE_INFINITY, longestWait: 0 };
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
      const { time, left, full, inWindow, used, windowAngle } = s.hold;
      if (pilot === 'casual') {
        input.hold = time < letGoAt || (waits && !inWindow && left > sharp.giveUp);
      } else {
        const off = Math.abs(wrapPi(s.tAngle - windowAngle));
        const ready = (full || used) && off < sharp.aim;
        input.hold = !ready && left > sharp.giveUp;
        input.boost = !used && time < 1 && s.res.boost >= 1 && i % 60 === 0;
      }
    } else if (pilot !== 'straight') {
      // Letting go of the key for a moment is what allows the next grab after a snap or a hit.
      input.hold = !rest;
      const off = wrapPi(target(s) - s.bearing);
      const slack = pilot === 'casual' ? casual.steerFrom : sharp.steerFrom;
      if (Math.abs(off) > slack) input.steer = clamp(off * 4, -1, 1);
    }
    step(s, input);
    rest = false;
    for (const e of s.log) {
      if (e.type === 'grab') {
        found.firstGrab = Math.min(found.firstGrab, now);
        found.longestWait = Math.max(found.longestWait, now - since);
        letGoAt = casual.from + random() * (casual.to - casual.from);
        waits = random() < casual.inWindow;
      }
      if (e.type === 'release' && e.max) found.maxSlings += 1;
      if (e.type === 'snap') found.snaps += 1;
      if (e.type === 'hit') hits.push(e.cause);
      if (e.type === 'rung' && e.rung === 1) rungAt = now;
      if (e.type === 'snap' || e.type === 'hit') rest = true;
    }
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
    hits,
    pickups: s.pickupCount,
    rungAt,
  };
}
