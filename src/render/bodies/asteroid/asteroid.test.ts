import {
  type BufferGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  type Object3D,
  OrthographicCamera,
  type ShaderMaterial,
  Vector3,
  type Vector4,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createRenderContext } from '../../core/context';
import { defaultQuality } from '../../core/quality';
import type { BodyViewFrame, LightInfo } from '../../core/types';
import { sampleBody } from '../../shots/debugSpecs';
import { createBodyView } from '../registry';
import { createFragmentBurst, createRockField } from '.';
import { LightRig } from './lights';
import { buildRockGeometry, DETAIL } from './shapes';

const context = () => createRenderContext({} as WebGLRenderer, defaultQuality('high'));
const light = (intensity: number): LightInfo => ({
  position: new Vector3(10, 0, 0),
  color: new Color(1, 0.8, 0.6),
  intensity,
  radius: 5,
});
const frame = (time = 0, lights = [light(1)]): BodyViewFrame => ({
  time,
  dt: 1 / 60,
  lights,
  camera: new OrthographicCamera(),
  modeBlend: 0,
});
function meshesOf(object: Object3D): Mesh[] {
  const out: Mesh[] = [];
  object.traverse((o) => {
    if (o instanceof Mesh) out.push(o);
  });
  return out;
}
/** Runs `dispose` and returns how many of the object's geometries and materials were never freed. */
function leaks(object: Object3D, dispose: () => void): number {
  const pending = new Set<object>();
  for (const m of meshesOf(object)) {
    for (const r of [m.geometry, m.material as ShaderMaterial]) {
      pending.add(r);
      r.addEventListener('dispose', () => pending.delete(r));
    }
  }
  expect(pending.size).toBeGreaterThan(0);
  dispose();
  return pending.size;
}

describe('rock shapes', () => {
  it('fill the collision radius without passing it, in three different shapes', () => {
    const g = buildRockGeometry(3, DETAIL.field);
    const shapes = ['position', 'aShape1', 'aShape2'].map((name) => g.getAttribute(name));
    for (const p of shapes) {
      let max = 0;
      let min = 9;
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getY(i), p.getZ(i));
        max = Math.max(max, r);
        min = Math.min(min, r);
      }
      expect(max).toBeCloseTo(1, 5);
      expect(min).toBeGreaterThan(0.3);
    }
    expect(Array.from(shapes[0]!.array)).not.toEqual(Array.from(shapes[1]!.array));
  });
});

describe('asteroid view', () => {
  it('is registered, follows the radius, tumbles, repeats for a seed and frees everything', () => {
    const body = sampleBody(0, { type: 'asteroid', seed: 5, tint: '#a88f7a' });
    const poses = [0, 0].map(() => {
      const view = createBodyView(body, context());
      expect(view.object.name).toBe('asteroid');
      const mesh = meshesOf(view.object)[0]!;
      view.update(frame(0), 3);
      const before = mesh.quaternion.clone();
      view.update(frame(5), 4);
      expect(mesh.scale.x).toBe(4);
      expect(mesh.quaternion.angleTo(before)).toBeGreaterThan(0.1);
      expect(leaks(view.object, () => view.dispose())).toBe(0);
      return mesh.quaternion.toArray();
    });
    expect(poses[0]).toEqual(poses[1]);
  });
});

describe('rock field', () => {
  it('holds 600 rocks in one instanced mesh', () => {
    const field = createRockField(context(), { count: 600, seed: 1, tint: '#887766' });
    expect(field.object).toBeInstanceOf(InstancedMesh);
    expect(field.object.count).toBe(600);
    expect(meshesOf(field.object)).toHaveLength(1);
    expect(Array.isArray(field.object.material)).toBe(false);
    const g = field.object.geometry as BufferGeometry;
    expect((g.index!.count / 3) * 600).toBeLessThan(150_000);
    expect(leaks(field.object, () => field.dispose())).toBe(0);
  });

  it('starts hidden, places a rock at its radius and hides it again', () => {
    const field = createRockField(context(), { count: 4, seed: 1, tint: '#887766' });
    const m = new Matrix4();
    const scale = (i: number) => {
      field.object.getMatrixAt(i, m);
      return new Vector3().setFromMatrixScale(m).x;
    };
    expect(scale(2)).toBe(0);
    field.setRock(2, 5, 6, 7, 1.5, 0.4);
    expect(scale(2)).toBeCloseTo(1.5, 5);
    expect(new Vector3().setFromMatrixPosition(m).toArray()).toEqual([5, 6, 7]);
    const version = field.object.instanceMatrix.version;
    field.commit();
    expect(field.object.instanceMatrix.version).toBeGreaterThan(version);
    field.hide(2);
    expect(scale(2)).toBe(0);
  });
});

describe('fragment burst', () => {
  const alive = (object: Object3D) => {
    const g = meshesOf(object)[0]!.geometry;
    const life = g.getAttribute('aLaunch');
    const kind = g.getAttribute('aRock');
    let n = 0;
    for (let i = 0; i < life.count; i++) if (life.getW(i) > 0 && kind.getX(i) < 3) n++;
    return n;
  };

  it('throws 12 to 20 fragments per burst, recycles its pool and frees everything', () => {
    const burst = createFragmentBurst(context(), 2);
    expect(meshesOf(burst.object)).toHaveLength(2);
    expect(alive(burst.object)).toBe(0);
    let last = 0;
    for (let i = 0; i < 6; i++) {
      burst.trigger(new Vector3(i, 0, 0), new Vector3(20, 0, 0), '#998877');
      burst.update(frame());
      const now = alive(burst.object);
      expect(now - last).toBeGreaterThanOrEqual(12);
      expect(now - last).toBeLessThanOrEqual(20);
      last = now;
    }
    for (let i = 0; i < 20; i++) {
      burst.trigger(new Vector3(), new Vector3(), '#998877');
    }
    expect(alive(burst.object)).toBeLessThanOrEqual(120);
    const data = meshesOf(burst.object)[0]!.geometry.getAttribute('aLaunch').array;
    expect(Array.from(data).every(Number.isFinite)).toBe(true);
    expect(leaks(burst.object, () => burst.dispose())).toBe(0);
  });
});

describe('light rig', () => {
  it('splits a fixed amount of light between the stars and the camera light', () => {
    const rig = new LightRig();
    const sum = () =>
      (rig.uniforms.uLightPos.value as Vector4[]).reduce((n, l) => n + l.w, 0) +
      (rig.uniforms.uKey.value as Vector4).w;
    for (const lights of [[], [light(0)], [light(1)], [light(5), light(2), light(1)]]) {
      rig.update(lights, new OrthographicCamera());
      expect(sum()).toBeCloseTo(1, 6);
    }
  });

  it('keeps the hue of an over-bright light but not its brightness', () => {
    const rig = new LightRig();
    const bright = { ...light(1), color: new Color(2.3, 1.84, 1.38) };
    rig.update([bright, light(1)], new OrthographicCamera());
    const [capped, normal] = rig.uniforms.uLightColor.value as Vector3[];
    expect(capped!.distanceTo(normal!)).toBeLessThan(1e-6);
  });
});
