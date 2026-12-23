/** Flies generated stages in the real Transit sim, for the fairness tests of G6. Test support only. */
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { PickupSpec, SystemSpec } from '@/contracts/system';
import type { TransitState } from '@/contracts/transit';
import { C_SU, DT } from '@/contracts/units';
import { hypot } from '@/core';
import { transitSim } from '@/sim/transit';

const COAST = { anchor: false, steer: 0, boost: false };
export const HOLD = { anchor: true, steer: 0, boost: false };
const MAX_TICKS = 120 / DT;

export function enter(spec: SystemSpec, lane: number, w: number): TransitState {
  const { ship, run } = DEFAULT_BALANCE;
  return transitSim.create(spec, { lane, w }, ship, { ...run.start }, DEFAULT_BALANCE);
}

export const survived = (s: TransitState): boolean => s.outcome === 'exited';

/** Coasts to the end of the stage. */
export function coast(s: TransitState): TransitState {
  for (let i = 0; i < MAX_TICKS && s.outcome === null; i++) transitSim.step(s, COAST);
  return s;
}

/** Holds the anchor from the start, swings `sweep` rad around the first body reached, lets go, coasts out. */
export function oneSwing(s: TransitState, sweep = Math.PI / 2): TransitState {
  for (let i = 0; i < MAX_TICKS && s.outcome === null; i++) {
    transitSim.step(s, HOLD);
    if (s.tethers > 0 && s.tSweep >= sweep) break;
  }
  return coast(s);
}

export interface Plan {
  /** Rapidity on leaving minus rapidity on entry. */
  gain: number;
  swings: number;
  /** Bodies swung around, in order. */
  bodies: number[];
  exitBearing: number;
  damage: number;
}

interface Leg {
  s: TransitState;
  bodies: number[];
  /** Sense of the last swing. */
  turn: number;
}

export interface SearchOptions {
  /** Most swings in a row. */
  swings?: number;
  /** Seconds between tested press times, and between tested release times. */
  grid?: number;
  /** States kept after each swing. */
  beam?: number;
  /** Only plans that go to a different body every time, turning the other way: figure-eights. */
  eights?: boolean;
  /** Swing around these bodies only. The ship drifts past all others. */
  only?: readonly number[];
  /** Stop at the first plan that gains this much. */
  enough?: number;
  /**
   * Only fly on when it could beat the best plan so far. Gives the same best gain, much sooner, in
   * stages without fields, where a coasting ship never speeds up.
   */
  bestOnly?: boolean;
}

const LOOK_AHEAD = { from: 0.2, to: 3, step: 0.1 };

/** True when flying straight on takes the ship into some anchor ring soon. */
function meetsBody(s: TransitState, except: number, only?: readonly number[]): boolean {
  const slow = C_SU / Math.sqrt(1 + s.px * s.px + s.py * s.py);
  const at = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
  for (let dt = LOOK_AHEAD.from; dt < LOOK_AHEAD.to; dt += LOOK_AHEAD.step) {
    for (const b of s.spec.bodies) {
      if (!b.anchor || b.id === except || !(only?.includes(b.id) ?? true)) continue;
      transitSim.bodyState(s.spec, b.id, s.t + dt, at);
      const gap = hypot(s.x + slow * s.px * dt - at.x, s.y + slow * s.py * dt - at.y);
      if (gap < b.anchor.ringRadius && gap > b.anchor.minRadius) return true;
    }
  }
  return false;
}

/** A small beam search over press and release times. Returns every surviving plan it finished. */
export function searchPlans(
  spec: SystemSpec,
  lane: number,
  w: number,
  o: SearchOptions = {},
): Plan[] {
  const every = Math.round((o.grid ?? 0.1) / DT);
  const most = o.swings ?? 2;
  const plans: Plan[] = [];
  let best = Number.NEGATIVE_INFINITY;
  let front: Leg[] = [{ s: enter(spec, lane, w), bodies: [], turn: 0 }];
  const probe = transitSim.clone(front[0]!.s);
  for (let swing = 1; swing <= most; swing++) {
    const next: Leg[] = [];
    for (const { s, bodies, turn } of front) {
      while (s.outcome === null && s.t < 60) {
        // Tap the anchor from here.
        transitSim.copyInto(probe, s);
        transitSim.step(probe, HOLD);
        const body = probe.tBody;
        const swaps = !o.eights || (body !== bodies.at(-1) && probe.tDir !== turn);
        const wanted = o.only?.includes(body) ?? true;
        if (probe.tethers > s.tethers && swaps && wanted) {
          const { tDir } = probe;
          const held = transitSim.clone(probe);
          for (let k = 0; held.outcome === null; k++) {
            if (k % every === 0) {
              transitSim.copyInto(probe, held);
              transitSim.step(probe, COAST);
              if (swing < most)
                next.push({ s: transitSim.clone(probe), bodies: [...bodies, body], turn: tDir });
              // An eight that stops halfway is not worth flying to the end.
              const promising = !o.bestOnly || probe.w - w > best;
              if (promising && (!o.eights || swing === most)) coast(probe);
              if (survived(probe)) {
                best = Math.max(best, probe.w - w);
                plans.push({
                  gain: probe.w - w,
                  swings: swing,
                  bodies: [...bodies, body],
                  exitBearing: probe.exitBearing,
                  damage: probe.damageTaken,
                });
                if (probe.w - w >= (o.enough ?? Number.POSITIVE_INFINITY)) return plans;
              }
            }
            const count = held.tethers;
            transitSim.step(held, HOLD);
            if (held.tethers !== count || held.tSweep >= 3 * Math.PI - 0.1) break;
          }
        }
        for (let k = 0; k < every && s.outcome === null; k++) transitSim.step(s, COAST);
      }
    }
    // Another swing needs another body on the way.
    next.sort((a, b) => b.s.w - a.s.w);
    front = [];
    for (const n of next) {
      if (front.length >= (o.beam ?? 12)) break;
      if (meetsBody(n.s, o.eights ? n.bodies.at(-1)! : -1, o.only)) front.push(n);
    }
  }
  return plans;
}

/** The harvest arcs around one body, innermost first, each in the order a ship passes its pickups. */
export function arcsAround(spec: SystemSpec, body: number): PickupSpec[][] {
  const radii = new Map<number, PickupSpec[]>();
  for (const k of spec.pickups) {
    if (k.body !== body || (k.kind !== 'fuel' && k.kind !== 'scrap')) continue;
    radii.set(k.r, [...(radii.get(k.r) ?? []), k]);
  }
  return [...radii].sort(([a], [b]) => a - b).map(([, arc]) => arc);
}

/** What is wrong with these arcs by the rules of the playtest rework. */
export function arcProblems(spec: SystemSpec, body: number): string[] {
  const bad: string[] = [];
  const arcs = arcsAround(spec, body);
  const { minRadius, ringRadius } = spec.bodies[body]!.anchor!;
  const worth = (arc: PickupSpec[]) => arc.reduce((sum, k) => sum + k.amount, 0);
  arcs.forEach((arc, i) => {
    const [first, last] = [arc[0]!, arc.at(-1)!];
    const degrees = (Math.abs(last.angle0 - first.angle0) * 180) / Math.PI;
    if (arc.length < 5 || arc.length > 9) bad.push(`${arc.length} pickups`);
    if (degrees < 59.9 || degrees > 150) bad.push(`${degrees} degrees long`);
    if (first.r < minRadius || first.r > ringRadius) bad.push(`out of reach at ${first.r}`);
    if (Math.abs(last.amount - 2 * first.amount) > 1e-6) bad.push('the last one is not double');
    if (i === 0) return;
    if (first.r - arcs[i - 1]![0]!.r < 5 - 1e-9) bad.push('arcs less than 5 su apart');
    if (worth(arc) >= worth(arcs[0]!)) bad.push('an outer arc is the richest');
  });
  return bad;
}
