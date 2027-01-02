import { describe, expect, it } from 'vitest';
import { flight } from './flight';

const way = [
  [0, 0, 0, 0],
  [1, 0, 0, -6],
  [2, -4, 0, -10],
  [3, -10, 0, -10],
] as const;
const fly = flight(way);

describe('the flight of a small ship', () => {
  it('passes each place at its second, and is not there before or after', () => {
    for (const [s, x, y, z] of way) {
      const { at } = fly(s)!;
      expect(Math.hypot(at.x - x, at.y - y, at.z - z)).toBeLessThan(1e-6);
    }
    expect(fly(-0.1)).toBeUndefined();
    expect(fly(3.1)).toBeUndefined();
  });

  it('never stops, jumps or turns in one picture', () => {
    for (let s = 0; s < 2.95; s += 1 / 24) {
      const [a, b] = [fly(s)!, fly(s + 1 / 24)!];
      const far = a.at.distanceTo(b.at);
      expect(far).toBeGreaterThan(0.05);
      expect(far).toBeLessThan(0.6);
      const turned = a.ahead.clone().sub(a.at).angleTo(b.ahead.clone().sub(b.at));
      expect(turned).toBeLessThan(0.2);
    }
  });

  it('leans into the turn, and not on a straight way', () => {
    expect(Math.abs(fly(1.5)!.lean)).toBeGreaterThan(0.3);
    const straight = flight([
      [0, 0, 0, 0],
      [1, 0, 0, -5],
      [2, 0, 0, -10],
    ]);
    expect(straight(1)!.lean).toBeCloseTo(0);
  });
});
