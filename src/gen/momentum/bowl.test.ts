import { describe, expect, it } from 'vitest';
import { map } from '@/sim';
import { makeBowl } from './bowl';

describe.each([
  ['the test star', 'bowl', 7],
  ['the star that is fed harder', 'furnace', 8],
] as const)('the bowl round %s', (_, id, down) => {
  const leg = makeBowl(id);
  const { whirlpool: w, destination: gate } = leg;

  it('is the same every time, so a time on it can be compared', () => {
    expect(makeBowl(id)).toEqual(leg);
  });

  it('starts over the thin gas, some degrees over the plane, with the star ahead', () => {
    const start = { x: 0, y: 0, z: 0 };
    const { high, wide } = map.spotIn(w, start);
    expect(Math.abs(Math.atan2(high, w.z) - (down * Math.PI) / 180)).toBeLessThan(0.01);
    expect(wide).toBeGreaterThan(2 * w.rim);
    // So thin that it does as good as nothing to the ship.
    expect(map.layerAt(w, start)?.density ?? 0).toBeLessThan(2e-6);
  });

  it('has a clear bowl round the star, and a middle that no hull survives beyond its rim', () => {
    const beside = (wide: number) => ({ x: w.x + wide, y: w.y, z: w.z });
    expect(map.layerAt(w, beside(400))).toBeNull();
    expect(map.layerAt(w, beside(1000))!.density).toBeGreaterThan(1e-4);
    expect(map.isInBowl(w, map.spotIn(w, beside(400)))).toBe(true);
    expect(map.isInBowl(w, map.spotIn(w, beside(1000)))).toBe(false);
  });

  it('has its whole gate over the gas that a hull would hit', () => {
    const { high, wide } = map.spotIn(w, gate);
    const floor = map.thickUpTo(w) * map.thicknessOf(w, wide);
    expect(high - gate.radius).toBeGreaterThan(floor);
  });

  it('has a star that turns as a fed one with a clean bowl does', () => {
    expect(map.isClean(w)).toBe(true);
  });
});
