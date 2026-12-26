import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { momentum } from '@/sim';
import { FlatFloor, nearHull } from './flat-floor';

const hull: momentum.FlightSurface = {
  ...{ x: 0, y: -100, z: 0, length: 1000, width: 200 },
  ...{ normal: [0, 1, 0], along: [0, 0, 1] },
};

describe('a flat hull as the floor', () => {
  it('is down on either side, and more so from near by', () => {
    const over = nearHull([hull], { x: 0, y: 100, z: 200 })!;
    expect(over).toMatchObject({ away: 200, share: 1, out: [0, 1, 0] });
    expect(nearHull([hull], { x: 0, y: -300, z: 200 })!.out[1]).toBe(-1);
    const beside = nearHull([hull], { x: 700, y: -90, z: 0 })!;
    expect(beside.away).toBeCloseTo(600, 0);
    expect(beside.share).toBeGreaterThan(0);
    expect(beside.share).toBeLessThan(0.6);
    expect(nearHull([hull], { x: 2000, y: 0, z: 0 })).toBeNull();
  });

  it('lies straight below the ship for the camera, whose z runs the other way', () => {
    const ship = new Vector3(20, 50, -300);
    const { middle, width } = new FlatFloor([hull]).under(ship)!;
    expect(ship.clone().sub(middle).normalize().toArray()).toEqual([0, 1, 0]);
    expect(width).toBeCloseTo(Math.PI / 4);
  });

  it('is the face of a star for a ship low over it, and nothing far from both', () => {
    const star = { x: 0, y: 0, z: 9000, radius: 5000, kind: 'star', rock: 0 };
    const floor = new FlatFloor([hull], star);
    expect(floor.under(new Vector3(0, 0, -3500))!.middle.toArray()).toEqual([0, 0, -9000]);
    expect(floor.under(new Vector3(0, 0, -1500))).toBeNull();
  });
});
