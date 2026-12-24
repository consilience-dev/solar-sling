import { describe, expect, it } from 'vitest';
import {
  createLightShip,
  createYardFlight,
  type LightInput,
  levelOf,
  paceOf,
  setWay,
  speedOf,
  stepLightShip,
  stepYard,
  stretchOf,
  type Yard,
  type YardEvent,
} from './index';

const hands = (more: Partial<LightInput> = {}): LightInput => ({
  ...{ pitch: 0, yaw: 0, roll: 0, thrust: 0, reverse: 0 },
  ...more,
});
const fly = (s: ReturnType<typeof createLightShip>, seconds: number, input: LightInput) => {
  for (let i = 0; i < Math.round(seconds * 120); i++) stepLightShip(s, input);
};

describe('flight at the light size', () => {
  it('has the planner’s table: cu/s, seconds outside and the turn at full thrust', () => {
    const table = [
      [1, 360, 1.25, 15],
      [1.5, 466, 1.6, 9],
      [2, 529, 2.1, 6],
      [2.5, 563, 2.9, 4],
      [3, 581, 4.1, 3],
      [3.5, 590, 5.7, 2],
      [4, 595, 8, 1.4],
    ] as const;
    for (const [level, speed, stretch, turn] of table) {
      const s = createLightShip();
      setWay(s, [1, 0, 0], level);
      expect(levelOf(s)).toBeCloseTo(level, 9);
      expect(Math.abs(speedOf(s) - speed)).toBeLessThan(1);
      expect(Math.abs(stretchOf(s) - stretch)).toBeLessThan(0.07);
      // With the nose square to the way a push only turns it.
      Object.assign(s.hands, { nose: [0, 0, 1], up: [0, 1, 0] });
      fly(s, 0.1, hands({ thrust: 1 }));
      const degrees = (Math.atan2(s.uz, s.ux) * 180) / Math.PI / 0.1;
      expect(Math.abs(degrees - turn)).toBeLessThan(0.6);
    }
  });

  it('gains 0.29 of a level each second from rest, and never reaches light speed', () => {
    const s = createLightShip();
    fly(s, 7, hands({ thrust: 1 }));
    expect(levelOf(s)).toBeCloseTo((7 * 0.2) / Math.LN2, 3);
    // The way done in closed form: c²/a (cosh φ - 1), and outside c/a sinh φ.
    expect(s.z / (3000 * (Math.cosh(1.4) - 1))).toBeCloseTo(1, 3);
    expect(s.outside / (5 * Math.sinh(1.4))).toBeCloseTo(1, 3);
    fly(s, 60, hands({ thrust: 1 }));
    expect(speedOf(s)).toBeLessThan(600);
    expect(paceOf(s)).toBeGreaterThan(600);
  });

  it('gives back with the jets what the engine gave', () => {
    const s = createLightShip();
    setWay(s, [0, 0, 1], 2);
    fly(s, 2, hands({ thrust: 1 }));
    fly(s, 4, hands({ reverse: 1 }));
    expect(levelOf(s)).toBeCloseTo(2, 3);
  });

  it('coasts straight on for ever', () => {
    const s = createLightShip();
    setWay(s, [0.6, 0, 0.8], 3);
    fly(s, 5, hands({ yaw: 1 }));
    expect(levelOf(s)).toBeCloseTo(3, 9);
    expect(s.x / s.z).toBeCloseTo(0.75, 9);
  });
});

const line: Yard = {
  ...{ id: 'line', version: 1, name: 'A line', kmPerCu: 500, sun: [0, 1, 0] },
  start: { x: 0, y: 0, z: 0 },
  bodies: [{ id: 'rock', name: 'Rock', look: 'ice', x: 0, y: 0, z: 3000, radius: 5 }],
  gates: [
    { x: 0, y: 0, z: 1000, radius: 50 },
    { x: 300, y: 0, z: 2000, radius: 50 },
    { x: 0, y: 0, z: 4000, radius: 50 },
  ],
};

describe('a flight through a yard', () => {
  it('counts a gate as taken or missed, puts a ship that touches a body back, and ends at the last gate', () => {
    const f = createYardFlight(line, 3);
    const events: YardEvent[] = [];
    const told = (e: YardEvent) => events.push(e);
    while (f.touches === 0) stepYard(f, hands(), told);
    expect(f.taken).toEqual([true, false]);
    // From the second gate it is sent to the third, past the rock, with the level that it had.
    expect(f.ship.x).toBe(300);
    expect(levelOf(f.ship)).toBeCloseTo(3, 6);
    for (let i = 0; i < 600 && !f.isDone; i++) stepYard(f, hands(), told);
    expect(f.taken).toEqual([true, false, true]);
    expect(events.map((e) => e.type)).toEqual(['gate', 'gate', 'touch', 'gate', 'done']);
    const { seconds } = f.ship;
    stepYard(f, hands(), told);
    expect(f.ship.seconds).toBe(seconds);
  });

  it('starts, and starts again after a touch, with the nose on the way, so that a push adds no drift', () => {
    const f = createYardFlight({ ...line, start: { x: 40, y: -30, z: 0 } }, 1);
    const isOnTheWay = () => {
      const { ux, uy, uz, hands: hull } = f.ship;
      const u = Math.hypot(ux, uy, uz);
      const [x, y, z] = hull.nose;
      expect((x * ux + y * uy + z * uz) / u).toBeCloseTo(1, 9);
      expect(hull.up[0] * x + hull.up[1] * y + hull.up[2] * z).toBeCloseTo(0, 9);
      expect(Math.hypot(...hull.up)).toBeCloseTo(1, 9);
    };
    isOnTheWay();
    const from = createYardFlight(line, 3);
    Object.assign(f, from);
    while (f.touches === 0) stepYard(f, { ...hands(), yaw: 1 }, () => {});
    isOnTheWay();
  });
});
