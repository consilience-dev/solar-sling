import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { PER_ROCK } from '../celestial/rocks';
import { rockShape, surfaceAt, waysOut } from '../celestial/rocks/shape';
import { CourseRows, STONES } from './course-rocks';
import { createFlightPose } from './pose';
import { drawnRocks } from './stand-in';

const leg = momentum.makeLeg(3);
const rowOf = (rows: CourseRows, i: number) =>
  Array.from(rows.data.slice(i * PER_ROCK, i * PER_ROCK + 4));

describe('the rocks of a course', () => {
  it('look like the balls that a ship hits', () => {
    const { shapes, craters, kind } = STONES;
    for (let i = 0; i < shapes; i++) {
      const shape = rockShape(`stone-${i}`, craters, kind);
      const far = waysOut(2000).map((way) => Math.hypot(...surfaceAt(shape, way)));
      const mean = far.reduce((a, b) => a + b, 0) / far.length;
      // The hull is drawn wider than it is hit, so stone that is not quite there looks better than stone that is not hit.
      expect(Math.max(...far)).toBeLessThan(1.1);
      expect(Math.min(...far)).toBeGreaterThan(0.7);
      expect(mean).toBeGreaterThan(0.86);
    }
  });

  it('are where they are hit, at any time, until they are gone', () => {
    const rows = new CourseRows(leg, STONES.shapes);
    const plain = leg.rocks.map((_, i) => i).filter((i) => !drawnRocks(leg).has(i));
    expect(rows.whole).toBe(plain.length);
    const gone = new Uint8Array(leg.rocks.length);
    gone[plain[4]!] = 1;
    rows.gone = gone;
    for (const t of [0, 7.5, 60]) {
      rows.update(0, 0, 900, t);
      plain.forEach((index, i) => {
        const rock = leg.rocks[index]!;
        const [x, y, z] = momentum.rockAt(rock, t, [0, 0, 0]);
        const [px, py, pz, size] = rowOf(rows, i) as [number, number, number, number];
        expect(Math.hypot(px - x, py - y, pz + z)).toBeLessThan(0.01);
        expect(size).toBeCloseTo(i === 4 ? 0 : rock.radius, 3);
      });
    }
  });

  it('fly apart in stones that shrink to nothing, and only where one can break', () => {
    const rows = new CourseRows(leg, STONES.shapes);
    const sizes = () =>
      Array.from({ length: rows.count - rows.whole }, (_, i) => rowOf(rows, rows.whole + i)[3]!);
    rows.update(0, 0, 0, 0);
    expect(Math.max(...sizes())).toBe(0);
    const rock = leg.rocks[0]!;
    rows.shards!.burst(rock, createFlightPose());
    let was = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 100; i++) {
      rows.update(0, 0, 0, 0);
      const most = Math.max(...sizes());
      expect(most).toBeLessThanOrEqual(was);
      if (i === 0) expect(most / rock.radius).toBeGreaterThan(0.15);
      was = most;
      rows.shards!.update(1 / 60);
    }
    expect(was).toBe(0);
    expect(new CourseRows({ ...leg, rocks: [] }, STONES.shapes).count).toBe(0);
  });

  it('make room between the camera and the ship, and nowhere else', () => {
    const rock = { x: 0, y: 0, z: 0, radius: 20, vx: 0, vy: 0, vz: 0 };
    const rows = new CourseRows({ ...leg, rocks: [rock], landmark: undefined } as never, 1);
    rows.hasShip = true;
    // The ship flies on past it, with the camera 30 behind.
    const sizeAt = (z: number) => {
      rows.ship.set(0, 0, z);
      rows.update(0, 0, z + 30, 0);
      return rowOf(rows, 0)[3]!;
    };
    expect(sizeAt(40)).toBe(20);
    expect(sizeAt(1)).toBe(20);
    expect(sizeAt(-20)).toBeLessThan(6);
    let was = sizeAt(5);
    for (let z = 5; z > -60; z -= 0.5) {
      expect(Math.abs(sizeAt(z) - was)).toBeLessThan(1.2);
      was = sizeAt(z);
    }
  });
});
