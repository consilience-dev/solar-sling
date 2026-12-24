import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { makeCanyon } from './canyon';

const leg = makeCanyon();
const { rim, ledge, floor, low } = leg.ground;
const shelf = leg.surfaces.find(({ openings }) => openings === low)!;
type Point = momentum.FlightPickup;

/** The first surface that a straight flight goes through. */
function firstMet(from: Point, to: Point): number {
  return leg.surfaces.findIndex((surface) => {
    const before = momentum.spotOn(surface, from);
    const now = momentum.spotOn(surface, to);
    if (before.height * now.height > 0) return false;
    const f = before.height / (before.height - now.height || 1);
    const mix = (a: number, b: number) => a + (b - a) * f;
    const at = { x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z) };
    return momentum.spotOn(surface, at).isOver;
  });
}

describe('the canyon', () => {
  it('is plain data, and the same every time', () => {
    expect([leg.id, leg.version]).toEqual(['canyon', 2]);
    expect(JSON.parse(JSON.stringify(leg))).toEqual(leg);
    expect(makeCanyon()).toEqual(leg);
  });

  it('pulls as Mars does, seen as many times faster as it says', () => {
    const MARS = 3.71;
    const METRES = 5;
    for (const weight of [0.742, 20, 45]) {
      const { ground, pulls } = makeCanyon({ weight });
      expect((pulls![0]!.pull * METRES) / ground.lapse ** 2).toBeCloseTo(MARS, 2);
    }
  });

  it('has its true size: over 1.8 km deep, and a few miles across', () => {
    const KM = 0.005;
    expect((rim - floor) * KM).toBeGreaterThan(1.8);
    const { x, z } = leg.destination;
    const across = Math.sqrt(x * x + z * z) * KM;
    expect(across).toBeGreaterThan(15);
    expect(across).toBeLessThan(60);
  });

  it('has no crack to slip out through, at any height, but over the rim', () => {
    // From every place down the middle to all sides, in small steps, until something is in the way.
    const STEP = 12;
    const FAR = 3000;
    for (const { x, z } of leg.middle.filter((_, i) => i % 3 === 0)) {
      // The way through the tunnel has no storeys.
      if (momentum.spotOn(shelf, { x, y: ledge, z }).isOver) continue;
      for (const y of [floor + 12, ledge - 12]) {
        const start = { x, y, z };
        for (let k = 0; k < 24; k++) {
          const angle = (k * Math.PI) / 12 + 0.05;
          const [dx, dz] = [Math.sin(angle), Math.cos(angle)];
          let from = start;
          let isShut = false;
          for (let s = STEP; s < FAR && !isShut; s += STEP) {
            const to = { x: x + dx * s, y, z: z + dz * s };
            isShut = firstMet(from, to) >= 0;
            from = to;
          }
          expect(isShut, `${x.toFixed(0)}, ${y}, ${z.toFixed(0)} toward ${k}`).toBe(true);
        }
      }
    }
  });

  it('keeps every ring, wisp and stretch of the way clear of the rock', () => {
    for (const { x, y, z, radius, normal } of [...leg.gates, leg.destination]) {
      const [nx, , nz] = normal!;
      const across = { x: nz * radius, z: -nx * radius };
      const at = [
        { x, y, z },
        { x, y: y + radius, z },
        { x, y: y - radius, z },
        { x: x + across.x, y, z: z + across.z },
        { x: x - across.x, y, z: z - across.z },
      ];
      for (const edge of at.slice(1)) expect(firstMet(at[0]!, edge), `${x}, ${z}`).toBe(-1);
    }
    const way = [{ x: 0, y: 0, z: 0 }, ...leg.middle, leg.destination];
    way.slice(1).forEach((to, i) => {
      expect(firstMet(way[i]!, to), `${to.x.toFixed(0)}, ${to.z.toFixed(0)}`).toBe(-1);
    });
    for (const { x, y, z } of leg.wisps) {
      expect(y).toBeGreaterThan(floor);
      const isInside = leg.surfaces.some((surface) => {
        const spot = momentum.spotOn(surface, { x, y, z });
        return spot.isOver && Math.abs(spot.height) < 10;
      });
      expect(isInside).toBe(false);
    }
  });

  it('is open to the sky over the dead end, for whoever goes over the top', () => {
    const mouths = leg.surfaces.filter((s) => s.normal[1] === 0 && s.openings);
    expect(mouths).toHaveLength(2);
    for (const { x, z, normal } of mouths) {
      const [ox, oz] = [x + normal[0] * 60, z + normal[2] * 60];
      expect(firstMet({ x: ox, y: floor + 20, z: oz }, { x: ox, y: rim + 100, z: oz })).toBe(-1);
    }
  });

  it('without rings is the same rock, with no clock', () => {
    const free = makeCanyon({ isFree: true });
    expect(free.surfaces).toEqual(leg.surfaces);
    expect([free.gates, free.par, free.isSafe]).toEqual([[], undefined, undefined]);
    expect(free.id).toBe('canyonFree');
  });
});
