/** A careful beginner with shaky timing, for tests and tools. */
import type { Rng, TransitEntry, TransitState } from '@/contracts';
import { transitSim } from '@/sim/transit';
import { blankShip } from './model';
import { drain } from './search';
import { NO_INPUT, type SystemSolver } from './solver';
import type { Move } from './strategy';

export interface ShakyFlight {
  state: TransitState;
  /** True when there was a moment with no safe next move. */
  stuck: boolean;
}

/**
 * Returns a function that flies the simple strategy in the real sim. Every press and release is off by a
 * random error of up to par.simpleJitterMs, and every swing is aimed after seeing where the last one led.
 * With `corners` the errors are only ever the largest ones or none. The opening move is the same on every
 * flight, so it is worked out once.
 */
export function shakyPilot(
  solver: SystemSolver,
  entry: TransitEntry,
  gain: number,
): (rng: Rng, corners?: boolean) => ShakyFlight {
  const { par } = solver.balance;
  const { strategy, jitter, fuelPerTick } = solver.simpleStrategy(par.simpleJitterMs);
  const next = (state: TransitState, swings: number, fuel: number): Move | null => {
    const ship = solver.model.shipFrom(state, blankShip());
    return drain(strategy.choose(ship, swings, fuel, entry.w + gain));
  };
  const opening = next(solver.launch(entry), par.simpleMaxSwings, par.simpleMaxFuel);

  return (rng, corners = false) => {
    const slip = () => (corners ? jitter * rng.int(-1, 1) : rng.int(-jitter, jitter));
    const state = solver.launch(entry);
    const input = { ...NO_INPUT };
    let fuel = par.simpleMaxFuel;
    let move = opening;
    for (let swings = par.simpleMaxSwings - 1; ; swings--) {
      if (move === null) return { state, stuck: true };
      const turnEnd = state.tick + (move.turn?.ticks ?? 0);
      fuel -= (move.turn?.ticks ?? 0) * fuelPerTick;
      const press = Math.max(turnEnd + 1, (move.swing?.press ?? Infinity) + slip());
      const release = Math.max(press + 1, (move.swing?.release ?? Infinity) + slip());
      while (state.outcome === null && state.tick + 1 <= release) {
        const tick = state.tick + 1;
        input.steer = tick <= turnEnd ? move.turn!.steer : 0;
        input.anchor = tick >= press && tick < release;
        transitSim.step(state, input);
      }
      if (state.outcome !== null || move.swing === null) return { state, stuck: false };
      move = next(state, swings, fuel);
    }
  };
}
