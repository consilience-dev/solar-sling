import { describe, expect, it } from 'vitest';
import { makeCorner } from './corner';

const leg = makeCorner();
const { landmark: star, gates, destination, rocks, bounds } = leg;

const apart = (
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): number => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);

describe('the corner', () => {
  it('is the same every time, and nobody can change it for the next flight', () => {
    const first = makeCorner();
    first.mist![0]!.flow![0] = 999;
    first.gates[0]!.x = 999;
    expect(makeCorner()).toEqual(leg);
  });

  it('is plain data with a name and a version, so that a ghost can say what it was flown on', () => {
    expect(leg.id).toBe('corner');
    expect(leg.version).toBe(2);
    expect(JSON.parse(JSON.stringify(leg))).toEqual(leg);
  });

  it('starts at the origin with the first ring straight ahead', () => {
    expect(gates[0]).toMatchObject({ x: 0, y: 0, normal: [0, 0, 1] });
  });

  it('has four rings and a gate, each clear of rocks and inside the bounds', () => {
    expect(gates).toHaveLength(4);
    for (const ring of [...gates, destination]) {
      expect(Math.hypot(...ring.normal)).toBeCloseTo(1, 12);
      for (const rock of rocks) {
        expect(apart(ring, rock)).toBeGreaterThan(ring.radius + rock.radius + 8);
      }
      expect(ring.x).toBeGreaterThan(bounds.x[0]);
      expect(ring.x).toBeLessThan(bounds.x[1]);
      expect(ring.y).toBeGreaterThan(bounds.y[0]);
      expect(ring.y).toBeLessThan(bounds.y[1]);
      expect(ring.z).toBeGreaterThan(bounds.z[0]);
      expect(ring.z).toBeLessThan(bounds.z[1]);
    }
  });

  it('has a solid star that pulls from its own middle', () => {
    expect(rocks[star.rock]).toMatchObject({ x: star.x, y: star.y, z: star.z, radius: 70 });
    expect(leg.pulls![0]).toMatchObject({ x: star.x, y: star.y, z: star.z });
  });
});
