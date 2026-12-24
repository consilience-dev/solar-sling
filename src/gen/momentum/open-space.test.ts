import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeOpenSpace } from './open-space';

const leg = makeOpenSpace();
const [hull] = leg.surfaces;
type Place = momentum.FlightPickup;
const apart = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('makeOpenSpace', () => {
  it('has nothing to race for, and the same rocks every time', () => {
    expect(leg).toMatchObject({ gates: [], wisps: [], orbs: [] });
    expect(leg).not.toHaveProperty('par');
    expect(makeOpenSpace()).toEqual(leg);
    expect(JSON.parse(JSON.stringify(leg))).toEqual(leg);
  });

  it.each([0.5, 1, 2])(
    'names the rocks of its landmark and its giants at density %f',
    (density) => {
      const { rocks, giants, landmark } = makeOpenSpace(density) as ReturnType<
        typeof makeOpenSpace
      > & {
        landmark: Place & { rock: number; radius: number };
      };
      expect(rocks[landmark.rock]).toMatchObject({ x: landmark.x, radius: landmark.radius });
      const own = giants.flatMap((g) => g.rocks);
      expect(new Set(own).size).toBe(own.length);
      for (const i of own) expect(rocks[i]!.radius).toBeGreaterThan(40);
    },
  );

  it('has two giants near the start, and room to begin in', () => {
    const start = { x: 0, y: 0, z: 0 };
    const near = leg.giants.filter(({ rocks }) =>
      rocks.some((i) => apart(leg.rocks[i]!, start) < 650),
    );
    expect(near.length).toBeGreaterThanOrEqual(2);
    for (const rock of leg.rocks) expect(apart(rock, start)).toBeGreaterThan(rock.radius + 60);
  });

  it('has a hull that a ship can glide on for two seconds at 300 cu/s', () => {
    const s = momentum.createFlight(leg, 0.8, { ...momentum.FLIGHT_TUNING, keelBite: 0 });
    const { x, y, z, length } = hull!;
    // Coming down at 35 cu/s, belly first.
    Object.assign(s, { x, y: y + 80, z: z - length / 2 - 150, vx: 0, vy: -35, vz: 300 });
    let glided = 0;
    for (let i = 0; i < 4 / DT; i++) {
      momentum.stepFlight(s, momentum.idle(), DT);
      if (s.landing === 'glide') glided += DT;
    }
    expect(s.hits).toBe(0);
    expect(glided).toBeGreaterThan(2);
  });
});
