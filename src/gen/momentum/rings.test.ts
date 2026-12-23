import { describe, expect, it } from 'vitest';
import { SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, sin, TAU } from '@/core/dmath';
import { makeRingMap, type Ring, type RingRock } from './rings';

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
type Vec = { x: number; y: number; z: number };
const minus = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
const facing = ({ normal: [x, y, z] }: Ring): Vec => ({ x, y, z });
const distance = (a: Vec, b: Vec) => Math.sqrt(dot(minus(a, b), minus(a, b)));
const degrees = (a: Vec, b: Vec) =>
  (Math.acos(dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b))) * 360) / TAU;

const at = ({ x, y, z, swing }: RingRock, t: number): Vec => {
  if (!swing) return { x, y, z };
  const { ax, ay, az, bx, by, bz, seconds } = swing;
  const [s, c] = [sin((t * TAU) / seconds), cos((t * TAU) / seconds)];
  return { x: x + ax * s + bx * c, y: y + ay * s + by * c, z: z + az * s + bz * c };
};
const maps = SEEDS.map((seed) => makeRingMap(seed));

describe('makeRingMap', () => {
  it('gives the same map for the same seed, and another for another', () => {
    expect(makeRingMap(7)).toEqual(maps[6]);
    expect(makeRingMap(8).gates).not.toEqual(maps[6]!.gates);
  });

  it('keeps rings and pickups where they are when the density changes', () => {
    for (const seed of SEEDS.slice(0, 15)) {
      const [thin, thick] = [makeRingMap(seed, 0.5), makeRingMap(seed, 2)];
      expect(thin.gates).toEqual(thick.gates);
      expect([thin.wisps, thin.orbs]).toEqual([thick.wisps, thick.orbs]);
      expect(thick.rocks.length).toBeGreaterThan(thin.rocks.length * 1.8);
    }
  });

  it('winds six rings through the volume, each facing along the line', () => {
    for (const { gates, destination, bounds, seed } of maps) {
      expect(gates.map((g) => g.radius)).toEqual([70, 65, 60, 55, 50, 45]);
      const stops = [{ x: 0, y: 0, z: 0 }, ...gates, destination];
      stops.slice(2).forEach((p, i) => {
        const [before, here] = [stops[i]!, gates[i]!];
        const [way, on] = [minus(here, before), minus(p, here)];
        const turn = degrees(way, on);
        expect(turn, `seed ${seed}`).toBeGreaterThan(30);
        expect(turn, `seed ${seed}`).toBeLessThan(90);
        const apart = distance(p, here);
        expect(apart).toBeGreaterThan(500);
        expect(apart).toBeLessThan(900);
        const normal = facing(here);
        expect(dot(normal, normal)).toBeCloseTo(1);
        expect(degrees(normal, way)).toBeLessThan(46);
        expect(degrees(normal, on)).toBeLessThan(46);
      });
      for (const { x, y, z } of stops) {
        expect(Math.min(x - bounds.x[0], bounds.x[1] - x)).toBeGreaterThan(200);
        expect(Math.min(y - bounds.y[0], bounds.y[1] - y)).toBeGreaterThan(200);
        expect(Math.min(z - bounds.z[0], bounds.z[1] - z)).toBeGreaterThan(200);
      }
    }
  });

  it('gives the first ring to a ship that only coasts, with nothing in its way', () => {
    for (const { gates, rocks } of maps) {
      const ring = gates[0]!;
      expect(Math.sqrt(ring.x ** 2 + ring.y ** 2)).toBeLessThan(40);
      for (const rock of rocks) {
        for (let z = 0; z <= ring.z; z += 16) {
          const gap = distance({ x: 0, y: 0, z }, at(rock, z / 160)) - rock.radius;
          expect(gap).toBeGreaterThan(SHIP_RADIUS_CU);
        }
      }
    }
  });

  it('keeps every ring open at all times', () => {
    for (const { gates, destination, rocks } of maps) {
      for (const rock of rocks) {
        const steps = rock.swing ? 48 : 1;
        for (let k = 0; k < steps; k++) {
          const p = at(rock, ((rock.swing?.seconds ?? 0) * k) / steps);
          for (const g of [...gates, destination]) {
            const off = minus(p, g);
            const ahead = dot(off, facing(g));
            const side = Math.sqrt(Math.max(0, dot(off, off) - ahead * ahead));
            const outside = Math.max(0, side - g.radius);
            expect(Math.sqrt(outside * outside + ahead * ahead)).toBeGreaterThan(rock.radius);
          }
        }
      }
    }
  });

  it('moves its rocks on short repeating paths, slowly enough to read', () => {
    for (const { rocks } of maps) {
      const movers = rocks.filter((r) => r.swing);
      expect(movers.length).toBeGreaterThan(12);
      for (const rock of movers) {
        const { seconds } = rock.swing!;
        expect(seconds).toBeLessThan(25);
        expect(distance(at(rock, 1), at(rock, 1 + seconds))).toBeLessThan(0.01);
        for (let t = 0; t < seconds; t += 0.5) {
          expect(distance(at(rock, t), at(rock, t + 0.1)) / 0.1).toBeLessThan(170);
        }
      }
    }
  });

  it('is not safe everywhere to a ship that hangs still', () => {
    let reached = 0;
    let places = 0;
    for (const { gates, destination, rocks } of maps.slice(0, 20)) {
      const movers = rocks.filter((r) => r.swing);
      [...gates.slice(1), destination].forEach((ring, i) => {
        for (const share of [0.25, 0.4, 0.5, 0.6, 0.75]) {
          const way = minus(ring, gates[i]!);
          const { x, y, z } = gates[i]!;
          const p = { x: x + way.x * share, y: y + way.y * share, z: z + way.z * share };
          places += 1;
          const isReached = movers.some((r) => {
            for (let t = 0; t < 25; t += 0.1) {
              if (distance(at(r, t), p) < r.radius + SHIP_RADIUS_CU) return true;
            }
            return false;
          });
          if (isReached) reached += 1;
        }
      });
    }
    console.log(
      `rocks come by ${((100 * reached) / places).toFixed(0)}% of the places on the line`,
    );
    expect(reached / places).toBeGreaterThan(0.07);
  });

  it('fills the volume, so that a ship sees itself move wherever it is', () => {
    let near = 0;
    let places = 0;
    for (const { rocks, length } of maps) {
      for (let x = -400; x <= 400; x += 200) {
        for (let y = -400; y <= 400; y += 200) {
          for (let z = 200; z < length; z += 200) {
            places += 1;
            const p = { x, y, z };
            if (rocks.some((r) => distance(r, p) - r.radius < 300)) near += 1;
          }
        }
      }
    }
    console.log(`a rock within 300 cu at ${((100 * near) / places).toFixed(0)}% of places`);
    expect(near / places).toBeGreaterThan(0.9);
  });
});
