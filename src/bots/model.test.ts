import { describe, expect, it } from 'vitest';
import type { BodySpec, ShipStats, SystemSpec, TransitState } from '@/contracts';
import { makeRng } from '@/core/prng';
import { TRANSIT_FIXTURES, transitSim } from '@/sim/transit';
import type { SimState } from '@/sim/transit/state';
import { arena, BALANCE, launch, place } from '@/sim/transit/test-kit';
import { blankShip, End, FlightModel } from './model';

const COAST = { anchor: false, steer: 0, boost: false, reel: 0 };

/** Presses and lifts the button at random, in the sim and in the model, until something ends the flight. */
function compare(name: string, seed: number, model: FlightModel, boosts = 0) {
  const rng = makeRng(seed);
  const { spec, stats } = model;
  const w = rng.pick([0.12, 0.3, 0.8, 1.6, 3.4]);
  const lane = rng.int(0, 2);
  const res = { ...BALANCE.run.start, boost: boosts };
  const sim = transitSim.create(spec, { lane, w }, stats, res, BALANCE);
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
    const boost = ship.boost >= 1 && lift > grabTick + 1;
    model.swing(ship, model.holdBody, grabTick, boost, input.reel);
    const last = model.holdCount - 1;
    const lets = Math.max(0, Math.min(last, lift - grabTick - 1));
    const died = last < lift - grabTick - 1 || last < 0;
    const wOut = died ? -1 : model.letGo(lets, ship);
    while (sim.outcome === null && !hurt(sim) && sim.stun === 0 && sim.tick < lift) {
      input.anchor = sim.tick + 1 < lift;
      input.boost = boost && sim.tick === grabTick;
      transitSim.step(sim, input);
    }
    input.boost = false;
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
  it('with a boost on every one of the first swings', () => {
    for (const name of ['fxSunlike', 'fxBinary', 'fxEccentric', 'fxBlackHole'] as const) {
      const model = new FlightModel(TRANSIT_FIXTURES[name].spec, BALANCE.ship, BALANCE);
      for (let seed = 0; seed < 60; seed++) compare(name, seed, model, 6);
    }
  }, 60_000);
  it('on a line that lasts for seven half turns', () => {
    const stats = { ...BALANCE.ship, maxTetherAngle: 7 * Math.PI };
    for (const name of ['fxSunlike', 'fxBinary', 'fxGiant'] as const) {
      const model = new FlightModel(TRANSIT_FIXTURES[name].spec, stats, BALANCE);
      for (let seed = 0; seed < 60; seed++) compare(name, seed, model);
    }
  }, 60_000);
  it('and saw plenty of accidents on the way', () => expect(hurt).toBeGreaterThan(50));
});

const RING: BodySpec['anchor'] = { minRadius: 10, ringRadius: 100 };
const beside = (a: number, meanAnomaly0 = 0): BodySpec => ({
  ...arena({ anchor: RING }).bodies[0]!,
  orbit: { a, e: 0, argPeri: 0, meanAnomaly0, period: 1e9, dir: 1 },
});

describe('the fast model follows the sim where rings overlap', () => {
  const spec: SystemSpec = arena({ anchor: RING }, {}, [beside(45)]);
  const HELD = { ...COAST, anchor: true };

  it('a used-up body does not block the grab of the next one', () => {
    const sim = place(launch(spec), 20, -20, 0, 0.5);
    const model = new FlightModel(spec, BALANCE.ship, BALANCE);
    const ship = model.shipFrom(sim, blankShip());
    let grabbed = 0;
    // First the nearer body until its sweep runs out, then at once the other one.
    for (const body of [0, 1]) {
      expect(model.coast(ship, ship.tick + 1), `grab ${body}`).toBe(End.Engaged);
      expect(model.holdBody).toBe(body);
      Object.assign(ship, model.at);
      model.swing(ship, body, ship.tick + 1);
      if (body === 0) expect(model.holdOverheated).toBe(true);
      expect(model.letGo(model.holdCount - 1, ship)).toBeGreaterThan(0);
      while (sim.tick < ship.tick - 1) {
        transitSim.step(sim, HELD);
        grabbed += sim.events.filter((e) => e.type === 'tetherEngage').length;
      }
      expect(sim.tBody).toBe(body);
      transitSim.step(sim, COAST);
      for (const key of ['x', 'y', 'px', 'py'] as const) expect(ship[key]).toBeCloseTo(sim[key], 9);
    }
    expect(grabbed).toBe(2);
  });

  it('the list of grabs offers the next body too', () => {
    const sim = place(launch(spec), 20, -20, 0, 0.5);
    sim.sweepBody = 0;
    sim.tSweep = BALANCE.ship.maxTetherAngle;
    const model = new FlightModel(spec, BALANCE.ship, BALANCE);
    model.coast(model.shipFrom(sim, blankShip()));
    expect(model.grabCount).toBeGreaterThan(0);
    expect(model.grabs[0]!.body).toBe(1);
    expect(model.grabs[0]!.tick).toBe(1);
  });
});

describe('the fast model flies like the sim in odd corners', () => {
  const cases: Record<string, { spec: SystemSpec; stats?: Partial<ShipStats> }> = {
    // With so little sweep per visit, bodies are used up all the time.
    'crowded rings, short sweep': {
      spec: arena({ anchor: { minRadius: 10, ringRadius: 220 } }, {}, [
        { ...beside(60), anchor: { minRadius: 10, ringRadius: 220 } },
        { ...beside(60, Math.PI), anchor: { minRadius: 10, ringRadius: 220 } },
      ]),
      stats: { maxTetherAngle: 0.08 },
    },
    // Reeling in winds the ship up while the zone brakes it to a standstill.
    'braked by a spin zone': {
      spec: arena({
        anchor: { minRadius: 10, ringRadius: 150 },
        spin: { sense: 1, zoneRadius: 150, rate: 0.6 },
        orbit: { a: 60, e: 0, argPeri: 0, meanAnomaly0: 0, period: 14, dir: 1 },
      }),
      stats: { windMul: 5 },
    },
    // The moon's speed in the system changes all the time. Seed 263 also grabs again below the visit's
    // shortest line and lets it out, which costs speed in the sim.
    'moon of an eccentric planet': {
      spec: arena(
        { orbit: { a: 60, e: 0.4, argPeri: 1, meanAnomaly0: 0, period: 12, dir: 1 } },
        {},
        [
          {
            ...beside(30),
            parent: 0,
            anchor: { minRadius: 10, ringRadius: 150 },
            orbit: { a: 30, e: 0.2, argPeri: 0, meanAnomaly0: 2, period: 5, dir: 1 },
          },
        ],
      ),
      stats: { windMul: 3 },
    },
  };
  for (const [name, { spec, stats }] of Object.entries(cases)) {
    it(name, () => {
      const model = new FlightModel(spec, { ...BALANCE.ship, ...stats }, BALANCE);
      for (let seed = 0; seed < 300; seed++) compare(name, seed, model);
    }, 60_000);
  }
});
