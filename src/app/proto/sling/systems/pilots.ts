/** Test support: simulated players that fly the systems on the real rules of the prototype. */
import type { Rng } from '@/contracts';
import { ShipMode } from '@/contracts';
import { hypot } from '@/core';
import { transit } from '@/sim';
import { cloneState, enterSystem, newRun, starsFor, step } from '../sim';
import { TUNING as RULES } from '../tuning';
import type { ProtoInput, ProtoState, ProtoSystem } from '../types';

const { bodyState } = transit.transitSim;

const TUNING = {
  /** Real seconds a pilot looks ahead, and after which a system counts as never left. */
  ahead: 9,
  limit: 90,
  ticks: 120,
  /** Room outside a ring before the key goes down again, su. */
  clear: 1,
  /** Ticks between two looks at where letting go would lead. */
  look: 3,
};

const HOLD: ProtoInput = { hold: true, boost: false, steer: 0 };
const FREE: ProtoInput = { hold: false, boost: false, steer: 0 };

export type Leads = number | 'gate' | 'rim' | 'hit' | 'nowhere';

export interface Flight {
  state: ProtoState;
  leads: Leads;
  seconds: number;
  firstGrab: number;
  /** Longest stretch off the line, real seconds. */
  longest: number;
  grabs: number[];
  hits: string[];
  stars: number;
}

/** Presses the key again only outside the ring it just left. Inside it the line would catch the same body. */
function pressAgain(s: ProtoState, left: number): ProtoInput {
  const ring = s.spec.bodies[left]?.anchor?.ringRadius;
  if (ring === undefined) return HOLD;
  const at = bodyState(s.spec, left, s.t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
  return hypot(s.x - at.x, s.y - at.y) > ring + TUNING.clear ? HOLD : FREE;
}

/** Where the ship gets to when it lets go now, or flies on, and grabs the first ring it can. Changes `s`. */
export function coast(s: ProtoState): Leads {
  const left = s.mode === ShipMode.Tethered ? s.tBody : -1;
  step(s, left < 0 ? HOLD : FREE);
  for (let i = 0; i < TUNING.ahead * TUNING.ticks; i++) {
    for (const e of s.log) {
      if (e.type === 'grab') return e.body;
      if (e.type === 'hit' || e.type === 'over') return 'hit';
      if (e.type === 'rim') return 'rim';
      if (e.type === 'gate') return 'gate';
    }
    step(s, pressAgain(s, left));
  }
  return 'nowhere';
}

export type Pilot = (s: ProtoState) => ProtoInput;

export function fly(system: ProtoSystem, pilot: Pilot, w = RULES.speed.startW): Flight {
  const s = enterSystem(system, { ...newRun(), w });
  const f: Flight = {
    state: s,
    leads: 'nowhere',
    seconds: 0,
    firstGrab: Number.POSITIVE_INFINITY,
    longest: 0,
    grabs: [],
    hits: [],
    stars: 0,
  };
  let loose = 0;
  while (s.outcome === null && s.tick < TUNING.limit * TUNING.ticks) {
    step(s, pilot(s));
    f.seconds = s.tick / TUNING.ticks;
    loose = s.mode === ShipMode.Tethered ? 0 : loose + 1 / TUNING.ticks;
    f.longest = Math.max(f.longest, loose);
    for (const e of s.log) {
      if (e.type === 'grab') {
        f.grabs.push(e.body);
        f.firstGrab = Math.min(f.firstGrab, f.seconds);
      }
      if (e.type === 'hit') f.hits.push(e.cause);
      if (e.type === 'gate') {
        f.leads = 'gate';
        f.stars = starsFor(s.wEntry, s.w);
      }
    }
  }
  return f;
}

/** Winds up to red and lets go as soon as that leads to the next body of the way, then to the gate. */
export function along(way: readonly number[]): Pilot {
  let next = 0;
  let held = -1;
  return (s) => {
    if (s.mode !== ShipMode.Tethered) return pressAgain(s, held);
    if (s.tBody !== held) {
      held = s.tBody;
      next = way.indexOf(held) + 1;
    }
    if (s.hold.time < RULES.hold.gold || s.tick % TUNING.look > 0) return HOLD;
    return coast(cloneState(s)) === (way[next] ?? 'gate') ? FREE : HOLD;
  };
}

/** Lets go at a random moment in gold or red, half of the time inside the window. Never steers, never boosts. */
export function casual(rng: Rng): Pilot {
  let at = 0;
  let waits = false;
  let wasHeld = false;
  let body = -1;
  return (s) => {
    const isHeld = s.mode === ShipMode.Tethered;
    if (isHeld && !wasHeld) {
      at = rng.range(RULES.hold.white, RULES.hold.red);
      waits = rng.chance(0.5);
    }
    wasHeld = isHeld;
    if (!isHeld) return pressAgain(s, body);
    body = s.tBody;
    if (s.hold.time < at) return HOLD;
    return waits && !s.hold.inWindow ? HOLD : FREE;
  };
}

/** Never holds on to anything. */
export const idle: Pilot = () => FREE;
