/** Flies generated stages in the real Transit sim, for the fairness tests of G6. Test support only. */
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { SystemSpec } from '@/contracts/system';
import type { TransitState } from '@/contracts/transit';
import { DT } from '@/contracts/units';
import { transitSim } from '@/sim/transit';

const COAST = { anchor: false, steer: 0, boost: false };
const HOLD = { anchor: true, steer: 0, boost: false };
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

export interface SearchOptions {
  /** Most swings in a row. */
  swings?: number;
  /** Seconds between tested press times, and between tested release times. */
  grid?: number;
  /** States kept after each swing. */
  beam?: number;
}

/** A small beam search over press and release times. Returns every surviving plan it finished. */
export function searchPlans(spec: SystemSpec, lane: number, w: number, o: SearchOptions = {}): Plan[] {
  const every = Math.round((o.grid ?? 0.1) / DT);
  const plans: Plan[] = [];
  let front = [{ s: enter(spec, lane, w), bodies: [] as number[] }];
  const probe = transitSim.clone(front[0]!.s);
  for (let swing = 1; swing <= (o.swings ?? 2); swing++) {
    const next: Array<{ s: TransitState; bodies: number[] }> = [];
    for (const { s, bodies } of front) {
      while (s.outcome === null && s.t < 60) {
        // Tap the anchor from here.
        transitSim.copyInto(probe, s);
        transitSim.step(probe, HOLD);
        if (probe.tethers > s.tethers) {
          const body = probe.tBody;
          const held = transitSim.clone(probe);
          for (let k = 0; held.outcome === null; k++) {
            if (k % every === 0) {
              transitSim.copyInto(probe, held);
              transitSim.step(probe, COAST);
              const after = transitSim.clone(probe);
              coast(probe);
              if (survived(probe)) {
                plans.push({ gain: probe.w - w, swings: swing, bodies: [...bodies, body], exitBearing: probe.exitBearing, damage: probe.damageTaken });
              }
              next.push({ s: after, bodies: [...bodies, body] });
            }
            const count = held.tethers;
            transitSim.step(held, HOLD);
            if (held.tethers !== count || held.tSweep >= 3 * Math.PI - 0.1) break;
          }
        }
        for (let k = 0; k < every && s.outcome === null; k++) transitSim.step(s, COAST);
      }
    }
    next.sort((a, b) => b.s.w - a.s.w);
    front = next.slice(0, o.beam ?? 12);
  }
  return plans;
}
