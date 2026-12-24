import { describe, expect, it } from 'vitest';
import { light } from '@/sim';
import { YARD } from './yard';

function flown(start: number, level: number) {
  const f = light.createYardFlight(YARD, start);
  const input = { pitch: 0, yaw: 0, roll: 0, thrust: 0, reverse: 0 };
  for (let i = 0; i < 120 * 90 && !f.isDone; i++) {
    light.gatePilot(f, level, input);
    light.stepYard(f, input, () => {});
  }
  return f;
}

describe('the yard', () => {
  it.each([1, 2, 3])('can be flown through every gate at level %d', (level) => {
    const f = flown(level, level);
    expect(f.isDone).toBe(true);
    expect(f.touches).toBe(0);
    expect(f.taken).toEqual(YARD.gates.map(() => true));
  });

  it('takes about 55 seconds aboard at level 1, 22 at 2 and 11 at 3', () => {
    const seconds = [1, 2, 3].map((level) => Math.round(flown(level, level).ship.seconds));
    expect(seconds[0]).toBeGreaterThan(50);
    expect(seconds[1]).toBe(22);
    expect(seconds[2]).toBeLessThanOrEqual(11);
  });

  it('asks a ship that only coasts on from a gate to steer', () => {
    const { gates } = YARD;
    for (let i = 2; i < gates.length - 1; i++) {
      const [a, b, c] = [gates[i - 2]!, gates[i - 1]!, gates[i]!];
      const missed = Math.hypot(2 * b.x - a.x - c.x, 2 * b.y - a.y - c.y);
      expect(missed).toBeGreaterThan(c.radius);
    }
  });

  it('leaves room to build level 3 from level 1 before the planet', () => {
    const f = light.createYardFlight(YARD, 1);
    const input = { pitch: 0, yaw: 0, roll: 0, thrust: 1, reverse: 0 };
    while (light.levelOf(f.ship) < 3) light.stepYard(f, input, () => {});
    expect(f.ship.z).toBeLessThan(-3000);
  });

  it('keeps every gate clear of every body', () => {
    for (const g of YARD.gates)
      for (const b of YARD.bodies)
        if (Math.abs(g.z - b.z) < b.radius)
          expect(Math.hypot(g.x - b.x, g.y - b.y)).toBeGreaterThan(b.radius);
  });
});
