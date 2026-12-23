import {
  InstancedBufferGeometry,
  Mesh,
  type Object3D,
  OrthographicCamera,
  type ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import type { QualitySettings, StationVisual } from '@/contracts';
import { createRenderContext } from '../../core/context';
import { defaultQuality } from '../../core/quality';
import type { BodyViewFrame } from '../../core/types';
import { sampleBody } from '../../shots/debugSpecs';
import { createBodyView } from '../registry';
import '.';

const STYLES: readonly StationVisual['style'][] = ['diner', 'kiosk', 'beacon'];
const BUDGET = { diner: 25_000, kiosk: 6_000, beacon: 6_000 };

const make = (style: StationVisual['style'], quality: Partial<QualitySettings> = {}) => {
  const ctx = createRenderContext({} as WebGLRenderer, { ...defaultQuality('high'), ...quality });
  return createBodyView(sampleBody(0, { type: 'station', style, seed: 6 }), ctx);
};
const frame = (over: Partial<BodyViewFrame> = {}): BodyViewFrame => ({
  time: 0,
  dt: 1 / 60,
  lights: [],
  camera: new OrthographicCamera(),
  modeBlend: 0,
  ...over,
});
function meshesOf(object: Object3D): Mesh[] {
  const out: Mesh[] = [];
  object.traverse((o) => {
    if (o instanceof Mesh) out.push(o);
  });
  return out;
}
const uniforms = (object: Object3D) => (meshesOf(object)[0]!.material as ShaderMaterial).uniforms;

describe.each(STYLES)('%s', (style) => {
  it('stays inside the triangle and draw call budgets', () => {
    const meshes = meshesOf(make(style).object);
    expect(meshes.length).toBeLessThanOrEqual(4);
    const triangles = meshes.reduce((n, m) => {
      const copies = m.geometry instanceof InstancedBufferGeometry ? m.geometry.instanceCount : 1;
      return n + (m.geometry.index!.count / 3) * copies;
    }, 0);
    expect(triangles).toBeLessThanOrEqual(BUDGET[style]);
  });

  it('has finite geometry with unit normals', () => {
    for (const m of meshesOf(make(style).object)) {
      for (const a of Object.values(m.geometry.attributes)) {
        expect(Array.from(a.array).every(Number.isFinite)).toBe(true);
      }
      const n = m.geometry.getAttribute('normal');
      for (let i = 0; i < n.count; i++) {
        expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 2);
      }
    }
  });

  it('follows the radius and turns slowly', () => {
    const view = make(style);
    view.update(frame(), 4);
    const body = view.object.children[0]!;
    expect(body.scale.x).toBe(4);
    const turn = uniforms(view.object).uTurn!.value.clone();
    view.update(frame({ time: 1 }), 4);
    const after = uniforms(view.object).uTurn!.value;
    expect(after.distanceTo(turn)).toBeGreaterThan(0);
    // The deck itself never whirls: under a tenth of a turn per second.
    expect(Math.abs(after.y - turn.y) % (Math.PI * 2)).toBeLessThan(0.63);
  });

  it('frees every geometry and material and leaves the scene', () => {
    const parent = new Mesh();
    const view = make(style);
    parent.add(view.object);
    const pending = new Set<object>();
    for (const m of meshesOf(view.object)) {
      for (const r of [m.geometry, m.material as ShaderMaterial]) {
        pending.add(r);
        r.addEventListener('dispose', () => pending.delete(r));
      }
    }
    expect(pending.size).toBe(6);
    view.dispose();
    expect(pending.size).toBe(0);
    expect(parent.children).toHaveLength(0);
  });
});

describe('stations', () => {
  it('tells the shader how far the deck leans, so the sign can undo it', () => {
    const view = make('diner');
    for (const modeBlend of [0, 0.5, 1]) {
      view.update(frame({ modeBlend }), 1);
      expect(uniforms(view.object).uLift!.value).toBe(view.object.children[0]!.rotation.x);
    }
  });

  it('stops the flicker with reduced flashing', () => {
    for (const reducedFlashing of [false, true]) {
      const view = make('diner', { reducedFlashing });
      view.update(frame(), 1);
      expect(uniforms(view.object).uCalm!.value).toBe(reducedFlashing ? 1 : 0);
    }
  });
});
