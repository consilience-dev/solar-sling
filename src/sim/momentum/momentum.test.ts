import { describe, expect, it } from 'vitest';
import { cos, sin } from '@/core/dmath';
import {
  carefulPilot,
  casualPilot,
  createFlight,
  FLIGHT_TUNING,
  type Flight,
  type FlightEvent,
  type FlightInput,
  type FlightLeg,
  type FlightTuning,
  flightStars,
  makeLeg,
  type Pilot,
  stepFlight,
  straightPilot,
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

function launch(leg: Partial<FlightLeg> = {}, tuning: Partial<FlightTuning> = {}): Flight {
  return createFlight({ ...EMPTY, ...leg }, 0.8, { ...FLIGHT_TUNING, ...tuning });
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

const count = (events: FlightEvent[], type: FlightEvent['type']) =>
  events.filter((e) => e.type === type).length;

describe('momentum', () => {
  it('keeps its velocity whatever the nose does', () => {
    const s = launch();
    s.vx = 40;
    s.vy = -15;
    hold(s, { pitch: 1, yaw: -0.6, roll: 0.3 }, 3);
    expect([s.vx, s.vy]).toEqual([40, -15]);
    expect(s.x).toBeCloseTo(120, 6);
    expect(s.y).toBeCloseTo(-45, 6);
    expect(s.w).toBe(0.8);
  });

  it('adds thrust along the nose to the velocity it has', () => {
    const s = launch();
    s.vy = 50;
    point(s, Math.PI / 2);
    hold(s, { thrust: true }, 0.5);
    expect(s.vx).toBeCloseTo(0.5 * FLIGHT_TUNING.thrustSide, 6);
    expect(s.vy).toBeCloseTo(50, 6);
    point(s, -Math.PI / 2);
    hold(s, { thrust: true }, 0.25);
    expect(s.vx).toBeCloseTo(0.25 * FLIGHT_TUNING.thrustSide, 6);
  });

  it('gains rapidity ahead, loses it backwards, and never falls below half', () => {
    const s = launch();
    hold(s, { thrust: true }, 1);
    expect(s.w).toBeCloseTo(0.8 + FLIGHT_TUNING.thrustW, 6);
    point(s, Math.PI);
    hold(s, { thrust: true }, 1);
    expect(s.w).toBeCloseTo(0.8, 6);
    s.tuning.thrustW = 5;
    hold(s, { thrust: true }, 0.5);
    expect(s.w).toBe(0.4);
    expect(s.vz).toBeGreaterThan(0);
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
    const { w } = s;
    hold(s, { thrust: true }, 1);
    expect(s.w).toBe(w);
    expect(s.thrusting).toBe(false);
  });

  it('spends one charge per press on a shove along the nose', () => {
    const s = launch();
    point(s, Math.PI / 2);
    const events = hold(s, { boost: true }, 0.5);
    expect(count(events, 'boost')).toBe(1);
    expect(s.boostCharges).toBe(FLIGHT_TUNING.startCharges - 1);
    expect(s.vx).toBeCloseTo(FLIGHT_TUNING.boostSide, 9);
    expect(s.fuel).toBe(FLIGHT_TUNING.startFuel);
    s.boostCharges = 0;
    hold(s, {}, DT);
    expect(count(hold(s, { boost: true }, DT), 'boost')).toBe(0);
  });

  it('rushes ahead for a moment after a boost straight ahead, and not after one to the side', () => {
    const gained = (yaw: number) => {
      const s = launch({}, { boostW: 0 });
      point(s, yaw);
      hold(s, { boost: true }, 2);
      return s.z - 2 * launch().vz;
    };
    // A fade from `surge` to nothing covers half of it on average.
    const { surge, surgeSeconds } = FLIGHT_TUNING;
    expect(gained(0) / (0.5 * surge * surgeSeconds * launch().vz)).toBeCloseTo(1, 1);
    expect(gained(Math.PI / 2)).toBeCloseTo(0, 6);
  });

  it('sheds side velocity only with the stabiliser on', () => {
    const s = launch({}, { stabiliser: 1 });
    s.vx = 100;
    hold(s, {}, 1);
    expect(s.vx).toBeCloseTo(20, 6);
    hold(s, {}, 1);
    expect(s.vx).toBe(0);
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
  it('pushes the held way, ahead with thrust, and both at once for the same fuel', () => {
    const side = launch();
    hold(side, { engine: 'drive', dirX: -1 }, 0.5);
    expect(side.vx).toBeCloseTo(-0.5 * FLIGHT_TUNING.thrustSide, 6);
    expect(side.w).toBe(0.8);
    const ahead = launch();
    hold(ahead, { engine: 'drive', thrust: true }, 0.5);
    expect(ahead.vx).toBe(0);
    expect(ahead.w).toBeCloseTo(0.8 + 0.5 * FLIGHT_TUNING.thrustW, 6);
    const both = launch();
    hold(both, { engine: 'drive', thrust: true, dirY: 1 }, 0.5);
    expect(both.vy).toBeCloseTo((0.5 * FLIGHT_TUNING.thrustSide) / Math.sqrt(2), 6);
    for (const s of [side, ahead, both]) {
      expect(s.fuelBurned).toBeCloseTo(0.5 * FLIGHT_TUNING.fuelBurn, 6);
    }
  });

  it('boosts the held way, or ahead with nothing held', () => {
    const s = launch();
    hold(s, { engine: 'drive', boost: true, dirX: 0.4 }, DT);
    expect(s.vx).toBeCloseTo(FLIGHT_TUNING.boostSide, 0);
    hold(s, { engine: 'drive' }, DT);
    const { vx } = s;
    hold(s, { engine: 'drive', boost: true }, DT);
    expect(s.vx).toBe(vx);
    expect(s.w).toBeCloseTo(0.8 + FLIGHT_TUNING.boostW, 9);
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
  it('adds a push in the held direction, once per press and per charge', () => {
    const s = launch();
    s.vx = 10;
    const events = hold(s, { dodge: true, dirX: 3, dirY: 4 }, 1);
    expect(count(events, 'dodge')).toBe(1);
    expect(s.vx).toBeCloseTo(10 + 0.6 * FLIGHT_TUNING.dodgeSpeed, 9);
    expect(s.vy).toBeCloseTo(0.8 * FLIGHT_TUNING.dodgeSpeed, 9);
    hold(s, {}, 0.1);
    expect(count(hold(s, { dodge: true }, 0.1), 'dodge')).toBe(0);
    hold(s, {}, FLIGHT_TUNING.dodgeSeconds);
    expect(count(hold(s, { dodge: true }, 0.1), 'dodge')).toBe(1);
  });

  it('goes up with nothing held, and is safe for its first moment only', () => {
    const s = launch();
    hold(s, { dodge: true }, DT);
    expect([s.vx, s.vy]).toEqual([0, FLIGHT_TUNING.dodgeSpeed]);
    const hits = (wait: number) => {
      const flight = launch({ rocks: [rock(0, 60)] });
      flight.tuning.dodgeSpeed = 0;
      hold(flight, {}, 0.2);
      hold(flight, { dodge: true }, wait);
      return flight.hits;
    };
    expect(hits(0.1)).toBe(0);
    expect(hits(0.5)).toBe(1);
  });

  it('comes back at once for skimming a rock, but not for hitting it', () => {
    const skim = launch({ rocks: [rock(30, 500)] });
    skim.dodgeReady = 0;
    expect(count(hold(skim, {}, 8), 'flipReset')).toBe(1);
    expect(skim.hits).toBe(0);
    const hit = launch({ rocks: [rock(10, 500)] });
    expect(count(hold(hit, {}, 8), 'flipReset')).toBe(0);
    expect(hit.hits).toBe(1);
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
    expect(s.vx).toBe(0);
    expect(s.vy).toBeCloseTo(1 + FLIGHT_TUNING.hitShove, 9);
  });

  it('meets a drifting rock where it is by then', () => {
    const t = 500 / launch().vz;
    const s = launch({ rocks: [{ ...rock(-30, 500), vx: 0 }] });
    expect(count(hold(s, {}, t + 1), 'hit')).toBe(0);
    const pace = (() => {
      const probe = launch();
      hold(probe, {}, 1);
      return probe.t / probe.seconds;
    })();
    const drifting = launch({ rocks: [{ ...rock(-30, 500), vx: 30 / (t * pace) }] });
    expect(count(hold(drifting, {}, t + 1), 'hit')).toBe(1);
  });

  it('cannot tunnel through a rock, however fast it goes sideways', () => {
    const s = launch({ rocks: [rock(500, 9, 8)] });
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

  it('carries a runaway ship back in gently, however fast it left', () => {
    for (const speed of [60, 200, 500]) {
      const s = launch();
      s.vx = speed;
      let far = 0;
      let back = 0;
      while (s.outcome === null) {
        stepFlight(s, COAST, DT);
        far = Math.max(far, s.x);
        back = Math.min(back, s.vx);
      }
      expect(far).toBeLessThan(FLIGHT_TUNING.softWall + speed);
      expect(back).toBeGreaterThanOrEqual(-61);
      expect(s.hits).toBe(0);
    }
  });

  it('ends at the gate, beside it, or without a hull', () => {
    const home = launch({ length: 500 });
    expect(count(hold(home, {}, 10), 'arrive')).toBe(1);
    expect(home.outcome).toBe('arrived');
    expect(home.z).toBe(500);
    expect(flightStars(home)).toEqual([true, true, false]);
    const beside = launch({ length: 500, destination: { ...EMPTY.destination, x: 5000 } });
    beside.tuning.softWall = 1e6;
    hold(beside, {}, 10);
    expect(beside.outcome).toBe('missed');
    const wreck = launch({ rocks: [1, 2, 3, 4].map((i) => rock(0, 700 * i)) }, { hitShove: 0 });
    expect(count(hold(wreck, {}, 40), 'wreck')).toBe(1);
    expect(wreck.outcome).toBe('wrecked');
  });
});

describe('danger and fairness', () => {
  const LEGS = 40;
  const fly = (makePilot: () => Pilot) =>
    Array.from({ length: LEGS }, (_, i) => {
      const s = createFlight(makeLeg(i + 1), 0.8);
      const pilot = makePilot();
      while (s.outcome === null) stepFlight(s, pilot(s), DT);
      return s;
    });
  const hurt = (flights: Flight[]) => flights.filter((s) => s.hits > 0).length / LEGS;

  it('hits a pilot who never turns, and often one who reacts late', () => {
    expect(hurt(fly(straightPilot))).toBeGreaterThanOrEqual(0.8);
    const casual = hurt(fly(casualPilot));
    expect(casual).toBeGreaterThanOrEqual(0.4);
    expect(casual).toBeLessThanOrEqual(0.65);
  });

  it('lets a careful pilot through unhurt', () => {
    const flights = fly(carefulPilot);
    expect(flights.filter((s) => s.hits > 0).map((s) => s.leg.seed)).toEqual([]);
    expect(flights.every((s) => s.outcome === 'arrived')).toBe(true);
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
      while (s.outcome === null) stepFlight(s, pilot(s), DT);
      if (s.hits > 0) hurt.push(y);
    }
    expect(hurt).toEqual([]);
  });

  it('repeats a flight exactly', () => {
    expect(makeLeg(7)).toEqual(makeLeg(7));
    const once = () => {
      const s = createFlight(makeLeg(7), 0.8);
      const pilot = casualPilot();
      while (s.outcome === null) stepFlight(s, pilot(s), DT);
      return [s.x, s.y, s.w, s.seconds, s.fuel];
    };
    expect(once()).toEqual(once());
  });
});
