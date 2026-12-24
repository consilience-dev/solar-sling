import { describe, expect, it } from 'vitest';
import { SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, sin, TAU } from '@/core/dmath';
import { momentum } from '@/sim';
import { makeFirstMap, makeRingMap, type Ring, type RingMap } from './rings';

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
type Vec = { x: number; y: number; z: number };
const minus = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
const facing = ({ normal: [x, y, z] }: Ring): Vec => ({ x, y, z });
const distance = (a: Vec, b: Vec) => Math.sqrt(dot(minus(a, b), minus(a, b)));
const degrees = (a: Vec, b: Vec) =>
  (Math.acos(Math.min(1, dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b)))) * 360) / TAU;

const at = (rock: momentum.FlightRock, t: number): Vec => {
  const [x, y, z] = momentum.rockAt(rock, t, [0, 0, 0]);
  return { x, y, z };
};
const stopsOf = ({ gates, destination }: RingMap): Vec[] => [
  { x: 0, y: 0, z: 0 },
  ...gates,
  destination,
];
const waysOf = (map: RingMap): Vec[] =>
  stopsOf(map)
    .slice(1)
    .map((p, i) => minus(p, stopsOf(map)[i]!));

/** Directions all over the sphere. */
const AXES = Array.from({ length: 2000 }, (_, i): Vec => {
  const z = 1 - (2 * i + 1) / 2000;
  const flat = Math.sqrt(1 - z * z);
  return { x: flat * cos(i * 2.399963), y: flat * sin(i * 2.399963), z };
});
const gentle = SEEDS.map((seed) => makeRingMap(seed, { isGentle: true }));
const maps = SEEDS.map((seed) => makeRingMap(seed));

describe('makeRingMap', () => {
  it('gives the same map for the same seed, and another for another', () => {
    expect(makeRingMap(7)).toEqual(maps[6]);
    expect(makeRingMap(8).gates).not.toEqual(maps[6]!.gates);
  });

  it('is plain data, the same after it was written out as text and read back', () => {
    for (const map of maps.slice(0, 10)) expect(JSON.parse(JSON.stringify(map))).toEqual(map);
  });

  it('keeps rings and pickups where they are when the density changes', () => {
    for (const seed of SEEDS.slice(0, 15)) {
      const [thin, thick] = [
        makeRingMap(seed, { density: 0.5 }),
        makeRingMap(seed, { density: 2 }),
      ];
      expect(thin.gates).toEqual(thick.gates);
      expect([thin.wisps, thin.orbs]).toEqual([thick.wisps, thick.orbs]);
      expect(thick.rocks.length).toBeGreaterThan(thin.rocks.length * 1.8);
    }
  });

  it('winds six rings through the volume, each facing along the line', () => {
    for (const map of [...maps, ...gentle]) {
      const { gates, destination, bounds, seed } = map;
      expect(gates.map((g) => g.radius)).toEqual([70, 65, 60, 55, 50, 45]);
      const stops = stopsOf(map);
      gates.forEach((here, i) => {
        const way = minus(here, stops[i]!);
        const apart = distance(stops[i + 2]!, here);
        expect(apart).toBeGreaterThan(500);
        expect(apart).toBeLessThan(900);
        const normal = facing(here);
        expect(dot(normal, normal)).toBeCloseTo(1);
        expect(degrees(normal, way), `seed ${seed}`).toBeLessThan(46);
      });
      expect(degrees(facing(destination), minus(destination, gates[5]!))).toBeLessThan(1);
      for (const p of stops) {
        for (const k of ['x', 'y', 'z'] as const) {
          expect(Math.min(p[k] - bounds[k][0], bounds[k][1] - p[k])).toBeGreaterThan(549);
        }
      }
    }
  });

  it('has a hairpin, a steep climb or dive, and no axis that every ring follows', () => {
    for (const map of maps) {
      const ways = waysOf(map);
      const turns = ways.slice(1).map((w, i) => degrees(ways[i]!, w));
      expect(Math.max(...turns)).toBeGreaterThan(120);
      expect(ways.some((w) => Math.abs(w.y) > Math.SQRT1_2 * Math.sqrt(dot(w, w)))).toBe(true);
      const betweenRings = ways.slice(1, -1);
      for (const axis of AXES) {
        expect(
          betweenRings.some((w) => dot(w, axis) <= 0),
          `seed ${map.seed}`,
        ).toBe(true);
      }
    }
  });

  it('has no corner that a fast ship cannot take where nobody should have to stop', () => {
    /** What the keel of the ship can bend its way by, cu/s². */
    const BITE = 300;
    const open = SEEDS.map((seed) => makeRingMap(seed, { hasHairpin: false }));
    for (const map of [...open, ...gentle]) {
      const stops = stopsOf(map);
      const ways = waysOf(map);
      ways.slice(1).forEach((way, i) => {
        const turn = degrees(ways[i]!, way);
        // The corner lies on the circle through the ring before, the ring and the one after.
        const across = distance(stops[i]!, stops[i + 2]!);
        const radius = across / (2 * sin((turn * TAU) / 360));
        expect(turn, `seed ${map.seed}`).toBeLessThanOrEqual(90);
        expect(Math.sqrt(BITE * radius), `seed ${map.seed}`).toBeGreaterThan(350);
      });
    }
  });

  it('turns gently on a first flight', () => {
    for (const map of gentle) {
      const ways = waysOf(map);
      ways.slice(1).forEach((w, i) => {
        expect(degrees(ways[i]!, w)).toBeGreaterThan(30);
        expect(degrees(ways[i]!, w)).toBeLessThan(60);
      });
    }
  });

  it('keeps standing rocks one and a half ring radii off the way between rings', () => {
    for (const map of maps) {
      const stops = stopsOf(map);
      const still = map.rocks.filter((r) => !r.swing);
      map.gates.slice(1).forEach((ring, i) => {
        const [from, way] = [stops[i + 1]!, minus(ring, stops[i + 1]!)];
        for (let f = 0; f <= 1; f += 0.02) {
          const p = { x: from.x + way.x * f, y: from.y + way.y * f, z: from.z + way.z * f };
          const room = Math.min(...still.map((r) => distance(r, p) - r.radius));
          expect(room).toBeGreaterThan(ring.radius * 1.5);
        }
      });
    }
  });

  it('keeps standing rocks off the lights along the axis of every ring', () => {
    for (const { gates, destination, rocks } of [...maps, ...gentle]) {
      const still = rocks.filter((r) => !r.swing);
      for (const ring of [...gates, destination]) {
        const { x, y, z } = facing(ring);
        for (let d = -300; d <= 300; d += 20) {
          const p = { x: ring.x + x * d, y: ring.y + y * d, z: ring.z + z * d };
          expect(Math.min(...still.map((r) => distance(r, p) - r.radius))).toBeGreaterThan(10);
        }
      }
    }
  });

  it('has one big landmark, off the line and inside the volume', () => {
    for (const { landmark, giants, rocks } of maps) {
      const giant = new Set(giants.flatMap((g) => g.rocks));
      const { x, y, z, radius } = landmark;
      expect(rocks[landmark.rock]).toMatchObject({ x, y, z, radius });
      expect(radius).toBeGreaterThanOrEqual(150);
      expect(
        Math.max(
          ...rocks.filter((_, i) => i !== landmark.rock && !giant.has(i)).map((r) => r.radius),
        ),
      ).toBeLessThan(radius / 1.8);
    }
  });

  it('has four giants, well off the way, never behind a ring and nearly always in the picture', () => {
    let blind = 0;
    for (const map of [...maps, ...gentle]) {
      const { rocks, giants } = map;
      const [stops, ways] = [stopsOf(map), waysOf(map)];
      expect(giants).toHaveLength(4);
      expect(new Set(giants.map((g) => g.kind)).size).toBe(3);
      const balls = giants.flatMap((g) => g.rocks.map((i) => rocks[i]!));
      for (const ball of balls) {
        for (const other of rocks) {
          if (balls.includes(other) || other.swing) continue;
          expect(distance(ball, other)).toBeGreaterThan(ball.radius + other.radius);
        }
        ways.forEach((way, i) => {
          const share = dot(minus(ball, stops[i]!), way) / dot(way, way);
          const [from, on] = [stops[i]!, Math.min(1, Math.max(0, share))];
          const near = { x: from.x + way.x * on, y: from.y + way.y * on, z: from.z + way.z * on };
          expect(distance(ball, near) - ball.radius).toBeGreaterThan(299);
          // Beyond the ring, its edge is to the side of the ring's edge.
          if (share < 1) return;
          const off = degrees(minus(ball, from), way);
          const wide = (Math.asin(ball.radius / distance(ball, from)) * 360) / TAU;
          const ring = [...map.gates, map.destination][i]!;
          expect(off - wide).toBeGreaterThan(
            degrees(way, way) + (ring.radius / distance(ring, from)) * 57,
          );
        });
      }
      ways.forEach((way, i) => {
        if (!balls.some((b) => degrees(minus(b, stops[i]!), way) < 46)) blind += 1;
      });
    }
    expect(blind).toBeLessThan(0.02 * 7 * 2 * SEEDS.length);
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
    expect(reached / places).toBeGreaterThan(0.04);
  });

  it('fills the volume, so that a ship sees itself move wherever it is', () => {
    let near = 0;
    let places = 0;
    for (const { rocks, bounds } of maps) {
      for (let x = bounds.x[0] + 150; x < bounds.x[1]; x += 300) {
        for (let y = bounds.y[0] + 150; y < bounds.y[1]; y += 300) {
          for (let z = bounds.z[0] + 150; z < bounds.z[1]; z += 300) {
            places += 1;
            const p = { x, y, z };
            if (rocks.some((r) => distance(r, p) - r.radius < 300)) near += 1;
          }
        }
      }
    }
    console.log(`a rock within 300 cu at ${((100 * near) / places).toFixed(0)}% of places`);
    // It was 0.9 before far small rocks made way for giants, as there were too many to find one's way among.
    expect(near / places).toBeGreaterThan(0.87);
  });

  it('fills the first map with mist, and puts bonus rings in clear holes away from the line', () => {
    let two = 0;
    for (const seed of SEEDS) {
      const map = makeFirstMap(seed);
      const plain = makeRingMap(seed, { isGentle: true });
      const [course, bonus] = [map.gates.slice(0, 6), map.gates.slice(6)];
      expect(course).toEqual(plain.gates);
      expect(plain.mist).toBeUndefined();
      expect(bonus.length).toBeGreaterThanOrEqual(1);
      expect(bonus.length).toBeLessThanOrEqual(2);
      if (bonus.length === 2) two += 1;
      expect(map.par).toBeGreaterThan(plain.par);
      const stops = stopsOf({ ...map, gates: course });
      for (const ring of bonus) {
        expect(ring.isBonus).toBe(true);
        expect(momentum.thicknessAt(map.mist![0]!, ring)).toBe(0);
        // The way from ring to ring stays in thick mist.
        stops.slice(1).forEach((to, i) => {
          for (let f = 0; f <= 1; f += 0.05) {
            const way = minus(to, stops[i]!);
            const { x, y, z } = stops[i]!;
            const p = { x: x + way.x * f, y: y + way.y * f, z: z + way.z * f };
            expect(momentum.thicknessAt(map.mist![0]!, p), `seed ${seed}`).toBe(1);
          }
        });
        for (const rock of map.rocks) {
          for (let t = 0; t < 24; t += 0.5) {
            expect(distance(at(rock, t), ring) - rock.radius).toBeGreaterThan(ring.radius + 80);
          }
        }
      }
    }
    expect(two).toBeGreaterThan(15);
  });
});
