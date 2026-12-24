import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import { buoysAlong, GuideLine } from './guide';

const ctx = {
  shared: { uTime: { value: 0 } },
  glsl: (x: string) => x,
} as unknown as RenderContext;
const guide = [
  { x: 0, y: 0, z: 0 },
  { x: 0, y: 40, z: 600 },
  { x: 300, y: 120, z: 1000 },
  { x: 900, y: 200, z: 1100 },
];

describe("the line of the ship's computer", () => {
  const buoys = buoysAlong(guide);

  it('runs evenly from the first place to the last, close under the way', () => {
    expect(buoys.length).toBeGreaterThan(12);
    const steps = buoys.slice(1).map((b, i) => b.at.distanceTo(buoys[i]!.at));
    expect(Math.min(...steps)).toBeGreaterThan(60);
    expect(Math.max(...steps)).toBeLessThan(110);
    expect(buoys[0]!.at.distanceTo(new Vector3(0, 0, 0))).toBeLessThan(80);
    expect(buoys.at(-1)!.at.distanceTo(new Vector3(900, 200, -1100))).toBeLessThan(80);
    // Between two places it is under the straight way or beside it, never over it.
    const early = buoys.filter((b) => b.at.z > -500);
    for (const { at } of early) expect(at.y).toBeLessThan((40 * -at.z) / 600);
  });

  it('points the way that it leads', () => {
    buoys.slice(1).forEach(({ at }, i) => {
      const before = buoys[i]!;
      const step = at.clone().sub(before.at).normalize();
      expect(step.dot(before.way)).toBeGreaterThan(0.95);
    });
  });

  it('is there on a course that has one, until the pilot turns it off', () => {
    const plain = { ...momentum.makeLeg(3), rocks: [], wisps: [], orbs: [] };
    const without = new GuideLine(ctx, plain);
    without.update(new Vector3());
    expect(without.object.visible).toBe(false);
    const line = new GuideLine(ctx, { ...plain, guide } as momentum.FlightLeg);
    line.update(new Vector3());
    expect(line.object.visible).toBe(true);
    expect(line.object.geometry.instanceCount).toBe(buoys.length);
    line.isOn = false;
    line.update(new Vector3());
    expect(line.object.visible).toBe(false);
  });
});
