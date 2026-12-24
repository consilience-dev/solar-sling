import { describe, expect, it } from 'vitest';
import { acos, cos, PI, sin } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import {
  carefulPilot,
  casualPilot,
  createFlight,
  type Dir,
  dodged,
  type FirstTool,
  FLIGHT_TUNING,
  type Flight,
  type FlightEvent,
  type FlightInput,
  type FlightLeg,
  type FlightSurface,
  type FlightTuning,
  firstTimer,
  flightStars,
  flowAt,
  gasAt,
  handsOffPilot,
  lightAt,
  MIST,
  makeLeg,
  type Pilot,
  predictPath,
  RULES_VERSION,
  rockAt,
  STEADY_FLIGHT,
  slingAt,
  spotOn,
  stepFlight,
  straightPilot,
  thicknessAt,
} from './index';

const DT = 1 / 120;
const COAST: FlightInput = {
  engine: 'rocket',
  pitch: 0,
  yaw: 0,
  roll: 0,
  thrust: false,
  boost: false,
  dodge: false,
  dirX: 0,
  dirY: 0,
};
const EMPTY: FlightLeg = {
  seed: 0,
  length: 6000,
  rocks: [],
  wisps: [],
  orbs: [],
  gates: [],
  destination: { x: 0, y: 0, z: 6000, radius: 130, name: 'Test' },
};
const rock = (x: number, z: number, radius = 20) => {
  return { x, y: 0, z, radius, vx: 0, vy: 0, vz: 0 };
};

/** Most of these look at one part of the ship at a time, so its keel is folded for good. The keel has its own tests. */
const FREE: FlightTuning = { ...FLIGHT_TUNING, keelBite: 0 };

function launch(leg: Partial<FlightLeg> = {}, tuning: Partial<FlightTuning> = {}): Flight {
  return createFlight({ ...EMPTY, ...leg }, 0.8, { ...FREE, ...tuning });
}

/** Flies on with one input and returns what happened. */
function hold(s: Flight, input: Partial<FlightInput>, seconds: number): FlightEvent[] {
  const events: FlightEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    stepFlight(s, { ...COAST, ...input }, DT);
    events.push(...s.events);
  }
  return events;
}

/** Points the nose without waiting for the turn. */
function point(s: Flight, yaw: number): void {
  s.nose = [sin(yaw), 0, cos(yaw)];
  s.right = [cos(yaw), 0, -sin(yaw)];
}

/** No test pilot is given longer than this to arrive, s. */
const LONG = 120;
const speedOf = (s: Flight) => Math.sqrt(s.vx * s.vx + s.vy * s.vy + s.vz * s.vz);
const { entrySpeed } = FLIGHT_TUNING;
const count = (events: FlightEvent[], type: FlightEvent['type']) =>
  events.filter((e) => e.type === type).length;

describe('momentum', () => {
  const { thrust, boostKick, topSpeed } = FLIGHT_TUNING;

  it('keeps its velocity whatever the nose does', () => {
    const s = launch();
    s.vx = 40;
    s.vy = -15;
    hold(s, { pitch: 1, yaw: -0.6, roll: 0.3 }, 3);
    expect([s.vx, s.vy, s.vz]).toEqual([40, -15, entrySpeed]);
    expect([s.x, s.y, s.z].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([120, -45, 480]);
    expect(s.w).toBe(0.8);
  });

  it('pushes the same in every direction', () => {
    for (const nose of [
      [0, 0, 1],
      [0, 0, -1],
      [1, 0, 0],
      [0, -1, 0],
      [0.6, 0, -0.8],
    ] as Dir[]) {
      const s = launch();
      s.nose = [...nose];
      s.up = nose[1] === 0 ? [0, 1, 0] : [0, 0, 1];
      hold(s, { thrust: true }, 0.5);
      expect(s.vx).toBeCloseTo(0.5 * thrust * nose[0], 6);
      expect(s.vy).toBeCloseTo(0.5 * thrust * nose[1], 6);
      expect(s.vz - entrySpeed).toBeCloseTo(0.5 * thrust * nose[2], 6);
      expect(s.w).toBe(0.8);
    }
  });

  it('can stop, and go back the way it came', () => {
    const s = launch();
    point(s, Math.PI);
    hold(s, { thrust: true }, entrySpeed / thrust);
    expect(speedOf(s)).toBeCloseTo(0, 0);
    const { z } = s;
    hold(s, {}, 1);
    expect(s.z).toBeCloseTo(z, 0);
    hold(s, { thrust: true }, 1);
    expect(s.vz).toBeCloseTo(-thrust, 0);
  });

  it('gains nothing at the top speed, but still turns', () => {
    const s = launch({ length: 1e6 }, { startFuel: 1e6 });
    hold(s, { thrust: true }, 6);
    expect(s.vz).toBeCloseTo(topSpeed, 6);
    hold(s, { boost: true }, DT);
    expect(speedOf(s)).toBeCloseTo(topSpeed, 6);
    point(s, Math.PI / 2);
    hold(s, { thrust: true }, 1);
    expect(s.vx).toBeGreaterThan(80);
    expect(speedOf(s)).toBeCloseTo(topSpeed, 6);
  });

  it('thrusts as far as the trigger is squeezed, for that share of the fuel', () => {
    for (const [thrust, share] of [
      [true, 1],
      [1, 1],
      [0.25, 0.25],
      [0, 0],
      [false, 0],
      [7, 1],
    ] as const) {
      const s = launch();
      hold(s, { thrust }, 1);
      expect(s.vz - entrySpeed).toBeCloseTo(share * FLIGHT_TUNING.thrust, 6);
      expect(s.fuelBurned).toBeCloseTo(share * FLIGHT_TUNING.fuelBurn, 6);
      expect(s.thrusting).toBe(share > 0);
    }
  });

  it('cannot be farmed for speed on an empty tank, but still turns and brakes', () => {
    const slow = launch({ length: 1e6 }, { startFuel: 0 });
    slow.vz = 100;
    hold(slow, { thrust: true }, 20);
    expect(slow.vz).toBeCloseTo(entrySpeed, 6);
    const fast = Object.assign(launch({ length: 1e6 }, { startFuel: 0 }), { vz: 300 });
    hold(fast, { thrust: true }, 5);
    expect(speedOf(fast)).toBeCloseTo(300, 6);
    point(fast, Math.PI / 2);
    hold(fast, { thrust: true }, 1);
    expect(fast.vx).toBeGreaterThan(25);
    expect(speedOf(fast)).toBeLessThanOrEqual(300 + 1e-9);
    point(fast, Math.PI);
    hold(fast, { thrust: true }, 2);
    expect(speedOf(fast)).toBeLessThan(260);
  });

  it('turns by a dodge on an empty tank, but gets no faster than it was or began', () => {
    const dodges = (vz: number, startFuel = 0) => {
      const s = Object.assign(launch({ length: 1e6 }, { startFuel }), { vz });
      for (let i = 0; i < 8; i++) {
        s.dodgeReady = 1;
        hold(s, { dodge: true, pitch: 1 }, DT);
        hold(s, {}, DT);
      }
      return s;
    };
    for (const [vz, most] of [
      [100, entrySpeed],
      [entrySpeed, entrySpeed],
      [300, 300],
    ] as const) {
      const s = dodges(vz);
      expect(speedOf(s)).toBeCloseTo(most, 6);
      expect(s.vy).toBeGreaterThan(0.8 * most);
    }
    expect(speedOf(dodges(entrySpeed, 50))).toBeGreaterThan(500);
    // It still takes away what opposes it.
    const back = Object.assign(launch({}, { startFuel: 0, dodgeKickGrowth: 0 }), {
      vz: 0,
      vy: 300,
    });
    hold(back, { dodge: true, pitch: -1 }, DT);
    expect(back.vy).toBeCloseTo(300 - FLIGHT_TUNING.dodgeCut - FLIGHT_TUNING.dodgeKick, 3);
    // Drops of fuel from the mist do not count as a full tank.
    const fed = launch({ mist: [{ ...MIST, drag: 0 }], length: 1e6 }, { startFuel: 0 });
    hold(fed, {}, 0.3);
    expect(fed.fuel).toBeGreaterThan(0);
    hold(fed, { dodge: true, pitch: 1 }, DT);
    expect(speedOf(fed)).toBeCloseTo(entrySpeed, 6);
  });

  it('shares its thrust between fuel and reserve when mist feeds an empty tank, and says so once', () => {
    const calm = { ...MIST, drag: 0 };
    const s = launch({ mist: [calm], length: 1e6 }, { startFuel: 0.5 });
    const events = hold(s, { thrust: true }, 3);
    expect(count(events, 'empty')).toBe(1);
    s.vz = 20;
    const { vz } = s;
    hold(s, { thrust: true }, 1);
    const { thrust, fuelBurn, reserveThrust } = FLIGHT_TUNING;
    const fed = MIST.fuel / fuelBurn;
    expect(s.vz - vz).toBeCloseTo(thrust * (fed + (1 - fed) * reserveThrust), 1);
    hold(s, {}, 1);
    hold(s, { thrust: true }, DT);
    expect(s.isDry).toBe(false);
  });

  it('burns fuel only while it pushes, and says once when it runs dry', () => {
    const s = launch({}, { startFuel: 6 });
    hold(s, {}, 1);
    expect(s.fuel).toBe(6);
    const events = hold(s, { thrust: true }, 2);
    expect(count(events, 'empty')).toBe(1);
    expect(s.fuel).toBe(0);
    expect(s.fuelBurned).toBeCloseTo(6, 9);
    expect(s.emptySeconds).toBeCloseTo(2 - 6 / FLIGHT_TUNING.fuelBurn, 1);
    // The engine still has its reserve, for nothing.
    s.vz = 20;
    const { vz } = s;
    hold(s, { thrust: true }, 1);
    expect(s.vz - vz).toBeCloseTo(FLIGHT_TUNING.reserveThrust * FLIGHT_TUNING.thrust, 6);
    expect([s.thrusting, s.isDry, s.fuel]).toEqual([true, true, 0]);
    // Boost and dodge need no fuel.
    expect(count(hold(s, { boost: true, dodge: true, pitch: 1 }, DT), 'boost')).toBe(1);
    expect(s.dodges).toBe(1);
  });

  it('spends one charge per press on a shove along the nose', () => {
    const s = launch();
    point(s, Math.PI);
    const events = hold(s, { boost: true }, 0.5);
    expect(count(events, 'boost')).toBe(1);
    expect(s.boostCharges).toBe(FLIGHT_TUNING.startCharges - 1);
    expect(s.vz).toBeCloseTo(entrySpeed - boostKick, 9);
    expect(s.fuel).toBe(FLIGHT_TUNING.startFuel);
    expect(s.w).toBe(0.8);
    s.boostCharges = 0;
    hold(s, {}, DT);
    expect(count(hold(s, { boost: true }, DT), 'boost')).toBe(0);
  });

  it('sheds drift across its nose only with the stabiliser on', () => {
    const s = launch({}, { stabiliser: 1 });
    s.vx = 100;
    hold(s, {}, 1);
    expect(s.vx).toBeCloseTo(20, 6);
    hold(s, {}, 1);
    expect(s.vx).toBeCloseTo(0, 9);
    expect(s.vz).toBeCloseTo(entrySpeed, 9);
  });
});

describe('brake', () => {
  const { brake, brakeFuel, slipForce, thrust, fuelBurn } = FLIGHT_TUNING;

  it('slows the ship wherever it points, burns fuel, and ends at rest', () => {
    const s = launch();
    [s.vx, s.vy, s.vz] = [96, 0, 128];
    hold(s, { brake: true, yaw: 1 }, 1);
    expect(speedOf(s)).toBeCloseTo(160 - brake, 6);
    expect(s.vx / s.vz).toBeCloseTo(0.75, 9);
    expect(s.braking).toBe(true);
    hold(s, { brake: true }, 2);
    expect(speedOf(s)).toBeCloseTo(0, 9);
    expect(s.braking).toBe(false);
    // At rest it burns nothing.
    expect(s.fuelBurned).toBeCloseTo((160 / brake) * brakeFuel, 6);
    const dry = launch({}, { startFuel: 0 });
    hold(dry, { brake: true }, 1);
    expect(dry.vz).toBe(160);
  });

  it('wins over thrust', () => {
    const [s, alone] = [launch(), launch()];
    point(s, Math.PI);
    hold(s, { brake: true, thrust: true }, 1);
    hold(alone, { brake: true }, 1);
    expect(s.vz).toBeCloseTo(alone.vz, 9);
    expect(s.fuelBurned).toBeCloseTo(alone.fuelBurned, 9);
    expect(s.thrusting).toBe(false);
  });

  it('takes the slide away while it thrusts, for fuel, only with slip assist on', () => {
    const slide = (slipAssist: boolean, input: Partial<FlightInput>) => {
      const s = Object.assign(launch({}, { slipAssist }), { vx: 100 });
      hold(s, input, 1);
      return s;
    };
    const s = slide(true, { thrust: true });
    expect(s.vx).toBeCloseTo(100 - slipForce, 6);
    expect(s.vz).toBeCloseTo(160 + thrust, 6);
    expect(s.fuelBurned).toBeCloseTo(fuelBurn * (1 + slipForce / thrust), 6);
    // It is thrust and not drag: a coasting ship keeps its motion.
    expect(slide(true, {}).vx).toBe(100);
    expect(slide(false, { thrust: true }).vx).toBe(100);
    const free = Object.assign(launch({}, { slipAssist: true, fuelBurn: 0 }), { vx: 100 });
    hold(free, { thrust: true }, 1);
    expect(free.vx).toBeCloseTo(100 - slipForce, 6);
  });
});

describe('the jets at the nose', () => {
  const { reverse, reverseFuel, reserveThrust, thrust } = FLIGHT_TUNING;

  it('push back along the nose as far as they are squeezed, whichever way the ship moves', () => {
    const s = launch();
    hold(s, { reverse: 0.5 }, 1);
    expect(s.vz).toBeCloseTo(FLIGHT_TUNING.entrySpeed - reverse / 2, 6);
    expect(s.fuelBurned).toBeCloseTo(reverseFuel / 2, 6);
    expect(s.reverse).toBe(0.5);
    // It is no brake: it goes on past rest, and adds speed to a ship that flies tail first.
    const back = Object.assign(launch(), { vz: -100 });
    hold(back, { reverse: true }, 1);
    expect(back.vz).toBeCloseTo(-100 - reverse, 6);
    hold(back, {}, DT);
    expect(back.reverse).toBe(0);
  });

  it('push against the engine when both are held, and each burns its own fuel', () => {
    const s = launch();
    hold(s, { reverse: true, thrust: true }, 1);
    expect(s.vz).toBeCloseTo(FLIGHT_TUNING.entrySpeed + thrust - reverse, 6);
    expect(s.fuelBurned).toBeCloseTo(reverseFuel + FLIGHT_TUNING.fuelBurn, 6);
  });

  it('have the reserve for their limit on an empty tank, and make nobody fast on it', () => {
    const s = launch({}, { startFuel: 0 });
    hold(s, { reverse: true }, 1);
    expect(s.vz).toBeCloseTo(FLIGHT_TUNING.entrySpeed - reserveThrust * thrust, 6);
    expect(s.reverse).toBeCloseTo((reserveThrust * thrust) / reverse, 9);
    const back = Object.assign(launch({}, { startFuel: 0, endWall: 1e9 }), { vz: -100 });
    hold(back, { reverse: true }, 10);
    expect(speedOf(back)).toBeCloseTo(FLIGHT_TUNING.entrySpeed, 6);
  });
});

describe('turning', () => {
  it('turns each axis the way the stick says', () => {
    const up = launch();
    hold(up, { pitch: 1 }, 0.2);
    expect(up.nose[1]).toBeGreaterThan(0.1);
    const right = launch();
    hold(right, { yaw: 1 }, 0.2);
    expect(right.nose[0]).toBeGreaterThan(0.1);
    const roll = launch();
    hold(roll, { roll: 1 }, 0.2);
    expect(roll.right[1]).toBeLessThan(-0.1);
    expect(roll.nose[2]).toBeCloseTo(1, 12);
  });

  it('stops soon after the stick is let go, and turns back at once when it is reversed', () => {
    const s = launch();
    hold(s, { yaw: 1 }, 0.5);
    hold(s, {}, 0.6);
    expect(Math.abs(s.yawRate)).toBeLessThan(0.05);
    // A leftover trace of a turn must not hold a reversed stick back.
    s.yawRate = 1e-9;
    hold(s, { yaw: -1 }, 0.1);
    expect(s.yawRate).toBeLessThan(-0.5);
  });

  it('takes longer to reach full roll when its damping stays on', () => {
    const seconds = (rollDampingHeld: number): number => {
      const tuning = { rollTorque: 36.08, rollDamping: 4.47, rollDampingHeld };
      const s = launch({}, tuning);
      while (s.rollRate < 5.499) hold(s, { roll: 1 }, DT);
      return s.seconds;
    };
    // (36.08 / 4.47) (1 - exp(-4.47 t)) = 5.5 at t = 0.256 s. Without the damping it is 5.5 / 36.08.
    expect(Math.abs(seconds(1) - 0.256)).toBeLessThan(0.01);
    expect(Math.abs(seconds(0) - 0.152)).toBeLessThan(0.01);
  });

  it('keeps its axes square through a long tumble', () => {
    const s = launch({ length: 1e6 });
    hold(s, { pitch: 1, yaw: 0.7, roll: -1 }, 60);
    const dot = (a: readonly number[], b: readonly number[]) =>
      a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    for (const axis of [s.nose, s.up, s.right]) expect(dot(axis, axis)).toBeCloseTo(1, 12);
    expect(dot(s.nose, s.up)).toBeCloseTo(0, 12);
    expect(dot(s.nose, s.right)).toBeCloseTo(0, 12);
    expect(dot(s.up, s.right)).toBeCloseTo(0, 12);
    const { pitchRate: p, yawRate: y, rollRate: r } = s;
    expect(Math.sqrt(p * p + y * y + r * r)).toBeLessThanOrEqual(FLIGHT_TUNING.turnRate + 1e-9);
  });
});

describe('gravity drive', () => {
  const { entrySpeed, thrust, boostKick } = FLIGHT_TUNING;

  it('pushes the held way, ahead with thrust, and both at once for the same fuel', () => {
    const side = launch();
    hold(side, { engine: 'drive', dirX: -1 }, 0.5);
    expect(side.vx).toBeCloseTo(-0.5 * thrust, 6);
    const ahead = launch();
    hold(ahead, { engine: 'drive', thrust: true }, 0.5);
    expect(ahead.vx).toBe(0);
    expect(ahead.vz - entrySpeed).toBeCloseTo(0.5 * thrust, 6);
    const both = launch();
    hold(both, { engine: 'drive', thrust: true, dirY: 1 }, 0.5);
    expect(both.vy).toBeCloseTo((0.5 * thrust) / Math.sqrt(2), 6);
    for (const s of [side, ahead, both]) {
      expect(s.fuelBurned).toBeCloseTo(0.5 * FLIGHT_TUNING.fuelBurn, 6);
    }
  });

  it('boosts the held way, or ahead with nothing held', () => {
    const s = launch();
    hold(s, { engine: 'drive', boost: true, dirX: 0.4 }, DT);
    expect(s.vx).toBeCloseTo(boostKick, 0);
    hold(s, { engine: 'drive' }, DT);
    const { vx } = s;
    hold(s, { engine: 'drive', boost: true }, DT);
    expect(s.vx).toBe(vx);
    expect(s.vz).toBeCloseTo(entrySpeed + boostKick, 9);
  });

  it('banks the ship toward the push and rights it from any tumble', () => {
    const s = launch();
    hold(s, { engine: 'drive', dirX: 1 }, 1);
    // 25 degrees.
    expect(s.nose[0]).toBeCloseTo(sin((25 * Math.PI) / 180), 1);
    for (const yaw of [Math.PI, Math.PI / 2, -3]) {
      point(s, yaw);
      s.up = [0, -1, 0];
      hold(s, { engine: 'drive' }, 1);
      expect(s.nose[2]).toBeCloseTo(1, 3);
      expect(s.up[1]).toBeCloseTo(1, 3);
    }
  });
});

describe('dodge', () => {
  const { dodgeKick: KICK, dodgeCut: CUT, dodgeDistance: DISTANCE } = FLIGHT_TUNING;
  /** The same kick at any speed, so that it can be told from the cut. */
  const FREE = { softWall: 1e9, endWall: 1e9, dodgeKickGrowth: 0 };
  const drifting = (vx: number, vy = 0, tuning: Partial<FlightTuning> = {}) =>
    Object.assign(launch({}, { ...FREE, ...tuning }), { vx, vy, vz: 0 });
  const spent = (leg: Partial<FlightLeg> = {}, tuning: Partial<FlightTuning> = {}) =>
    Object.assign(launch(leg, tuning), { dodgeReady: 0 });

  it('takes opposing drift away up to the cut, then kicks', () => {
    for (const [before, after, removed] of [
      [-100, KICK, 100],
      [-300, -(300 - CUT - KICK), CUT],
      [50, 50 + KICK, 0],
    ] as const) {
      const s = drifting(before);
      const [event] = hold(s, { dodge: true, yaw: 1 }, DT);
      expect(event!.type).toBe('dodge');
      expect(event!.removed).toBeCloseTo(removed, 1);
      expect(s.vx).toBeCloseTo(after, 1);
      expect(s.driftRemoved).toBeCloseTo(removed, 1);
    }
  });

  it('leaves drift across its line and the cruise speed alone', () => {
    const s = drifting(-100, 33, { dodgeFrame: 'screen' });
    s.vz = -20;
    hold(s, { dodge: true, yaw: 1, dirX: 1 }, DT);
    expect([s.vx, s.vy, s.vz]).toEqual([KICK, 33, -20]);
    expect(s.w).toBe(0.8);
  });

  it('follows the roof and the wings, so roll decides where right is', () => {
    const s = drifting(0);
    // Rolled a quarter turn to the right: the right wing points down and the roof to the right.
    s.up = [1, 0, 0];
    s.right = [0, -1, 0];
    hold(s, { dodge: true, roll: 1 }, DT);
    expect(s.vx).toBeCloseTo(0, 0);
    expect(s.vy).toBeCloseTo(-KICK, 0);
  });

  it('works the same wherever the nose points', () => {
    // The nose points right, so the right wing points back along the course.
    const s = drifting(0);
    s.vz = 100;
    point(s, Math.PI / 2);
    hold(s, { dodge: true, roll: 1 }, DT);
    expect(s.vz).toBeCloseTo(-KICK, 1);
    expect(speedOf(s)).toBeCloseTo(KICK, 1);
  });

  it('follows the screen in the screen frame and with the gravity drive', () => {
    const screen = drifting(-100, 0, { dodgeFrame: 'screen' });
    screen.up = [1, 0, 0];
    screen.right = [0, -1, 0];
    hold(screen, { dodge: true, yaw: 1, dirX: 0.6 }, DT);
    expect([screen.vx, screen.vy]).toEqual([KICK, 0]);
    const drive = drifting(0);
    hold(drive, { engine: 'drive', dodge: true, dirX: 3, dirZ: -4 }, DT);
    const kick = KICK + DT * FLIGHT_TUNING.thrust;
    expect(drive.vx).toBeCloseTo(0.6 * kick, 6);
    expect(drive.vz).toBeCloseTo(-0.8 * kick, 6);
    expect(drive.dodges).toBe(1);
  });

  it('takes one press for one charge, and says when there is none', () => {
    const s = drifting(0);
    expect(count(hold(s, { dodge: true, yaw: 1 }, 0.5), 'dodge')).toBe(1);
    hold(s, {}, DT);
    const events = hold(s, { dodge: true, yaw: 1 }, 0.5);
    expect(events.map((e) => e.type)).toEqual(['dodgeEmpty']);
    expect(s.dodges).toBe(1);
  });

  it('kicks harder the faster the ship goes through its gas', () => {
    const { dodgeKickGrowth, topSpeed } = FLIGHT_TUNING;
    for (const speed of [0, 160, 400]) {
      const s = drifting(0, 0, { dodgeKickGrowth });
      s.vz = speed;
      hold(s, { dodge: true, yaw: 1 }, DT);
      expect(s.vx).toBeCloseTo(KICK * (1 + (dodgeKickGrowth * speed) / topSpeed), 0);
      // The gas turns the way: only the jets' own part makes the ship faster.
      expect(speedOf(s)).toBeCloseTo(Math.sqrt(speed ** 2 + KICK ** 2), 0);
    }
    const [resting, moving] = [0, 200].map((flow) => {
      const s = drifting(0, 0, { dodgeKickGrowth });
      s.gas = [0, 0, flow];
      s.vz = 200;
      hold(s, { dodge: true, yaw: 1 }, DT);
      return s.vx;
    });
    expect(moving).toBeCloseTo(KICK, 0);
    expect(resting).toBeGreaterThan(moving!);
  });

  it('makes no ship faster through the gas than its jets alone would', () => {
    const rng = makeRng(8);
    const any = () => rng.range(-1, 1);
    const { dodgeKickGrowth } = FLIGHT_TUNING;
    for (let i = 0; i < 1000; i++) {
      const wild = drifting(300 * any(), 300 * any(), { dodgeKickGrowth });
      wild.vz = 300 * any();
      wild.gas = [100 * any(), 100 * any(), 100 * any()];
      const [x, y, z] = [any(), any(), any() + 2];
      const size = Math.sqrt(x * x + y * y + z * z);
      const way: Dir = [x / size, y / size, z / size];
      const v: Dir = [wild.vx, wild.vy, wild.vz];
      const through = (change: Dir) =>
        Math.sqrt(v.reduce((sum, part, k) => sum + (part + change[k]! - wild.gas[k]!) ** 2, 0));
      const grown = dodged(wild, way, wild.tuning).change;
      const jets = dodged(wild, way, { ...wild.tuning, dodgeKickGrowth: 0 }).change;
      expect(through(grown)).toBeLessThanOrEqual(through(jets) + 1e-9);
      // At right angles to the way that is the speed before and the jets' kick, square on square.
      const before = through([0, 0, 0]);
      const side: Dir = [wild.vy - wild.gas[1], -(wild.vx - wild.gas[0]), 0];
      const long = Math.sqrt(side[0] ** 2 + side[1] ** 2);
      const square = dodged(wild, [side[0] / long, side[1] / long, 0], wild.tuning);
      expect(through(square.change)).toBeCloseTo(Math.sqrt(before ** 2 + KICK ** 2), 6);
    }
  });

  it('breaks a small rock that it meets in time, for fuel and the charge, and loses nothing', () => {
    const s = launch({ rocks: [rock(35, 40)] }, { startFuel: 50 });
    const events = hold(s, { dodge: true, yaw: 1 }, 0.3);
    expect(events.map((e) => [e.type, e.cause])).toEqual([
      ['dodge', undefined],
      ['break', undefined],
      ['flipReset', 'break'],
    ]);
    expect([s.hull, s.hits, s.rocksBroken, s.fuel, s.dodgeReady, s.w]).toEqual([
      ...[4, 0, 1, 50 + FLIGHT_TUNING.breakFuel, 1, 0.8],
    ]);
    expect(speedOf(s)).toBeGreaterThan(FLIGHT_TUNING.entrySpeed);
    // It is gone, and gives nothing a second time.
    expect(count(hold(s, { yaw: 1 }, 1), 'break')).toBe(0);
  });

  it('breaks a rock that touches the shell of the field, a little way out from the hull', () => {
    const { dodgeShell, radius } = FLIGHT_TUNING;
    // The ship goes ahead and up, and passes beside a rock at the height that it has reached there.
    const typesAt = (gap: number) => {
      const s = Object.assign(launch({ rocks: [{ ...rock(-(20 + radius + gap), 20), y: 14 }] }), {
        vz: 160,
      });
      return hold(s, { dodge: true, pitch: 1 }, 0.25).map((e) => e.type);
    };
    expect(typesAt(dodgeShell - 1)).toContain('break');
    expect(typesAt(dodgeShell + 1)).not.toContain('break');
  });

  it('is no protection from a rock met too late, a big one, a star or a hull', () => {
    const { dodgeSafeSeconds, breakRadius } = FLIGHT_TUNING;
    const typesOf = (leg: Partial<FlightLeg>, seconds = 0.3) =>
      hold(launch(leg), { dodge: true, pitch: 1 }, seconds).map((e) => e.type);
    // Straight up it goes, so a rock right above the line is what it meets.
    const late = { ...rock(0, entrySpeed * (dodgeSafeSeconds + 0.25)), y: 55 };
    expect(typesOf({ rocks: [late] }, 0.6)).toEqual(['dodge', 'hit']);
    expect(typesOf({ rocks: [rock(0, 20 + breakRadius, breakRadius + 1)] })).toEqual([
      'dodge',
      'hit',
    ]);
    expect(typesOf({ rocks: [{ ...rock(0, 25), shove: 50 }] })).toEqual(['dodge', 'hit']);
    const slab = { x: 0, y: 0, z: 30, length: 400, width: 400 };
    const wall: FlightSurface = { ...slab, normal: [0, 0, -1], along: [0, 1, 0] };
    expect(typesOf({ surfaces: [wall] })).toEqual(['dodge', 'hit']);
  });

  it('comes back with the path flown, in any direction and at any speed, and tells how far it is', () => {
    for (const v of [
      [0, 0, 100],
      [0, 0, -400],
      [180, -240, 0],
    ] as Dir[]) {
      const s = drifting(0);
      hold(s, { dodge: true }, 0.7);
      [s.vx, s.vy, s.vz] = v;
      s.dodgeReady = 0;
      const seconds = DISTANCE / speedOf(s);
      hold(s, {}, seconds / 2);
      expect(s.dodgeReady).toBeCloseTo(0.5, 2);
      hold(s, {}, seconds / 2 - 0.05);
      expect(s.dodgeReady).toBeLessThan(1);
      expect(count(hold(s, {}, 0.1), 'dodgeReady')).toBe(1);
      expect([s.dodgeReady, s.distanceResets]).toEqual([1, 1]);
    }
  });

  it('does not come back to a ship that stands still', () => {
    const s = drifting(0);
    hold(s, { dodge: true }, 30);
    expect(s.dodgeReady).toBe(0);
  });

  it('never comes back by distance when that is off', () => {
    const s = drifting(0, 300, { dodgeDistance: 0 });
    hold(s, { dodge: true }, DT);
    hold(s, {}, 60);
    expect(s.dodgeReady).toBe(0);
  });

  it('comes back at a gate only with that switch on', () => {
    const gates = [{ x: 0, y: 0, z: 100, radius: 60 }];
    const plain = spent({ gates });
    hold(plain, {}, 1);
    expect([plain.gates, plain.gateResets]).toEqual([1, 0]);
    expect(plain.dodgeReady).toBeLessThan(1);
    const s = spent({ gates }, { gateReset: true });
    expect(hold(s, {}, 1)).toContainEqual(
      expect.objectContaining({ type: 'flipReset', cause: 'gate' }),
    );
    expect([s.dodgeReady, s.gateResets]).toEqual([1, 1]);
  });

  /** Passes a rock on its right with the roof along (x, y). */
  const pass = (x: number, y: number, tuning: Partial<FlightTuning> = {}, ready = 0) => {
    const s = launch({ rocks: [rock(30, 300)] }, { dodgeDistance: 0, ...tuning });
    s.dodgeReady = ready;
    s.up = [x, y, 0];
    s.right = [y, -x, 0];
    return { s, events: hold(s, {}, 8) };
  };

  it('comes back at once for a belly skim, and not for any other side', () => {
    const belly = pass(-1, 0);
    expect(belly.events).toMatchObject([
      { type: 'skim', index: 0, gain: FLIGHT_TUNING.skimW },
      { type: 'flipReset', cause: 'skim', index: 0 },
    ]);
    expect(belly.s.w).toBeCloseTo(0.8 + FLIGHT_TUNING.skimW, 9);
    expect([belly.s.dodgeReady, belly.s.flipResets, belly.s.nearMisses]).toEqual([1, 1, 0]);
    // Just inside the cone and just outside it.
    expect(pass(-0.8, 0.6).s.flipResets).toBe(1);
    for (const [x, y] of [
      [-0.6, 0.8],
      [0, 1],
      [1, 0],
    ] as const) {
      const { s, events } = pass(x, y);
      expect(events).toMatchObject([{ type: 'nearMiss' }]);
      expect(s.w).toBe(0.8);
      expect([s.dodgeReady, s.flipResets, s.nearMisses]).toEqual([0, 0, 1]);
    }
  });

  it('still pays rapidity for a skim that finds it charged, and a boost with that switch on', () => {
    const plain = pass(-1, 0, {}, 1);
    expect(plain.events).toMatchObject([{ type: 'skim' }]);
    expect([plain.s.skims, plain.s.flipResets, plain.s.nearMisses]).toEqual([1, 0, 0]);
    expect(plain.s.w).toBeCloseTo(0.8 + FLIGHT_TUNING.skimW, 9);
    const paid = pass(-1, 0, { skimBoosts: 1, startCharges: 1 }, 1);
    expect(paid.events).toMatchObject([{ type: 'skim' }, { type: 'skimBoost' }]);
    expect(paid.s.boostCharges).toBe(2);
  });

  it('gives nothing for creeping past a rock', () => {
    expect(pass(-1, 0, { entrySpeed: 80 }).s.flipResets).toBe(1);
    expect(pass(-1, 0, { entrySpeed: 50, skimSpeed: 60 }).events).toEqual([]);
  });

  it('gives nothing for a rock that was hit, nor for one passed in the harmless second after', () => {
    const hit = spent({ rocks: [rock(10, 300), rock(60, 330)] }, { hitShove: 0 });
    hit.up = [-1, 0, 0];
    hit.right = [0, 1, 0];
    hit.x = 23;
    expect(hold(hit, {}, 4).map((e) => e.type)).toEqual(['hit']);
  });

  it('shows when the underside is lined up with a rock ahead', () => {
    const near = (x: number) => {
      const s = launch({ rocks: [rock(45, 300)] });
      s.up = [x, 0, 0];
      let seen = 0;
      while (s.z < 400) {
        stepFlight(s, COAST, DT);
        if (s.bellyNear) seen += 1;
      }
      return seen;
    };
    expect(near(-1)).toBeGreaterThan(5);
    expect(near(1)).toBe(0);
  });
});

describe('stall', () => {
  const { stallDelay, moveSeconds, stallCut } = FLIGHT_TUNING;
  const drift = () => Object.assign(launch({ length: 1e6 }), { vx: 100, vy: -40 });
  const SPEED = Math.sqrt(100 * 100 + 40 * 40 + 160 * 160);

  it('is a press with nothing held, or with roll held against the stick, in either frame', () => {
    for (const dodgeFrame of ['ship', 'screen'] as const) {
      for (const hands of [{}, { yaw: 0.2 }, { roll: -1, yaw: 1, dirX: 1 }]) {
        const s = drift();
        s.tuning.dodgeFrame = dodgeFrame;
        const events = hold(s, { dodge: true, ...hands }, DT);
        expect(events.map((e) => e.type)).toEqual(['stall']);
        expect([s.stalls, s.dodges, s.dodgeReady < 1]).toEqual([1, 0, true]);
      }
    }
  });

  it('waits, then stops the ship within a tenth of a second, whatever the step', () => {
    const left = [1 / 60, 1 / 120].map((dt) => {
      const s = drift();
      const fly = (seconds: number) => {
        for (let i = 0; i < Math.round(seconds / dt); i++) {
          stepFlight(s, { ...COAST, dodge: true }, dt);
        }
      };
      fly(stallDelay);
      expect(s.vx).toBeCloseTo(100, 9);
      fly(0.1);
      expect(speedOf(s)).toBeLessThan(0.01 * SPEED);
      expect(s.driftRemoved).toBeCloseTo(SPEED, 6);
      return s.vz;
    });
    expect(left[0]).toBeCloseTo(left[1]!, 9);
  });

  it('takes no more than its cut from a fast ship, and keeps its direction', () => {
    const s = drift();
    [s.vx, s.vy, s.vz] = [240, 0, 320];
    hold(s, { dodge: true }, moveSeconds);
    expect(s.vx).toBeCloseTo(0.6 * (400 - stallCut), 3);
    expect(s.vz).toBeCloseTo(0.8 * (400 - stallCut), 3);
    const all = drift();
    all.tuning.stallCut = Number.POSITIVE_INFINITY;
    all.vz = 500;
    hold(all, { dodge: true }, moveSeconds);
    expect(speedOf(all)).toBeCloseTo(0, 3);
  });

  it('keeps the speed along the nose with that switch on, and stops the slide', () => {
    const s = drift();
    s.tuning.stallKeepsNose = true;
    hold(s, { dodge: true }, moveSeconds);
    expect(s.vz).toBeCloseTo(160, 9);
    expect(Math.abs(s.vx) + Math.abs(s.vy)).toBeLessThan(0.01);
    expect(s.driftRemoved).toBeCloseTo(Math.sqrt(100 * 100 + 40 * 40), 6);
    // The cut limits only the slide.
    const fast = drift();
    fast.tuning.stallKeepsNose = true;
    [fast.vx, fast.vy] = [300, 0];
    hold(fast, { dodge: true }, moveSeconds);
    expect(fast.vx).toBeCloseTo(300 - stallCut, 3);
    expect(fast.vz).toBeCloseTo(160, 9);
  });

  it('swallows every push until it ends', () => {
    const s = drift();
    s.vz = 50;
    hold(s, { dodge: true, thrust: true }, 0.4);
    hold(s, { dodge: true, thrust: true, boost: true }, moveSeconds - 0.4);
    expect(s.stall).toBeCloseTo(0, 9);
    expect(speedOf(s)).toBeLessThan(3);
    hold(s, { thrust: true }, 0.5);
    expect(s.vz).toBeGreaterThan(0.45 * FLIGHT_TUNING.thrust);
  });

  it('leaves the turning to the pilot, and ends when a dodge breaks it off', () => {
    const s = drift();
    hold(s, { dodge: true }, 0.3);
    hold(s, { yaw: 1 }, 0.2);
    expect(s.nose[0]).toBeGreaterThan(0.1);
    s.dodgeReady = 1;
    hold(s, { dodge: true, pitch: 1 }, 0.1);
    expect(s.stall).toBe(0);
    expect(s.vy).toBeGreaterThan(0.9 * FLIGHT_TUNING.dodgeKick);
  });
});

describe('the course', () => {
  it('makes a rock cost hull and speed, and shoves the ship off', () => {
    const s = launch({ rocks: [rock(0, 500), rock(0, 560)] });
    s.vy = 1;
    hold(s, {}, 8);
    // The second rock comes while the ship is still protected.
    expect(s.hits).toBe(1);
    expect(s.hull).toBe(3);
    expect(s.w).toBeCloseTo(0.8 - FLIGHT_TUNING.hitW, 9);
    // It hit the rock head on.
    expect(s.vz).toBeCloseTo(160 - FLIGHT_TUNING.hitShove, 0);
  });

  it('meets drifting and swinging rocks where they are by then', () => {
    const t = 500 / 160;
    const still = launch({ rocks: [rock(-60, 500)] });
    expect(count(hold(still, {}, t + 1), 'hit')).toBe(0);
    const drifting = launch({ rocks: [{ ...rock(-60, 500), vx: 60 / t }] });
    expect(count(hold(drifting, {}, t + 1), 'hit')).toBe(1);
    // A quarter of its turn later it has swung from its middle to `a`.
    const swing = { ax: 60, ay: 0, az: 0, bx: 0, by: 0, bz: 0, seconds: 4 * t };
    const swinging = { ...rock(-60, 500), swing };
    expect(rockAt(swinging, t, [0, 0, 0])[0]).toBeCloseTo(0, 9);
    expect(count(hold(launch({ rocks: [swinging] }), {}, t + 1), 'hit')).toBe(1);
  });

  it('cannot tunnel through a rock, however fast it goes sideways', () => {
    const s = launch({ rocks: [rock(500, 9, 8)] }, { entrySpeed: 170, ceiling: 1e4 });
    s.vx = 6000;
    expect(count(hold(s, {}, 0.1), 'hit')).toBe(1);
  });

  it('fills up from wisps and orbs, and pays for gates', () => {
    const s = launch({
      wisps: [{ x: 0, y: 0, z: 300 }],
      orbs: [{ x: 0, y: 0, z: 600 }],
      gates: [
        { x: 30, y: 0, z: 400, radius: 60 },
        { x: 70, y: 0, z: 700, radius: 60 },
      ],
    });
    s.boostCharges = 0;
    const events = hold(s, {}, 4);
    expect(events.map((e) => `${e.type} ${e.index}`)).toEqual(['wisp 0', 'gate 0', 'orb 0']);
    expect(s.fuel).toBe(FLIGHT_TUNING.startFuel + FLIGHT_TUNING.wispFuel);
    expect(s.boostCharges).toBe(1);
    expect(s.gates).toBe(1);
    expect(s.w).toBeCloseTo(0.8 + FLIGHT_TUNING.gateW, 9);
  });

  it('gives a ring once, from either side, whichever way it faces', () => {
    const ring = { x: 0, y: 0, z: 100, radius: 40, normal: [1, 0, 0] as Dir };
    const s = launch({ gates: [ring] });
    hold(s, {}, 1);
    // Along its disc is not through it.
    expect(s.gates).toBe(0);
    for (const from of [-50, 50]) {
      const back = launch({ gates: [ring] });
      Object.assign(back, { x: from, y: 30, z: 100, vx: -2 * from, vz: 0 });
      expect(count(hold(back, {}, 1), 'gate')).toBe(1);
      back.vx = 2 * from;
      expect(count(hold(back, {}, 1), 'gate')).toBe(0);
      expect(back.gates).toBe(1);
    }
    const beside = launch({ gates: [ring] });
    Object.assign(beside, { x: -50, y: 41, z: 100, vx: 100, vz: 0 });
    expect(count(hold(beside, {}, 1), 'gate')).toBe(0);
  });

  it('pays more for each ring of a chain, until its time runs out', () => {
    // 160 cu apart is one second. The chain lives 0.7 * 10 / 5 = 1.4 s.
    const gates = [100, 260, 420, 740].map((z) => ({ x: 0, y: 0, z, radius: 40 }));
    const s = launch({ gates, par: 10 });
    const early = hold(s, {}, 1);
    expect([s.chain, early.map((e) => e.type)]).toEqual([1, ['gate']]);
    expect(s.chainLeft).toBeCloseTo(1.4 - (1 - 100 / 160), 1);
    const events = [...early, ...hold(s, {}, 4)];
    expect(events.map((e) => [e.type, e.chain ?? 0])).toEqual([
      ['gate', 0],
      ['gate', 0],
      ['chainGrow', 2],
      ['gate', 0],
      ['chainGrow', 3],
      ['chainBreak', 3],
      ['gate', 0],
    ]);
    const gains = events.flatMap((e) => (e.type === 'gate' ? [e.gain!] : []));
    [0.06, 0.07, 0.08, 0.06].forEach((w, i) => {
      expect(gains[i]).toBeCloseTo(w, 9);
    });
    expect(s.w).toBeCloseTo(0.8 + 0.27, 9);
    expect([s.chain, s.longestChain]).toEqual([1, 3]);
  });

  it('pays the same for every ring with chains off, or on a course without a par', () => {
    const gates = [100, 260].map((z) => ({ x: 0, y: 0, z, radius: 40 }));
    for (const s of [launch({ gates, par: 10 }, { ringChain: false }), launch({ gates })]) {
      expect(count(hold(s, {}, 3), 'chainGrow')).toBe(0);
      expect(s.w).toBeCloseTo(0.8 + 2 * FLIGHT_TUNING.gateW, 9);
      expect(s.longestChain).toBe(0);
    }
  });

  it('lets a missed ring be taken on the way back', () => {
    const s = launch({ gates: [{ x: 0, y: 0, z: 300, radius: 40 }] });
    s.x = 60;
    hold(s, {}, 2.5);
    expect(s.gates).toBe(0);
    s.x = 0;
    s.vz = -160;
    hold(s, {}, 1);
    expect(s.gates).toBe(1);
  });

  it('carries a runaway ship back in gently past every edge, however fast it left', () => {
    const { softWall, endWall } = FLIGHT_TUNING;
    const bounds = { x: [-200, 700], y: [-300, 100], z: [-100, 900] } as FlightLeg['bounds'];
    for (const speed of [60, 200, 500]) {
      for (const [axis, sign, edge, leg] of [
        ['x', 1, softWall, {}],
        ['z', 1, 6000 + endWall, {}],
        ['z', -1, endWall, {}],
        ['x', 1, 700, { bounds }],
        ['x', -1, 200, { bounds }],
        ['y', 1, 100, { bounds }],
        ['z', -1, 100, { bounds }],
      ] as const) {
        const s = launch({ ...leg, destination: { ...EMPTY.destination, x: 5000 } });
        const v = `v${axis}` as const;
        Object.assign(s, { vx: 0, vy: 0, vz: 0, [axis]: sign * edge, [v]: sign * speed });
        let far = 0;
        let back = 0;
        for (let i = 0; i < 8 / DT; i++) {
          stepFlight(s, COAST, DT);
          far = Math.max(far, sign * s[axis]);
          back = Math.min(back, sign * s[v]);
        }
        expect(far).toBeLessThan(edge + speed);
        expect(back).toBeLessThan(-59);
        expect(back).toBeGreaterThanOrEqual(-61);
      }
    }
  });

  it('ends at the destination or without a hull, and never by the clock', () => {
    const near = { ...EMPTY.destination, z: 500 };
    const home = launch({ length: 500, destination: near });
    expect(count(hold(home, {}, 10), 'arrive')).toBe(1);
    expect(home.outcome).toBe('arrived');
    expect(home.z).toBeCloseTo(500, -1);
    expect(flightStars(home)).toEqual([true, true, true]);
    home.leg.par = 3;
    expect(flightStars(home)).toEqual([true, true, false]);
    // Flying past it is no end: there is all the time in the world to come back.
    const beside = launch({ length: 500, destination: { ...near, x: 200 } });
    hold(beside, {}, 600);
    expect([beside.outcome, beside.hull]).toEqual([null, 4]);
    expect(flightStars(beside)).toEqual([false, false, false]);
    const wreck = launch({ rocks: [1, 2, 3, 4].map((i) => rock(0, 700 * i)) }, { hitShove: 0 });
    expect(count(hold(wreck, {}, 40), 'wreck')).toBe(1);
    expect(wreck.outcome).toBe('wrecked');
  });
});

describe('mist', () => {
  const { drag, pull, fuel, edge } = MIST;

  it('slows a coasting ship toward rest, with a limit on its pull, and feeds it', () => {
    const slow = launch({ mist: [MIST] });
    hold(slow, {}, DT);
    expect(speedOf(slow)).toBeCloseTo(FLIGHT_TUNING.entrySpeed * (1 - drag * DT), 9);
    expect(slow.fuel).toBeCloseTo(FLIGHT_TUNING.startFuel + fuel * DT, 9);
    const fast = Object.assign(launch({ mist: [MIST] }), { vz: 400 });
    hold(fast, {}, 1);
    expect(speedOf(fast)).toBeCloseTo(400 - pull, 6);
    expect(fast.w).toBe(0.8);
  });

  it('settles a ship that holds thrust, and never overfills the tank', () => {
    const s = launch({ mist: [MIST], length: 1e6 }, { startFuel: 99.9, fuelBurn: 1 });
    hold(s, { thrust: true }, 8);
    // Where a step of thrust and a step of drag cancel out.
    expect(speedOf(s)).toBeCloseTo((FLIGHT_TUNING.thrust / drag) * (1 - drag * DT), 0);
    expect(s.fuel).toBeLessThanOrEqual(FLIGHT_TUNING.maxFuel);
  });

  it('ends at the skin of a tube, softly, and says so once each way', () => {
    const line = [1000, 1400].map((z) => ({ x: 0, y: 0, z }));
    const tube = { ...MIST, tube: { line, radius: 250 } };
    const at = (x: number, z: number) => thicknessAt(tube, { x, y: 0, z });
    expect([at(0, 1200), at(250 - edge, 1200), at(250, 1200), at(0, 750)]).toEqual([1, 1, 0, 0]);
    expect(at(250 - edge / 2, 1200)).toBeCloseTo(0.5, 9);
    const s = launch({ mist: [tube] });
    const events = hold(s, { thrust: true }, 9);
    expect([count(events, 'mistIn'), count(events, 'mistOut'), s.mist]).toEqual([1, 1, 0]);
  });

  it('leaves a hole clear, and counts only the thickest of several', () => {
    const holed = { ...MIST, holes: [{ x: 0, y: 0, z: 0, radius: 100 }] };
    expect(thicknessAt(holed, { x: 0, y: 99, z: 0 })).toBe(0);
    expect(thicknessAt(holed, { x: 0, y: 100 + edge, z: 0 })).toBe(1);
    const once = launch({ mist: [MIST] });
    const twice = launch({ mist: [MIST, holed, MIST] });
    for (const s of [once, twice]) hold(s, {}, 1);
    expect(speedOf(twice)).toBe(speedOf(once));
  });

  it('does without bonus rings for the star, but pays for them', () => {
    const ring = (z: number, x = 0) => ({ x, y: 0, z, radius: 40 });
    const gates = [ring(400), { ...ring(800, 500), isBonus: true }];
    const s = launch({ gates, length: 1200, destination: { ...EMPTY.destination, z: 1200 } });
    hold(s, {}, 10);
    expect(flightStars(s)[1]).toBe(true);
    const bonus = launch({ gates: [{ ...ring(400), isBonus: true }] });
    hold(bonus, {}, 4);
    expect(bonus.w).toBeCloseTo(0.8 + FLIGHT_TUNING.gateW, 9);
  });
});

describe('gas that moves, and heavy things', () => {
  const line = [0, 20000].map((z) => ({ x: 0, y: 0, z }));
  const river = { ...MIST, tube: { line, radius: 300 }, flow: [110, 110] };
  const center = { x: 0, y: 0, z: 0 };
  const WIDE: FlightLeg['bounds'] = { x: [-5000, 5000], y: [-5000, 5000], z: [-5000, 5000] };
  const star = { ...center, pull: 240, near: 150, fade: 600, reach: 800 };
  const at = (x: number, y = 0, z = 0) => ({ x, y, z });

  it('carries a ship along at its own speed, and lets thrust go faster', () => {
    const leg = { mist: [river], length: 1e6 };
    const s = launch(leg);
    hold(s, {}, 12);
    expect(s.vz).toBeCloseTo(110, 1);
    hold(s, { thrust: true }, 8);
    expect(s.vz).toBeCloseTo(110 + FLIGHT_TUNING.thrust / MIST.drag, -1);
    expect(s.w).toBe(0.8);
  });

  it('is what a stall drags on: up to its cut of the speed through the gas, not along the course', () => {
    const { stallCut, moveSeconds } = FLIGHT_TUNING;
    // Its own drag is off, so that only the stall changes the speed.
    const leg = { mist: [{ ...river, drag: 0 }], length: 1e6 };
    const stalled = (v: Partial<Flight>, on: Partial<FlightLeg> = leg) => {
      const s = Object.assign(launch(on), { z: 1000, ...v });
      hold(s, { dodge: true }, moveSeconds);
      return s;
    };
    const slow = stalled({ vz: 250, vx: 60 });
    expect(slow.vz).toBeCloseTo(110, 1);
    expect(slow.vx).toBeCloseTo(0, 1);
    expect(stalled({ vz: 400 }).vz).toBeCloseTo(400 - stallCut, 1);
    expect(stalled({ vz: -160 }).vz).toBeCloseTo(-160 + stallCut, 1);
    // Outside, and in gas at rest, it works against the course.
    expect(stalled({ vz: 250, x: 400 }).vz).toBeCloseTo(50, 1);
    expect(stalled({ vz: 250 }, { ...leg, mist: [{ ...MIST, drag: 0 }] }).vz).toBeCloseTo(50, 1);
    // Halfway out it is half in either.
    const edge = river.tube.radius - MIST.edge / 2;
    expect(stalled({ vz: 200, x: edge }).vz).toBeCloseTo(55, 1);
    const kept = Object.assign(launch(leg), { z: 1000, vx: 100, vz: 250 });
    kept.tuning.stallKeepsNose = true;
    hold(kept, { dodge: true }, moveSeconds);
    expect([kept.vx, kept.vz].map(Math.round)).toEqual([0, 250]);
  });

  it('is mist to the last digit when its flow is zero', () => {
    const [calm, zero] = [undefined, [0, 0]].map((flow) => {
      const s = launch({ mist: [{ ...river, flow }], length: 1e6 });
      hold(s, { thrust: true, yaw: 0.2 }, 2);
      return [s.x, s.y, s.z, s.vx, s.vz, s.fuel];
    });
    expect(zero).toEqual(calm);
  });

  it('turns with the line of its tube, without a kink', () => {
    const bent = {
      ...river,
      tube: { line: [at(0), at(0, 0, 100), at(100, 0, 100)], radius: 50 },
      flow: [100, 110, 120],
    };
    const before = flowAt(bent, at(0, 0, 99.99), [0, 0, 0]);
    const after = flowAt(bent, at(0.01, 0, 100), [0, 0, 0]);
    for (let i = 0; i < 3; i++) expect(before[i]).toBeCloseTo(after[i]!, 1);
    expect(before[0]).toBeCloseTo(before[2], 1);
    expect(flowAt(bent, at(0), [0, 0, 0])[2]).toBe(100);
  });

  it('goes round in a disc, creeping inward, between its edges only', () => {
    const rounds = [
      { at: 100, round: 200, inward: 0 },
      { at: 300, round: 100, inward: 40 },
    ];
    const normal: Dir = [0, 1, 0];
    const disc = { ...center, normal, inner: 40, outer: 1000, half: 150, rounds };
    const pool = { ...MIST, disc };
    const flow = (x: number, y = 0) => flowAt(pool, at(x, y), [0, 0, 0]);
    const near = (a: Dir, b: Dir) => {
      for (let i = 0; i < 3; i++) expect(a[i]).toBeCloseTo(b[i]!, 9);
    };
    near(flow(50), [0, 0, -200]);
    near(flow(200, 70), [-20, 0, -150]);
    near(flow(900), [-40, 0, -100]);
    near(flow(0), [0, 0, 0]);
    const thick = [at(40), at(500), at(1000), at(500, 150), at(500, 150 - MIST.edge / 2)];
    expect(thick.map((p) => thicknessAt(pool, p))).toEqual([0, 1, 0, 0, 0.5]);
  });

  it('hands a ship from one body of gas to the next without a jolt', () => {
    const next = { ...river, tube: { line: line.map((p) => ({ ...p, x: 500 })), radius: 300 } };
    const calm = { ...next, flow: [0, 0] };
    const both = (x: number) => gasAt([river, calm], at(x, 0, 500))!;
    expect(both(250).drag).toBeCloseTo(MIST.drag, 9);
    expect(both(250).flow[2]).toBeCloseTo(55, 9);
    let last = both(100).flow[2];
    expect(last).toBeCloseTo(110, 9);
    for (let x = 101; x <= 400; x++) {
      const now = both(x).flow[2];
      expect(Math.abs(now - last)).toBeLessThan(5);
      last = now;
    }
    expect(last).toBe(0);
  });

  it('pulls with the square of distance, flat close by and gone at its reach', () => {
    const pullAt = (x: number) => {
      const s = Object.assign(launch({ pulls: [star], bounds: WIDE }), { ...at(x), vz: 0 });
      hold(s, {}, DT);
      return -s.vx / DT;
    };
    expect(pullAt(80)).toBeCloseTo(240, 6);
    expect(pullAt(150)).toBeCloseTo(240, 6);
    expect(pullAt(300)).toBeCloseTo(60, 6);
    expect(pullAt(799)).toBeLessThan(0.01);
    expect(pullAt(800)).toBeCloseTo(0, 9);
  });

  it('goes on pushing while the ship hangs, and a stall leaves a ship alone that rests in its gas', () => {
    const s = Object.assign(launch({ pulls: [star] }), { ...at(150), vz: 0 });
    hold(s, { dodge: true }, 0.4);
    // What it had fallen before the hang is cut, and what it falls during it stays.
    expect(s.vx).toBeCloseTo(-(0.4 - FLIGHT_TUNING.stallDelay) * 240, 0);
    const carried = Object.assign(launch({ mist: [{ ...river, pull: 1e-6 }] }), { vz: 110 });
    hold(carried, { dodge: true }, 0.6);
    expect(carried.vz).toBeCloseTo(110, 6);
  });

  it('may push past the top speed of the engine, but never past the ceiling', () => {
    const { ceiling } = FLIGHT_TUNING;
    const heavy = { ...at(0, 0, 9000), pull: 600, near: 9000, fade: 80000, reach: 90000 };
    const s = Object.assign(launch({ pulls: [heavy] }), { vz: 500 });
    let top = 0;
    for (let i = 0; i < 300; i++) {
      hold(s, { thrust: true }, DT);
      top = Math.max(top, speedOf(s));
    }
    expect(top).toBeGreaterThan(s.tuning.topSpeed + 100);
    expect(top).toBeLessThanOrEqual(ceiling + 1e-9);
  });

  it('throws a ship clear of a star, again and again, and hurts it once a second at most', () => {
    const body = { ...rock(0, 0, 70), shove: 270 };
    const s = Object.assign(launch({ rocks: [body], pulls: [star], bounds: WIDE }), {
      x: 200,
      vx: -300,
      vz: 0,
    });
    const events: FlightEvent[] = [];
    let nearest = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 240 && count(events, 'hit') === 0; i++) events.push(...hold(s, {}, DT));
    expect(s.vx).toBeCloseTo(270, 6);
    for (let i = 0; i < 360; i++) {
      events.push(...hold(s, {}, DT));
      nearest = Math.min(nearest, Math.abs(s.x));
    }
    expect([count(events, 'hit'), s.hull]).toEqual([1, 3]);
    Object.assign(s, { x: 120, vx: -400, invuln: 1 });
    for (let i = 0; i < 60; i++) {
      hold(s, {}, DT);
      nearest = Math.min(nearest, Math.abs(s.x));
    }
    expect(s.hull).toBe(3);
    expect(nearest).toBeGreaterThanOrEqual(70);
  });

  it('foretells the way of a ship with hands off, exactly, and leaves the flight alone', () => {
    const pool = { ...river, tube: { line: [at(0), at(900, 0, 900)], radius: 400 } };
    const s = launch({ mist: [pool], pulls: [{ ...star, x: 300, z: 300 }] });
    hold(s, { thrust: true, yaw: 0.3 }, 0.5);
    const before = JSON.stringify(s);
    const path = predictPath(s, 3);
    expect(JSON.stringify(s)).toBe(before);
    const pilot = handsOffPilot();
    for (let i = 0; i < 360; i++) stepFlight(s, pilot(s), DT);
    expect(path[0]!.seconds).toBe(0);
    expect(path.at(-1)).toEqual({ x: s.x, y: s.y, z: s.z, seconds: 3, charge: s.charge });
  });

  it('is flown round a star by the careful pilot, unhurt', () => {
    const ring = (x: number, z: number) => ({ x, y: 0, z, radius: 60 });
    const bounds: FlightLeg['bounds'] = { x: [-2000, 2000], y: [-2000, 2000], z: [-1500, 3000] };
    for (const mist of [undefined, [MIST]]) {
      const s = launch(
        {
          rocks: [{ ...rock(0, 900, 70), shove: 270 }],
          pulls: [{ ...star, z: 900 }],
          gates: [
            ring(0, 400),
            ring(330, 900),
            { ...ring(0, 1230), normal: [1, 0, 0] },
            ring(-330, 900),
          ],
          destination: { ...ring(-300, 100), name: 'Test' },
          bounds,
          mist,
        },
        { startFuel: 100 },
      );
      const pilot = carefulPilot({ dodges: false });
      while (s.outcome === null && s.seconds < LONG) stepFlight(s, pilot(s), DT);
      expect([s.outcome, s.gates, s.hits]).toEqual(['arrived', 4, 0]);
    }
  });

  it('ends a foretold way at a rock', () => {
    const s = launch({ rocks: [rock(0, 160)] });
    const end = predictPath(s, 3).at(-1)!;
    expect(end.seconds).toBeLessThan(1);
    expect(s.hits).toBe(0);
  });
});

describe('a star to charge at', () => {
  const star = { x: 0, y: 0, z: 600, radius: 240, light: { at: 300, rate: 0.6 } };
  const open: Partial<FlightLeg> = {
    gates: [star],
    destination: { x: 0, y: 0, z: 200, radius: 130, name: 'Test', isShut: true },
  };

  it('gives four times the light at half the distance', () => {
    expect(lightAt(star, { x: 0, y: 0, z: 300 }, [])).toBeCloseTo(0.6);
    expect(lightAt(star, { x: 600, y: 0, z: 600 }, [])).toBeCloseTo(0.15);
  });

  it('gives none in the shadow of a rock, and is no shadow itself', () => {
    const at = { x: 0, y: 0, z: 0 };
    expect(lightAt(star, at, [rock(0, 200)])).toBe(0);
    expect(lightAt(star, at, [rock(30, 200), rock(0, -50), rock(0, 600, 240)])).toBeCloseTo(0.15);
    // A rock that has drifted into the way.
    expect(lightAt(star, at, [{ ...rock(-100, 200), vx: 10 }], 10)).toBe(0);
  });

  it('is taken once the ship has gathered its light, and only then', () => {
    const s = launch(open, { entrySpeed: 0 });
    const events = hold(s, {}, 6);
    expect(s.light).toBeCloseTo(0.15);
    expect(s.charge).toBeCloseTo(0.9);
    expect(events.filter((e) => e.type === 'gate')).toEqual([]);
    const taken = hold(s, {}, 1).filter((e) => e.type === 'gate');
    expect(taken).toHaveLength(1);
    // It is no ring: it makes no stream faster and begins no chain.
    expect(taken[0]).toMatchObject({ index: 0, gain: 0 });
    expect([s.w, s.chain]).toEqual([s.entryW, 0]);
    // The rest is for the way to the next star.
    expect(hold(s, {}, 1).filter((e) => e.type === 'gate')).toEqual([]);
    expect(s.charge).toBeCloseTo(1.2);
    expect(s.outcome).toBeNull();
  });

  it('is not taken by flying through', () => {
    const s = launch({ ...open, gates: [{ ...star, x: 50, light: { at: 1, rate: 1 } }] });
    hold(s, {}, 5);
    expect(s.z).toBeGreaterThan(star.z);
    expect(s.gates).toBe(0);
  });

  it('gives nothing for a while after a hit', () => {
    const s = launch({
      gates: [{ ...star, x: 600, z: 0 }],
      rocks: [{ ...rock(0, 100), shove: 100 }],
    });
    expect(hold(s, {}, 1).some((e) => e.type === 'hit')).toBe(true);
    const { charge } = s;
    expect(s.light).toBe(0);
    hold(s, {}, 1);
    expect(s.charge).toBe(charge);
    hold(s, {}, 2);
    expect(s.charge).toBeGreaterThan(charge);
  });

  it('opens a gate that is shut', () => {
    const early = launch(open);
    hold(early, {}, 2);
    expect(early.z).toBeGreaterThan(200);
    expect(early.outcome).toBe(null);
    const charged = launch(open);
    charged.charge = 1;
    hold(charged, {}, 2);
    expect(charged.outcome).toBe('arrived');
  });

  it('stands on a course where hits are counted and never end the flight', () => {
    const s = launch({ rocks: [{ ...rock(0, 300, 100), shove: 50 }], isSafe: true });
    hold(s, { thrust: true }, 20);
    expect(s.hits).toBeGreaterThan(4);
    expect(s.hull).toBe(4);
    expect(s.outcome).not.toBe('wrecked');
  });
});

describe('keel', () => {
  const { keelBite, keelGrip, scrubCharge, keelDodge, leadMost } = FLIGHT_TUNING;
  /** The nose stays where the test puts it, so that the force of the keel can be told from how it steadies the nose. */
  const LOOSE = { leadMost: 0 };
  const ROOM = { softWall: 1e9, endWall: 1e9 };
  const keeled = (state: Partial<Flight> = {}, tuning: Partial<FlightTuning> = {}) =>
    Object.assign(launch({}, { ...ROOM, keelBite, ...tuning }), state);
  /** Degrees between where it points and where it goes. */
  const offNose = (s: Flight) => {
    const along = (s.vx * s.nose[0] + s.vy * s.nose[1] + s.vz * s.nose[2]) / speedOf(s);
    return (acos(Math.min(1, along)) * 180) / PI;
  };
  /** Turns the nose evenly to the right, with nobody at the stick. */
  const turnBy = (
    s: Flight,
    degrees: number,
    seconds: number,
    hands: Partial<FlightInput> = {},
  ) => {
    const steps = Math.round(seconds / DT);
    for (let i = 1; i <= steps; i++) {
      point(s, ((degrees * PI) / 180) * (i / steps));
      hold(s, hands, DT);
    }
  };

  it('never adds speed, and leaves the speed along the nose alone, whatever the ship does', () => {
    const rng = makeRng(4);
    const any = () => rng.range(-1, 1);
    for (let i = 0; i < 1000; i++) {
      const s = keeled({ vx: 500 * any(), vy: 500 * any(), vz: 500 * any() }, LOOSE);
      const [yaw, pitch] = [PI * any(), 1.5 * any()];
      s.nose = [cos(pitch) * sin(yaw), sin(pitch), cos(pitch) * cos(yaw)];
      s.up = [-sin(pitch) * sin(yaw), cos(pitch), -sin(pitch) * cos(yaw)];
      const along = () => s.vx * s.nose[0] + s.vy * s.nose[1] + s.vz * s.nose[2];
      const [speed, ahead] = [speedOf(s), along()];
      hold(s, {}, DT);
      expect(speedOf(s)).toBeLessThan(speed);
      expect(along()).toBeCloseTo(ahead, 8);
      expect(s.scrubbed).toBeCloseTo(speed - speedOf(s), 8);
      expect(Math.sqrt(s.keel[0] ** 2 + s.keel[1] ** 2 + s.keel[2] ** 2)).toBeLessThan(
        keelBite + 1e-6,
      );
      expect(s.fuelBurned).toBe(0);
    }
  });

  it('bends the way with a slow turn and keeps the speed, and scrubs it when thrown across', () => {
    const slow = keeled({ vz: 300 }, LOOSE);
    turnBy(slow, 90, PI);
    expect(speedOf(slow)).toBeGreaterThan(0.75 * 300);
    expect(offNose(slow)).toBeLessThan(10);
    const pushed = keeled({ vz: 300 }, LOOSE);
    turnBy(pushed, 90, PI, { thrust: true });
    expect(speedOf(pushed)).toBeGreaterThan(300);
    const yanked = keeled({ vz: 300 }, LOOSE);
    point(yanked, PI / 2);
    hold(yanked, {}, 1);
    expect(speedOf(yanked)).toBeLessThan(30);
  });

  it('steers a ship with an empty tank', () => {
    const s = keeled({ vz: 160 }, { ...LOOSE, startFuel: 0 });
    turnBy(s, 90, 1.5);
    expect(offNose(s)).toBeLessThan(20);
    expect(speedOf(s)).toBeGreaterThan(80);
  });

  it('is folded while the drift is held, and opens again without a snap', () => {
    const s = keeled({ vx: 200 });
    hold(s, { drift: true }, 1);
    expect([s.vx, s.vz, s.keelOpen, s.drifting]).toEqual([200, entrySpeed, 0, true]);
    expect(s.driftSeconds).toBeCloseTo(1, 9);
    let last = 0;
    for (let i = 0; i < 18; i++) {
      hold(s, {}, DT);
      const force = -s.keel[0];
      expect(force).toBeGreaterThan(last);
      expect(force - last).toBeLessThan(0.1 * keelBite);
      last = force;
    }
    expect(last).toBeCloseTo(keelBite, -1);
  });

  it('makes a dodge one clean step to the side', () => {
    const step = (stick: Partial<FlightInput>) => {
      const s = keeled();
      hold(s, { dodge: true, ...stick }, DT);
      hold(s, {}, 1 - DT);
      expect(offNose(s)).toBeLessThan(10);
      hold(s, {}, 1);
      return s;
    };
    const side = step({ roll: 1 });
    // Wide enough to go round a rock of 30 cu that lies dead ahead.
    expect(side.x).toBeGreaterThan(80);
    expect(side.x).toBeLessThan(110);
    // It flies on the way that it flew before.
    expect(Math.abs(side.vx)).toBeLessThan(3);
    // A stick that also turns the nose a little takes the way with it.
    expect(step({ yaw: 1 }).x).toBeLessThan(125);
    expect(keelDodge).toBeLessThan(1);
  });

  it('is folded through a stall, in a glide and in the gravity drive', () => {
    const stalled = keeled({ vx: 300, vz: 0 });
    hold(stalled, { dodge: true }, 0.4);
    expect([stalled.keelOpen, stalled.scrubbed]).toEqual([0, 0]);
    const drive = keeled({ vx: 100 });
    hold(drive, { engine: 'drive' }, 1);
    expect([drive.vx, drive.vz]).toEqual([100, entrySpeed]);
    const slab = { x: 0, y: 0, z: 1000, length: 1800, width: 200 };
    const surfaces: FlightSurface[] = [{ ...slab, normal: [0, 1, 0], along: [0, 0, 1] }];
    const over = { z: 150, y: 35, vy: -30 };
    const [glide, free] = [keelBite, 0].map((bite) => {
      const s = Object.assign(launch({ surfaces }, { keelBite: bite }), over);
      hold(s, {}, 0.3);
      const { vy } = s;
      hold(s, {}, 1);
      return { vy, gliding: s.gliding, open: s.keelOpen };
    });
    expect(glide!.gliding).toBe(0);
    expect(glide!.open).toBe(0);
    expect(free!.gliding).toBe(0);
  });

  it('holds on to the gas that the ship is in, so a river carries it along', () => {
    const line = [0, 20000].map((x) => ({ x: x - 10000, y: 0, z: 0 }));
    const river = { ...MIST, drag: 0, tube: { line, radius: 300 }, flow: [110, 110] };
    const s = Object.assign(
      launch({ mist: [river], bounds: undefined }, { ...ROOM, ...LOOSE, keelBite }),
      {
        vz: 0,
      },
    );
    hold(s, {}, 2);
    expect(s.vx).toBeCloseTo(110, 0);
    expect(s.vz).toBeCloseTo(0, 9);
  });

  it('charges the dodge with the speed that it scrubs', () => {
    const s = keeled({ vx: 0, vz: 300, dodgeReady: 0 }, LOOSE);
    point(s, PI / 2);
    let flown = 0;
    while (s.dodgeReady < 1) {
      hold(s, {}, DT);
      flown += speedOf(s) * DT;
    }
    expect(flown + scrubCharge * s.scrubbed).toBeCloseTo(FLIGHT_TUNING.dodgeDistance, -2);
    expect(s.seconds).toBeLessThan(1);
    expect(s.distanceResets).toBe(1);
    expect(keelGrip).toBeGreaterThan(0);
  });

  describe('steadies the nose', () => {
    const SECONDS = 3;
    /** Whatever forces the page lets the stick turn the ship with. */
    const TURNING = [
      {},
      { pitchTorque: 40, yawTorque: 40, pitchDamping: 14, yawDamping: 14, turnScale: 1.3 },
    ];
    const along = (s: Flight): Dir => [s.vx / speedOf(s), s.vy / speedOf(s), s.vz / speedOf(s)];
    const degrees = (a: Dir, b: Dir) =>
      (acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180) / PI;

    it.each([
      ['yaw', { yaw: 1 }],
      ['pitch', { pitch: 1 }],
      ['both', { yaw: 1, pitch: 1 }],
    ] as const)(
      'so that a full stick flies a clean circle and keeps its speed: %s',
      (_n, stick) => {
        for (const turning of TURNING) {
          const s = keeled({ vz: 300 }, { ...turning, startFuel: 100 });
          let turned = 0;
          for (let i = 0; i < SECONDS / DT; i++) {
            const before = along(s);
            hold(s, { thrust: true, ...stick }, DT);
            turned += degrees(before, along(s));
            expect(offNose(s)).toBeLessThan(leadMost + 3);
            if (s.seconds > 0.4) expect(offNose(s)).toBeGreaterThan(leadMost - 3);
          }
          expect(turned).toBeGreaterThan(140);
          expect(turned).toBeLessThan(180);
          expect(speedOf(s)).toBeGreaterThan(300);
        }
      },
    );

    it('half as far with half a stick', () => {
      const s = keeled({ vz: 300 });
      hold(s, { yaw: 0.5 }, 1);
      expect(offNose(s)).toBeCloseTo(leadMost / 2, 0);
    });

    it('and brings it back onto the way with the stick let go, not past it', () => {
      const s = keeled({ vz: 300 });
      hold(s, { yaw: 1, thrust: true }, 1);
      let past = 0;
      for (let i = 0; i < 1 / DT; i++) {
        hold(s, { thrust: true }, DT);
        const [x, , z] = along(s);
        // To the right of the way is ahead of it.
        const ahead = s.nose[0] * z - s.nose[2] * x;
        past = Math.max(past, -ahead);
        if (i * DT > 0.6) expect(offNose(s)).toBeLessThan(3);
      }
      expect(past).toBeLessThan(sin((3 * PI) / 180));
    });

    it('but turns a slow ship, or one in a drift, as if there were no keel', () => {
      const rates = (s: Flight, hands: Partial<FlightInput>) => {
        const seen: number[] = [];
        for (let i = 0; i < 90; i++) {
          hold(s, hands, DT);
          seen.push(...s.nose, ...s.up, s.pitchRate, s.yawRate, s.rollRate);
        }
        return seen;
      };
      const stick = { pitch: 0.7, yaw: -1, roll: 0.4 };
      const free = rates(keeled({ vz: 39 }, { keelBite: 0 }), stick);
      expect(rates(keeled({ vz: 39 }), stick)).toEqual(free);
      expect(rates(keeled({ vz: 500 }), { ...stick, drift: true })).toEqual(free);
      expect(rates(keeled({ vz: 500 }), stick)).not.toEqual(free);
    });

    it('swings a ship that flies tail first round to its way', () => {
      const s = keeled({ vz: 300 });
      [s.nose, s.right] = [
        [0, 0, -1],
        [-1, 0, 0],
      ];
      hold(s, {}, 1.5);
      expect(offNose(s)).toBeLessThan(5);
    });

    it('and leaves the roll alone', () => {
      const rolls = (tuning: Partial<FlightTuning>, hands: Partial<FlightInput>) => {
        const s = keeled({ vz: 300 }, tuning);
        return Array.from({ length: 60 }, () => {
          hold(s, { roll: 1, ...hands }, DT);
          return s.rollRate;
        });
      };
      const free = rolls({ keelBite: 0 }, {});
      rolls({}, { yaw: 1 }).forEach((rate, i) => {
        expect(rate).toBeCloseTo(free[i]!, 9);
      });
    });

    it('and still bends the way with taps while the engine adds speed', () => {
      const s = keeled({ vz: 340 }, { startFuel: 100 });
      for (let i = 0; i < 5; i++) {
        hold(s, { thrust: true, yaw: 1 }, 0.15);
        hold(s, { thrust: true }, 0.35);
      }
      hold(s, { thrust: true }, 0.2);
      const turned = degrees(along(s), [0, 0, 1]);
      expect(turned).toBeGreaterThan(75);
      expect(turned).toBeLessThan(85);
      expect(speedOf(s)).toBeGreaterThan(520);
    });

    it('while a drift lets the ship be thrown across its way, to slow down', () => {
      const s = keeled({ vz: 300 });
      while (offNose(s) < 90) hold(s, { drift: true, yaw: 1 }, DT);
      hold(s, {}, 1);
      console.log(`thrown across in a drift from 300: ${speedOf(s).toFixed(0)} cu/s after 1 s`);
      expect(speedOf(s)).toBeLessThan(200);
    });
  });
});

describe('sling', () => {
  const { slingReach, slingPull, slingWait, fieldMost } = FLIGHT_TUNING;
  const ROOM = { softWall: 1e9, endWall: 1e9 };
  const flying = (vz: number, tuning: Partial<FlightTuning> = {}, leg: Partial<FlightLeg> = {}) =>
    Object.assign(launch(leg, { ...ROOM, ...tuning }), { vz });
  const from = (s: Flight, p: Dir) => {
    const [x, y, z] = [s.x - p[0], s.y - p[1], s.z - p[2]];
    return Math.sqrt(x * x + y * y + z * z);
  };

  it.each([160, 300])('swings round in a circle at %s and loses no speed', (speed) => {
    const s = flying(speed);
    hold(s, { sling: true }, DT);
    // The nose is on the way and the course has no ring but the far goal straight ahead, so over the roof.
    expect(s.sling!.y).toBeCloseTo(slingReach, 0);
    const round = (2 * PI * slingReach) / speed;
    hold(s, { sling: true }, round / 2 - DT);
    expect(s.y).toBeCloseTo(2 * slingReach, -1);
    expect(s.vz).toBeLessThan(-0.99 * speed);
    hold(s, { sling: true }, round / 2);
    expect(from(s, [0, 0, 0])).toBeLessThan(2);
    expect(Math.abs(speedOf(s) / speed - 1)).toBeLessThan(0.005);
  });

  it('never makes anybody faster through the gas', () => {
    const rng = makeRng(6);
    const any = () => rng.range(-1, 1);
    let thrown = 0;
    for (let i = 0; i < 1000; i++) {
      const s = flying(500 * any());
      [s.vx, s.vy] = [500 * any(), 500 * any()];
      const [yaw, pitch] = [PI * any(), 1.5 * any()];
      s.nose = [cos(pitch) * sin(yaw), sin(pitch), cos(pitch) * cos(yaw)];
      s.up = [-sin(pitch) * sin(yaw), cos(pitch), -sin(pitch) * cos(yaw)];
      s.right = [cos(yaw), 0, -sin(yaw)];
      let speed = speedOf(s);
      for (let k = 0; k < 30; k++) {
        hold(s, { sling: true }, DT);
        expect(speedOf(s)).toBeLessThanOrEqual(speed * (1 + 1e-12));
        speed = speedOf(s);
      }
      thrown += s.slings;
    }
    expect(thrown).toBeGreaterThan(950);
  });

  it('pays out at its limit, which costs speed, and parts before half a turn at 600', () => {
    const s = flying(600);
    let most = 0;
    let [last, cause] = [600, ''];
    while (cause === '') {
      const [end] = hold(s, { sling: true }, DT).filter((e) => e.type === 'slingEnd');
      cause = end?.cause ?? '';
      most = Math.max(most, s.sling?.pull ?? 0);
      if ((s.sling?.length ?? 0) > slingReach + 1) expect(speedOf(s)).toBeLessThan(last);
      last = speedOf(s);
    }
    expect(cause).toBe('parted');
    expect(most).toBeCloseTo(slingPull, 6);
    // It has not turned right about.
    expect(s.vz).toBeGreaterThan(-0.9 * speedOf(s));
    expect(speedOf(s)).toBeLessThan(590);
    // It is the same field as under the belly, so that has to hold as much.
    expect(slingPull).toBeLessThanOrEqual(fieldMost);
  });

  it('lets go without a jolt, and holds nothing of a ship that comes nearer', () => {
    const s = flying(300);
    hold(s, { sling: true }, 0.4);
    const before = [s.vx, s.vy, s.vz];
    const events = hold(s, {}, DT);
    expect([s.vx, s.vy, s.vz]).toEqual(before);
    expect(events).toMatchObject([{ type: 'slingEnd', cause: 'release' }]);
    expect(s.sling).toBeNull();
    // Too soon, and then not.
    expect(hold(s, { sling: true }, DT)).toMatchObject([{ type: 'slingNo', why: 'wait' }]);
    hold(s, {}, slingWait);
    expect(hold(s, { sling: true }, DT)).toMatchObject([{ type: 'sling' }]);
    [s.vx, s.vy, s.vz] = [s.sling!.x - s.x, s.sling!.y - s.y, s.sling!.z - s.z];
    hold(s, { sling: true }, DT);
    expect(s.sling?.pull ?? 0).toBe(0);
  });

  it('burns 3 to 5 fuel for a right angle at 300, and counts it', () => {
    const s = flying(300, { startFuel: 50 });
    while (s.vz > 0) hold(s, { sling: true }, DT);
    expect(s.slingFuel).toBeGreaterThan(3);
    expect(s.slingFuel).toBeLessThan(5);
    expect(s.fuelBurned).toBeCloseTo(s.slingFuel, 9);
    expect(s.fuel).toBeCloseTo(50 - s.slingFuel, 9);
  });

  it('grips the gas, so that in a river the anchor goes along', () => {
    const line = [0, 40000].map((x) => ({ x: x - 20000, y: 0, z: 0 }));
    const river = { ...MIST, drag: 0, tube: { line, radius: 900 }, flow: [110, 110] };
    const s = flying(160, {}, { mist: [river], bounds: undefined });
    s.vx = 110;
    hold(s, {}, DT);
    hold(s, { sling: true }, DT);
    const at = s.sling!.x;
    hold(s, { sling: true }, 1);
    expect(s.sling!.x - at).toBeCloseTo(110, 0);
    expect(Math.hypot(s.vx - 110, s.vy, s.vz)).toBeCloseTo(160, 0);
  });

  it('is not thrown by a slow ship, nor by a fast one with an empty tank, and says why', () => {
    const why = (speed: number, startFuel: number) => {
      const s = flying(speed, { startFuel });
      const [event] = hold(s, { sling: true }, DT);
      return event?.type === 'sling' ? 'thrown' : event?.why;
    };
    expect(why(20, 50)).toBe('slow');
    expect(why(200, 0)).toBe('dry');
    expect(why(160, 0)).toBe('thrown');
    const s = flying(300, { startFuel: 2 });
    const events = hold(s, { sling: true }, 1);
    expect(events.map((e) => e.cause ?? e.type)).toEqual(['sling', 'empty', 'dry']);
    const slow = flying(160, { startFuel: 0 });
    hold(slow, { sling: true }, 2);
    expect(slow.sling).not.toBeNull();
  });

  it('is thrown to where the nose leans, else to the side of the next ring', () => {
    const thrown = (leg: Partial<FlightLeg>, lean: number) => {
      const s = flying(200, {}, leg);
      point(s, (lean * PI) / 180);
      hold(s, { sling: true }, DT);
      return [s.sling!.x, s.sling!.y].map((v) => Math.round(v / slingReach) + 0);
    };
    const gates = [{ x: -300, y: 0, z: 200, radius: 50 }];
    expect(thrown({ gates }, 0)).toEqual([-1, 0]);
    expect(thrown({ gates }, 4)).toEqual([-1, 0]);
    expect(thrown({ gates }, 10)).toEqual([1, 0]);
  });

  it('ends with a dodge, a stall or a hit, and has the keel folded while it is out', () => {
    const cause = (hands: Partial<FlightInput>, leg: Partial<FlightLeg> = {}) => {
      const s = flying(200, { keelBite: FLIGHT_TUNING.keelBite }, leg);
      hold(s, { sling: true }, 0.2);
      expect(s.keelOpen).toBe(0);
      const events = hold(s, { sling: true, ...hands }, 0.5);
      expect(s.sling).toBeNull();
      return events.find((e) => e.type === 'slingEnd')?.cause;
    };
    expect(cause({ dodge: true })).toBe('dodge');
    expect(cause({ dodge: true, yaw: 1 })).toBe('dodge');
    expect(cause({}, { rocks: [{ ...rock(0, 115), y: 80 }] })).toBe('hit');
  });

  describe('on the ship with the keel', () => {
    const { keelBite, leadMost } = FLIGHT_TUNING;
    const keeled = (vz: number, tuning: Partial<FlightTuning> = {}) =>
      flying(vz, { keelBite, ...tuning });
    /** How far the nose is off the way, in degrees. */
    const lead = (s: Flight) => {
      const along = s.vx * s.nose[0] + s.vy * s.nose[1] + s.vz * s.nose[2];
      return (Math.acos(Math.min(1, along / speedOf(s))) * 180) / PI;
    };

    it('has the nose on the way when it lets go, so that the keel has nothing to scrub', () => {
      const s = keeled(300);
      hold(s, { sling: true }, 1);
      expect(s.keelOpen).toBe(0);
      expect(lead(s)).toBeLessThan(5);
      hold(s, {}, 1);
      expect(speedOf(s)).toBeGreaterThan(295);
      // Without that, letting go costs a fifth of the speed or more.
      const loose = keeled(300, { leadMost: 0 });
      hold(loose, { sling: true }, 1);
      expect(lead(loose)).toBeGreaterThan(90);
      hold(loose, {}, 1);
      expect(speedOf(loose)).toBeLessThan(250);
    });

    it.each([
      ['yaw', 1, 'x'],
      ['yaw', -1, 'x'],
      ['pitch', 1, 'y'],
      ['pitch', -1, 'y'],
    ] as const)('goes where the stick is held, at once: %s %s', (stick, way, axis) => {
      const s = keeled(300);
      hold(s, { sling: true, [stick]: way }, DT);
      expect(s.sling![axis] / slingReach).toBeCloseTo(way, 2);
      hold(s, { sling: true, [stick]: way }, 0.4);
      for (let i = 0; i < 10; i++) {
        hold(s, { sling: true, [stick]: way }, 0.1);
        expect(Math.abs(lead(s) - leadMost)).toBeLessThan(2);
      }
      // It leans into the circle, and not out of it.
      const { x, y, z } = s.sling!;
      const [nx, ny, nz] = s.nose;
      expect((x - s.x) * nx + (y - s.y) * ny + (z - s.z) * nz).toBeGreaterThan(0);
    });

    it('ends a full circle at 300 as fast as it began', () => {
      const s = keeled(300);
      hold(s, { sling: true, yaw: 1 }, (2 * PI * slingReach) / 300);
      expect(from(s, [0, 0, 0])).toBeLessThan(5);
      expect(Math.abs(speedOf(s) - 300)).toBeLessThan(5);
    });

    it('leaves on the tangent with the keel folded when it dodges out', () => {
      const s = keeled(300);
      hold(s, { sling: true }, 0.4);
      const before: Dir = [s.vx, s.vy, s.vz];
      const { change } = dodged(s, s.right, s.tuning);
      hold(s, { sling: true, dodge: true, yaw: 1 }, DT);
      expect([s.sling, s.keelOpen]).toEqual([null, 0]);
      [s.vx, s.vy, s.vz].forEach((v, i) => {
        expect(Math.abs(v - before[i]! - change[i]!)).toBeLessThan(5);
      });
    });
  });

  it.each([0.25, 0.5, 1])(
    'gives the gas it holds the momentum of %s of a turn, and loses that energy',
    (turn) => {
      const left = (slingGrip: number) => {
        const s = flying(300, { slingGrip });
        hold(s, { sling: true }, DT);
        // Until it has turned so far: a whole turn gives back what the first half took.
        hold(s, { sling: true }, (turn * 2 * PI * slingReach) / 300);
        return (speedOf(s) / 300) ** 2;
      };
      expect(left(0)).toBeCloseTo(1, 3);
      expect(1 - left(40)).toBeCloseTo((4 * Math.sin(PI * turn) ** 2) / 40, 1.7);
      expect(1 - left(10) + 0.01).toBeGreaterThan(1 - left(40));
    },
  );

  describe('with a line that draws back in', () => {
    /** The fastest it ever was, and its speed whenever the line was short again after having been long. */
    const swung = (speed: number, slingReturn: number) => {
      const s = flying(speed, { slingReturn, startFuel: 100 });
      let [most, wasLong] = [0, false];
      const back: number[] = [];
      while (s.seconds < 4) {
        hold(s, { sling: true }, DT);
        expect(s.sling).not.toBeNull();
        most = Math.max(most, speedOf(s));
        if (wasLong && s.sling!.length < slingReach + 3) back.push(speedOf(s));
        wasLong = s.sling!.length > slingReach + 3;
      }
      return { most, back, last: speedOf(s) };
    };

    it.each([400, 500])('gives back at %s what it took, and never more', (speed) => {
      const { most, back } = swung(speed, 1);
      expect(most).toBeLessThanOrEqual(speed * (1 + 1e-9));
      expect(back.length).toBeGreaterThan(0);
      for (const v of back) expect(speed - v).toBeLessThan(10);
    });

    it('gives back less when it is told to, and nothing as the rules stand', () => {
      expect(FLIGHT_TUNING.slingReturn).toBe(0);
      expect(swung(500, 0.8).last).toBeLessThan(480);
      const { back, last } = swung(500, 0);
      expect(back).toEqual([]);
      expect(last).toBeLessThan(310);
    });

    it('changes nothing below the speed at which the line pays out', () => {
      const end = (slingReturn: number) => {
        const s = flying(300, { slingReturn });
        hold(s, { sling: true }, 0.7);
        return [s.x, s.y, s.z, speedOf(s)].map((v) => Math.round(v * 10) / 10 + 0);
      };
      expect(end(1)).toEqual(end(0));
    });
  });

  it('says beforehand whether the line will hold, pay out or part', () => {
    const FREE_FLIGHT = { ...FREE, ...ROOM };
    for (let speed = 20; speed <= 700; speed += 20) {
      const s = flying(speed, { startFuel: 100 });
      const events = hold(s, { sling: true }, 3);
      const isParted = events.some((e) => e.type === 'slingEnd' && e.cause === 'parted');
      const isPaid = (s.sling?.length ?? 0) > slingReach + 1;
      const isThrown = events.some((e) => e.type === 'sling');
      const seen = !isThrown ? 'none' : isParted ? 'parts' : isPaid ? 'pays' : 'holds';
      expect([speed, slingAt(speed, FREE_FLIGHT)]).toEqual([speed, seen]);
    }
    expect(slingAt(200, { ...FREE_FLIGHT, slingPull: 0 })).toBe('none');
  });

  it('shows the way that the ship takes once it is let go', () => {
    const s = flying(200);
    hold(s, { sling: true }, 0.5);
    const { x, y, z } = predictPath(s, 1).at(-1)!;
    expect(x).toBeCloseTo(s.x + s.vx, 6);
    expect([y, z]).toEqual([expect.closeTo(s.y + s.vy, 6), expect.closeTo(s.z + s.vz, 6)]);
    expect(s.sling).not.toBeNull();
  });
});

describe('the field under the belly', () => {
  const slab: FlightSurface = {
    ...{ x: 0, y: 0, z: 1000, length: 1800, width: 200 },
    ...{ normal: [0, 1, 0], along: [0, 0, 1] },
  };
  const WIDE: FlightLeg['bounds'] = { x: [-5000, 5000], y: [-5000, 5000], z: [-5000, 5000] };
  const over = (surface: FlightSurface, ship: Partial<Flight>) =>
    Object.assign(launch({ surfaces: [surface], bounds: WIDE }), { z: 150, y: 35, ...ship });
  const rolled: Partial<Flight> = { up: [0, -1, 0], right: [-1, 0, 0] };

  it('absorbs a soft landing into a glide, which costs a little speed and gives the dodge back', () => {
    const s = over(slab, { vy: -30, dodgeReady: 0 });
    const before = speedOf(s);
    const events: FlightEvent[] = [];
    while (s.z < 1890) {
      events.push(...hold(s, {}, DT));
      expect(s.vy).toBeLessThanOrEqual(1e-9);
    }
    expect([s.gliding, s.glides, s.bounces, s.hits]).toEqual([0, 1, 0, 0]);
    expect(events).toMatchObject([
      { type: 'glide', surface: 0 },
      { type: 'flipReset', cause: 'glide', surface: 0 },
    ]);
    const { glideDrag } = FLIGHT_TUNING;
    // So much per second is as much for each cu flown, whatever the speed.
    expect(s.vz).toBeCloseTo(entrySpeed - glideDrag * (1890 - 175), -1);
    expect(speedOf(s)).toBeLessThan(before);
    hold(s, {}, 0.5);
    expect([s.gliding, s.fieldPress]).toEqual([-1, 0]);
  });

  it('gives the dodge back once a surface, however often the ship lands', () => {
    const s = over(slab, { y: 25 });
    hold(s, {}, 0.5);
    Object.assign(s, { y: 60, dodgeReady: 0 });
    hold(s, {}, DT);
    s.y = 25;
    hold(s, {}, 0.5);
    expect([s.glides, s.flipResets]).toEqual([2, 0]);
    expect(s.dodgeReady).toBeLessThan(1);
  });

  it('bounces a ship that comes in faster, unharmed and no faster than before', () => {
    for (const closing of [41, 60, 89]) {
      const s = over(slab, { vy: -closing });
      const before = speedOf(s);
      const events = hold(s, {}, 1.5);
      expect(events).toMatchObject([{ type: 'bounce', surface: 0 }]);
      expect(s.vy).toBeGreaterThan(0.6 * closing);
      expect(s.vy).toBeLessThanOrEqual(FLIGHT_TUNING.fieldBounce * closing + 1e-9);
      expect(speedOf(s)).toBeLessThanOrEqual(before);
      expect([s.hits, s.vz]).toEqual([0, entrySpeed]);
    }
  });

  it('is no help to a ship that comes in too hard, or roof first', () => {
    for (const ship of [{ vy: -100 }, { vy: -30, ...rolled }]) {
      const s = over(slab, ship);
      const events = hold(s, {}, 2);
      expect(events[0]).toMatchObject({ type: 'hit', surface: 0 });
      expect([s.hits, s.hull, s.y > 0]).toEqual([1, 3, true]);
    }
  });

  it('never pulls: a ship near it flies on as it was, and one under thrust leaves', () => {
    const past = over(slab, { y: 20 });
    const { vz } = past;
    hold(past, {}, 1);
    expect([past.y, past.vy]).toEqual([20, 0]);
    expect(past.vz).toBeLessThan(vz);
    const roof = over(slab, { y: 20, ...rolled });
    hold(roof, {}, 1);
    expect([roof.y, roof.vz, roof.gliding]).toEqual([20, entrySpeed, -1]);
    const leaving = over(slab, { y: 20, vy: 20 });
    hold(leaving, {}, 1);
    expect([leaving.vy, leaving.vz, leaving.glides]).toEqual([20, entrySpeed, 0]);
  });

  it('works from the other side, and the hull is solid there too, but not past its edges', () => {
    const under = over(slab, { y: -35, vy: 30, ...rolled });
    hold(under, {}, 2);
    expect([under.gliding, under.hits]).toEqual([0, 0]);
    const fast = over(slab, { y: -35, vy: 890 });
    hold(fast, {}, 1);
    expect([fast.hits, fast.y < 0]).toEqual([1, true]);
    const safe = over(slab, { vy: -300, invuln: 9 });
    hold(safe, {}, 1);
    expect([safe.hits, safe.y > 0]).toEqual([0, true]);
    const beside = over(slab, { x: 101, vy: -300 });
    hold(beside, {}, 1);
    expect([beside.hits, beside.vy]).toEqual([0, -300]);
  });

  /** Goes round a hollow with the belly held to it. */
  const carve = (speed: number, bend = -300) => {
    const hollow = { ...slab, z: 0, length: 471, bend };
    const s = over(hollow, { z: -400, y: 12, vz: speed });
    // It comes in along the start of the curve.
    const start = spotOn(hollow, { x: 0, y: 300 - 280 * cos(0.77), z: -280 * sin(0.77) });
    const [, c, n] = start.normal;
    Object.assign(s, {
      y: 300 - 280 * cos(0.77),
      z: -280 * sin(0.77),
      vy: -speed * n,
      vz: speed * c,
    });
    let glided = 0;
    for (let i = 0; i < 360; i++) {
      const { normal, isOver } = spotOn(hollow, s);
      if (isOver)
        Object.assign(s, { up: normal, right: [1, 0, 0], nose: [0, -normal[2], normal[1]] });
      hold(s, {}, DT);
      if (s.gliding === 0) glided += 1;
    }
    return { s, glided };
  };

  it('carries a ship round a hollow at 250, no faster than it came, but not at 400', () => {
    const { s, glided } = carve(250);
    expect(s.hits).toBe(0);
    expect(glided).toBeGreaterThan(100);
    // In at 44 degrees down, out at about as much up.
    expect(s.vy / speedOf(s)).toBeGreaterThan(0.6);
    expect(speedOf(s)).toBeLessThan(250);
    expect(speedOf(s)).toBeGreaterThan(200);
    expect(carve(400).s.hits).toBe(1);
  });

  it('knows the place of a ship over a curve, from outside and in its hollow', () => {
    const [c, n] = [cos(0.5), sin(0.5)];
    const hull = { ...slab, z: 0, length: 1200, bend: 600 };
    const place = { x: 0, y: 610 * c - 600, z: 610 * n };
    const outside = spotOn(hull, place);
    expect(outside.height).toBeCloseTo(10, 9);
    expect(outside.isOver).toBe(true);
    for (let i = 0; i < 3; i++) expect(outside.normal[i]).toBeCloseTo([0, c, n][i]!, 9);
    expect(spotOn({ ...hull, length: 590 }, place).isOver).toBe(false);
    const hollow = spotOn({ ...hull, bend: -600 }, { x: 0, y: 600 - 590 * c, z: 590 * n });
    expect(hollow.height).toBeCloseTo(10, 9);
    expect(hollow.isOver).toBe(true);
    for (let i = 0; i < 3; i++) expect(hollow.normal[i]).toBeCloseTo([0, c, -n][i]!, 9);
  });
});

describe('danger and fairness', () => {
  const LEGS = 40;
  /** Seconds to cross a leg at the speed that ships enter with. */
  const PAR = 6000 / FLIGHT_TUNING.entrySpeed;
  const fly = (makePilot: () => Pilot) =>
    Array.from({ length: LEGS }, (_, i) => {
      const s = createFlight(makeLeg(i + 1), 0.8, { ...FREE });
      const pilot = makePilot();
      while (s.outcome === null && s.seconds < LONG) stepFlight(s, pilot(s), DT);
      return s;
    });
  const hurt = (flights: Flight[]) => flights.filter((s) => s.hits > 0).length / LEGS;

  it('hits a pilot who never turns, and often one who reacts late', () => {
    expect(hurt(fly(straightPilot))).toBeGreaterThanOrEqual(0.8);
    const casual = hurt(fly(casualPilot));
    expect(casual).toBeGreaterThanOrEqual(0.4);
    expect(casual).toBeLessThanOrEqual(0.65);
  });

  it('leaves a ship that nobody touches alone for its first five seconds', () => {
    for (let seed = 1; seed <= LEGS; seed++) {
      const s = createFlight(makeLeg(seed), 0.8, { ...FREE });
      hold(s, {}, 5);
      expect(s.hits).toBe(0);
    }
  });

  it.each([true, false])('lets a careful pilot take every ring unhurt, dodges %s', (dodges) => {
    const flights = fly(() => carefulPilot({ dodges }));
    expect(flights.filter((s) => s.hits > 0).map((s) => s.leg.seed)).toEqual([]);
    expect(flights.every((s) => s.outcome === 'arrived' && s.gates === 3)).toBe(true);
    expect(Math.max(...flights.map((s) => s.seconds))).toBeLessThan(1.3 * PAR);
    expect(flights.some((s) => s.dodges > 0)).toBe(dodges);
  });

  it('lets a pilot who creeps along get through unhurt too, in twice the time', () => {
    const flights = fly(() => carefulPilot({ dodges: false, cruise: 75 }));
    expect(flights.filter((s) => s.hits > 0 || s.outcome !== 'arrived')).toEqual([]);
    expect(Math.min(...flights.map((s) => s.seconds))).toBeGreaterThan(2 * PAR);
  });

  it('gets the same pilot through a tight row of rings sooner with the dodge than without', () => {
    const LENGTH = 900 + 500 * 10;
    const seconds = (dodges: boolean) => {
      let sum = 0;
      for (const aside of [60, 80, 100, 120, 140]) {
        const gates = Array.from({ length: 10 }, (_, i) => {
          return { x: i % 2 ? aside : -aside, y: 0, z: 900 + 500 * i, radius: 40 };
        });
        const destination = { ...EMPTY.destination, z: LENGTH };
        const s = launch({ gates, length: LENGTH, destination }, { startFuel: 100 });
        const pilot = carefulPilot({ dodges });
        while (s.outcome === null && s.seconds < LONG) stepFlight(s, pilot(s), DT);
        sum += s.seconds;
      }
      return sum;
    };
    expect(seconds(true)).toBeLessThan(0.95 * seconds(false));
  });

  it('brings a first-timer through a winding row of rings only with a steadier ship', () => {
    const gates = [0, 300, 200, 700, 300, 600].map((x, i) => {
      return { x, y: 0, z: 700 * (i + 1), radius: 60 };
    });
    const leg = { gates, length: 4900, destination: { ...EMPTY.destination, z: 4900 } };
    const flown = (tuning: Partial<FlightTuning>, tool?: FirstTool) => {
      const s = launch(leg, { startFuel: 100, softWall: 1200, ...tuning });
      const pilot = firstTimer(tool);
      while (s.outcome === null && s.seconds < LONG) stepFlight(s, pilot(s), DT);
      return s;
    };
    expect(flown({}).outcome).toBeNull();
    for (const tool of ['none', 'stall', 'brake'] as const) {
      const s = flown(STEADY_FLIGHT, tool);
      expect([s.outcome, s.gates]).toEqual(['arrived', 6]);
    }
  });

  it('takes rings that turn away, with rocks that swing across the way', () => {
    const gates: FlightLeg['gates'] = [];
    const rocks: FlightLeg['rocks'] = [];
    let [x, z] = [0, 700];
    for (let i = 0; i < 7; i++) {
      const heading = i % 2 ? 1.2 : 0;
      gates.push({ x, y: 40 * i, z, radius: 60, normal: [sin(heading), 0, cos(heading)] });
      const swing = { ax: 90, ay: 0, az: 0, bx: 0, by: 60, bz: 0, seconds: 5 + i };
      const [dx, dz] = [650 * sin(heading), 650 * cos(heading)];
      if (i < 6) rocks.push({ ...rock(x + dx / 2, z + dz / 2, 35), y: 40 * i, swing });
      x += dx;
      z += dz;
    }
    const destination = { ...gates.pop()!, name: 'Test' };
    const bounds = { x: [-500, 2500], y: [-900, 900], z: [-500, 5500] } as FlightLeg['bounds'];
    const s = launch({ gates, rocks, destination, bounds }, { startFuel: 100 });
    const pilot = carefulPilot();
    while (s.outcome === null && s.seconds < LONG) stepFlight(s, pilot(s), DT);
    expect([s.outcome, s.gates, s.hits]).toEqual(['arrived', 6, 0]);
  });

  it('does not bend its path into a rock that it is just clearing', () => {
    // From a course where it did: coasting clears the first rock from below, and the ones behind it ask for
    // a push up. Where that push ends is clear again, but the bend on the way there is not.
    const field: [x: number, y: number, z: number, radius: number][] = [
      [-333, -431, 98, 52],
      [86, -252, 106, 54],
      [-69, -227, 208, 85],
      [165, -445, 242, 84],
      [126, -115, 327, 82],
      [-244, -471, 369, 52],
      [37, -532, 429, 78],
      [-22, 24, 755, 52],
      [41, 8, 825, 60],
      [-51, -355, 859, 46],
      [-257, -219, 1030, 51],
      [111, -55, 1071, 59],
    ];
    const leg = {
      length: 2990,
      rocks: field.map(([x, y, z, radius]) => ({ ...rock(x, z, radius), y })),
      gates: [{ x: 54, y: 133, z: 1690, radius: 40 }],
      destination: { ...EMPTY.destination, z: 2990 },
    };
    const hurt: number[] = [];
    for (let y = -270; y <= -240; y++) {
      const s = launch(leg);
      Object.assign(s, { x: -82, y, vx: -16, vy: -63, dodgeReady: 0.2 });
      s.nose = [-1, 0, 0];
      s.right = [0, 0, 1];
      const pilot = carefulPilot();
      while (s.outcome === null && s.seconds < LONG) stepFlight(s, pilot(s), DT);
      if (s.hits > 0) hurt.push(y);
    }
    expect(hurt).toEqual([]);
  });

  it('repeats a flight exactly', () => {
    expect(makeLeg(7)).toEqual(makeLeg(7));
    const once = () => {
      const s = createFlight(makeLeg(7), 0.8, { ...FREE });
      const pilot = casualPilot();
      while (s.outcome === null && s.seconds < LONG) stepFlight(s, pilot(s), DT);
      return [s.x, s.y, s.w, s.seconds, s.fuel];
    };
    expect(once()).toEqual(once());
  });

  it('brings every first-timer through the same rings in mist, with the ship as it is', () => {
    const gates = [0, 300, 200, 700, 300, 600].map((x, i) => {
      return { x, y: 0, z: 700 * (i + 1), radius: 60 };
    });
    const destination = { ...EMPTY.destination, z: 4900 };
    for (const tool of ['none', 'stall', 'brake'] as const) {
      const leg = { gates, length: 4900, destination, mist: [MIST] };
      const s = launch(leg, { startFuel: 100, softWall: 1200 });
      const pilot = firstTimer(tool);
      while (s.outcome === null && s.seconds < LONG) stepFlight(s, pilot(s), DT);
      expect([s.outcome, s.gates]).toEqual(['arrived', 6]);
    }
  });

  it('flies a stored run to the same end, or its rules have a new version', () => {
    // Pilots may change freely, so the hands are written down: [seconds, what is held].
    const run: [number, Partial<FlightInput>][] = [
      [0.8, { thrust: true, yaw: 0.6 }],
      [0.1, { dodge: true, pitch: 1, roll: 0.4 }],
      [1.2, { thrust: true, pitch: -0.5, roll: -1 }],
      [0.1, { boost: true }],
      [1.5, { brake: true, yaw: -1 }],
      [9, { thrust: true, pitch: 0.05 }],
      [0.7, { dodge: true }],
      [3, { thrust: true, yaw: 0.3, pitch: 0.2 }],
    ];
    const endOf = (tuning: Partial<FlightTuning>, held: Partial<FlightInput> = {}) => {
      const s = createFlight(makeLeg(7), 0.8, { ...FLIGHT_TUNING, ...tuning });
      for (const [seconds, hands] of run) hold(s, { ...hands, ...held }, seconds);
      const { x, y, z, vx, vy, vz, w, fuel, dodgeReady, dodges, stalls, hits } = s;
      return [x, y, z, vx, vy, vz, w, fuel, dodgeReady, dodges, stalls, hits];
    };
    // Whoever folds the keel for good flies as before there was one, to the last digit.
    const nine = { dodgeKick: 70, dodgeKickGrowth: 0, dodgeSafeSeconds: 0 };
    const before = { ...nine, dodgeDistance: 2000 };
    // Nor does it steady the nose of a ship that wants none of that.
    const loose = endOf({ ...nine, leadMost: 0 });
    const folded = endOf({ ...before, keelBite: 0 });
    expect(folded).toEqual([
      -65.17114824135679, 557.6857394263787, 6665.560033087603, 71.16660273137897,
      -52.02940529873999, -98.11660829865546, 0.8, 4.0000000000011795, 0.5058046859903179, 1, 1, 0,
    ]);
    expect(endOf(before, { drift: true })).toEqual(folded);
    expect(loose).toEqual([
      184.72134108154114, 1315.8493092196281, 4150.577604365758, -36.0430436196391,
      -55.52358558617413, 26.846012317593402, 0.8, 0, 1, 1, 1, 0,
    ]);
    // With the dodge as it was, it is version 10.
    expect(endOf(nine)).toEqual([
      433.4748121786112, 810.3460924048375, 5961.03322769497, 512.0804160098724, -38.31620437133283,
      -125.53650599009204, 0.8, 0, 1, 1, 1, 0,
    ]);
    expect({ version: RULES_VERSION, end: endOf({}) }).toEqual({
      version: 16,
      end: [
        138.23674029267812, 874.8522219919082, 5816.898068608915, 531.9862948572712,
        64.65694584796154, -115.40801974379447, 0.8, 0, 1, 1, 1, 0,
      ],
    });
  });
});
