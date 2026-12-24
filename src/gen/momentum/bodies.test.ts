import { expect, it } from 'vitest';
import { bodies } from '@/sim';
import { makeLighthouse } from './index';

const { bodyOf, effectsOf } = bodies;

it('makes the Lighthouse out of one white dwarf', () => {
  const { rocks, pulls, landmark } = makeLighthouse();
  const star = bodyOf('white-dwarf', 'star', { mass: 1, radius: 6000 });
  const system: bodies.BodySystem = {
    ...{ id: 'x', version: 1, scale: { km: 25, pace: 1 } },
    bodies: star,
  };
  const made = effectsOf(system, { at: landmark });
  expect(made.rocks[0]).toMatchObject({ x: landmark.x, y: landmark.y, z: landmark.z });
  expect(made.rocks[0]!.radius).toBe(rocks[0]!.radius);
  const [ours, theirs] = [made.pulls[0]!, pulls![0]!];
  expect(ours.near).toBe(theirs.near);
  expect(ours.pull).toBeCloseTo(theirs.pull, 0);
  expect(ours.fade / theirs.fade).toBeCloseTo(1, 1);
  expect(ours.reach / theirs.reach).toBeCloseTo(1, 1);
});
