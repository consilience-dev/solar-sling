import {
  type BufferGeometry,
  Mesh,
  OrthographicCamera,
  type ShaderMaterial,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import type { QualitySettings } from '@/contracts';
import { createRenderContext } from '../core/context';
import type { BodyViewFrame } from '../core/types';
import { createShip, type ShipVisualState } from '.';

const quality: QualitySettings = {
  tier: 'high',
  resolutionScale: 1,
  painterly: false,
  pixelMode: false,
  bloom: 1,
  reducedFlashing: false,
  exactBeaming: false,
  shake: 0,
};
const context = (q: Partial<QualitySettings> = {}) =>
  createRenderContext({} as WebGLRenderer, { ...quality, ...q });

const state = (s: Partial<ShipVisualState> = {}): ShipVisualState => ({
  beta: 0.5,
  w: 0.55,
  heading: new Vector3(0, 1, 0),
  steer: 0,
  boosting: false,
  tethered: false,
  tetherDir: null,
  heat: 0,
  invuln: false,
  hullFraction: 1,
  mode: 'transit',
  ...s,
});
const frame = (time: number, f: Partial<BodyViewFrame> = {}): BodyViewFrame => ({
  time,
  dt: 1 / 60,
  lights: [],
  camera: new OrthographicCamera(),
  modeBlend: 0,
  ...f,
});

function meshesOf(ship: ReturnType<typeof createShip>): Mesh[] {
  const out: Mesh[] = [];
  ship.object.traverse((o) => {
    if (o instanceof Mesh) out.push(o);
  });
  return out;
}
const triangles = (g: BufferGeometry) =>
  (g.index!.count / 3) * ((g as { instanceCount?: number }).instanceCount ?? 1);
const uniform = (ship: ReturnType<typeof createShip>, name: string) =>
  (meshesOf(ship)[0]!.material as ShaderMaterial).uniforms[name]!.value;

describe('ship', () => {
  it('stays inside the draw call, triangle and trail budgets', () => {
    const meshes = meshesOf(createShip(context()));
    expect(meshes.length).toBeLessThanOrEqual(6);
    const total = meshes.reduce((n, m) => n + triangles(m.geometry), 0);
    expect(total).toBeLessThanOrEqual(8000);
    const trail = meshes.find((m) => m.name === 'trail')!;
    expect(triangles(trail.geometry) / 2).toBeLessThanOrEqual(200);
  });

  it('disposes every geometry and material and leaves the scene', () => {
    const parent = new Mesh();
    const ship = createShip(context());
    parent.add(ship.object);
    for (let i = 0; i < 90; i++) {
      ship.update(
        state({ steer: 1, boosting: i > 30, invuln: true, hullFraction: 0.1 }),
        frame(i / 60),
      );
    }
    const pending = new Set<object>();
    for (const m of meshesOf(ship)) {
      for (const r of [m.geometry, m.material as ShaderMaterial]) {
        pending.add(r);
        r.addEventListener('dispose', () => pending.delete(r));
      }
    }
    expect(pending.size).toBe(12);
    ship.dispose();
    expect(pending.size).toBe(0);
    expect(parent.children).toHaveLength(0);
  });

  it('stays finite at extreme speeds, odd headings and a stalled or huge frame', () => {
    const ship = createShip(context());
    const headings = [
      [0, 0, 1],
      [0, 0, -1],
      [0, 1, 0],
      [-1, 0, 0],
    ] as const;
    let time = 0;
    for (const modeBlend of [0, 0.5, 1]) {
      for (const h of headings) {
        for (const [beta, w] of [
          [0, 0],
          [0.05, 0.05],
          [0.998, 3.5],
        ] as const) {
          for (const dt of [0, 1 / 60, 5]) {
            time += dt;
            ship.update(
              state({ beta, w, heading: new Vector3(...h) }),
              frame(time, { dt, modeBlend }),
            );
            const body = ship.object.children[0]!;
            expect(body.quaternion.toArray().every(Number.isFinite)).toBe(true);
            expect((uniform(ship, 'uTrail') as Float32Array).every(Number.isFinite)).toBe(true);
          }
        }
      }
    }
  });

  it('banks into the turn: the inside wing dips in Cruise', () => {
    const ship = createShip(context());
    for (let i = 0; i < 60; i++) {
      ship.update(
        state({ steer: 1, heading: new Vector3(0, 0, -1), mode: 'cruise' }),
        frame(i / 60, { modeBlend: 1 }),
      );
    }
    const rightWing = new Vector3(1, 0, 0).applyQuaternion(ship.object.children[0]!.quaternion);
    expect(rightWing.y).toBeLessThan(-0.3);
  });

  it('lines the nozzles up with the path on the Transit screen', () => {
    const ship = createShip(context());
    for (const bearing of [0, 0.9, 2.2, -1.5]) {
      const heading = new Vector3(Math.sin(bearing), Math.cos(bearing), 0);
      ship.update(state({ heading }), frame(0));
      const tail = new Vector3(0, 0, 1).applyQuaternion(ship.object.children[0]!.quaternion);
      const cross = tail.x * heading.y - tail.y * heading.x;
      expect(Math.abs(cross)).toBeLessThan(1e-6);
      expect(tail.dot(heading)).toBeLessThan(0);
    }
  });

  it('grows the trail with speed', () => {
    const ship = createShip(context());
    const lengths = [0.05, 0.5, 0.9, 0.998].map((beta) => {
      ship.update(state({ beta }), frame(0));
      return uniform(ship, 'uLength') as number;
    });
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
    expect(lengths[3]! / lengths[0]!).toBeGreaterThan(5);
  });

  it('shows the shield only while invulnerable and never strobes with reduced flashing', () => {
    const ship = createShip(context({ reducedFlashing: true }));
    const shield = meshesOf(ship).find((m) => m.name === 'shield')!;
    ship.update(state(), frame(0));
    expect(shield.visible).toBe(false);
    let last = 0;
    for (let i = 1; i < 60; i++) {
      ship.update(state({ invuln: true }), frame(i / 60));
      const level = uniform(ship, 'uShield') as number;
      expect(level).toBeGreaterThanOrEqual(last);
      last = level;
    }
    expect(shield.visible).toBe(true);
    for (let i = 60; i < 120; i++) ship.update(state(), frame(i / 60));
    expect(shield.visible).toBe(false);
  });

  it('holds damaged rim lights steady with reduced flashing', () => {
    for (const reducedFlashing of [true, false]) {
      const ship = createShip(context({ reducedFlashing }));
      ship.update(state({ hullFraction: 0.1 }), frame(0));
      expect(uniform(ship, 'uFlicker')).toBe(reducedFlashing ? 0 : 1);
    }
  });

  it('starts a fresh trail when the ship is moved to a new place, but not in fast flight', () => {
    const bend = (step: number) => {
      const ship = createShip(context());
      ship.update(state(), frame(0));
      ship.object.position.x += step;
      ship.update(state(), frame(1 / 60));
      const trail = uniform(ship, 'uTrail') as Float32Array;
      return Math.max(...trail.filter((_, i) => i % 3 === 0).map(Math.abs));
    };
    expect(bend(300)).toBeLessThan(0.01);
    expect(bend(2.5)).toBeGreaterThan(1);
  });

  it('keeps the disc open when steering hard while flying sideways in Transit', () => {
    for (const x of [-1, 1]) {
      for (const steer of [-1, 1]) {
        const ship = createShip(context());
        for (let i = 0; i < 60; i++) {
          ship.update(state({ steer, heading: new Vector3(x, 0, 0) }), frame(i / 60));
        }
        const up = new Vector3(0, 1, 0).applyQuaternion(ship.object.children[0]!.quaternion);
        expect(up.z).toBeGreaterThan(0.35);
      }
    }
  });

  it('scales the ship and its effects together, but not the trail length', () => {
    const measure = (scale?: number) => {
      const ship = createShip(context());
      for (let i = 0; i < 40; i++) {
        ship.update(state({ scale, steer: 1, boosting: i > 20, hullFraction: 0.1 }), frame(i / 60));
      }
      const sprites = meshesOf(ship).find((m) => m.name === 'sprites')!.geometry;
      return {
        body: ship.object.children[0]!.scale.x,
        shield: uniform(ship, 'uRadius') as number,
        ribbon: uniform(ship, 'uScale') as number,
        trailStart: new Vector3().fromArray(uniform(ship, 'uTrail') as Float32Array).length(),
        trailLength: uniform(ship, 'uLength') as number,
        positions: Array.from(sprites.getAttribute('iPos').array),
        sizes: Array.from(sprites.getAttribute('iData').array).filter((_, i) => i % 4 === 0),
      };
    };
    const one = measure();
    const three = measure(3);
    expect(three.trailLength).toBeCloseTo(one.trailLength, 5);
    for (const key of ['body', 'shield', 'ribbon', 'trailStart'] as const) {
      expect(three[key] / one[key]).toBeCloseTo(3, 4);
    }
    for (const key of ['positions', 'sizes'] as const) {
      three[key].forEach((v, i) => {
        expect(v).toBeCloseTo(one[key][i]! * 3, 4);
      });
    }
  });

  it('is deterministic', () => {
    const run = () => {
      const ship = createShip(context());
      for (let i = 0; i < 80; i++) {
        ship.update(state({ steer: -1, hullFraction: 0.2, boosting: i > 40 }), frame(i / 60));
      }
      const sprites = meshesOf(ship).find((m) => m.name === 'sprites')!;
      return Array.from(sprites.geometry.getAttribute('iPos').array);
    };
    expect(run()).toEqual(run());
  });
});
