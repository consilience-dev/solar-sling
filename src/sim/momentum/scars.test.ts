import { describe, expect, it } from 'vitest';
import * as momentum from './index';

const IDLE: momentum.FlightInput = {
  ...{ engine: 'rocket', pitch: 0, yaw: 0, roll: 0, dirX: 0, dirY: 0 },
  ...{ thrust: false, boost: false, dodge: false },
};
const bare = { ...momentum.makeLeg(3), rocks: [], wisps: [], orbs: [] };
const rock = { x: 0, y: 0, z: 300, radius: 80, vx: 0, vy: 0, vz: 0 };

/** Flies hands off until the ship has hit something, and says how it hit. */
function flyInto(leg: momentum.FlightLeg, start: Partial<momentum.Flight>) {
  const s = Object.assign(momentum.createFlight(leg, 0.8), start);
  for (let i = 0; i < 1200; i++) {
    momentum.stepFlight(s, IDLE);
    const hit = s.events.find((e) => e.type === 'hit');
    if (hit) return { s, hit };
  }
  throw new Error('Nothing was hit');
}

describe('the mark of a hit', () => {
  it('lies on the skin of the rock where the ship came in', () => {
    const start = { x: 30, y: 0, z: 0, vx: 0, vy: 0, vz: 200 };
    const { s, hit } = flyInto({ ...bare, rocks: [rock] }, start);
    const [scar] = s.scars;
    expect(s.scars).toHaveLength(1);
    expect(scar).toMatchObject({ rock: 0, t: s.t, speed: hit.speed });
    expect(Math.hypot(scar!.x, scar!.y, scar!.z)).toBeCloseTo(rock.radius, 6);
    // It came from in front of the rock, a little to one side.
    expect(scar!.out[2]).toBeLessThan(-0.8);
    expect(scar!.x).toBeGreaterThan(20);
    // Not all of its speed was straight at the rock there.
    expect(scar!.speed).toBeGreaterThan(150);
    expect(scar!.speed).toBeLessThan(200);
  });

  it('lies on the face of a hull that the ship came from, on either side', () => {
    const hull: momentum.FlightSurface = {
      ...{ x: 0, y: 0, z: 300, normal: [0, 1, 0], along: [0, 0, 1] },
      ...{ length: 900, width: 260 },
    };
    for (const side of [1, -1]) {
      const start = { x: 0, y: 150 * side, z: 100, vx: 0, vy: -170 * side, vz: 60 };
      const { s } = flyInto({ ...bare, surfaces: [hull] }, start);
      const [scar] = s.scars;
      expect(scar).toMatchObject({ surface: 0 });
      expect(scar!.y).toBeCloseTo(0, 6);
      expect(scar!.out[1]).toBeCloseTo(side, 6);
      expect(scar!.speed).toBeGreaterThan(50);
    }
  });

  it('changes nothing about the flight', () => {
    const start = { x: 30, y: 0, z: 0, vx: 0, vy: 0, vz: 200 };
    const [marked, clean] = [0, 1].map(() =>
      Object.assign(momentum.createFlight({ ...bare, rocks: [rock] }, 0.8), start),
    ) as [momentum.Flight, momentum.Flight];
    for (let i = 0; i < 600; i++) {
      momentum.stepFlight(marked, IDLE);
      momentum.stepFlight(clean, IDLE);
      clean.scars = [];
    }
    expect(marked.scars).toHaveLength(1);
    expect({ ...marked, scars: [] }).toEqual(clean);
  });
});
