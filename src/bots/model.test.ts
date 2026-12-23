import { describe, expect, it } from 'vitest';
import type { TransitState } from '@/contracts';
import { makeRng } from '@/core/prng';
import { TRANSIT_FIXTURES, transitSim } from '@/sim/transit';
import type { SimState } from '@/sim/transit/state';
import { BALANCE } from '@/sim/transit/test-kit';
import { blankShip, End, FlightModel } from './model';

const COAST = { anchor: false, steer: 0, boost: false, reel: 0 };

/** Presses and lifts the button at random, in the sim and in the model, until something ends the flight. */
function compare(name: keyof typeof TRANSIT_FIXTURES, seed: number, model: FlightModel) {
  const rng = makeRng(seed);
  const { spec } = TRANSIT_FIXTURES[name];
  const w = rng.pick([0.12, 0.3, 0.8, 1.6, 3.4]);
  const lane = rng.int(0, 2);
  const sim = transitSim.create(spec, { lane, w }, BALANCE.ship, BALANCE.run.start, BALANCE);
  const ship = model.shipFrom(sim, blankShip());
  const input = { ...COAST };
  const hurt = (s: TransitState) => s.damageTaken > 0 || s.outcome === 'swallowed';

  const agree = (where: string) => {
    const label = `${name} seed ${seed} ${where} tick ${sim.tick}`;
    expect(ship.tick, label).toBe(sim.tick);
    const state = sim as SimState;
    expect(ship.earned, `${label} earned`).toBeCloseTo(state.dwEarned, 6);
    expect(ship.sweepBody, `${label} sweepBody`).toBe(state.sweepBody);
    for (const key of ['x', 'y', 'px', 'py', 'heat'] as const) {
      expect(ship[key], `${label} ${key}`).toBeCloseTo(sim[key], 6);
    }
  };

  for (let swings = 0; swings < 12; swings++) {
    const press = ship.tick + rng.int(1, 900);
    const lift = press + rng.int(1, 500);
    input.reel = rng.pick([-1, 0, 1]);
    const end = model.coast(ship, press, lift);
    Object.assign(ship, model.at);
    input.anchor = false;
    while (sim.outcome === null && !hurt(sim) && sim.tick < ship.tick) {
      input.anchor = sim.tick + 1 >= press && sim.tick + 1 < lift;
      transitSim.step(sim, input);
    }
    if (end === End.Hurt) {
      expect(sim.tick, `${name} seed ${seed} hurt`).toBe(ship.tick);
      expect(hurt(sim), `${name} seed ${seed} hurt at ${ship.tick}`).toBe(true);
      return 'hurt';
    }
    expect(hurt(sim), `${name} seed ${seed} unexpected damage at ${sim.tick}`).toBe(false);
    agree('coast');
    if (end !== End.Engaged) {
      expect(sim.outcome).toBe(
        end === End.Exited ? 'exited' : end === End.Docked ? 'docked' : null,
      );
      return 'end';
    }
    const grabTick = ship.tick + 1;
    model.swing(ship, model.holdBody, grabTick, false, input.reel);
    const last = model.holdCount - 1;
    const lets = Math.max(0, Math.min(last, lift - grabTick - 1));
    const died = last < lift - grabTick - 1 || last < 0;
    const wOut = died ? -1 : model.letGo(lets, ship);
    while (sim.outcome === null && !hurt(sim) && sim.stun === 0 && sim.tick < lift) {
      input.anchor = sim.tick + 1 < lift;
      transitSim.step(sim, input);
    }
    if (model.holdDocked && last <= lets) {
      expect(sim.outcome).toBe('docked');
      return 'end';
    }
    if (died && model.holdOverheated) {
      // The sim lets go by itself, with a stun. No plan does that, so the model stops here.
      expect(sim.stun, `${name} seed ${seed} overheat`).toBeGreaterThan(0);
      return 'end';
    }
    if (wOut < 0) {
      expect(hurt(sim), `${name} seed ${seed} hurt on tether`).toBe(true);
      return 'hurt';
    }
    expect(hurt(sim), `${name} seed ${seed} damage on tether at ${sim.tick}`).toBe(false);
    agree('release');
    expect(wOut).toBeCloseTo(sim.w, 6);
  }
  return 'end';
}

describe('the fast model flies like the sim', () => {
  let hurt = 0;
  for (const name of Object.keys(TRANSIT_FIXTURES) as Array<keyof typeof TRANSIT_FIXTURES>) {
    it(name, () => {
      const model = new FlightModel(TRANSIT_FIXTURES[name].spec, BALANCE.ship, BALANCE);
      const seen = { hurt: 0, end: 0 };
      for (let seed = 0; seed < 60; seed++) seen[compare(name, seed, model)]++;
      expect(seen.end).toBeGreaterThan(0);
      hurt += seen.hurt;
    }, 60_000);
  }
  it('and saw plenty of accidents on the way', () => expect(hurt).toBeGreaterThan(50));
});
