import type { WebGLRenderer } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { transit } from '@/sim';
import { createRenderContext } from '../core/context';
import { defaultQuality } from '../core/quality';
import { defaultPostParams } from '../post/params';
import { registerTransitLayer } from './layers';
import { launch, transitSim } from './shots/flights';
import { createTransitView } from './view';

const { fxBinary, fxBusy, fxSunlike } = transit;

// The bake needs a GPU. Its own tests cover it.
vi.mock('./backdrop', async () => {
  const { Group } = await import('three');
  return { createBackdrop: () => ({ object: new Group(), update() {}, dispose() {} }) };
});

function makeView() {
  const renderer = { domElement: { addEventListener() {}, removeEventListener() {} } };
  const ctx = createRenderContext(renderer as unknown as WebGLRenderer, defaultQuality('high'));
  ctx.shared.uResolution.value.set(1920, 1080);
  return createTransitView({ ctx, post: defaultPostParams(), modeBlend: 0, aspect: 16 / 9 });
}
const path = new Float32Array(0);
const frame = { alpha: 0.5, dt: 1 / 60, time: 1 };

let off = () => {};
afterEach(() => off());

describe('TransitView', () => {
  it('leaves nothing behind across 20 load and dispose cycles', async () => {
    const view = makeView();
    const empty = view.scene.children.length;
    const seen = new Map<object, () => boolean>();
    for (let i = 0; i < 20; i++) {
      const spec = i % 2 ? fxBinary : fxSunlike;
      await view.load(spec);
      const s = launch(spec, { x: 0, y: -200, w: 0.5, bearing: 0 });
      view.update(s, s, frame, [], null, path, 0);
      view.scene.traverse((o) => {
        const { geometry, material } = o as never as Record<string, EventSource & object>;
        for (const r of [geometry, material]) {
          if (!r || seen.has(r)) continue;
          let freed = false;
          (r as never as { addEventListener(t: string, f: () => void): void }).addEventListener(
            'dispose',
            () => {
              freed = true;
            },
          );
          seen.set(r, () => freed);
        }
      });
    }
    view.dispose();
    expect(view.scene.children.length).toBeLessThanOrEqual(empty);
    expect(seen.size).toBeGreaterThan(100);
    expect([...seen.values()].filter((freed) => !freed())).toHaveLength(0);
  });

  it('gives registered layers every frame and disposes them with the stage', async () => {
    const { Group } = await import('three');
    const calls: string[] = [];
    off = registerTransitLayer((spec) => ({
      object: new Group(),
      update: (_p, _c, _f, events) => calls.push(`${spec.name}:${events.length}`),
      dispose: () => calls.push('gone'),
    }));
    const view = makeView();
    await view.load(fxSunlike);
    const s = launch(fxSunlike, { x: 0, y: -200, w: 0.5, bearing: 0 });
    view.update(s, s, frame, [{ type: 'fuelEmpty' }], null, path, 0);
    await view.load(fxBinary);
    expect(calls).toEqual(['Test Sun:1', 'gone']);
  });

  it('survives the slowest and fastest ship, an empty tank and a dead ship on a full stage', async () => {
    const view = makeView();
    await view.load(fxBusy);
    for (const w of [0.05, 3.5]) {
      const s = launch(fxBusy, { x: 0, y: -200, w, bearing: 0 });
      s.res.fuel = 0;
      s.outcome = 'swallowed';
      const later = transitSim.clone(s);
      view.update(s, later, frame, [{ type: 'death', cause: 'horizon' }], null, path, 0);
      for (const v of view.camera.position.toArray()) expect(Number.isFinite(v)).toBe(true);
    }
    // Each visible mesh is one draw call. The budget for the whole frame is 300.
    let meshes = 0;
    view.scene.traverseVisible((o) => {
      if ('isMesh' in o) meshes++;
    });
    expect(meshes).toBeLessThan(100);
    // Three batches for all gameplay marks, whatever the stage holds.
    expect(view.scene.getObjectByName('transit-marks')!.children).toHaveLength(3);
  });
});
