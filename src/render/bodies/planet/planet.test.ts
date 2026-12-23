import {
  Color,
  Group,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  type ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import type { BodySpec, PlanetVisual } from '@/contracts';
import { makeRng } from '@/core/prng';
import { createRenderContext } from '../../core/context';
import type { BodyViewFrame, LightInfo, RenderContext } from '../../core/types';
import { createBodyView } from '../registry';
import { planetGlsl } from './chunks';
import './index';
import { makePlanetLights, updatePlanetLights } from './lighting';
import { PLANET_PRESETS, randomPlanetVisual } from './presets';
import { createPlanetView, dopplerAt, PLANET_CLASSES, pixelRadius, useSmallDisc } from './view';

const makeCtx = (): RenderContext => {
  // Building views only creates descriptions; nothing touches the GPU until a render call.
  const ctx = createRenderContext(null as never, null as never);
  ctx.shared.uResolution.value = new Vector2(1280, 720);
  return ctx;
};
const mapCamera = (height: number) => {
  const camera = new OrthographicCamera(-height, height, height / 2, -height / 2, 0.1, 200);
  camera.position.z = 100;
  camera.updateMatrixWorld();
  return camera;
};
const light = (x: number, intensity = 1): LightInfo => ({
  position: new Vector3(x, 0, 0),
  color: new Color(1, 1, 1),
  intensity,
  radius: 1,
});
const frame = (camera: BodyViewFrame['camera'], time = 0): BodyViewFrame => ({
  time,
  dt: 0,
  lights: [light(-50)],
  camera,
  modeBlend: 0,
});
const bodyFor = (visual: PlanetVisual) =>
  ({ id: 0, kind: 'planet', name: 'test', radius: 4, visual }) as BodySpec;
const RINGS = { inner: 1.4, outer: 2.2, tint: '#ffd9a8' };
const visualFor = (name: PlanetVisual['class'], look: Partial<PlanetVisual> = {}) => ({
  ...randomPlanetVisual(makeRng(3), name),
  rings: null,
  ...look,
});
const visibleMeshes = (root: Group) => {
  const names: string[] = [];
  root.traverseVisible((o) => {
    if (o instanceof Mesh) names.push(o.name);
  });
  return names;
};

describe('createPlanetView', () => {
  it('is what the body registry draws for a planet', () => {
    const view = createBodyView(bodyFor(visualFor('ice')), makeCtx());
    expect(view.object.getObjectByName('surface')).toBeDefined();
  });

  it.each(PLANET_CLASSES)('%s builds, updates and disposes everything it made', (name) => {
    const visual = visualFor(name, { rings: RINGS, atmosphere: 0.5 });
    const view = createPlanetView(bodyFor(visual), visual, makeCtx());
    const live = new Set<unknown>();
    view.object.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const material = o.material as ShaderMaterial;
      expect(material.fragmentShader).not.toContain('#include');
      expect(material.vertexShader).not.toContain('#include');
      for (const resource of [o.geometry, material]) {
        live.add(resource);
        resource.addEventListener('dispose', () => live.delete(resource));
      }
    });
    expect(live.size).toBe(8);
    view.update(frame(mapCamera(60)), 4);
    const parent = new Group().add(view.object);
    view.dispose();
    expect(live.size).toBe(0);
    expect(parent.children).toHaveLength(0);
  });

  it('stays inside the draw-call budget at every size', () => {
    const bare = visualFor('terran', { atmosphere: 1 });
    const ringed = visualFor('gasGiant', { atmosphere: 1, rings: RINGS });
    for (const [visual, near, far] of [
      [bare, ['surface', 'halo'], ['small']],
      [ringed, ['surface', 'rings', 'halo'], ['small', 'rings']],
    ] as const) {
      const view = createPlanetView(bodyFor(visual), visual, makeCtx());
      view.update(frame(mapCamera(60)), 4);
      expect(visibleMeshes(view.object as Group)).toEqual(near);
      view.update(frame(mapCamera(720)), 4);
      expect(visibleMeshes(view.object as Group)).toEqual(far);
    }
  });

  it('leans the pole by axisTilt and follows the scene position and a pulsing radius', () => {
    const visual = visualFor('gasGiant', { axisTilt: 0.9 });
    const view = createPlanetView(bodyFor(visual), visual, makeCtx());
    view.object.position.set(7, -3, 0);
    const surface = view.object.getObjectByName('surface') as Mesh;
    const { uAxis, uCenter, uRadius } = (surface.material as ShaderMaterial).uniforms;
    for (const [time, radius] of [
      [0, 4],
      [33, 5],
    ] as const) {
      view.update(frame(mapCamera(60), time), radius);
      expect(uAxis!.value.z).toBeCloseTo(Math.cos(0.9), 6);
      expect(uCenter!.value.toArray()).toEqual([7, -3, 0]);
      expect(uRadius!.value).toBe(radius);
      expect(surface.getWorldScale(new Vector3()).x).toBeCloseTo(radius, 6);
    }
  });
});

describe('small-size switch', () => {
  it('measures pixels for both camera types', () => {
    expect(pixelRadius(mapCamera(720), new Vector3(), 10, 720)).toBeCloseTo(10, 6);
    const camera = new PerspectiveCamera(90, 1, 0.1, 100);
    camera.position.z = 20;
    camera.updateMatrixWorld();
    expect(pixelRadius(camera, new Vector3(), 1, 720)).toBeCloseTo(18, 6);
  });
  it('switches by the size seen at speed, not the size at rest', () => {
    const ctx = makeCtx();
    const visual = visualFor('desert');
    const view = createPlanetView(bodyFor(visual), visual, ctx);
    const camera = new PerspectiveCamera(90, 1, 0.1, 2000);
    camera.position.z = 100;
    camera.updateMatrixWorld();
    view.update(frame(camera), 4);
    expect(visibleMeshes(view.object as Group)).toContain('surface'); // 28.8 px at rest
    ctx.shared.uRelBeta.value = 0.6;
    ctx.shared.uRelGamma.value = 1.25;
    ctx.shared.uRelBetaDir.value.set(0, 0, -1);
    ctx.shared.uRelCamPos.value.copy(camera.position);
    expect(dopplerAt(ctx.shared, new Vector3())).toBeCloseTo(2, 6);
    expect(dopplerAt(ctx.shared, new Vector3(0, 0, 200))).toBeCloseTo(0.5, 6);
    view.update(frame(camera), 4);
    expect(visibleMeshes(view.object as Group)).toEqual(['small']); // 14.4 px straight ahead
  });
  it('switches under 20 px and has hysteresis', () => {
    expect(useSmallDisc(false, 19.9)).toBe(true);
    expect(useSmallDisc(false, 21)).toBe(false);
    expect(useSmallDisc(true, 21)).toBe(true);
    expect(useSmallDisc(true, 24)).toBe(false);
  });
});

describe('updatePlanetLights', () => {
  const up = new Vector3(0, 0, 1);
  it('keeps the strongest light at full strength at any distance and scales the second', () => {
    const near = makePlanetLights();
    const far = makePlanetLights();
    updatePlanetLights(near, [light(-10)], new Vector3(), up, 1);
    updatePlanetLights(far, [light(-900)], new Vector3(), up, 1);
    expect(near.colors[0]!.r).toBe(far.colors[0]!.r);
    expect(near.colors[1]!.r).toBe(0);
    updatePlanetLights(near, [light(-10), light(20)], new Vector3(), up, 1);
    expect(near.colors[1]!.r / near.colors[0]!.r).toBeCloseTo(0.25, 6);
  });
  it('picks the light that matters most here, not the first in the list', () => {
    const out = makePlanetLights();
    updatePlanetLights(out, [light(-100, 2), light(5, 1)], new Vector3(), up, 1);
    expect(out.dirs[0]!.x).toBeCloseTo(1, 6);
  });
  it('leans the light toward the camera only on the map', () => {
    const out = makePlanetLights();
    updatePlanetLights(out, [light(-10)], new Vector3(), up, 1);
    expect(out.dirs[0]!.z).toBeCloseTo(0, 6);
    updatePlanetLights(out, [light(-10)], new Vector3(), up, 0);
    expect(out.dirs[0]!.z).toBeGreaterThan(0.3);
  });
  it('goes dark without lights', () => {
    const out = makePlanetLights();
    updatePlanetLights(out, [light(1)], new Vector3(), up, 1);
    updatePlanetLights(out, [], new Vector3(), up, 1);
    expect(out.colors.every((c) => c.r + c.g + c.b === 0)).toBe(true);
  });
});

describe('relativity include', () => {
  it('shifts lit colours as surfaces, because relShiftRGB turns them black above D = 1.6', () => {
    const visual = visualFor('gasGiant', { rings: RINGS, atmosphere: 1 });
    createPlanetView(bodyFor(visual), visual, makeCtx()).object.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const main = (o.material as ShaderMaterial).fragmentShader.split('void main()')[1];
      expect(main).toContain('relSurface(');
      expect(main).not.toContain('relShiftRGB(');
    });
  });
  it('uses the shared chunk as soon as it exists', () => {
    const ctx = makeCtx();
    const source = '#include <relativity>';
    if (!planetGlsl(ctx, source).includes('relUnaberrate')) {
      ctx.registerChunk('relativity', '// shared chunk');
      expect(planetGlsl(ctx, source)).toBe('// shared chunk');
    }
  });
});

describe('presets', () => {
  it('has at least five valid palettes per class, ordered dark to light', () => {
    const luma = (hex: string) => {
      const c = new Color(hex);
      return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    };
    for (const name of PLANET_CLASSES) {
      const { palettes } = PLANET_PRESETS[name];
      expect(palettes.length).toBeGreaterThanOrEqual(5);
      for (const p of palettes) {
        for (const hex of p) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
        expect(luma(p[0])).toBeLessThan(luma(p[1]));
        expect(luma(p[1])).toBeLessThan(luma(p[2]));
      }
    }
  });
  it('is deterministic, honours the hint and covers every class without one', () => {
    expect(randomPlanetVisual(makeRng(9), 'ice')).toEqual(randomPlanetVisual(makeRng(9), 'ice'));
    expect(randomPlanetVisual(makeRng(9), 'ice').class).toBe('ice');
    const rng = makeRng(1);
    const seen = new Set(Array.from({ length: 200 }, () => randomPlanetVisual(rng).class));
    expect(seen.size).toBe(PLANET_CLASSES.length);
  });
});
