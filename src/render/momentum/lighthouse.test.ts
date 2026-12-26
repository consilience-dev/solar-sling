import {
  type BufferGeometry,
  type Mesh,
  PerspectiveCamera,
  type ShaderMaterial,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { PER_ROCK } from '../celestial/rocks';
import type { RenderContext } from '../core/types';
import { LightCollector } from './collector';
import { CourseRows } from './course-rocks';
import { type Giant, type GiantKind, Giants } from './giants';
import { LandmarkStar } from './landmark';
import { MistThreads, mistSeen } from './mist';
import { DESTINATION, firstRing, isLight, isShut } from './rings';
import { Shutter } from './shutter';
import { SolidRings } from './solid-rings';
import { legFor } from './stand-in';

const ctx = {
  shared: { uTime: { value: 0 }, uResolution: { value: { x: 1000, y: 640 } } },
  glsl: (x: string) => x,
  registerChunk: () => {},
  quality: { tier: 'high' },
  renderer: { domElement: { addEventListener() {} } },
  // Everything is painted already.
  bakes: { add: () => ({ isDone: true, want() {}, finish() {}, again() {}, cancel() {} }) },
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

  // How near stone comes to its ball is held in course-rocks.test.ts.
  it.each(kinds)('draws the %s one where a ship hits it, whatever has hit it before', (kind) => {
    const rows = new CourseRows(legWith(kind), 5);
    rows.gone = new Uint8Array(9).fill(1);
    rows.update(0, 0, 0, 30);
    BODIES[kind].forEach((b, i) => {
      const [x, y, z, size] = rows.data.slice((i + 1) * PER_ROCK);
      expect([x, y, z, size]).toEqual([b.x, b.y, -b.z, b.radius]);
    });
    // The small one beside it is gone.
    expect(rows.data[3]).toBe(0);
  });

  it('has the large stones of a ring among the rocks, where the course keeps free', () => {
    expect(new CourseRows(legWith('long'), 5).whole).toBe(5);
    const rows = new CourseRows(legWith('rubble'), 5);
    expect(rows.whole).toBeGreaterThan(100);
    rows.update(0, 0, 0, 12);
    for (let i = 2; i < rows.whole; i++) {
      const [x, y, z, size] = rows.data.slice(i * PER_ROCK) as unknown as number[];
      const far = Math.hypot(x!, y!, z! + 900);
      expect(far + size! * 1.1).toBeLessThan(1.95 * 200);
      expect(far - size! * 1.1).toBeGreaterThan(1.2 * 200);
    }
  });

  it('has a ring of stones only round the one, and out to where the course keeps free', () => {
    /** How far each corner that goes round is from the middle of its body. */
    const ring = (kind: GiantKind): number[] => {
      const { geometry } = new Giants(ctx, legWith(kind)).object
        .children[0] as Mesh<BufferGeometry>;
      const { position, aAxis } = geometry.attributes;
      const far: number[] = [];
      const v = new Vector3();
      for (let i = 0; i < position!.count; i++)
        if (v.fromBufferAttribute(aAxis!, i).length() > 0.5)
          far.push(v.fromBufferAttribute(position!, i).length());
      return far;
    };
    expect(ring('long')).toHaveLength(0);
    expect(ring('split')).toHaveLength(0);
    const far = ring('rubble');
    expect(far.length).toBeGreaterThan(900);
    expect(Math.max(...far)).toBeLessThan(1.95 * 200);
    expect(Math.min(...far)).toBeGreaterThan(1.2 * 200);
  });

  it('takes two draw calls, however many there are', () => {
    const rocks = kinds.flatMap((kind) => BODIES[kind]);
    let next = 0;
    const giants = [...kinds, ...kinds].map((kind) => {
      const first = next % rocks.length;
      next += BODIES[kind].length;
      return { kind, rocks: BODIES[kind].map((_, i) => first + i) };
    });
    const { object } = new Giants(ctx, { ...base, rocks, giants } as momentum.FlightLeg);
    expect(object.children.filter((c) => c.visible)).toHaveLength(2);
    const plain = new Giants(ctx, base).object;
    expect(plain.children.filter((c) => c.visible)).toHaveLength(0);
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

describe('the visor before a white dwarf', () => {
  it('leaves the star blinding from afar, and shows its skin to a ship that is close', () => {
    const at = { x: 0, y: 0, z: 0, radius: 240, kind: 'star', look: 'dwarf', rock: 0 };
    const star = new LandmarkStar(ctx, at, base);
    const camera = new PerspectiveCamera();
    const light = (away: number) => {
      camera.position.set(0, 0, away * 240);
      camera.updateMatrixWorld();
      star.update(camera, 1);
      let found = Number.NaN;
      star.object.traverse((o) => {
        const { name, uniforms } = (o as Mesh<BufferGeometry, ShaderMaterial>).material ?? {};
        if (name === 'star-surface') found = uniforms!.uIntensity!.value;
      });
      return found;
    };
    const far = light(12);
    expect(light(5)).toBeCloseTo(far);
    expect(light(1.5)).toBeLessThan(0.4 * far);
    // It comes back when the ship leaves.
    expect(light(12)).toBeCloseTo(far);
  });
});

describe('the star of a race map', () => {
  it('is drawn as the stars of the systems are, and not as the old one', () => {
    const at = { x: 5, y: 0, z: 9, radius: 100, kind: 'star', rock: 0 };
    const star = new LandmarkStar(ctx, at, base);
    const camera = new PerspectiveCamera();
    camera.position.set(0, 0, 500);
    camera.updateMatrixWorld();
    star.update(camera, 1);
    const names: string[] = [];
    star.object.traverse((o) => {
      const { material } = o as Mesh<BufferGeometry, ShaderMaterial>;
      if (material) names.push(material.name);
    });
    expect(names).not.toContain('star-surface');
    expect(names).toContain('celestial-star-glow');
    // It works out its place in the world itself, so what holds it must not move it a second time.
    star.object.updateMatrixWorld(true);
    const glow = star.object.getObjectByName('celestial-star-glow')!;
    expect(glow.matrixWorld.elements.slice(12, 15).map(Math.abs)).toEqual([0, 0, 0]);
  });
});

describe('the light collector', () => {
  const run = (fans: LightCollector, seconds: number, more = {}, asks = 1) => {
    const s = { charge: 0.3, light: 0.05, folded: 0, ...more };
    for (let i = 0; i < Math.round(seconds * 60); i++) fans.update(s, asks, 1 / 60);
    return fans.open;
  };

  it('is only there on a course with light to gather, and until the charge is full', () => {
    const fans = new LightCollector(ctx);
    expect(run(fans, 1, {}, 0)).toBe(0);
    expect(fans.object.visible).toBe(false);
    expect(run(fans, 1)).toBe(1);
    expect(fans.object.visible).toBe(true);
    // It stays out for a gate that asks for more.
    expect(run(fans, 1, { charge: 1, light: 0.1 }, 2.8)).toBe(1);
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
