import {
  type Material,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  type ShaderMaterial,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import type { BlackHoleVisual, QualityTier } from '@/contracts';
import { createRenderContext } from '../../core/context';
import { defaultQuality } from '../../core/quality';
import { sampleBody } from '../../shots/debugSpecs';
import { createBodyView } from '../registry';
import { GAS_SIZE, gasPixels } from './gasTexture';
import {
  crossingRadius,
  einsteinRadius,
  gasDoppler,
  impactOf,
  rayAtAngle,
  rayFor,
  SHADOW_RADIUS,
  sweepEstimate,
  trace,
} from './geodesic';
import { createBlackHoleView } from './index';
import { innerEdge, puffiness } from './view';

const FAR = Number.POSITIVE_INFINITY;
const deflection = (b: number, steps = 2000) => trace(rayFor(b, FAR), steps).sweep! - Math.PI;

describe('light paths', () => {
  it('are swallowed inside the shadow radius and escape outside it', () => {
    for (const steps of [10, 16, 24, 32, 2000]) {
      expect(trace(rayFor(SHADOW_RADIUS * 0.99, FAR), steps).sweep).toBeNull();
      expect(trace(rayFor(SHADOW_RADIUS * 1.01, FAR), steps).sweep).not.toBeNull();
    }
  });

  it('bend by 2/b far away, with the known second-order term', () => {
    expect(deflection(1000) * 1000).toBeCloseTo(2, 1);
    expect(deflection(50)).toBeCloseTo(2 / 50 + (15 * Math.PI) / 16 / 2500, 4);
  });

  it.each([10, 16, 24, 32])('are accurate with only %i steps', (steps) => {
    for (const b of [2.7, 3, 3.5, 5, 8, 14]) {
      const good = trace(rayFor(b, FAR), 4000, [1.2, 2.6]);
      const fast = trace(rayFor(b, FAR), steps, [1.2, 2.6]);
      expect(Math.abs(fast.sweep! - good.sweep!)).toBeLessThan(0.015);
      for (const i of [0, 1])
        expect(Math.abs(fast.at[i]! / good.at[i]! - 1), `b ${b}`).toBeLessThan(0.01);
    }
  });

  it('never run out of steps before a ray has left or fallen in', () => {
    for (let b = 0.05; b < 14; b += 0.05) {
      if (Math.abs(b - SHADOW_RADIUS) < 0.01) continue;
      const { sweep } = trace(rayFor(b, FAR), 32);
      if (b < SHADOW_RADIUS) expect(sweep, `b ${b}`).toBeNull();
      else expect(sweep!, `b ${b}`).toBeLessThan(sweepEstimate(b));
    }
  });

  it('agree with the closed form of the far version outside r = 2', () => {
    for (const b of [3, 4, 6, 9]) {
      const u = trace(rayFor(b, FAR), 2000, [1.4]).at[0]!;
      expect(crossingRadius(b, 1.4) * u).toBeCloseTo(1, 1);
    }
  });

  it('see the same impact parameter from any distance', () => {
    const ray = rayAtAngle(0.2, 20);
    expect(rayFor(impactOf(ray), 20).w0).toBeCloseTo(ray.w0, 10);
  });

  it('put the Einstein ring at the textbook radius when everything is far away', () => {
    const [near, far] = [4e4, 6e4];
    const textbook = Math.sqrt((2 * near * far) / (near + far));
    expect(einsteinRadius(near, far) / textbook).toBeCloseTo(1, 2);
  });
});

describe('disc gas', () => {
  it('is blue-shifted coming, red-shifted going, and always dimmed by gravity', () => {
    expect(gasDoppler(4, 1)).toBeGreaterThan(1);
    expect(gasDoppler(4, -1)).toBeLessThan(0.7);
    expect(gasDoppler(4, 0)).toBeCloseTo(Math.sqrt((1 - 1 / 8) * (1 - 1 / 4)), 12);
  });

  it('comes closer in around a spinning hole and puffs up when cool', () => {
    expect(innerEdge(3, 0)).toBe(3);
    expect(innerEdge(3, 0.95)).toBeLessThan(2.3);
    expect(puffiness(15000)).toBe(0);
    expect(puffiness(5000)).toBeGreaterThan(puffiness(8900));
  });

  it('has a texture that tiles and uses its whole range', () => {
    const { width, height } = GAS_SIZE;
    const px = gasPixels();
    const at = (x: number, y: number, c: number) => px[4 * (y * width + x) + c]!;
    for (let c = 0; c < 4; c++) {
      let seam = 0;
      let inside = 0;
      for (let y = 0; y < height; y++) {
        seam += Math.abs(at(width - 1, y, c) - at(0, y, c));
        inside += Math.abs(at(200, y, c) - at(201, y, c));
      }
      expect(seam).toBeLessThan(3 * inside + height);
      let top = 0;
      for (let i = c; i < px.length; i += 4) top = Math.max(top, px[i]!);
      expect(top).toBe(255);
    }
  });
});

const context = (tier: QualityTier = 'high') => {
  const ctx = createRenderContext({} as WebGLRenderer, defaultQuality(tier));
  ctx.shared.uResolution.value.set(1280, 720);
  return ctx;
};
const visual = (over: Partial<BlackHoleVisual> = {}): BlackHoleVisual => ({
  type: 'blackHole',
  horizonRadius: 5,
  disk: { inner: 15, outer: 40, tempK: 15000 },
  spin: 0.5,
  jets: true,
  seed: 3,
  ...over,
});
const body = sampleBody(0, visual(), { radius: 5 });
const map = (tall: number) => {
  const camera = new OrthographicCamera(-tall, tall, tall / 2, -tall / 2, 0.1, 1000);
  camera.position.z = 500;
  return camera;
};
const frame = (camera: OrthographicCamera | PerspectiveCamera, modeBlend = 1) => ({
  time: 1,
  dt: 0,
  lights: [],
  camera,
  modeBlend,
});
/** The hole and its jets, without the probe that only marks the end of the sky. */
const meshes = (view: ReturnType<typeof createBlackHoleView>) =>
  view.object.children.filter((c): c is Mesh => c instanceof Mesh && c.name !== 'sky-probe');
const material = (view: ReturnType<typeof createBlackHoleView>, i = 0) =>
  meshes(view)[i]!.material as ShaderMaterial;

describe('createBlackHoleView', () => {
  it('is what the registry builds, within three draw calls, with every include resolved', () => {
    const view = createBodyView(body, context()) as ReturnType<typeof createBlackHoleView>;
    expect(view.setLensSource).toBeTypeOf('function');
    expect(view.object.children.length).toBeLessThanOrEqual(3);
    for (let i = 0; i < meshes(view).length; i++) {
      const { vertexShader, fragmentShader } = material(view, i);
      expect(vertexShader + fragmentShader).not.toContain('#include');
      expect(vertexShader).toContain('relWorldPosition(');
    }
    view.dispose();
  });

  it('works on the map, where nobody has made the colour lookups yet', () => {
    const ctx = context();
    const view = createBlackHoleView(body, visual(), ctx);
    expect(ctx.shared.uBlackbodyLUT.value).not.toBeNull();
    view.dispose();
  });

  it('releases everything exactly once, the shared parts with the last hole', () => {
    const ctx = context();
    const [a, b] = [0, 1].map((seed) => createBlackHoleView(body, visual({ seed }), ctx));
    const live = new Set<object>();
    const watch = (o: Mesh['geometry'] | Material) => {
      live.add(o);
      o.addEventListener('dispose', () => live.delete(o));
    };
    for (const view of [a!, b!]) {
      for (const m of view.object.children as Mesh[]) {
        watch(m.geometry);
        watch(m.material as Material);
      }
    }
    const gas = material(a!).uniforms.uGas!.value;
    let gasGone = 0;
    gas.addEventListener('dispose', () => gasGone++);
    a!.dispose();
    a!.dispose();
    expect(gasGone).toBe(0);
    b!.dispose();
    expect(gasGone).toBe(1);
    expect(live.size).toBe(0);
    const again = createBlackHoleView(body, visual(), ctx);
    expect(material(again).uniforms.uGas!.value).not.toBe(gas);
    again.dispose();
  });

  it('follows a change of quality tier', () => {
    const ctx = context('low');
    const view = createBlackHoleView(body, visual(), ctx);
    expect(material(view).defines!.STEPS).toBe(10);
    const before = material(view).version;
    ctx.quality.tier = 'ultra';
    view.update(frame(map(200)), 5);
    expect(material(view).defines!.STEPS).toBe(32);
    expect(material(view).version).toBeGreaterThan(before);
    view.dispose();
  });

  it('cross-fades to the far version between 56 and 48 pixels of shadow', () => {
    const view = createBlackHoleView(body, visual(), context());
    const detail = (px: number) => {
      // Shadow diameter in pixels = 2 * 2.598 * 5 * 720 / tall.
      view.update(frame(map((2 * SHADOW_RADIUS * 5 * 720) / px)), 5);
      return material(view).uniforms.uDetail!.value as number;
    };
    expect(detail(47)).toBe(0);
    expect(detail(52)).toBeCloseTo(0.5, 5);
    expect(detail(57)).toBe(1);
    view.dispose();
  });

  it('shows jets only in flight', () => {
    const view = createBlackHoleView(body, visual(), context());
    view.update(frame(map(200), 0), 5);
    expect(meshes(view)[1]!.visible).toBe(false);
    view.update(frame(map(200), 0.5), 5);
    expect(meshes(view)[1]!.visible).toBe(true);
    expect(material(view, 1).uniforms.uFade!.value).toBe(0.5);
    const at = meshes(view)[1]!.geometry.getAttribute('position');
    const sides = Array.from({ length: at.count }, (_, i) => at.getZ(i));
    expect(sides.filter((s) => s === 1)).toHaveLength(at.count / 2);
    view.dispose();
  });

  it('keeps finite numbers with the camera on the horizon and a tilted, scaled parent', () => {
    const view = createBlackHoleView(body, visual({ disk: null }), context());
    view.object.scale.setScalar(2);
    view.object.rotation.set(0.4, 0.2, 0);
    const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 100);
    view.update(frame(camera), 5);
    const { uniforms } = material(view);
    expect(uniforms.uScale!.value).toBeCloseTo(10, 5);
    const toLocal = uniforms.uToLocal!.value;
    const axis = new Vector3(0, 0, 1).applyEuler(view.object.rotation).applyMatrix3(toLocal);
    expect(axis.z).toBeCloseTo(1, 5);
    for (const name of ['uFootprint', 'uDetail', 'uDepth'])
      expect(uniforms[name]!.value).toBeTypeOf('number');
    expect(uniforms.uDetail!.value).toBe(1);
    view.dispose();
  });
});
