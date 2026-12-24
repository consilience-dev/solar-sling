import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { fetchMap } from '@/pieces';
import { createFlightPose, interpolateFlight } from '@/render/momentum/pose';
import { wayOut } from '@/render/run';
import { momentum } from '@/sim';

it('gives the gate in the axes in which the flight is drawn', async () => {
  const leg = (await fetchMap('pair')).build(1, {});
  const { x, y, z, normal } = leg.destination;
  const [vx, vy, vz] = normal!;
  const ship = Object.assign(momentum.createFlight(leg, 0), { x, y, z, vx, vy, vz });
  const drawn = interpolateFlight(ship, ship, 1, createFlightPose());
  const { start, course } = wayOut(leg);
  expect(start.distanceTo(drawn.position)).toBeLessThan(1e-9);
  expect(course.distanceTo(drawn.velocity.normalize())).toBeLessThan(1e-9);
  // The Pair's gate looks along z, which runs the other way in the picture, or this would prove little.
  expect(course.distanceTo(new Vector3(vx, vy, vz))).toBeGreaterThan(0.1);
});
