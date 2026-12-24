import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bodies, momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import { LandmarkSystem, systemName, systemRocks } from './landmark-system';
import { legFor } from './stand-in';

const ctx = {
  shared: { uTime: { value: 0 }, uResolution: { value: { x: 1000, y: 640 } } },
  glsl: (x: string) => x,
  registerChunk: () => {},
  quality: { level: 'high' },
} as unknown as RenderContext;
const system = bodies.whiteDwarfPair();
const at = { x: 100, y: 50, z: 3000 };
const plain = { ...momentum.makeLeg(3), wisps: [], orbs: [] };
const rock = { x: 0, y: 0, z: 500, radius: 20, vx: 0, vy: 0, vz: 0 };
const { rocks } = bodies.effectsOf(system, { at, firstRock: 1 });
const leg = {
  ...plain,
  rocks: [rock, ...rocks],
  system: { system, at, firstRock: 1 },
} as momentum.FlightLeg;

describe('a course round a system of bodies', () => {
  it('does not draw the bodies as rocks a second time, and names them', () => {
    // The large star is drawn out, and has more balls than one.
    const all = rocks.map((_, i) => 1 + i);
    expect(all.length).toBeGreaterThan(2);
    expect(systemRocks(leg)).toEqual(all);
    expect(legFor(leg).hazards.map((h) => h.radius)).toEqual([20, ...all.map(() => 0)]);
    expect([0, ...all].map((i) => systemName(leg, i))).toEqual([null, ...all.map(() => 'STAR')]);
    expect(systemRocks({ ...plain, rocks: [] })).toEqual([]);
  });

  it('shows every body where a ship hits it, at any moment of the flight', async () => {
    const view = await LandmarkSystem.load(ctx, { system, at, firstRock: 1 });
    const camera = new PerspectiveCamera();
    for (const t of [0, 40, 200]) {
      view.update(camera, t, 1 / 60);
      const lights = view.lightsOn(new Vector3(at.x, at.y, -at.z));
      expect(lights).toHaveLength(2);
      for (const r of rocks.filter(({ of }) => of === undefined)) {
        const [x, y, z] = momentum.rockAt(r, t, [0, 0, 0]);
        const seen = lights.map((l) => l.position.distanceTo(new Vector3(x, y, -z)));
        expect(Math.min(...seen)).toBeLessThan(1);
      }
    }
    // Gas close to one of them is lit, and gas far away is not.
    const [star] = view.lightsOn(new Vector3());
    expect(view.lightAt(star!.position.clone().addScalar(star!.radius * 0.6))).toBeGreaterThan(0.8);
    expect(view.lightAt(new Vector3(0, 0, 60_000))).toBeLessThan(0.01);
  });
});
