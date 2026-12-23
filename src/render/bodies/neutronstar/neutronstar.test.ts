import {
  type BufferGeometry,
  type InstancedBufferGeometry,
  type Material,
  type Matrix3,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  type ShaderMaterial,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import type { BodySpec, NeutronStarVisual, QualitySettings } from '@/contracts';
import { createRenderContext } from '../../core/context';
import type { BodyView } from '../../core/types';
import { createBodyView } from '../registry';
import { type Burst, burstAt, burstStart } from './burst';
import { createBeamGeometry, createFieldGeometry, fieldLineCount } from './geometry';
import { createNeutronStarView } from './index';
import { magneticFrame, pixelsPerUnit } from './neutronStarView';

const context = (reducedFlashing = false) => {
  const ctx = createRenderContext({} as WebGLRenderer, { reducedFlashing } as QualitySettings);
  ctx.shared.uResolution.value.set(1280, 720);
  return ctx;
};
const visual = (over: Partial<NeutronStarVisual> = {}): NeutronStarVisual => ({
  type: 'neutronStar',
  beams: true,
  beamHalfAngle: 0.13,
  magnetar: false,
  seed: 5,
  ...over,
});
const make = (over: Partial<NeutronStarVisual> = {}, ctx = context()) =>
  createNeutronStarView({ id: 1, radius: 2 } as BodySpec, visual(over), ctx);

const topDown = (viewHeight: number) => {
  const h = viewHeight / 2;
  const camera = new OrthographicCamera(-h, h, h, -h, 1, 1000);
  camera.position.z = 300;
  camera.updateMatrixWorld();
  return camera;
};
const frame = (time: number, modeBlend = 0, camera: BodyFrameCamera = topDown(150)) => ({
  time,
  dt: 0,
  lights: [],
  camera,
  modeBlend,
});
type BodyFrameCamera = OrthographicCamera | PerspectiveCamera;

const meshes = (view: BodyView) =>
  view.object.children.filter((c): c is Mesh<BufferGeometry, ShaderMaterial> => c instanceof Mesh);
const uniform = (view: BodyView, material: string, name: string) =>
  meshes(view).find((m) => m.material.name === `neutronstar-${material}`)!.material.uniforms[name]!
    .value;
const firstPole = (view: BodyView, material: string) =>
  new Vector3(0, 0, 1).applyMatrix3(uniform(view, material, 'uMag') as Matrix3);

describe('createNeutronStarView', () => {
  it('is registered for its visual type', () => {
    const view = createBodyView({ id: 1, radius: 2, visual: visual() } as BodySpec, context());
    expect(view).toHaveProperty('setSpin');
    view.dispose();
  });

  it.each([
    ['plain', { beams: false }],
    ['pulsar', {}],
    ['magnetar', { magnetar: true }],
  ])('draws a %s in at most 4 calls, all with relativity', (_name, over) => {
    const view = make(over);
    view.update(frame(1), 2);
    expect(meshes(view).length).toBeLessThanOrEqual(4);
    for (const { material } of meshes(view)) {
      expect(material.vertexShader).toContain('relWorldPosition(');
      expect(material.fragmentShader).toContain('relBlackbody(');
      expect(material.vertexShader + material.fragmentShader).not.toContain('#include <neutron');
    }
    view.dispose();
  });

  it('releases every geometry and material once, however often dispose is called', () => {
    const live = new Set<object>();
    let disposals = 0;
    const watch = (o: BufferGeometry | Material) => {
      live.add(o);
      o.addEventListener('dispose', () => {
        live.delete(o);
        disposals++;
      });
    };
    const ctx = context();
    const scene = new Scene();
    const views = [make({}, ctx), make({ magnetar: true }, ctx), make({ beams: false }, ctx)];
    for (const view of views) {
      scene.add(view.object);
      for (const m of meshes(view)) {
        watch(m.geometry);
        watch(m.material);
      }
    }
    const created = live.size;
    for (const view of views) {
      view.dispose();
      view.dispose();
    }
    expect(live.size).toBe(0);
    expect(disposals).toBe(created);
    expect(scene.children).toHaveLength(0);
  });
});

describe('setSpin', () => {
  it.each([-2.5, 0, 0.6, 3])('points the first beam at %f rad in the slingshot view', (angle) => {
    const view = make();
    view.setSpin(angle);
    view.update(frame(17), 2);
    for (const material of ['field', 'beams']) {
      const pole = firstPole(view, material);
      expect(Math.cos(Math.atan2(pole.y, pole.x) - angle)).toBeCloseTo(1, 12);
      expect(Math.hypot(pole.x, pole.y)).toBeGreaterThan(0.99);
    }
    view.dispose();
  });

  it.each([0, 0.5, 1])('turns lines and beams rigidly about one axis at blend %f', (blend) => {
    const at = (spin: number) => magneticFrame(spin, 0.3, blend, new Matrix4());
    const turn = at(1.7).multiply(at(1).invert());
    // A rotation by 0.7 rad has trace 1 + 2 cos 0.7, and 0.7 more gives the same rotation again.
    const e = turn.elements;
    expect(e[0]! + e[5]! + e[10]!).toBeCloseTo(1 + 2 * Math.cos(0.7), 12);
    const again = at(2.4).multiply(at(1.7).invert());
    again.elements.forEach((v, i) => {
      expect(v).toBeCloseTo(e[i]!, 12);
    });
  });

  it('works right after update, and stops the star turning by itself', () => {
    const view = make();
    view.update(frame(1), 2);
    const free = firstPole(view, 'beams');
    view.update(frame(2), 2);
    expect(firstPole(view, 'beams').distanceTo(free)).toBeGreaterThan(0.1);
    view.setSpin(1);
    const locked = firstPole(view, 'beams');
    expect(Math.atan2(locked.y, locked.x)).toBeCloseTo(1, 12);
    view.update(frame(9), 2);
    expect(firstPole(view, 'beams').distanceTo(locked)).toBeLessThan(1e-12);
    view.dispose();
  });
});

describe('size and beams', () => {
  it('is never drawn smaller than 6 px, and at its true size when larger', () => {
    const view = make();
    view.update(frame(0, 0, topDown(3000)), 2);
    expect(uniform(view, 'glow', 'uPxRadius')).toBeCloseTo(3, 9);
    expect(uniform(view, 'glow', 'uRadius') * (720 / 3000)).toBeCloseTo(3, 9);
    view.update(frame(0, 0, topDown(150)), 2);
    expect(uniform(view, 'glow', 'uRadius')).toBe(2);
    view.dispose();
  });

  it('measures pixels like the perspective projection does', () => {
    const camera = new PerspectiveCamera(60, 1, 0.1, 100);
    const top = new Vector3(0, 1, -20).applyMatrix4(camera.projectionMatrix);
    expect(pixelsPerUnit(camera, 20, 720)).toBeCloseTo(top.y * 360, 9);
  });

  it('keeps only the stub in the slingshot view and grows full beams in flight', () => {
    const view = make();
    view.update(frame(0, 0), 2);
    expect(uniform(view, 'beams', 'uLong')).toBe(0);
    expect(uniform(view, 'beams', 'uReach')).toBe(4);
    view.update(frame(0, 1), 2);
    expect(uniform(view, 'beams', 'uLong')).toBeGreaterThan(0);
    expect(uniform(view, 'beams', 'uReach')).toBeGreaterThan(20);
    view.dispose();
  });

  it('keeps its light close in flight, where pickups sit about 2 radii from its centre', () => {
    const view = make();
    const light = (name: string): number => uniform(view, 'glow', name);
    // The halo part of glow.frag.glsl in units of the star's own colour, without the bright skin.
    const haloAt = (r: number) => {
      const beyond = (r - 1) * light('uFalloff');
      return light('uHalo') / (1 + 1.6 * beyond + 1.5 * beyond * beyond);
    };
    view.update(frame(0, 0), 2);
    const map = haloAt(2);
    expect(light('uWideReach')).toBe(10);
    expect(uniform(view, 'field', 'uSpread')).toBe(1);
    view.update(frame(0, 1), 2);
    expect(haloAt(2)).toBeLessThan(map / 5);
    expect(light('uWideReach')).toBeLessThanOrEqual(4);
    expect(light('uGlintReach')).toBeLessThan(3);
    // The longest field line reaches 9 radii on the map.
    expect(1 + 8 * uniform(view, 'field', 'uSpread')).toBeLessThan(2.5);
    view.dispose();
  });

  it('notices when the camera is inside a beam', () => {
    const view = make();
    const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
    view.setSpin(0.4);
    view.update(frame(0, 1, camera), 2);
    const pole = firstPole(view, 'beams');
    for (const [direction, inside] of [
      [pole, true],
      [pole.clone().negate(), true],
      [new Vector3(-pole.y, pole.x, 0).normalize(), false],
    ] as const) {
      camera.position.copy(direction).multiplyScalar(40);
      camera.updateMatrixWorld();
      view.update(frame(0, 1, camera), 2);
      expect(uniform(view, 'beams', 'uInside')).toBe(inside);
    }
    view.dispose();
  });
});

describe('geometry', () => {
  it('has 8 to 14 field lines, all inside the 10 radius spin zone', () => {
    for (let seed = 0; seed < 200; seed++) {
      const count = fieldLineCount(seed);
      expect(count).toBeGreaterThanOrEqual(8);
      expect(count).toBeLessThanOrEqual(14);
      const geometry: InstancedBufferGeometry = createFieldGeometry(seed, false);
      expect(geometry.instanceCount).toBe(count);
      const line = geometry.getAttribute('aLine');
      for (let i = 0; i < count; i++) {
        expect(line.getX(i)).toBeGreaterThan(1);
        expect(line.getX(i)).toBeLessThanOrEqual(10);
      }
      geometry.dispose();
    }
  });

  it('closes both beam cones with faces that point outward', () => {
    const geometry = createBeamGeometry();
    const p = geometry.getAttribute('position');
    const index = geometry.getIndex()!;
    const volume = { 1: 0, [-1]: 0 } as Record<number, number>;
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(p, index.getX(i));
      b.fromBufferAttribute(p, index.getX(i + 1));
      c.fromBufferAttribute(p, index.getX(i + 2));
      volume[geometry.getAttribute('aSide').getX(index.getX(i))]! += a.dot(b.cross(c)) / 6;
    }
    // A cone of height 1 and radius 1; the polygon is drawn slightly outside the circle.
    for (const side of [1, -1]) {
      expect(volume[side]).toBeGreaterThan(Math.PI / 3);
      expect(volume[side]).toBeLessThan((Math.PI / 3) * 1.03);
    }
    geometry.dispose();
  });
});

describe('magnetar bursts', () => {
  const empty = (): Burst => ({ flash: 0, ring: 0, ringGain: 0 });

  it('come every 4 to 9 s, at times set by the seed', () => {
    for (const seed of [1, 2, 99]) {
      for (let slot = 0; slot < 300; slot++) {
        const gap = burstStart(seed, slot + 1) - burstStart(seed, slot);
        expect(gap).toBeGreaterThanOrEqual(4);
        expect(gap).toBeLessThanOrEqual(9);
      }
    }
    expect(burstStart(1, 3)).not.toBe(burstStart(2, 3));
  });

  it('flash at the start, fade before the next one, and never jump on a slot boundary', () => {
    const start = burstStart(7, 4);
    expect(burstAt(7, start - 1e-6, false, empty()).flash).toBeLessThan(0.01);
    expect(burstAt(7, start + 0.1, false, empty()).flash).toBeGreaterThan(0.5);
    expect(burstAt(7, start + 3.9, false, empty()).flash).toBeLessThan(0.01);
    let last = burstAt(7, 0, false, empty()).flash;
    for (let i = 1; i < 60_000; i++) {
      const { flash } = burstAt(7, i / 1000, false, empty());
      expect(Math.abs(flash - last)).toBeLessThan(0.05);
      last = flash;
    }
  });

  it('become a slow dim swell with reduced flashing', () => {
    const start = burstStart(7, 4);
    let peak = 0;
    let steepest = 0;
    let last = 0;
    for (let t = 0; t < 3.5; t += 0.01) {
      const { flash } = burstAt(7, start + t, true, empty());
      peak = Math.max(peak, flash);
      steepest = Math.max(steepest, (flash - last) / 0.01);
      last = flash;
    }
    expect(peak).toBeLessThan(0.3);
    expect(steepest).toBeLessThan(0.6);
  });

  it('reach the shaders, and only on a magnetar', () => {
    const time = burstStart(5, 2) + 0.1;
    const magnetar = make({ magnetar: true });
    const pulsar = make();
    for (const view of [magnetar, pulsar]) view.update(frame(time), 2);
    expect(uniform(magnetar, 'field', 'uBurst').x).toBeGreaterThan(0.5);
    expect(uniform(pulsar, 'field', 'uBurst').x).toBe(0);
    for (const view of [magnetar, pulsar]) view.dispose();
  });
});
