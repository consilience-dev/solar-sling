import type { TransitPolicy, TransitSimApi, TransitState } from '@/contracts';
import { ShipMode } from '@/contracts';
import { createBrakePolicy } from '@/gen/systems/sgrA-brake';

const TUNING = {
  /** Ticks to coast before looking again when no swing is worth it. */
  lookEvery: 24,
  holdStep: 24,
  maxHold: 600,
  /** Ticks simulated after a release to see where it leads. */
  horizon: 900,
  /** Rapidity a hull pip is worth, and what a lost ship is worth. */
  damageCost: 0.4,
  lossCost: 10,
  /** Rapidity lost per radian of exit bearing beyond the free part. */
  bearingCost: 0.3,
  freeBearing: 0.5,
  dockBonus: 20,
  /** Per second of docking progress. */
  dockProgress: 4,
  /** A swing has to beat coasting by this much. */
  worthIt: 0.01,
};

/**
 * Plays the slingshot stage by trying each hold time on a copy of the state. Simple and slow next to the
 * real solver, but enough for the browser test and for demos.
 */
export function createLookaheadPilot(sim: TransitSimApi): TransitPolicy {
  let trial: TransitState | null = null;
  let holdLeft = 0;
  let coastLeft = 0;
  const input = { anchor: false, steer: 0, boost: false };

  /** Value of holding the anchor for `hold` ticks and then letting go for good. */
  function value(s: TransitState, hold: number): number {
    const copy = trial!;
    sim.copyInto(copy, s);
    let docking = 0;
    for (let i = 0; i < hold + TUNING.horizon && copy.outcome === null; i++) {
      input.anchor = i < hold;
      sim.step(copy, input);
      docking = Math.max(docking, copy.dockTimer);
      if (i === 0 && hold > 0 && copy.mode !== ShipMode.Tethered) return Number.NEGATIVE_INFINITY;
    }
    const { outcome } = copy;
    let score = copy.w - TUNING.damageCost * (copy.damageTaken - s.damageTaken);
    score += TUNING.dockProgress * docking;
    if (outcome === 'docked') score += TUNING.dockBonus;
    else if (outcome === 'exited')
      score -= TUNING.bearingCost * Math.max(0, Math.abs(copy.exitBearing) - TUNING.freeBearing);
    else if (outcome !== null) score -= TUNING.lossCost;
    return score;
  }

  return {
    reset(s) {
      trial = sim.clone(s);
      holdLeft = 0;
      coastLeft = 0;
    },
    act(s, out) {
      out.anchor = false;
      out.steer = 0;
      out.boost = false;
      if (s.mode === ShipMode.Tethered && holdLeft > 0) {
        holdLeft--;
        out.anchor = true;
        return;
      }
      if (coastLeft > 0) {
        coastLeft--;
        return;
      }
      coastLeft = TUNING.lookEvery;
      if (s.anchorWasDown || s.cooldown > 0) {
        coastLeft = 0;
        return;
      }
      let best = value(s, 0) + TUNING.worthIt;
      for (let hold = TUNING.holdStep; hold <= TUNING.maxHold; hold += TUNING.holdStep) {
        const score = value(s, hold);
        if (score === Number.NEGATIVE_INFINITY) break;
        if (score <= best) continue;
        best = score;
        holdLeft = hold;
      }
      if (holdLeft > 0) {
        coastLeft = 0;
        holdLeft--;
        out.anchor = true;
      }
    },
  };
}

/** Flies the finale with its own braking pilot, and every other system with `skilled` or by looking ahead. */
export function createDemoPilot(
  sim: TransitSimApi,
  skilled = createLookaheadPilot(sim),
): TransitPolicy {
  let pilot: TransitPolicy | null = null;
  return {
    reset(s) {
      if (s.spec.archetype === 'sgrA') {
        const braking = createBrakePolicy();
        braking.reset(s);
        pilot = braking;
        // It knows the real finale only, not the hand-made one of the browser test.
        if (braking.plan) return;
      }
      pilot = skilled;
      pilot.reset(s);
    },
    act: (s, out) => pilot!.act(s, out),
  };
}
