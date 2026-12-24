import { describe, expect, it } from 'vitest';
import {
  clockOf,
  createFlight,
  FLIGHT_TUNING,
  type Flight,
  type FlightEvent,
  type FlightInput,
  type FlightLeg,
  flightStars,
  idle,
  pushWay,
  stepFlight,
} from './index';

const DT = 1 / 120;
const { backHold, backCost, entrySpeed } = FLIGHT_TUNING;
/** The second ring lies off to the side of the first, and up. */
const LEG: FlightLeg = {
  ...{ seed: 0, length: 3000, rocks: [], wisps: [], orbs: [], par: 40 },
  gates: [
    { x: 0, y: 0, z: 200, radius: 50 },
    { x: 600, y: 300, z: 200, radius: 50, normal: [1, 0, 0] },
  ],
  destination: { x: 0, y: 0, z: 3000, radius: 130, name: 'Test' },
  bounds: { x: [-9000, 9000], y: [-9000, 9000], z: [-9000, 9000] },
};

const launch = (leg: Partial<FlightLeg> = {}): Flight =>
  createFlight({ ...LEG, ...leg }, 0.8, { ...FLIGHT_TUNING, keelBite: 0 });

function hold(s: Flight, input: Partial<FlightInput>, seconds: number): FlightEvent[] {
  const events: FlightEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    stepFlight(s, { ...idle(), ...input }, DT);
    events.push(...s.events);
  }
  return events;
}
/** The way back is offered, as it is after a miss, and the pilot takes it. */
function back(s: Flight, input: Partial<FlightInput> = {}): FlightEvent[] {
  s.offer = 'missed';
  return hold(s, { ...input, back: true }, backHold);
}

describe('going back to the last ring', () => {
  it('sets the ship into the ring that it took last, on its way to the next', () => {
    const s = launch();
    hold(s, { thrust: true }, 1.5);
    expect(s.gates).toBe(1);
    hold(s, { thrust: true, yaw: 1, roll: 1 }, 2);
    const events = back(s);
    expect(events.filter((e) => e.type === 'back')).toMatchObject([
      { index: 0, x: 0, y: 0, z: 200 },
    ]);
    // One step has been flown since.
    const way = [600, 300, 0].map((v) => v / Math.hypot(600, 300));
    const step = entrySpeed * DT;
    [s.x, s.y, s.z - 200].forEach((v, i) => {
      expect(v).toBeCloseTo(way[i]! * step, 6);
    });
    [s.vx, s.vy, s.vz].forEach((v, i) => {
      expect(v).toBeCloseTo(way[i]! * entrySpeed, 6);
    });
    s.nose.forEach((v, i) => {
      expect(v).toBeCloseTo(way[i]!, 6);
    });
    // The roof is up, and the wing level.
    expect(s.up[1]).toBeGreaterThan(0);
    expect(s.right[1]).toBeCloseTo(0, 9);
    expect(s.nose[0] * s.right[0] + s.nose[2] * s.right[2]).toBeCloseTo(0, 6);
    // Hands off it goes through.
    hold(s, {}, Math.hypot(600, 300) / entrySpeed + 0.1);
    expect(s.gates).toBe(2);
  });

  it('goes to the start before the first ring', () => {
    const s = launch({ gates: [{ x: 0, y: 0, z: 2000, radius: 50 }] });
    s.x = 30;
    hold(s, { thrust: true, yaw: 1 }, 2);
    const [event] = back(s).filter((e) => e.type === 'back');
    expect(event).toMatchObject({ x: 30, y: 0, z: 0 });
    expect(event).not.toHaveProperty('index');
    expect(s.z).toBeCloseTo(entrySpeed * DT, 2);
  });

  it('gives back the tank and the charges as they were at the ring, and nothing of what was hit', () => {
    const rocks = [{ x: 0, y: 0, z: 400, radius: 30, vx: 0, vy: 0, vz: 0 }];
    const s = launch({ rocks });
    while (s.gates === 0) hold(s, { thrust: true }, DT);
    const { fuel, boostCharges } = s;
    hold(s, { boost: true, thrust: true }, 0.1);
    hold(s, { dodge: true, thrust: true }, 0.1);
    hold(s, { thrust: true }, 2);
    expect(s.hits).toBe(1);
    expect(s.fuel).toBeLessThan(fuel);
    expect(s.boostCharges).toBeLessThan(boostCharges);
    const { hull, seconds } = s;
    back(s);
    expect(s.fuel).toBeCloseTo(fuel, 9);
    expect(s.boostCharges).toBe(boostCharges);
    expect(s.dodgeReady).toBe(1);
    expect([s.hits, s.hull, s.rockHit[0]]).toEqual([1, hull, 1]);
    // The rocks go on from where they are, so the time that is flown does too.
    expect(s.t).toBeCloseTo(seconds + backHold, 6);
  });

  it('goes to the start of a system from its star, and keeps the light that it has gathered', () => {
    const light = { at: 200, rate: 1 };
    const s = launch({ gates: [{ x: 0, y: 0, z: 900, radius: 60, light }] });
    while (s.gates === 0 && s.seconds < 60) hold(s, {}, DT);
    expect(s.gates).toBe(1);
    const { charge } = s;
    const [event] = back(s).filter((e) => e.type === 'back');
    expect(event).toMatchObject({ x: 0, y: 0, z: 0 });
    expect(s.charge).toBeGreaterThanOrEqual(charge);
    expect(s.gates).toBe(1);
  });

  it('costs seconds on the clock each time, also against the par', () => {
    const s = launch({
      gates: [],
      par: 20,
      length: 100,
      destination: { ...LEG.destination, z: 600 },
    });
    back(s);
    // Held on, it counts once.
    s.offer = 'missed';
    hold(s, { back: true }, 1);
    expect([s.returns, s.penalty]).toEqual([1, backCost]);
    hold(s, {}, DT);
    back(s);
    expect([s.returns, s.penalty]).toEqual([2, 2 * backCost]);
    expect(clockOf(s)).toBeCloseTo(s.seconds + 2 * backCost, 9);
    s.leg.par = s.seconds + 5;
    while (s.outcome === null) hold(s, {}, DT);
    expect(s.seconds).toBeLessThan(s.leg.par);
    expect(flightStars(s)[2]).toBe(false);
  });

  it('needs the button held for all of its time', () => {
    const s = launch();
    s.offer = 'missed';
    hold(s, { back: true }, backHold - 2 * DT);
    hold(s, {}, DT);
    hold(s, { back: true }, backHold - 2 * DT);
    expect(s.returns).toBe(0);
  });

  it('ends whatever the ship was in the middle of', () => {
    const swinging = launch();
    hold(swinging, { sling: true, yaw: 1 }, 0.5);
    const events = back(swinging, { sling: true });
    expect(events.some((e) => e.type === 'slingEnd')).toBe(true);
    // The button has to be pressed again.
    expect(swinging.sling).toBeNull();
    const stalled = launch();
    stalled.offer = 'missed';
    hold(stalled, { back: true }, backHold - 0.1);
    hold(stalled, { back: true, dodge: true }, 0.1);
    expect([stalled.returns, stalled.stall]).toEqual([1, 0]);
    hold(stalled, {}, 0.5);
    expect(stalled.vz).toBeGreaterThan(0.9 * entrySpeed);
  });
});

describe('the offer to go back', () => {
  /** What is offered to a ship that starts out like this and keeps its hands off. */
  const offered = (ship: Partial<Flight>, seconds: number) => {
    const s = Object.assign(launch(), ship);
    hold(s, {}, seconds);
    return s.offer;
  };

  it('is there at once for a pilot who flies past the ring, and until the ring is taken', () => {
    const s = Object.assign(launch(), { x: 60 });
    hold(s, {}, 199 / entrySpeed);
    expect(s.offer).toBeNull();
    hold(s, {}, 2 / entrySpeed);
    expect(s.offer).toBe('missed');
    // Turning round does not end it. Taking the ring does.
    Object.assign(s, { x: 0, vz: -entrySpeed });
    hold(s, {}, DT);
    expect(s.offer).toBe('missed');
    hold(s, {}, 5 / entrySpeed);
    expect([s.gates, s.offer]).toEqual([1, null]);
  });

  it('is not there for one who crosses its plane far out', () => {
    expect(offered({ x: 700, vx: -10 }, 1.5)).toBeNull();
  });

  it('is there for a pilot who flies away from the ring for two seconds and is far from it', () => {
    const away = { z: -600, vz: -200 };
    expect(offered(away, 2.1)).toBe('away');
    expect(offered(away, 1.9)).toBeNull();
    expect(offered({ z: 10, vz: -100 }, 3)).toBeNull();
    expect(offered({ z: -900, vz: 200 }, 3)).toBeNull();
  });

  it('is there for one who crawls on an empty tank', () => {
    expect(offered({ fuel: 0, vz: 50 }, 0.1)).toBe('empty');
    expect(offered({ fuel: 0, vz: 70 }, 0.1)).toBeNull();
    expect(offered({ fuel: 1, vz: 50 }, 0.1)).toBeNull();
  });

  it('leaves a pilot alone who swings round a star, but for the empty tank', () => {
    const light = { at: 200, rate: 1 };
    const leg = { ...LEG, gates: [{ x: 0, y: 0, z: 900, radius: 60, light }] };
    expect(offered({ leg, z: -500, vz: -200 }, 3)).toBeNull();
    expect(offered({ leg, x: 300, z: 890 }, 1)).toBeNull();
    expect(offered({ leg, fuel: 0, vz: 50 }, 0.1)).toBe('empty');
  });

  it('is what the button waits for', () => {
    const s = launch();
    hold(s, { back: true }, backHold + 0.1);
    expect(s.returns).toBe(0);
    // Held on from before, it takes its full time from the offer.
    s.offer = 'missed';
    hold(s, { back: true }, backHold - 2 * DT);
    expect(s.returns).toBe(0);
    hold(s, { back: true }, 2 * DT);
    expect([s.returns, s.offer]).toEqual([1, null]);
  });
});

it('pushWay leads to the far side of the ring from the drift', () => {
  const s = Object.assign(launch(), { vx: 100, vz: 0 });
  // The ring is dead ahead and the ship slides to the right, so the push is ahead and to the left.
  expect(pushWay(s, 160)).toEqual([-100, 0, 160]);
  expect(pushWay(Object.assign(s, { vx: 0, vz: 160 }))).toEqual([0, 0, 0]);
});
