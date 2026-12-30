import { describe, expect, it } from 'vitest';
import { ground, voyage } from '@/sim';
import { EYE_END, EYE_WAY, eyeAt } from './eye-way';
import { PLANET, ROUTE, storySystem } from './world';

const system = storySystem();
const planet = system.bodies.find((b) => b.id === PLANET)!;
const { files: _, paint: __, ...spec } = ground.groundFor(planet)!;
const land = new ground.Ground({ ...spec, maps: [] });
const target = voyage.directionAt(...ROUTE.over[1]!);
const before = voyage.directionAt(...ROUTE.low);
const head = voyage.levelAt(target, target.map((x, i) => x - before[i]!) as voyage.Vec);
const at = (t: number) =>
  eyeAt(t, target, head, planet.radius, (up, wide) => land.height(up[0], up[1], up[2], wide));

describe('the way down of the comparison', () => {
  it('is as high as the other page says, at the same times', () => {
    const start = at(0);
    expect((start.far - planet.radius) / 1000).toBeCloseTo(2600, 0);
    const end = at(1);
    const under = land.height(end.up[0], end.up[1], end.up[2], EYE_WAY.smooth);
    expect(end.far - planet.radius - under).toBeCloseTo(160, 0);
  });
  it('never touches the ground', () => {
    let least = Number.POSITIVE_INFINITY;
    let where = 0;
    for (let t = 0.5; t <= EYE_END; t += 0.0004) {
      const { up, far } = at(t);
      const free = far - planet.radius - land.height(up[0], up[1], up[2]);
      if (free < least) [least, where] = [free, t];
    }
    expect(least, `at ${where}`).toBeGreaterThan(60);
  });
  // Lower down it follows the hills, so there it may climb a little.
  it('comes down all the time from high up, without a jump', () => {
    let last = at(0);
    for (let t = 0.002; t < 0.4; t += 0.002) {
      const now = at(t);
      expect(now.far).toBeLessThan(last.far);
      expect(Math.abs(now.pitch - last.pitch)).toBeLessThan(0.02);
      last = now;
    }
  });
});
