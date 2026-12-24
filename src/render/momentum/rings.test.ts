import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { momentum } from '@/sim';
import { middleAt } from './rings';

it('the camera and the marks look at a star where it is now, and at a gate where it stands', () => {
  const light = { at: 300, rate: 1 };
  const star = { x: 100, y: 20, z: 900, radius: 60, light };
  const lamp = { ...star, track: { every: 10, places: [0, 0, 0, 170, 0, -40] } };
  const leg = momentum.makeLeg(3);
  const moving = { ...star, lamp: 0 } as momentum.FlightGate;
  Object.assign(leg, { gates: [moving], lamps: [lamp] });
  const seen = (ring: momentum.FlightGate, t: number) => middleAt(leg, ring, t, new Vector3());
  expect(seen(moving, 0).toArray()).toEqual([100, 20, -900]);
  expect(seen(moving, 5).toArray()).toEqual([185, 20, -880]);
  expect(seen(moving, 10).toArray()).toEqual([270, 20, -860]);
  // One that names no lamp stands still.
  expect(seen(star as momentum.FlightGate, 10).toArray()).toEqual([100, 20, -900]);
  const { x, y, z } = leg.destination;
  expect(seen(leg.destination, 10).toArray()).toEqual([x, y, -z]);
});
