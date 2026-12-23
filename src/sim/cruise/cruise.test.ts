import { describe, expect, it } from 'vitest';
import { type BalanceConfig, DEFAULT_BALANCE } from '@/contracts/balance';
import type { CruiseHazard, CruiseInput, CruiseState, LegSpec } from '@/contracts/cruise';
import type { GameEvent, GameEventType } from '@/contracts/events';
import type { Resources, ShipStats } from '@/contracts/run';
import { C_CU, DT, SHIP_RADIUS_CU } from '@/contracts/units';
import { cosh, sinh, tanh } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import { cruise } from '../index';
import { cruiseSim, fxCore, fxFork, fxHazards, fxStraight, HazardFlag, RingState } from './index';
import type { Hazard, Leg } from './leg';
import { type CruiseSimState, Graze } from './state';

const { clone, copyInto, create, hash, result, step } = cruiseSim;
/** The default rules, but with hunger on. */
const balance: BalanceConfig = {
  ...DEFAULT_BALANCE,
  hunger: { ...DEFAULT_BALANCE.hunger, starveMode: 'death', starveRefill: 0 },
};
const COAST: CruiseInput = { yaw: 0, pitch: 0, boost: false };
const MAX_TICKS = 120 * 200;
const { steerRate, steerMassK, steerResponse } = balance.cruise;

interface Setup {
  bearing?: number;
  w?: number;
  target?: number;
  res?: Partial<Resources>;
  stats?: Partial<ShipStats>;
  rules?: BalanceConfig;
}

/** For checking formulas that flow would otherwise scale. */
const NO_FLOW: BalanceConfig = {
  ...balance,
  cruise: { ...balance.cruise, flowHungerMul: 1, flowPickupMul: 1 },
};

function launch(leg: LegSpec, setup: Setup = {}): CruiseState {
  const { bearing = 0, w = 1, target = leg.destinations[0]!.nodeId } = setup;
  return create(
    leg,
    { bearing, w, targetNode: target },
    { ...balance.ship, ...setup.stats },
    { ...balance.run.start, ...setup.res },
    setup.rules ?? balance,
  );
}

/** Steps until the leg ends (or `ticks` pass) and returns every event on the way. */
function fly(s: CruiseState, input: CruiseInput = COAST, ticks = MAX_TICKS): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks && s.outcome === null; i++) {
    step(s, input);
    events.push(...s.events);
  }
  return events;
}

const ofType = <T extends GameEventType>(events: GameEvent[], type: T) =>
  events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

const withHazards = (...hazards: Hazard[]): LegSpec => ({ ...fxStraight, hazards });

/** Moves the ship so that the next tick, flown straight ahead, starts at (x, y, z). */
function place(s: CruiseState, x: number, y: number, z: number): void {
  s.x = x;
  s.y = y;
  s.z = z;
}

const tickLength = (w: number): number =>
  C_CU * (balance.cruise.speedFloor + (1 - balance.cruise.speedFloor) * tanh(w)) * DT;

const ROGUE = {
  kind: 'rogue',
  body: 'planet',
  x: 0,
  y: 0,
  z: 1000,
  radius: 40,
  damage: 1,
  flybyRadius: 120,
  flybyDw: 0.1,
} as const;

it('is exported from the sim barrel', () => {
  expect(cruise.cruiseSim).toBe(cruiseSim);
});

describe('heading (invariant 1)', () => {
  it('stays a unit vector inside the forward cone under any steering', () => {
    const rng = makeRng(7);
    for (const bearing of [-3, -1.35, 0, 1.35, 1.6]) {
      const s = launch(fxStraight, { bearing, res: { fuel: 1e6 }, stats: { steerRateMul: 4 } });
      const input = { yaw: 0, pitch: 0, boost: false };
      for (let i = 0; i < 4000 && s.outcome === null; i++) {
        if (i % 60 === 0) {
          input.yaw = rng.range(-2, 2);
          input.pitch = rng.range(-2, 2);
        }
        step(s, input);
        expect(Math.abs(s.nx * s.nx + s.ny * s.ny + s.nz * s.nz - 1)).toBeLessThan(1e-12);
        expect(s.nz).toBeGreaterThanOrEqual(0.2);
      }
    }
  });

  it('turns toward +x with yaw and +y with pitch, at the full rate once settled', () => {
    const w = 1;
    const omega = steerRate / (1 + steerMassK * w);
    const settled = Math.round((16 * steerResponse) / DT);
    const right = launch(fxStraight, { w });
    fly(right, { yaw: 1, pitch: 0, boost: false }, settled);
    const before = Math.atan2(right.nx, right.nz);
    step(right, { yaw: 1, pitch: 0, boost: false });
    expect(Math.atan2(right.nx, right.nz) - before).toBeCloseTo(omega * DT, 6);
    expect(right.ny).toBe(0);
    const up = launch(fxStraight, { w });
    fly(up, { yaw: 0, pitch: 1, boost: false }, settled);
    expect(up.ny).toBeGreaterThan(0.1);
    expect(up.nx).toBeCloseTo(0, 12);
  });

  it('eases into a turn and glides out of it', () => {
    const s = launch(fxStraight) as CruiseSimState;
    const omega = steerRate / (1 + steerMassK);
    const response = Math.round(steerResponse / DT);
    fly(s, { yaw: 1, pitch: 0, boost: false }, response);
    expect(s.yawRate / omega).toBeCloseTo(1 - Math.exp((-response * DT) / steerResponse), 9);
    const { yawRate, nx } = s;
    fly(s, COAST, response);
    expect(s.yawRate / yawRate).toBeCloseTo(Math.exp((-response * DT) / steerResponse), 9);
    expect(s.nx).toBeGreaterThan(nx);
    // The glide ends, and from then on the course is exactly straight.
    fly(s, COAST, 20 * response);
    expect(s.yawRate).toBe(0);
    const heading = [s.nx, s.ny, s.nz];
    fly(s, COAST, 10);
    expect([s.nx, s.ny, s.nz]).toEqual(heading);
  });

  it('never jerks: the turn rate changes a little per tick, also around a dodge', () => {
    const s = launch(fxStraight) as CruiseSimState;
    const omega = steerRate / (1 + steerMassK);
    const limit = 2 * omega * (1 - Math.exp(-DT / steerResponse)) + 1e-9;
    let last = 0;
    for (let i = 0; i < 400; i++) {
      step(s, { yaw: i % 100 < 50 ? 1 : -1, pitch: 0, boost: false, dodge: i === 120 });
      expect(Math.abs(s.yawRate - last)).toBeLessThanOrEqual(limit);
      last = s.yawRate;
    }
  });

  it('limits diagonal input to full deflection', () => {
    const s = launch(fxStraight) as CruiseSimState;
    fly(s, { yaw: 1, pitch: 1, boost: false }, 400);
    const omega = steerRate / (1 + steerMassK);
    expect(Math.sqrt(s.yawRate ** 2 + s.pitchRate ** 2)).toBeCloseTo(omega, 6);
  });
});

describe('coasting on a matching bearing (invariant 2)', () => {
  const cases = [
    { name: 'fxStraight', leg: fxStraight, bearings: [0] },
    { name: 'fxFork', leg: fxFork, bearings: [-0.2, 0, 0.2] },
    { name: 'fxCore', leg: fxCore, bearings: [-0.08, 0.08] },
  ];
  for (const { name, leg, bearings } of cases) {
    it.each(bearings)(`${name} at bearing %f`, (bearing) => {
      const s = launch(leg, { bearing });
      fly(s);
      expect(s.outcome).toBe('arrived');
      expect(s.arrivedNode).toBe(leg.destinations[bearings.indexOf(bearing)]!.nodeId);
      // The ship starts level, so the destination's height is all it can miss by.
      const height = leg.destinations[bearings.indexOf(bearing)]!.y;
      expect(Math.abs(s.missDistance - Math.abs(height))).toBeLessThan(1);
      expect(s.towed).toBe(false);
      expect(s.damageTaken).toBe(0);
    });
  }
});

describe('clocks (invariants 3 and 4)', () => {
  it.each([0.12, 0.5, 1, 3, 3.6])('match the closed form at w = %f', (w) => {
    const s = launch(fxStraight, { w, res: { snacks: 100 }, rules: NO_FLOW });
    fly(s);
    const { legLy, tauStarYears } = fxStraight;
    const years = legLy / sinh(w);
    expect(Math.abs(s.shipYears / years - 1)).toBeLessThan(1e-6);
    expect(Math.abs(s.galaxyYears / (legLy / tanh(w)) - 1)).toBeLessThan(1e-6);
    expect(Math.abs(s.rationsUsed / (years / tauStarYears) - 1)).toBeLessThan(1e-6);
    expect(s.res.snacks).toBeCloseTo(100 - s.rationsUsed, 9);
  });

  it('applies the hunger multiplier', () => {
    const s = launch(fxStraight, { stats: { hungerMul: 0.5 }, rules: NO_FLOW });
    fly(s);
    expect(s.rationsUsed).toBeCloseTo((0.5 * s.shipYears) / fxStraight.tauStarYears, 12);
  });

  it('warns once when snacks run low and ends the run when they run out', () => {
    const s = launch(fxStraight, { w: 0.12, res: { snacks: 2 } });
    const events = fly(s);
    expect(ofType(events, 'snacksLow')).toHaveLength(1);
    expect(ofType(events, 'death')).toEqual([{ type: 'death', cause: 'starved' }]);
    expect(s.outcome).toBe('starved');
    expect(result(s).outcome).toBe('starved');
    expect(s.res.snacks).toBe(0);
  });
});

describe('hazards (invariant 5)', () => {
  /** The same hazard on the axis, and moved until its edge misses the hull by one ship radius. */
  const twins = (hazard: CruiseHazard) => {
    const hit = launch(withHazards(hazard));
    const x = hazard.radius + 2 * SHIP_RADIUS_CU;
    const near = launch(withHazards({ ...hazard, x }));
    return { hit, near, hitEvents: fly(hit), nearEvents: fly(near) };
  };

  it('debris: one hit, half the speed loss, consumed', () => {
    const { hit, near, hitEvents, nearEvents } = twins({
      kind: 'debris',
      x: 0,
      y: 0,
      z: 1000,
      radius: 10,
      damage: 2,
    });
    expect(ofType(hitEvents, 'damage')).toEqual([
      { type: 'damage', amount: 2, cause: 'debris', hull: balance.run.start.hull - 2 },
    ]);
    expect(hit.w).toBeCloseTo(1 - balance.cruise.crashWLoss / 2, 12);
    expect(hit.hazardFlag[0]).toBe(HazardFlag.Spent);
    expect(ofType(nearEvents, 'damage')).toHaveLength(0);
    // A pass just outside costs nothing. It is a near miss, and what that pays is tested under 'near miss'.
    expect(near.w).toBeGreaterThanOrEqual(1);
    expect(near.hazardFlag[0]).toBe(HazardFlag.Fresh);
  });

  it('rogue body: one hit even dead centre, and the ship gets past', () => {
    const { hit, near, hitEvents, nearEvents } = twins(ROGUE);
    expect(ofType(hitEvents, 'damage')).toEqual([
      { type: 'damage', amount: 1, cause: 'rogue', hull: balance.run.start.hull - 1 },
    ]);
    expect(hit.w).toBeCloseTo(1 - balance.cruise.crashWLoss, 12);
    expect(hit.outcome).toBe('arrived');
    expect(ofType(nearEvents, 'damage')).toHaveLength(0);
    expect(near.w).toBeGreaterThan(1);
  });

  it('dust: heats to one hull pip, scaled by speed and the deflector', () => {
    const w = 1;
    const radius = 100;
    const seconds = (2 * radius) / (tickLength(w) / DT);
    const heatRate = 1.2 / (seconds * Math.sqrt(cosh(w)));
    const dust: CruiseHazard = { kind: 'dust', x: 0, y: 0, z: 1000, radius, heatRate };
    const { hit, hitEvents, near, nearEvents } = twins(dust);
    expect(ofType(hitEvents, 'heatWarning').map((e) => e.level)).toEqual([0.5, 0.8]);
    expect(ofType(hitEvents, 'damage').map((e) => e.cause)).toEqual(['dust']);
    expect(hit.heat).toBe(0);
    expect(near.damageTaken).toBe(0);
    expect(ofType(nearEvents, 'heatWarning')).toHaveLength(0);

    const deflected = launch(withHazards(dust), { stats: { dustMul: 0.5 } });
    fly(deflected);
    expect(deflected.damageTaken).toBe(0);
  });

  it('dark cloud: drags while inside, never below the floor', () => {
    const cloud: CruiseHazard = { kind: 'darkCloud', x: 0, y: 0, z: 1000, radius: 100, dragK: 0.1 };
    const { hit, near } = twins(cloud);
    const seconds = 200 / (tickLength(0.92) / DT);
    expect(hit.w).toBeCloseTo(1 - 0.1 * seconds, 2);
    expect(near.w).toBe(1);

    const stuck = launch(withHazards({ ...cloud, dragK: 50 }), { res: { snacks: 100 } });
    fly(stuck);
    expect(stuck.w).toBe(balance.run.minW);
  });

  it.each([120, 200, 400])(
    'a dead-centre hit on a rogue body of radius %i is one crash',
    (radius) => {
      const s = launch(withHazards({ ...ROGUE, z: 2000, radius, flybyRadius: radius + 80 }));
      expect(ofType(fly(s), 'damage')).toHaveLength(1);
      expect(s.w).toBeCloseTo(1 - balance.cruise.crashWLoss, 12);
      expect(s.outcome).toBe('arrived');
    },
  );

  it('spends a bumper instead of hull', () => {
    const s = launch(withHazards(ROGUE), { stats: { bumpers: 1 } });
    const events = fly(s);
    expect(ofType(events, 'bumper')).toEqual([{ type: 'bumper', cause: 'rogue' }]);
    expect(s.damageTaken).toBe(0);
    expect(s.bumpersLeft).toBe(0);
  });

  it('does not hurt twice while invulnerable', () => {
    const rock = { kind: 'debris', x: 0, y: 0, radius: 10, damage: 1 } as const;
    const s = launch(withHazards({ ...rock, z: 1000 }, { ...rock, z: 1040 }, { ...rock, z: 2000 }));
    expect(ofType(fly(s), 'damage')).toHaveLength(2);
  });

  it('ends the run when the hull is gone', () => {
    const s = launch(withHazards({ ...ROGUE, damage: 3 }), { res: { hull: 2 } });
    const events = fly(s);
    expect(s.outcome).toBe('destroyed');
    expect(s.res.hull).toBe(0);
    expect(events.at(-1)).toEqual({ type: 'death', cause: 'hull' });
  });

  it('fxHazards touches the ship with every kind', () => {
    const s = launch(fxHazards);
    const events = fly(s);
    expect(new Set(ofType(events, 'damage').map((e) => e.cause))).toEqual(
      new Set(['dust', 'debris', 'rogue']),
    );
    expect(ofType(events, 'heatWarning').length).toBeGreaterThan(0);
    expect(s.damageTaken).toBe(3);
    expect(s.outcome).toBe('arrived');
  });
});

describe('drifting hazards', () => {
  const rock: Hazard = { kind: 'debris', x: 0, y: 0, z: 1000, radius: 10, damage: 1 };
  const secondsTo = (z: number) => z / (tickLength(1) / DT);

  it('are hit where they are now, not where they started', () => {
    // Starts 300 cu to the side and reaches the axis together with the ship.
    const crossing = launch(withHazards({ ...rock, x: 300, vx: -300 / secondsTo(1000) }));
    expect(ofType(fly(crossing), 'damage')).toHaveLength(1);
    // Starts on the axis and is gone by then.
    const leaving = launch(withHazards({ ...rock, vy: 100 / secondsTo(1000) }));
    expect(ofType(fly(leaving), 'damage')).toHaveLength(0);
    // Runs away from the ship at half its speed, so it is caught at twice the distance.
    const fleeing = launch(withHazards({ ...rock, vz: 0.5 * (tickLength(1) / DT) }));
    while (fleeing.damageTaken === 0 && fleeing.outcome === null) step(fleeing, COAST);
    expect(fleeing.z).toBeGreaterThan(1970);
    expect(fleeing.z).toBeLessThan(2000);
  });

  it('can be smashed', () => {
    const s = launch(withHazards({ ...rock, x: 200, z: 38, vx: (70 - 200) / secondsTo(38) }));
    fly(s, { yaw: 1, pitch: 0, boost: false, dodge: true }, 60);
    expect(s.demolished).toBe(1);
    expect(s.damageTaken).toBe(0);
  });

  it('give a flyby at the plane where the ship really passes them', () => {
    const z = 1000;
    const vz = -40;
    const meeting = z / (tickLength(1) / DT - vz);
    const moving: Hazard = { ...ROGUE, x: 200, z, vz, vx: (60 - 200) / meeting };
    const s = launch(withHazards(moving));
    const events = ofType(fly(s), 'flyby');
    expect(events).toHaveLength(1);
    const { flybyDw, radius, flybyRadius } = ROGUE;
    const closeness = 1 - (60 - radius) / (flybyRadius - radius);
    expect(events[0]!.dw).toBeCloseTo(flybyDw * (0.4 + 0.6 * closeness), 6);
  });

  it('push the ship aside once when a rogue body runs into it', () => {
    const s = launch(withHazards({ ...ROGUE, z: 1500, vz: -60 } as Hazard));
    expect(ofType(fly(s), 'damage')).toHaveLength(1);
    expect(s.outcome).toBe('arrived');
  });
});

describe('an empty pantry', () => {
  const rules = (starveMode: BalanceConfig['hunger']['starveMode']): BalanceConfig => {
    const hunger = { ...balance.hunger, starveMode, starveRefill: 1 };
    return { ...balance, hunger };
  };
  const hungry = (starveMode: BalanceConfig['hunger']['starveMode'], hull = 4) => {
    const s = launch(fxStraight, {
      w: 0.12,
      res: { snacks: 1, hull },
      rules: rules(starveMode),
    });
    return { s, events: fly(s) };
  };

  it('does nothing when hunger is off, and food is not used at all', () => {
    const { s, events } = hungry('off');
    expect(s.outcome).toBe('arrived');
    expect(s.res).toMatchObject({ snacks: 1, hull: 4 });
    expect(s.rationsUsed).toBe(0);
    expect(ofType(events, 'snacksLow')).toHaveLength(0);
    // Not even a tow takes any, and an empty pantry is fine.
    const missed = launch(fxStraight, { bearing: 1, res: { snacks: 0 }, rules: rules('off') });
    fly(missed);
    expect(missed).toMatchObject({ outcome: 'arrived', towed: true, rationsUsed: 0 });
  });

  it('costs hull and refills when set to hull', () => {
    const { s } = hungry('hull', 9);
    expect(s.outcome).toBe('arrived');
    const lost = 9 - s.res.hull;
    expect(lost).toBe(Math.floor(s.rationsUsed));
    expect(s.damageTaken).toBe(lost);
    expect(s.res.snacks).toBeGreaterThan(0);
    expect(hungry('hull', 2).s.outcome).toBe('destroyed');
  });

  it('ends the run when set to death', () => {
    expect(hungry('death').s.outcome).toBe('starved');
  });
});

describe('plane crossings (invariant 6)', () => {
  /** Tilted so that lateral position changes visibly within the tick. */
  function crossing(ringOffset: number): CruiseState {
    const bearing = 1.2;
    const start = 1000;
    const slope = Math.tan(bearing);
    // The plane sits 10% into the tick, so the end-of-tick position is about 1 cu further out.
    const planeZ = start + 0.1 * tickLength(1) * Math.cos(bearing);
    const atPlane = (planeZ - start) * slope;
    const { ringRadius } = fxStraight;
    const leg: LegSpec = {
      ...fxStraight,
      destinations: [
        { ...fxStraight.destinations[0]!, rings: [atPlane - ringRadius + ringOffset, 0, planeZ] },
      ],
    };
    const s = launch(leg, { bearing });
    place(s, 0, 0, start);
    step(s, COAST);
    return s;
  }

  it('judges a ring where the path meets its plane', () => {
    const passed = crossing(0.01);
    expect(passed.ringState[0]).toBe(RingState.Passed);
    // The end-of-tick position is outside, so using it would have said "missed".
    expect(passed.x - passed.leg.destinations[0]!.rings[0]!).toBeGreaterThan(fxStraight.ringRadius);
    expect(crossing(-0.01).ringState[0]).toBe(RingState.Missed);
  });

  it('counts clean rings of the chosen destination, then of the one reached', () => {
    const at = (nodeId: number, x: number, rings: number[]) => ({
      nodeId,
      x,
      y: 0,
      captureRadius: 220,
      rings,
    });
    const chosen = at(1, 800, [0, 0, 1000]);
    const reached = at(2, 0, [0, 0, 2000, 0, 0, 3000]);
    const s = launch({ ...fxStraight, destinations: [chosen, reached] }, { target: 1 });
    while (s.z < 5000) step(s, COAST);
    expect(s.cleanRings).toBe(1);
    const copy = clone(s);
    fly(s);
    expect(s).toMatchObject({ arrivedNode: 2, cleanRings: 2 });
    // The counts travel with copies of the state.
    const restored = launch(fxFork);
    copyInto(restored, copy);
    fly(restored);
    expect(restored.cleanRings).toBe(2);
    expect(hash(restored)).toBe(hash(s));
  });

  it('uses the tighter radius for the last ring only', () => {
    const rings = [40, 0, 4000, 40, 0, 5000];
    const destinations = [{ ...fxStraight.destinations[0]!, rings }];
    const s = launch({ ...fxStraight, destinations, lastRingRadius: 35 } as Leg);
    fly(s);
    expect([...s.ringState]).toEqual([RingState.Passed, RingState.Missed]);
  });

  it('measures the arrival miss on the far plane', () => {
    const s = launch(fxStraight, { bearing: 0.03 });
    fly(s);
    expect(s.z).toBe(fxStraight.length);
    expect(s.missDistance).toBeCloseTo(fxStraight.length * Math.tan(0.03), 6);
  });
});

describe('near miss', () => {
  const ROCK = { kind: 'debris', x: 0, y: 0, z: 1000, radius: 10, damage: 1 } as const;
  /** Contact is at radius + ship radius = 12 cu. The margin beyond it is 18 cu and a scrape pays 0.025. */
  const pay = (gap: number) => 0.025 * (0.4 + 0.6 * (1 - gap / 18));
  const pass = (...rocks: Hazard[]) => {
    const s = launch(withHazards(...rocks));
    return { s, events: fly(s) };
  };

  it('pays for shaving a rock, more the closer, and readies the dodge', () => {
    const skin = pass({ ...ROCK, x: 13 });
    const edge = pass({ ...ROCK, x: 29 });
    expect(ofType(skin.events, 'flyby')).toEqual([{ type: 'flyby', hazard: 0, dw: pay(1) }]);
    expect(ofType(edge.events, 'flyby')).toHaveLength(1);
    expect(ofType(edge.events, 'flyby')[0]!.dw).toBeCloseTo(pay(17), 12);
    expect(skin.s.w).toBeCloseTo(1 + pay(1), 12);
    expect(ofType(skin.events, 'dodgeReset')).toHaveLength(1);
    expect(ofType(skin.events, 'damage')).toHaveLength(0);
    expect(skin.s.hazardFlag[0]).toBe(HazardFlag.Fresh);
  });

  it('pays nothing for a wide pass or for a hit', () => {
    const wide = pass({ ...ROCK, x: 31 });
    expect(ofType(wide.events, 'flyby')).toHaveLength(0);
    expect(wide.s.w).toBe(1);
    const hit = pass({ ...ROCK, x: 11 });
    expect(ofType(hit.events, 'damage')).toHaveLength(1);
    expect(ofType(hit.events, 'flyby')).toHaveLength(0);
  });

  it('pays nothing while the ship is still shielded after a crash', () => {
    const { events } = pass(ROCK, { ...ROCK, x: 13, z: 1060 });
    expect(ofType(events, 'damage')).toHaveLength(1);
    expect(ofType(events, 'flyby')).toHaveLength(0);
  });

  it('pays nothing during a dash, when touching the rock would have smashed it', () => {
    // The dash carries the ship sideways under the rock, which hangs 13 cu above where it crosses z = 20.
    const { dodgeDistance, dodgeSeconds } = balance.cruise;
    const x = ((dodgeDistance / dodgeSeconds) * 20) / (tickLength(1) / DT);
    const s = launch(withHazards({ ...ROCK, x, y: 13, z: 20 }));
    const events = fly(s, { yaw: 1, pitch: 0, boost: false, dodge: true }, 1);
    events.push(...fly(s, COAST, Math.round(balance.cruise.dodgeRamSeconds / DT) - 2));
    expect(s.z).toBeGreaterThan(20);
    expect(ofType(events, 'demolish')).toHaveLength(0);
    expect(ofType(events, 'flyby')).toHaveLength(0);
  });

  it('pays a leg no more than 0.06 in all, and readies the dodge even then', () => {
    const rocks = Array.from({ length: 6 }, (_, i) => ({ ...ROCK, x: 13, z: 1000 + 400 * i }));
    const { s, events } = pass(...rocks);
    const paid = ofType(events, 'flyby').map((e) => e.dw);
    // Two scrapes in full, the rest of the allowance for the third, nothing for the last three.
    expect(paid).toHaveLength(3);
    expect(paid[1]).toBeCloseTo(pay(1), 12);
    expect(paid[2]).toBeCloseTo(0.06 - 2 * pay(1), 12);
    expect(s.w).toBeCloseTo(1.06, 12);
    expect(ofType(events, 'dodgeReset')).toHaveLength(6);
  });

  it('survives clone and copyInto, and shows in the hash', () => {
    const s = launch(withHazards({ ...ROCK, x: 13 }));
    const fresh = clone(s);
    fly(s, COAST, Math.round(1100 / tickLength(1)));
    const copy = clone(s) as CruiseSimState;
    expect(copy._grazed[0]).toBe(1);
    expect(copy._grazePaid).toBeCloseTo(pay(1), 12);
    expect(hash(copy)).toBe(hash(s));
    copy._grazePaid = 0;
    expect(hash(copy)).not.toBe(hash(s));
    copyInto(fresh, s);
    expect(hash(fresh)).toBe(hash(s));
    expect((fresh as CruiseSimState)._grazed).not.toBe((s as CruiseSimState)._grazed);
  });

  it('measures the gap to where a drifting rock is when the ship passes it', () => {
    const vx = 5;
    const seconds = ROCK.z / (tickLength(1) / DT);
    const { events } = pass({ ...ROCK, x: 13 - vx * seconds, vx });
    expect(ofType(events, 'flyby')).toHaveLength(1);
    expect(ofType(events, 'flyby')[0]!.dw).toBeCloseTo(pay(1), 3);
  });

  it('pays nothing for a pass that is still closing and ends in a hit', () => {
    // Flying at 45 degrees, the ship is 13 cu from the rock's centre as it crosses the rock's plane, which
    // is 1 cu clear, but its line runs 13 / sqrt(2) = 9.2 cu from the centre, so it hits a moment later.
    const s = launch(withHazards({ ...ROCK, x: 1013 }), { bearing: Math.PI / 4 });
    const events = fly(s);
    expect(ofType(events, 'damage')).toHaveLength(1);
    expect(ofType(events, 'flyby')).toHaveLength(0);
    expect(ofType(events, 'dodgeReset')).toHaveLength(0);
  });

  it('judges a slanted pass when the two start to part, by the closest the ship came', () => {
    // 24 cu apart in the plane, but the line runs 24 / sqrt(2) = 17 cu from the centre: 5 cu of clearance,
    // reached 12 cu beyond the plane.
    const s = launch(withHazards({ ...ROCK, x: 1024 }), { bearing: Math.PI / 4 });
    const crossing = fly(s, COAST, Math.ceil(ROCK.z / (tickLength(1) * Math.SQRT1_2)) + 1);
    expect(s.z).toBeGreaterThan(ROCK.z);
    expect(s.z).toBeLessThan(ROCK.z + 6);
    expect(ofType(crossing, 'flyby')).toHaveLength(0);
    expect((s as CruiseSimState)._grazed[0]).toBe(Graze.Closing);
    const twin = clone(s);
    const parting = fly(s);
    expect(ofType(parting, 'damage')).toHaveLength(0);
    expect(ofType(parting, 'flyby')).toHaveLength(1);
    expect(ofType(parting, 'flyby')[0]!.dw).toBeCloseTo(pay(24 * Math.SQRT1_2 - 12), 9);
    expect((s as CruiseSimState)._grazed[0]).toBe(Graze.Settled);
    fly(twin);
    expect(hash(twin)).toBe(hash(s));
  });
});

describe('flyby (invariant 7)', () => {
  const pass = (rho: number, setup?: Setup) => {
    const s = launch(withHazards({ ...ROGUE, x: rho }), setup);
    return { s, events: fly(s) };
  };

  it('pays once, and more for passing closer', () => {
    const near = ofType(pass(45).events, 'flyby');
    const far = ofType(pass(115).events, 'flyby');
    expect(near).toHaveLength(1);
    expect(far).toHaveLength(1);
    expect(near[0]!.dw).toBeCloseTo(0.1 * (0.4 + 0.6 * (1 - 5 / 80)), 12);
    expect(far[0]!.dw).toBeCloseTo(0.1 * (0.4 + 0.6 * (1 - 75 / 80)), 12);
  });

  it('pays nothing outside the ring', () => {
    const { s, events } = pass(121);
    expect(ofType(events, 'flyby')).toHaveLength(0);
    expect(s.w).toBe(1);
  });

  it('pays nothing after touching the body, although the ship slides past inside the ring', () => {
    for (const rho of [0, 0.5, 20, 41, 41.99]) {
      const { s, events } = pass(rho);
      expect(ofType(events, 'damage')).toHaveLength(1);
      expect(ofType(events, 'flyby')).toHaveLength(0);
      expect(s.hazardFlag[0]).toBe(HazardFlag.Touched);
    }
  });

  it('respects the rapidity cap', () => {
    expect(pass(45, { w: balance.run.maxW }).s.w).toBe(balance.run.maxW);
  });
});

describe('fuel (invariant 8)', () => {
  it('is not needed for steering', () => {
    const s = launch(fxStraight, { res: { fuel: 0 } });
    const events = fly(s, { yaw: 1, pitch: 0.3, boost: false }, 60);
    expect(s.nx).toBeGreaterThan(0.1);
    expect(s.res.fuel).toBe(0);
    expect(events).toEqual([]);
  });

  it('if a balance charges for it, stops at zero, says so once, and leaves the heading locked', () => {
    const cruiseRules = { ...balance.cruise, steerFuelPerSecond: 6 };
    const s = launch(fxStraight, { res: { fuel: 1 }, rules: { ...balance, cruise: cruiseRules } });
    const input = { yaw: 1, pitch: 0.3, boost: false };
    const events = fly(s, input, 300);
    expect(s.res.fuel).toBe(0);
    expect(ofType(events, 'fuelEmpty')).toHaveLength(1);
    const { nx, ny, nz } = s;
    fly(s, input);
    expect([s.nx, s.ny, s.nz]).toEqual([nx, ny, nz]);
    expect(s.res.fuel).toBe(0);
  });
});

describe('boost, pickups and rings', () => {
  it('fires one charge per press and never above the cap', () => {
    const s = launch(fxStraight, { res: { boost: 2 } });
    const press = { yaw: 0, pitch: 0, boost: true };
    fly(s, press, 10);
    expect(s.res.boost).toBe(1);
    expect(s.w).toBeCloseTo(1 + balance.ship.boostDw, 12);
    fly(s, COAST, 1);
    s.w = balance.run.maxW;
    fly(s, press, 1);
    expect(s.res.boost).toBe(0);
    expect(s.w).toBe(balance.run.maxW);
    fly(s, COAST, 1);
    expect(ofType(fly(s, press, 1), 'boost')).toHaveLength(0);
  });

  it('surges ahead after a boost and settles again', () => {
    const rules = {
      ...balance,
      cruise: { ...balance.cruise, boostSurge: 0.6, boostSurgeSeconds: 0.8 },
    };
    const flat = { ...rules, cruise: { ...rules.cruise, boostSurge: 0 } };
    const speeds = (use: BalanceConfig, ...boosts: number[]) => {
      const s = launch(fxStraight, { res: { boost: 3 }, rules: use });
      return Array.from({ length: 300 }, (_, i) => {
        const { z } = s;
        step(s, { ...COAST, boost: boosts.includes(i) });
        return s.z - z;
      });
    };
    const base = speeds(flat, 0);
    const factor = speeds(rules, 0).map((d, i) => d / base[i]!);
    const end = Math.round(0.8 / DT);
    expect(factor[0]).toBeCloseTo(1.6, 9);
    expect(factor[end / 2]).toBeCloseTo(1.3, 9);
    expect(factor[end]).toBeCloseTo(1, 9);
    // A second boost starts it over instead of adding to it.
    const again = speeds(flat, 0, 48);
    const twice = speeds(rules, 0, 48).map((d, i) => d / again[i]!);
    expect(twice[48]).toBeCloseTo(1.6, 9);
    expect(Math.max(...twice)).toBeLessThan(1.61);
  });

  it('keeps the clocks true to the way flown during a surge', () => {
    const s = launch(fxStraight);
    fly(s, { ...COAST, boost: true }, 60);
    const share = s.z / fxStraight.length;
    const beta = tanh(1 + balance.ship.boostDw);
    expect(s.galaxyYears).toBeCloseTo((share * fxStraight.legLy) / beta, 9);
  });

  it('pays whole units, at least one', () => {
    const amounts = [0.2, 2.4, 2.5, 7];
    const pickups = amounts.map((amount, id) => {
      return { id, kind: 'scrap' as const, amount, x: 0, y: 0, z: 1000 + 200 * id };
    });
    const s = launch({ ...fxStraight, pickups });
    expect(ofType(fly(s), 'pickup').map((e) => e.amount)).toEqual([1, 2, 3, 7]);
    expect(s.collected.scrap).toBe(13);
  });

  it('collects within reach, once, up to capacity', () => {
    const reach = balance.ship.pickupRadius * balance.cruise.pickupRadiusScale + SHIP_RADIUS_CU;
    const leg: LegSpec = {
      ...fxStraight,
      pickups: [
        { id: 0, kind: 'fuel', amount: 50, x: 0, y: 0, z: 1000 },
        { id: 1, kind: 'scrap', amount: 5, x: reach + 0.1, y: 0, z: 1500 },
        { id: 2, kind: 'scrap', amount: 7, x: 0, y: reach - 0.1, z: 2000 },
      ],
    };
    const s = launch(leg, { res: { fuel: 80 }, rules: NO_FLOW });
    const events = ofType(fly(s), 'pickup');
    expect(events.map((e) => [e.id, e.amount])).toEqual([
      [0, 20],
      [2, 7],
    ]);
    expect(s.res.fuel).toBe(balance.ship.maxFuel);
    expect(s.collected).toMatchObject({ fuel: 20, scrap: 7 });
    expect([...s.pickupTaken]).toEqual([1, 0, 1]);
    expect(s.pickupCount).toBe(2);
  });

  it('pays fuel for rings and reports quality for the destination reached', () => {
    const rings = [0, 0, 4000, 500, 0, 4500, 22, 0, 5000, 0, 20, 5500];
    const leg: LegSpec = {
      ...fxStraight,
      destinations: [
        { nodeId: 8, x: 900, y: 0, captureRadius: 220, rings: [500, 0, 4200] },
        { ...fxStraight.destinations[0]!, rings },
      ],
    };
    const s = launch(leg);
    const events = fly(s);
    expect(ofType(events, 'ringPass').map((e) => [e.destination, e.index, e.clean])).toEqual([
      [1, 0, true],
      [1, 2, false],
      [1, 3, true],
    ]);
    expect(ofType(events, 'ringMiss').map((e) => [e.destination, e.index])).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(s.res.fuel).toBe(balance.run.start.fuel + 3 + 1 + 3);
    expect(s.cleanRings).toBe(2);
    expect(events.at(-1)).toEqual({
      type: 'arrive',
      nodeId: fxStraight.destinations[0]!.nodeId,
      entryQuality: 0.75,
      missDistance: 0,
      towed: false,
    });
  });
});

describe('dodge (invariant 10)', () => {
  const { dodgeDistance, dodgeSeconds, dodgeCooldown } = balance.cruise;
  const dodge = (yaw: number, pitch: number): CruiseInput => ({
    yaw,
    pitch,
    boost: false,
    dodge: true,
  });
  const ticks = (seconds: number) => Math.round(seconds / DT);
  const sidestep = (s: CruiseState, from: { x: number; y: number; z: number }) => {
    const dx = s.x - from.x;
    const dy = s.y - from.y;
    const dz = s.z - from.z;
    const along = dx * s.nx + dy * s.ny + dz * s.nz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz - along * along);
  };

  it.each([
    [0, 1, 0],
    [0.4, -0.3, 0],
    [-1, 0.6, -0.8],
  ])('moves exactly one dodge sideways: bearing %f, stick (%f, %f)', (bearing, yaw, pitch) => {
    const s = launch(fxStraight, { bearing });
    const { x, y, z, nx, ny, nz } = s;
    // The stick stays deflected throughout, and must not steer.
    const events = fly(s, dodge(yaw, pitch), ticks(dodgeSeconds));
    expect(sidestep(s, { x, y, z })).toBeCloseTo(dodgeDistance, 6);
    expect([s.nx, s.ny, s.nz]).toEqual([nx, ny, nz]);
    expect(s.res.fuel).toBe(balance.run.start.fuel);
    const [event] = ofType(events, 'dodge');
    expect(event!.x * nx + event!.y * ny + event!.z * nz).toBeCloseTo(0, 12);
  });

  it('never moves the ship backward, even with the nose at its sideways limit', () => {
    const s = launch(fxStraight, { bearing: 1.5 });
    expect(s.nz).toBe(0.2);
    const coasting = clone(s);
    // To the right of a ship facing +x is back down the leg.
    const [event] = ofType(fly(s, dodge(1, 0), ticks(dodgeSeconds)), 'dodge');
    fly(coasting, COAST, ticks(dodgeSeconds));
    expect(event!.z).toBe(0);
    expect(s.z).toBeCloseTo(coasting.z, 9);
    expect(s.x - coasting.x).toBeCloseTo(0.2 * dodgeDistance, 6);

    // The other way is forward, and keeps its full length.
    const forward = launch(fxStraight, { bearing: 1.5 });
    fly(forward, dodge(-1, 0), ticks(dodgeSeconds));
    expect(forward.z - coasting.z).toBeCloseTo(Math.sqrt(1 - 0.2 * 0.2) * dodgeDistance, 6);
  });

  it('launches hard and lands softly', () => {
    const s = launch(fxStraight);
    const moved: number[] = [];
    for (let i = 0; i < ticks(dodgeSeconds); i++) {
      const { x } = s;
      step(s, dodge(1, 0));
      moved.push(s.x - x);
    }
    const average = dodgeDistance / moved.length;
    expect(moved[0]! / average).toBeGreaterThan(1.9);
    expect(moved.at(-1)! / average).toBeLessThan(0.1);
    for (let i = 1; i < moved.length; i++) expect(moved[i]).toBeLessThan(moved[i - 1]!);
    // Half the time covers three quarters of the way.
    const half = moved.slice(0, moved.length / 2).reduce((sum, d) => sum + d, 0);
    expect(half / dodgeDistance).toBeCloseTo(0.75, 6);
  });

  it('lets a turn under way glide out, and starts no new one', () => {
    const s = launch(fxStraight) as CruiseSimState;
    fly(s, { yaw: 1, pitch: 0, boost: false }, 60);
    const { yawRate } = s;
    fly(s, dodge(0, 1), ticks(dodgeSeconds));
    expect(s.yawRate / yawRate).toBeCloseTo(Math.exp(-dodgeSeconds / steerResponse), 6);
    expect(s.pitchRate).toBe(0);
  });

  it('goes where the stick points, and works without fuel', () => {
    const s = launch(fxStraight, { res: { fuel: 0 } });
    fly(s, dodge(0, 1), ticks(dodgeSeconds));
    expect(s.y).toBeCloseTo(dodgeDistance, 6);
    expect(s.x).toBeCloseTo(0, 9);
  });

  it('needs the stick, a fresh press, and the cooldown', () => {
    const s = launch(fxStraight);
    const count = (input: CruiseInput, n: number) => ofType(fly(s, input, n), 'dodge').length;
    expect(count(dodge(0.29, 0), 1)).toBe(0);
    count(COAST, 1);
    // Holding the button is one press.
    expect(count(dodge(0.3, 0), ticks(dodgeCooldown) + 20)).toBe(1);
    count(COAST, 1);
    expect(count(dodge(0.3, 0), 1)).toBe(1);
    count(COAST, ticks(dodgeCooldown) - 5);
    expect(count(dodge(0.3, 0), 1)).toBe(0);
    count(COAST, 10);
    expect(count(dodge(0.3, 0), 1)).toBe(1);
  });

  it('is ready again after a ring, a flyby or a demolition', () => {
    const ringLeg: LegSpec = {
      ...fxStraight,
      destinations: [{ ...fxStraight.destinations[0]!, rings: [70, 0, 60] }],
    };
    const legs: Array<[GameEventType, LegSpec]> = [
      ['ringPass', ringLeg],
      ['flyby', withHazards({ ...ROGUE, x: 130, z: 60 })],
      ['demolish', withHazards({ kind: 'debris', x: 70, y: 0, z: 38, radius: 10, damage: 1 })],
    ];
    for (const [cause, leg] of legs) {
      const s = launch(leg);
      const events = fly(s, dodge(1, 0), 1);
      while (ofType(events, cause).length === 0 && s.outcome === null)
        events.push(...fly(s, COAST, 1));
      expect(ofType(s.events, cause)).toHaveLength(1);
      expect(ofType(s.events, 'dodgeReset')).toHaveLength(1);
      expect(s.dodgeCooldown).toBe(0);
    }
  });

  it('smashes debris inside the ram window only', () => {
    const at = (z: number) =>
      launch(withHazards({ kind: 'debris', x: 70, y: 0, z, radius: 10, damage: 1 }));
    const early = at(38);
    fly(early, dodge(1, 0), 200);
    expect(early.demolished).toBe(1);
    expect(early.damageTaken).toBe(0);
    expect(early.w).toBe(1);
    expect(early.invuln).toBe(0);
    expect(early.res.scrap).toBe(balance.cruise.demolishScrap);
    expect(early.hazardFlag[0]).toBe(HazardFlag.Spent);

    const late = at(90);
    fly(late, dodge(1, 0), 200);
    expect(late.demolished).toBe(0);
    expect(late.damageTaken).toBe(1);
  });

  it('does not protect against rogue bodies', () => {
    const s = launch(withHazards({ ...ROGUE, x: 70, z: 60 }));
    fly(s, dodge(1, 0), 100);
    expect(s.damageTaken).toBe(1);
  });

  it('chains through the rocks of fxFork', () => {
    const s = launch(fxFork, { target: 2 });
    const first = fxFork.hazards.findIndex((h) => h.kind === 'debris' && h.x === 75);
    place(s, 0, -30, fxFork.hazards[first]!.z - 38);
    const events: GameEvent[] = [];
    for (let i = 0; i < 200; i++) events.push(...fly(s, i % 2 === 0 ? dodge(1, 0) : COAST, 1));
    expect(ofType(events, 'demolish').map((e) => e.hazard)).toEqual([first, first + 1, first + 2]);
    expect(s.damageTaken).toBe(0);
  });

  it('ends on the far plane when the leg ends mid-dash', () => {
    const s = launch(fxStraight, { bearing: 0.5 });
    place(s, 0, 0, fxStraight.length - 10);
    fly(s, dodge(-1, 0));
    expect(s.z).toBe(fxStraight.length);
    expect(s.outcome).toBe('arrived');
  });
});

describe('flow (invariant 11)', () => {
  const { flowDelay, flowSteerLimit, flowBreakSteer, flowBreakGrace } = balance.cruise;
  const { flowHungerMul, flowPickupMul } = balance.cruise;
  const graceTicks = Math.round(flowBreakGrace / DT);
  const delayTicks = Math.round(flowDelay / DT);
  const stick = (yaw: number): CruiseInput => ({ yaw, pitch: 0, boost: false });
  const inFlow = (leg = fxStraight): CruiseState => {
    const s = launch(leg);
    fly(s, COAST, delayTicks + 1);
    expect(s.flowActive).toBe(true);
    return s;
  };

  it('starts after clean flying, with light steering allowed', () => {
    const s = launch(fxStraight);
    expect(ofType(fly(s, stick(flowSteerLimit), delayTicks - 1), 'flowStart')).toHaveLength(0);
    expect(ofType(fly(s, stick(flowSteerLimit), 2), 'flowStart')).toHaveLength(1);
  });

  it('holds between the thresholds and ends on heavy steering past the grace time', () => {
    const s = inFlow();
    fly(s, COAST, 120);
    const held = s.flowTimer;
    // Easing in, the turn is still gentle for a few ticks, which count as clean.
    fly(s, stick(0.4), 10);
    const eased = s.flowTimer;
    expect(eased - held).toBeLessThan(0.1);
    expect(fly(s, stick(0.4), 50)).toEqual([]);
    expect(s.flowTimer).toBe(eased);
    // From 0.4, full stick passes the limit after ln(0.6 / 0.4) time constants.
    const rampTicks = Math.floor((steerResponse * Math.log(0.6 / (1 - flowBreakSteer))) / DT);
    expect(fly(s, stick(1), rampTicks + graceTicks - 1)).toEqual([]);
    expect(s.flowTimer).toBe(eased);
    const events = fly(s, stick(1), 4);
    expect(events).toEqual([{ type: 'flowEnd', seconds: eased - flowDelay }]);
    expect(s.flowActive).toBe(false);
    expect(s.flowTimer).toBe(0);
    expect(s.bestFlow).toBeCloseTo(eased - flowDelay, 12);
    expect(fly(s, stick(1), 10)).toEqual([]);
  });

  it('forgives short heavy steering, as long as there is a break', () => {
    const s = inFlow();
    for (let i = 0; i < 5; i++) {
      // The turn takes a moment to ease back below the limit, which counts too.
      expect(fly(s, stick(1), graceTicks / 2)).toEqual([]);
      expect(fly(s, stick(0.4), 30)).toEqual([]);
    }
    expect(s.flowActive).toBe(true);
  });

  it('gives a clean ring in a hard turn the full grace time', () => {
    const destination = { ...fxStraight.destinations[0]!, rings: [0, 0, 60] };
    const s = launch({ ...fxStraight, destinations: [destination] });
    while (s.ringState[0] === RingState.Pending) step(s, stick(1));
    expect(s.flowActive).toBe(true);
    expect(fly(s, stick(1), graceTicks - 1)).toEqual([]);
    expect(ofType(fly(s, stick(1), 2), 'flowEnd')).toHaveLength(1);
  });

  it('ends on damage', () => {
    const s = inFlow(withHazards({ kind: 'debris', x: 0, y: 0, z: 400, radius: 10, damage: 1 }));
    const events = fly(s, COAST, 200);
    expect(ofType(events, 'damage')).toHaveLength(1);
    expect(ofType(events, 'flowEnd')).toHaveLength(1);
  });

  it('survives a dodge at full deflection', () => {
    const s = inFlow();
    // A keyboard player holds the direction before, during and after the dodge.
    fly(s, stick(1), 10);
    const events = fly(s, { ...stick(1), dodge: true }, 50);
    expect(ofType(events, 'dodge')).toHaveLength(1);
    expect(ofType(events, 'flowEnd')).toHaveLength(0);
    expect(s.flowActive).toBe(true);
  });

  it('is entered at once by a clean ring, not by an ordinary one', () => {
    const through = (x: number) => {
      const destination = { ...fxStraight.destinations[0]!, rings: [x, 0, 50] };
      const s = launch({ ...fxStraight, destinations: [destination] });
      while (s.ringState[0] === RingState.Pending) step(s, COAST);
      return s;
    };
    const clean = through(20);
    expect(clean.flowActive).toBe(true);
    expect(ofType(clean.events, 'flowStart')).toHaveLength(1);
    expect(through(22).flowActive).toBe(false);
  });

  it('scales rations and pickup reach', () => {
    const s = inFlow();
    const { rationsUsed, shipYears } = s;
    step(s, COAST);
    expect(s.rationsUsed - rationsUsed).toBeCloseTo(
      ((s.shipYears - shipYears) / fxStraight.tauStarYears) * flowHungerMul,
      12,
    );

    const { pickupRadius } = balance.ship;
    const reach = pickupRadius * balance.cruise.pickupRadiusScale;
    const pickup = { id: 0, kind: 'scrap', amount: 1, x: 0, y: reach + 5, z: 1000 } as const;
    const leg: LegSpec = { ...fxStraight, pickups: [pickup] };
    expect(reach + 5).toBeLessThan(reach * flowPickupMul + SHIP_RADIUS_CU);
    const flowing = inFlow(leg);
    fly(flowing);
    expect(result(flowing)).toMatchObject({ pickupCount: 1, bestFlow: flowing.bestFlow });
    const busy = launch(leg, { rules: NO_FLOW });
    fly(busy);
    expect(busy.pickupCount).toBe(0);
  });
});

describe('missing every destination', () => {
  it('tows to the nearest one and charges by distance', () => {
    const bearing = Math.atan(330 / fxStraight.length);
    const s = launch(fxStraight, { bearing, rules: NO_FLOW });
    fly(s);
    const flown = s.shipYears / fxStraight.tauStarYears;
    expect(s.towed).toBe(true);
    expect(s.entryQuality).toBe(0);
    expect(s.missDistance).toBeCloseTo(330, 6);
    expect(s.rationsUsed - flown).toBeCloseTo(balance.hunger.missRationsPerRadius * 0.5, 9);
  });

  it('caps the charge', () => {
    const s = launch(fxStraight, { bearing: 1, rules: NO_FLOW });
    fly(s);
    expect(s.rationsUsed - s.shipYears / fxStraight.tauStarYears).toBeCloseTo(
      balance.hunger.towRations,
      9,
    );
  });

  it('never ends the run', () => {
    const s = launch(fxStraight, { bearing: 1, w: 3, res: { snacks: 0.3 } });
    fly(s);
    expect(s.outcome).toBe('arrived');
    expect(s.res.snacks).toBeGreaterThan(0);
    expect(s.res.snacks + s.rationsUsed).toBeCloseTo(0.3, 12);
  });
});

describe('state handling (invariant 9)', () => {
  const script = (tick: number): CruiseInput => ({
    yaw: tick % 400 < 80 ? 0.7 : tick % 400 < 160 ? -0.7 : 0,
    pitch: tick % 300 < 40 ? 0.4 : 0,
    boost: tick === 500,
    dodge: tick % 700 === 30,
  });
  const run = (s: CruiseState, ticks: number) => {
    for (let i = 0; i < ticks; i++) step(s, script(s.tick));
  };

  it('repeats exactly, and the hash notices a change', () => {
    const a = launch(fxFork);
    const b = launch(fxFork);
    run(a, 3000);
    run(b, 3000);
    expect(hash(a)).toBe(hash(b));
    expect(a).toEqual(b);
    b.ringState[14] = 1;
    expect(hash(a)).not.toBe(hash(b));
  });

  it('clones deeply and shares only the immutable parts', () => {
    const s = launch(fxFork);
    run(s, 1500);
    const before = hash(s);
    const copy = clone(s);
    expect(copy).toEqual(s);
    expect(copy.leg).toBe(s.leg);
    run(copy, 3000);
    copy.events.push({ type: 'fuelEmpty' });
    expect(hash(s)).toBe(before);
    run(s, 3000);
    expect(hash(s)).toBe(hash(copy));
  });

  it('copies into an existing state without replacing its arrays', () => {
    const s = launch(fxFork);
    run(s, 1500);
    const dst = launch(fxFork);
    run(dst, 4000);
    const { ringState, res, events } = dst;
    copyInto(dst, s);
    expect(dst).toEqual(s);
    expect(dst.ringState).toBe(ringState);
    expect(dst.res).toBe(res);
    expect(dst.events).toBe(events);
    run(dst, 500);
    expect(hash(dst)).not.toBe(hash(s));
    run(s, 500);
    expect(hash(dst)).toBe(hash(s));
  });

  it('copies between different legs', () => {
    const dst = launch(fxStraight);
    const src = launch(fxFork);
    copyInto(dst, src);
    expect(dst).toEqual(src);
    dst.ringState[0] = 1;
    expect(src.ringState[0]).toBe(0);
  });

  it('takes the hazards as they are at create, and copyInto brings its own along', () => {
    const rock: Hazard = { kind: 'debris', x: 0, y: 0, z: 1000, radius: 10, damage: 1 };
    const s = launch(withHazards(rock));
    // Not allowed, and this is why: the packed table still knows the old place.
    s.leg = withHazards({ ...rock, z: 500 });
    while (s.z < 550) step(s, COAST);
    expect(s.damageTaken).toBe(0);
    // The right way to change legs is a state made for the new one.
    copyInto(s, launch(withHazards({ ...rock, z: 500 })));
    while (s.z < 550) step(s, COAST);
    expect(s.damageTaken).toBe(1);
  });

  it('does nothing once the leg is over', () => {
    const s = launch(fxStraight);
    expect(() => result(s)).toThrow();
    fly(s);
    const end = hash(s);
    step(s, { yaw: 1, pitch: 1, boost: true });
    expect(hash(s)).toBe(end);
    expect(s.events.at(-1)!.type).toBe('arrive');
    expect(result(s)).toMatchObject({ outcome: 'arrived', nodeId: s.arrivedNode, w: s.w });
  });
});
