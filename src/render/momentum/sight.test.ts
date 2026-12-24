import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { FlightCamera } from './camera';
import { createFlightPose, interpolateFlight } from './pose';
import { DESTINATION } from './rings';
import { Sight } from './sight';

const light = { at: 300, rate: 1 };
/** The star is 1000 cu ahead and the gate 3000, each so many degrees to the right of straight ahead. */
function system(star: number, gate: number) {
  const base = momentum.makeLeg(3);
  const at = (degrees: number, far: number) => {
    const a = (degrees * Math.PI) / 180;
    return { x: far * Math.sin(a), y: 0, z: far * Math.cos(a) };
  };
  const leg = Object.assign(base, {
    gates: [{ ...at(star, 1000), radius: 60, light }],
    destination: { ...base.destination, ...at(gate, 3000), isShut: true },
  });
  const s = momentum.createFlight(leg, 0.8);
  Object.assign(s, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 300, nose: [0, 0, 1] });
  return { leg, s };
}
const poseOf = (s: momentum.FlightState) => interpolateFlight(s, s, 1, createFlightPose());

describe('what the ring camera looks at in a system', () => {
  const seen = (star: number, gate: number, sight = new Sight()) => {
    const { leg, s } = system(star, gate);
    return sight.update(leg, s, poseOf(s), 0, new Vector3());
  };

  it('is the star or the shut gate, whichever is nearer to the course, and the course where both are far off it', () => {
    expect(seen(5, 40)).toBe(0);
    expect(seen(-35, 6)).toBe(DESTINATION);
    expect(seen(-80, 58)).toBe(DESTINATION);
    expect(seen(-80, 70)).toBeNull();
    const { leg, s } = system(-80, 70);
    const out = new Vector3();
    new Sight().update(leg, s, poseOf(s), 0, out);
    expect(out.normalize().toArray()).toEqual([0, 0, -1]);
  });

  it('does not go to and fro between two that are about as near', () => {
    const sight = new Sight();
    expect(seen(20, -21, sight)).toBe(0);
    expect(seen(24, -17, sight)).toBe(0);
    expect(seen(30, -11, sight)).toBe(DESTINATION);
    expect(seen(24, -17, sight)).toBe(DESTINATION);
    expect(seen(70, -70, sight)).toBeNull();
    expect(seen(70, -55, sight)).toBeNull();
    expect(seen(70, -45, sight)).toBe(DESTINATION);
  });

  it('is the locked ring as ever once the gate is open, however far off the course', () => {
    const { leg, s } = system(5, 120);
    s.gateTaken[0] = 1;
    const out = new Vector3();
    expect(new Sight().update(leg, s, poseOf(s), DESTINATION, out)).toBe(DESTINATION);
    const { x, y, z } = leg.destination;
    expect(out.toArray()).toEqual([x, y, -z]);
  });
});

it('the camera comes out of a star that its arm would end in, with the ship at the same place in the picture', () => {
  const { s } = system(0, 0);
  const pose = poseOf(s);
  const at = (keepOut: FlightCamera['keepOut']) => {
    const camera = new PerspectiveCamera(70, 16 / 9, 0.5, 60_000);
    const chase = new FlightCamera(camera);
    chase.keepOut = keepOut;
    chase.update(pose, new Vector3(0, 0, -900), 1 / 60, 0, 0);
    return { place: camera.position.clone(), seen: pose.position.clone().project(camera) };
  };
  const free = at(null);
  // Everything behind the ship and level with it or lower is star.
  const out = at((place) => place.setY(Math.max(place.y, pose.position.y + 12)));
  expect(free.place.y).toBeLessThan(12);
  expect(out.place.y).toBe(12);
  expect(out.seen.x).toBeCloseTo(free.seen.x, 2);
  expect(Math.abs(out.seen.y - free.seen.y)).toBeLessThan(0.15);
});
