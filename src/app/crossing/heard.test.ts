import { expect, it } from 'vitest';
import { crossing } from '@/sim';
import { heardOf } from './heard';

it('rises through the burn, is out in the coast, comes back in the brake and ends with the crossing', () => {
  const c = crossing.planCrossing(4.2, 1);
  const at = (seconds: number) => heardOf(c, crossing.crossingAt(c, seconds));
  expect(at(0)).toEqual({ part: 'burn', speed: 0 });
  expect(at(c.burn / 2)!.speed).toBeCloseTo(0.5, 1);
  expect(at(c.aboard / 2)!.part).toBe('coast');
  const [early, late] = [at(c.aboard - c.burn * 0.9)!, at(c.aboard - c.burn * 0.1)!];
  expect([early.part, late.part]).toEqual(['brake', 'brake']);
  expect(early.speed).toBeGreaterThan(late.speed);
  expect(at(c.aboard)).toBeNull();
});
