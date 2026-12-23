import {
  type Material,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  type ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import type { BodySpec, QualitySettings, StarVisual } from '@/contracts';
import { createRenderContext } from '../../core/context';
import type { BodyView, RenderContext } from '../../core/types';
import { createBodyView } from '../registry';
import { createStarView, starTint } from './index';
import { projectRadius } from './starView';

const CLASSES: StarVisual['lumClass'][] = [
  'dwarf',
  'giant',
  'supergiant',
  'whiteDwarf',
  'brownDwarf',
  'wolfRayet',
];

const context = (): RenderContext => {
  const ctx = createRenderContext({} as WebGLRenderer, {} as QualitySettings);
  ctx.shared.uResolution.value.set(1280, 720);
  return ctx;
};
const visual = (lumClass: StarVisual['lumClass']): StarVisual => ({
  type: 'star',
  lumClass,
  tempK: 5800,
  activity: 0.5,
  coronaScale: 2,
  seed: 3,
});
const make = (lumClass: StarVisual['lumClass'], ctx = context()) =>
  createStarView({ id: 1, radius: 5 } as BodySpec, visual(lumClass), ctx);

// 100 world units over 720 px: a radius of 5 is a 72 px disc.
const camera = new OrthographicCamera(-89, 89, 50, -50, 1, 1000);
camera.position.z = 300;
camera.updateMatrixWorld();
const frame = (time: number) => ({ time, dt: 0, lights: [], camera, modeBlend: 0 });

const meshes = (view: BodyView) => view.object.children.filter((c) => c instanceof Mesh);
const uniform = (view: BodyView, mesh: number, name: string) =>
  (meshes(view)[mesh]!.material as ShaderMaterial).uniforms[name]!.value;

const open: BodyView[] = [];
afterEach(() => {
  for (const v of open.splice(0)) v.dispose();
});
const track = (v: BodyView) => {
  open.push(v);
  return v;
};

describe('createStarView', () => {
  it.each(CLASSES)('builds a %s within the draw-call budget', (lumClass) => {
    const view = track(make(lumClass));
    view.update(frame(1), 5);
    expect(meshes(view).length).toBeLessThanOrEqual(3);
    for (const m of meshes(view)) {
      const { vertexShader, fragmentShader } = m.material as ShaderMaterial;
      expect(vertexShader + fragmentShader).not.toContain('#include <star/');
    }
  });

  it('disposes every geometry and material exactly once, and works again afterwards', () => {
    const live = new Set<object>();
    let disposals = 0;
    const watch = (o: Mesh['geometry'] | Material) => {
      if (live.has(o)) return;
      live.add(o);
      o.addEventListener('dispose', () => {
        live.delete(o);
        disposals++;
      });
    };
    const ctx = context();
    const views = CLASSES.map((c) => make(c, ctx));
    const scene = new Scene();
    for (const v of views) {
      scene.add(v.object);
      for (const m of meshes(v)) {
        watch(m.geometry);
        watch(m.material as Material);
      }
    }
    const created = live.size;
    views[0]!.dispose();
    views[0]!.dispose(); // a second call must not release geometry that others still use
    expect(live.size).toBe(created - 2);
    for (const v of views.slice(1)) v.dispose();
    expect(live.size).toBe(0);
    expect(disposals).toBe(created);
    expect(scene.children).toHaveLength(0);
    track(make('dwarf', ctx)).update(frame(0), 5);
  });

  it('bends and shifts with the shared relativity chunk', () => {
    for (const m of meshes(track(make('dwarf')))) {
      const { vertexShader, fragmentShader } = m.material as ShaderMaterial;
      expect(vertexShader).toMatch(/vec3 relWorldPosition\(/);
      expect(fragmentShader).toMatch(/vec3 relBlackbody\(/);
    }
  });

  it('is what the body registry draws for a star', () => {
    const body = { id: 1, radius: 5, visual: visual('dwarf') } as BodySpec;
    expect(track(createBodyView(body, context())).object.name).toBe('star-1');
  });

  it('skips the colour lookups at rest, so unset lookup textures cannot turn stars black', () => {
    for (const m of meshes(track(make('dwarf')))) {
      const source = (m.material as ShaderMaterial).fragmentShader;
      const body = source.slice(source.indexOf('vec3 starDoppler('));
      const guard = body.indexOf('if (uRelBeta == 0.0) return vec3(1.0);');
      expect(guard).toBeGreaterThan(0);
      expect(guard).toBeLessThan(body.indexOf('relBlackbody('));
    }
  });

  it('lights hot stars well above warm ones so they do not read as ice planets', () => {
    const at = (tempK: number) => {
      const body = { id: 1, radius: 5 } as BodySpec;
      const view = track(createStarView(body, { ...visual('giant'), tempK }, context()));
      return uniform(view, 0, 'uIntensity') as number;
    };
    expect(at(25000)).toBeGreaterThan(2 * at(3800));
  });

  it('fades the far glint in instead of popping at the threshold', () => {
    const view = track(make('dwarf'));
    const glint = (px: number) => {
      view.update(frame(0), (px / 2 / 720) * 100);
      return uniform(view, 1, 'uGlint') as number;
    };
    expect(glint(30)).toBe(0);
    expect(glint(23)).toBe(0);
    expect(glint(16)).toBeGreaterThan(0);
    expect(glint(8)).toBeGreaterThan(glint(16));
  });

  it('is a pure function of frame.time', () => {
    const a = track(make('dwarf'));
    const b = track(make('dwarf'));
    a.update(frame(3), 5);
    a.update(frame(90), 5);
    b.update(frame(90), 5);
    expect(uniform(a, 0, 'uPhase')).toBe(uniform(b, 0, 'uPhase'));
    expect(uniform(a, 1, 'uClock')).toBe(uniform(b, 1, 'uClock'));
    expect(uniform(a, 0, 'uSpin')).toEqual(uniform(b, 0, 'uSpin'));
  });

  it('switches to one draw call below 24 px without flickering at the threshold', () => {
    const view = track(make('dwarf'));
    const sphere = meshes(view)[0]!;
    const at = (px: number) => {
      view.update(frame(0), (px / 2 / 720) * 100);
      return sphere.visible;
    };
    expect(at(40)).toBe(true);
    expect(at(25)).toBe(true);
    expect(at(23)).toBe(false);
    expect(at(25)).toBe(false);
    expect(at(29)).toBe(true);
    expect(uniform(view, 1, 'uDisc')).toBe(0);
  });

  it('follows a pulsing radius smoothly', () => {
    const view = track(make('giant'));
    let previous = 0;
    for (let i = 0; i <= 200; i++) {
      const radius = 5 * (1 + 0.2 * Math.sin(i / 20));
      view.update(frame(i / 60), radius);
      expect(uniform(view, 0, 'uRadius')).toBe(radius);
      expect(uniform(view, 1, 'uRadius')).toBe(radius);
      const px = uniform(view, 0, 'uPxRadius') as number;
      if (i > 0) expect(Math.abs(px - previous)).toBeLessThan(0.5);
      previous = px;
    }
  });
});

describe('projectRadius', () => {
  it('matches the exact angular size in perspective and stays finite at the surface', () => {
    const cam = new PerspectiveCamera(60, 1, 0.1, 100);
    const { px } = projectRadius(cam, 10, 2, 1000);
    const exact = (Math.tan(Math.asin(2 / 10)) / Math.tan(Math.PI / 6)) * 500;
    expect(px).toBeCloseTo(exact, 6);
    expect(Number.isFinite(projectRadius(cam, 1, 2, 1000).px)).toBe(true);
  });
});

describe('star colour', () => {
  it('goes from ember red through gold to blue', () => {
    const red = starTint(3000);
    const gold = starTint(5800);
    const blue = starTint(25000);
    expect(red.r).toBe(1);
    expect(red.g).toBeLessThan(gold.g);
    expect(gold.b).toBeLessThan(gold.g);
    expect(blue.b).toBe(1);
    expect(blue.r).toBeLessThan(0.5);
  });

  it('paints smoothly over the whole temperature range', () => {
    let last = starTint(2000);
    for (let t = 2050; t <= 50000; t += 50) {
      const c = starTint(t);
      const step = Math.abs(c.r - last.r) + Math.abs(c.g - last.g) + Math.abs(c.b - last.b);
      expect(step).toBeLessThan(0.08);
      last = c;
    }
  });
});
