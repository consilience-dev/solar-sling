import {
  type BufferGeometry,
  type Mesh,
  PerspectiveCamera,
  type ShaderMaterial,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { bodies, momentum } from '@/sim';
import type { LightInfo, RenderContext } from '../core/types';
import { rockName } from './hud';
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
    expect([0, ...all].map((i) => rockName(leg, i))).toEqual(['ROCK', ...all.map(() => 'STAR')]);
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

  it('leaves the fierce star blinding from afar, and shows its skin to a ship that is close', async () => {
    const view = await LandmarkSystem.load(ctx, { system, at, firstRock: 1 });
    const camera = new PerspectiveCamera();
    const [first, second] = view.lightsOn(new Vector3(at.x, at.y, -at.z)) as [LightInfo, LightInfo];
    const [small, big] = first.radius < second.radius ? [first, second] : [second, first];
    const skins: ShaderMaterial[] = [];
    view.object.traverse((o) => {
      const { material } = o as Mesh<BufferGeometry, ShaderMaterial>;
      if (material?.name === 'celestial-star-surface') skins.push(material);
    });
    /** The light of the skins, the calmer one first, for a camera so many radii from the middle of a star. */
    const light = (star: LightInfo, away: number): number[] => {
      view.update(camera, 0, 1 / 60);
      camera.position.copy(star.position).add(new Vector3(0, away * star.radius, 0));
      camera.updateMatrixWorld();
      view.update(camera, 0, 1 / 60);
      return skins.map((m) => m.uniforms.uLight!.value as number).sort((a, b) => a - b);
    };
    const far = light(big, 100);
    expect(far[1]).toBeGreaterThan(1.5 * far[0]!);
    expect(light(small, 1.5)[1]).toBeLessThan(0.6 * far[1]!);
    expect(light(big, 100)[1]).toBeCloseTo(far[1]!);
  });

  it('puts a place inside a star over its skin as it is drawn, also in the tip that points at the other', async () => {
    const view = await LandmarkSystem.load(ctx, { system, at, firstRock: 1 });
    view.update(new PerspectiveCamera(), 40, 1 / 60);
    const [big, small] = view
      .lightsOn(new Vector3(at.x, at.y, -at.z))
      .sort((a, b) => b.radius - a.radius) as [LightInfo, LightInfo];
    const over = (way: Vector3, far: number): number => {
      const place = big.position.clone().addScaledVector(way.normalize(), far * big.radius);
      view.keepOut(place, 40, 4);
      return place.distanceTo(big.position) - big.radius;
    };
    const toOther = small.position.clone().sub(big.position);
    // The drop reaches much farther out toward the small star than the ball that a ship hits.
    expect(over(toOther, 1.2)).toBeGreaterThan(0.25 * big.radius);
    expect(over(toOther.clone().negate(), 1.2)).toBeCloseTo(0.2 * big.radius, 3);
    expect(over(toOther.clone().negate(), 0.9)).toBeLessThan(0.15 * big.radius);
    expect(over(toOther, 1.5)).toBeCloseTo(0.5 * big.radius, 3);
  });
});
