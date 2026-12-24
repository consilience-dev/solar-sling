import { type BufferGeometry, type Mesh, type ShaderMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import { LightCollector } from './collector';
import { type Giant, type GiantKind, Giants, giantSkin } from './giants';
import { MistThreads, mistSeen } from './mist';
import { DESTINATION, firstRing, isLight, isShut } from './rings';
import { Shutter } from './shutter';
import { SolidRings } from './solid-rings';
import { legFor } from './stand-in';

const ctx = {
  shared: { uTime: { value: 0 } },
  glsl: (x: string) => x,
} as unknown as RenderContext;
const still = { vx: 0, vy: 0, vz: 0 };
const base = { ...momentum.makeLeg(3), rocks: [], wisps: [], orbs: [] };
const ball = (x: number, y: number, radius: number) => ({ x, y, z: 900, radius, ...still });

describe('the big rocks', () => {
  const BODIES: Record<GiantKind, ReturnType<typeof ball>[]> = {
    long: [ball(-220, 0, 124), ball(-70, 30, 150), ball(80, 60, 140), ball(230, 90, 100)],
    split: [ball(-150, 0, 150), ball(170, 0, 130)],
    rubble: [ball(0, 0, 200)],
  };
  const kinds = Object.keys(BODIES) as GiantKind[];
  const legWith = (kind: GiantKind) => ({
    ...base,
    rocks: [ball(900, 900, 20), ...BODIES[kind]],
    giants: [{ kind, rocks: BODIES[kind].map((_, i) => i + 1) }] satisfies Giant[],
  });

  it.each(kinds)('draws the %s one where a ship hits it', (kind) => {
    const { position, middle } = giantSkin(kind, BODIES[kind]);
    expect(position.length).toBeGreaterThan(9000);
    const p = new Vector3();
    let [most, least] = [-Infinity, Infinity];
    for (let i = 0; i < position.length; i += 3) {
      p.fromArray(position, i).add(middle);
      const off = Math.min(
        ...BODIES[kind].map((b) => p.distanceTo(new Vector3(b.x, b.y, -b.z)) - b.radius),
      );
      most = Math.max(most, off);
      least = Math.min(least, off);
    }
    // In the necks it stands out a little, and the dents go inward.
    expect(most).toBeLessThan(5);
    expect(least).toBeGreaterThan(kind === 'rubble' ? -26 : -13);
  });

  it('has a ring of stones only round the one, and out to where the course keeps free', () => {
    const rings = (kind: GiantKind) =>
      new Giants(ctx, legWith(kind)).object.children.filter((c) => c.name === 'giant-rubble');
    expect(rings('long')).toHaveLength(0);
    expect(rings('split')).toHaveLength(0);
    const [ring] = rings('rubble') as Mesh<BufferGeometry>[];
    ring!.geometry.computeBoundingSphere();
    expect(ring!.geometry.boundingSphere!.radius).toBeLessThan(1.95 * 200);
    const at = ring!.geometry.getAttribute('position');
    const near = Array.from({ length: at.count }, (_, i) =>
      Math.hypot(at.getX(i), at.getY(i), at.getZ(i)),
    );
    expect(Math.min(...near)).toBeGreaterThan(1.2 * 200);
  });

  it('is not drawn as rocks a second time', () => {
    expect(legFor(legWith('split')).hazards.map((h) => h.radius)).toEqual([20, 0, 0]);
  });
});

describe('a course with a star to gather light from', () => {
  const star = { x: 0, y: 100, z: 1500, radius: 240 };
  const leg = {
    ...base,
    gates: [
      { ...star, light: {} },
      { x: 300, y: 0, z: 900, radius: 60, isBonus: true },
    ],
    destination: { ...base.destination, isShut: true },
  } as momentum.FlightLeg;
  const at = (taken: boolean) => {
    const s = momentum.createFlight(leg, 0.8);
    s.gateTaken[0] = taken ? 1 : 0;
    return s;
  };
  const eyes = { ship: new Vector3(), eye: new Vector3() };

  it('has no ring round the star', () => {
    expect(leg.gates.map(isLight)).toEqual([true, false]);
    const rings = new SolidRings(ctx, leg);
    rings.update(leg, at(false), eyes, 0, -1);
    expect(rings.lamps).toHaveLength(2);
    expect(rings.lamps.some((l) => l.radius === star.radius)).toBe(false);
  });

  it('shuts the last gate until all but the bonus rings is taken, and lights lead only to an open one', () => {
    expect(isShut(leg, at(false))).toBe(true);
    expect(isShut(leg, at(true))).toBe(false);
    expect(firstRing(leg, at(true))).toBe(DESTINATION);
    expect(isShut({ ...leg, destination: base.destination }, at(false))).toBe(false);
    const buoys = (taken: boolean) => {
      const rings = new SolidRings(ctx, leg);
      rings.update(leg, at(taken), eyes, 0, -1);
      const mesh = rings.object.getObjectByName('ring-buoys') as Mesh;
      return (mesh.geometry as BufferGeometry & { instanceCount: number }).instanceCount;
    };
    expect(buoys(true)).toBe(2 * buoys(false));
  });

  it('opens the blades in about a second, and at once after a jump', () => {
    const shutter = new Shutter(ctx, leg);
    const open = () => (shutter.object.material as ShaderMaterial).uniforms.uOpen!.value as number;
    const run = (taken: boolean, seconds: number) => {
      for (let i = 0; i < Math.round(seconds * 60); i++) shutter.update(leg, at(taken), 1 / 60);
    };
    run(false, 0.5);
    expect(shutter.object.visible).toBe(true);
    expect(open()).toBe(0);
    run(true, 0.5);
    expect(open()).toBeGreaterThan(0.3);
    expect(open()).toBeLessThan(0.7);
    run(true, 0.8);
    expect(shutter.object.visible).toBe(false);
    run(false, 0.1);
    shutter.settle();
    run(true, 1 / 60);
    expect(shutter.object.visible).toBe(false);
  });
});

describe('the light collector', () => {
  const run = (fans: LightCollector, seconds: number, more = {}, gathers = true) => {
    const s = { charge: 0.3, light: 0.05, folded: 0, ...more };
    for (let i = 0; i < Math.round(seconds * 60); i++) fans.update(s, gathers, 1 / 60);
    return fans.open;
  };

  it('is only there on a course with light to gather, and until the charge is full', () => {
    const fans = new LightCollector(ctx);
    expect(run(fans, 1, {}, false)).toBe(0);
    expect(fans.object.visible).toBe(false);
    expect(run(fans, 1)).toBe(1);
    expect(fans.object.visible).toBe(true);
    expect(run(fans, 1, { charge: 1, light: 0 })).toBe(0);
    expect(fans.object.visible).toBe(false);
  });

  it('draws half in behind a rock, and snaps shut on a hit', () => {
    const fans = new LightCollector(ctx);
    run(fans, 1);
    const waits = run(fans, 1, { light: 0 });
    expect(waits).toBeGreaterThan(0.2);
    expect(waits).toBeLessThan(0.8);
    run(fans, 1);
    expect(run(fans, 0.15, { folded: 2, light: 0 })).toBe(0);
  });
});

describe('the look of mist', () => {
  const misty = (drag: number) => ({ ...base, mist: [{ ...momentum.MIST, drag }] });

  it('follows how much it holds a ship back, in number and in light', () => {
    const look = (drag: number) => {
      const threads = new MistThreads(ctx, misty(drag));
      threads.update(new Vector3());
      const { instanceCount } = threads.object.geometry;
      const way = threads.object.geometry.getAttribute('iWay');
      const lights = Array.from({ length: instanceCount }, (_, i) => way.getW(i));
      return { count: instanceCount, light: Math.max(...lights, 0) };
    };
    const [thin, thick] = [look(0.33), look(0.8)];
    expect(thin.count).toBeGreaterThan(10);
    expect(thick.count).toBeGreaterThan(1.8 * thin.count);
    expect(thick.light).toBeGreaterThan(1.8 * thin.light);
    expect(mistSeen([], 0, 0, 0)).toBe(0);
  });
});
