import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { makeFlankMap } from './flank';

const leg = makeFlankMap();
const { landmark: planet } = leg;
const stops = [{ x: 0, y: 0, z: 0 }, ...leg.gates, leg.destination];

const over = (p: momentum.FlightPickup): number =>
  Math.hypot(p.x - planet.x, p.y - planet.y, p.z - planet.z) - planet.radius;

describe('the flank', () => {
  it('is plain data with a name and a version, and the same every time', () => {
    expect([leg.id, leg.version]).toEqual(['flank', 1]);
    expect(JSON.parse(JSON.stringify(leg))).toEqual(leg);
    const first = makeFlankMap();
    first.gates[0]!.y = 999;
    expect(makeFlankMap()).toEqual(leg);
  });

  it('has one giant planet, solid where it is seen, with its middle outside the course', () => {
    expect(planet.radius).toBeGreaterThanOrEqual(1500);
    expect(leg.rocks).toHaveLength(1);
    const { x, y, z, radius } = planet;
    expect(leg.rocks[planet.rock]).toMatchObject({ x, y, z, radius });
    expect(x).toBeGreaterThan(leg.bounds.x[1]);
    expect(y).toBeLessThan(leg.bounds.y[0]);
    expect(leg).not.toHaveProperty('pulls');
  });

  it('passes lowest through ring 2, about 60 cu over the ground', () => {
    const [first, second, third] = leg.gates.map(over);
    expect(leg.gates).toHaveLength(3);
    expect(second).toBeCloseTo(60, 6);
    expect(Math.min(first!, third!)).toBeGreaterThan(200);
    // The whole opening is clear of the ground, and so is the straight way.
    for (const gate of leg.gates) expect(over(gate)).toBeGreaterThan(gate.radius);
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1]!, stops[i]!];
      for (let f = 0; f <= 1; f += 0.01) {
        const at = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f };
        expect(over(at)).toBeGreaterThan(55);
      }
    }
  });

  it('keeps the wisps close over the ground, below the thick of the air', () => {
    for (const wisp of leg.wisps) {
      expect(over(wisp)).toBeCloseTo(55, 6);
      expect(momentum.gasAt(leg.mist, wisp)?.thick ?? 0).toBeLessThan(0.5);
    }
  });
});
