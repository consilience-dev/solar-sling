import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { makeGlideMap } from './glide';

const leg = makeGlideMap();

describe('the glide map', () => {
  it('is plain data with a name and a version, and the same every time', () => {
    expect([leg.id, leg.version]).toEqual(['glide', 1]);
    expect(JSON.parse(JSON.stringify(leg))).toEqual(leg);
    const first = makeGlideMap();
    first.surfaces[0]!.y = 999;
    expect(makeGlideMap()).toEqual(leg);
  });

  it('gives every surface and ring directions of length 1, square to each other', () => {
    const dot = (a: readonly number[], b: readonly number[]) =>
      a.reduce((sum, v, i) => sum + v * b[i]!, 0);
    for (const { normal, along } of leg.surfaces) {
      expect(dot(normal, normal)).toBeCloseTo(1, 12);
      expect(dot(along, along)).toBeCloseTo(1, 12);
      expect(dot(normal, along)).toBeCloseTo(0, 12);
    }
    for (const { normal } of [...leg.gates, leg.destination]) {
      expect(dot(normal, normal)).toBeCloseTo(1, 12);
    }
  });

  it('keeps the straight way through the rings out of reach of the field', () => {
    const stops = [{ x: 0, y: 0, z: 0 }, ...leg.gates, leg.destination];
    const { fieldReach } = momentum.FLIGHT_TUNING;
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1]!, stops[i]!];
      for (let f = 0; f <= 1; f += 0.01) {
        const at = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f };
        for (const surface of leg.surfaces) {
          const spot = momentum.spotOn(surface, at);
          if (spot.isOver) expect(Math.abs(spot.height)).toBeGreaterThan(fieldReach + 10);
        }
      }
    }
  });
});
