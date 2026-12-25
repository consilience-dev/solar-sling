import {
  type Color,
  DataUtils,
  type Group,
  type Material,
  Mesh,
  PerspectiveCamera,
  Points,
  type ShaderMaterial,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { LegSpec, NebulaSpec, PaletteId, QualityTier } from '@/contracts';
import { aberrate } from '@/core/lorentz';
import { makeRng } from '@/core/prng';
import { createRenderContext } from '../../core/context';
import { PALETTES } from '../../core/palettes';
import { defaultQuality } from '../../core/quality';
import { setRelativity } from '../../relativity/uniforms';
import { createNebulaField, type NebulaItem, shownNebulae } from '.';
import { apparentCone, coneBounds } from './cone';
import { resolveCloud } from './items';
import { fitLines, LINE_NM, LINE_TABLE_DEFINES, makeLineTable, wideLine } from './lines';
import { noiseVolumeData } from './noise-volume';

const spec = (kind: NebulaSpec['kind'], over: Partial<NebulaSpec> = {}): NebulaSpec => ({
  x: 0,
  y: 0,
  z: 1000,
  radius: 300,
  kind,
  palette: 'violet',
  seed: 7,
  ...over,
});
const KINDS = ['emission', 'reflection', 'dark', 'remnant', 'planetary'] as const;
const context = (tier: QualityTier = 'high', renderer = {}) =>
  createRenderContext(renderer as WebGLRenderer, defaultQuality(tier));
const camera = () => {
  const c = new PerspectiveCamera(70, 16 / 9, 0.5, 60_000);
  c.updateMatrixWorld();
  return c;
};
const frame = (c = camera()) => ({ time: 0, dt: 0, lights: [], camera: c, modeBlend: 1 });
const offscreen = (field: unknown) =>
  (field as { slots: Array<{ mesh: Mesh; cloud: { center: Vector3 } }> }).slots;

describe('apparent outline of a cloud', () => {
  it('contains the aberrated direction of every point on the sphere, and touches the outermost', () => {
    const rng = makeRng(3);
    const out = { dir: new Vector3(), half: 0 };
    const seen = new Vector3();
    for (let n = 0; n < 60; n++) {
      const beta = rng.range(0, 0.995);
      const betaDir = new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize();
      const offset = new Vector3(rng.normal(), rng.normal(), rng.normal()).setLength(1000);
      const radius = rng.range(20, 900);
      apparentCone(offset, radius, betaDir, beta, out);
      const a = Math.asin(radius / 1000);
      const side = new Vector3().crossVectors(offset, betaDir).normalize();
      const velocity = betaDir.clone().multiplyScalar(beta);
      let widest = 0;
      for (let i = 0; i < 90; i++) {
        const edge = offset
          .clone()
          .normalize()
          .applyAxisAngle(side, a)
          .applyAxisAngle(offset.clone().normalize(), (i * 2 * Math.PI) / 90);
        aberrate(edge, velocity, seen);
        widest = Math.max(widest, seen.angleTo(out.dir));
      }
      expect(widest).toBeCloseTo(Math.min(out.half, 2 * Math.PI - out.half), 4);
    }
  });

  it('takes the whole screen from inside, and nothing when the cloud is behind', () => {
    const rect = new Vector4();
    const cone = { dir: new Vector3(), half: 0 };
    const ahead = new Vector3(0, 0, -1);
    apparentCone(new Vector3(10, 0, 0), 300, ahead, 0.5, cone);
    expect(coneBounds(cone, camera(), rect)).toBe(true);
    expect(rect.toArray()).toEqual([-1, -1, 1, 1]);
    apparentCone(new Vector3(0, 0, 1000), 100, ahead, 0, cone);
    expect(coneBounds(cone, camera(), rect)).toBe(false);
    apparentCone(new Vector3(0, 0, -1000), 100, ahead, 0, cone);
    expect(coneBounds(cone, camera(), rect)).toBe(true);
    expect(rect.x).toBeLessThan(-0.05);
    expect(rect.x).toBeGreaterThan(-0.12);
    expect(rect.z).toBeCloseTo(-rect.x, 5);
  });
});

describe('spectral lines', () => {
  const at = (w: readonly number[], D: number) => {
    const rgb = [0, 0, 0];
    LINE_NM.forEach((nm, i) => {
      wideLine(nm / D).forEach((v, c) => {
        rgb[c]! += w[i]! * v * D ** 2.4;
      });
    });
    return rgb;
  };

  it('mixes every palette colour at rest from real lines, none negative', () => {
    for (const id of Object.keys(PALETTES) as PaletteId[]) {
      for (const color of PALETTES[id].slice(2)) {
        const w = fitLines([color.r, color.g, color.b]);
        expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
        at(w, 1).forEach((v, c) => {
          expect(Math.abs(v - color.toArray()[c]!), `${id} ${c}`).toBeLessThan(0.12);
        });
      }
    }
  });

  it('keeps light in view at every speed of the game, ahead and behind', () => {
    const { r, g, b } = PALETTES.violet[2]!;
    const w = fitLines([r, g, b]);
    for (let D = 0.25; D <= 20; D *= 1.1)
      expect(Math.max(...at(w, D)), `D = ${D}`).toBeGreaterThan(0.08);
  });

  it('stores in the table the sum of all shifted lines with their beaming', () => {
    const color = PALETTES.rose[3]!;
    const table = makeLineTable([color, color, color]);
    const { data, width, height } = table.image as {
      data: Uint16Array;
      width: number;
      height: number;
    };
    expect([width, height]).toEqual([256, 3]);
    const w = fitLines([color.r, color.g, color.b]);
    const lo = Number(LINE_TABLE_DEFINES.TABLE_MIN_LN);
    const hi = Number(LINE_TABLE_DEFINES.TABLE_MAX_LN);
    for (const column of [60, 125, 180, 230]) {
      const D = Math.exp(lo + ((hi - lo) * column) / 255);
      at(w, D).forEach((v, c) => {
        const stored = DataUtils.fromHalfFloat(data[4 * (256 + column) + c]!);
        expect(Math.abs(stored - v)).toBeLessThan(0.002 * Math.max(1, v));
      });
    }
  });
});

describe('noise volume', () => {
  it('is centred, fills its range and repeats without a seam', () => {
    const data = noiseVolumeData();
    const size = 64;
    const at = (x: number, y: number, z: number, c: number) =>
      data[4 * (x + size * (y + size * z)) + c]!;
    for (let c = 0; c < 4; c++) {
      let sum = 0;
      let seam = 0;
      let inner = 0;
      for (let z = 0; z < size; z++)
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) sum += at(x, y, z, c);
          seam += Math.abs(at(size - 1, y, z, c) - at(0, y, z, c));
          inner += Math.abs(at(31, y, z, c) - at(32, y, z, c));
        }
      expect(Math.abs(sum / size ** 3 - 127.5)).toBeLessThan(6);
      expect(seam / inner).toBeLessThan(1.6);
    }
  });
});

describe('nebula field', () => {
  it('places clouds in world axes and is the same for the same leg', () => {
    const a = resolveCloud(spec('emission', { x: 5, y: 6, z: 700 }));
    expect(a.center.toArray()).toEqual([5, 6, -700]);
    expect(resolveCloud(spec('emission', { x: 5, y: 6, z: 700 }))).toEqual(a);
    expect(resolveCloud(spec('emission', { seed: 8 })).seed).not.toEqual(a.seed);
  });

  it('keeps hazards round, so that they look as big as the simulation says', () => {
    const cloud = resolveCloud({
      hazard: { kind: 'dust', x: 1, y: 2, z: 3, radius: 90, heatRate: 1 },
    });
    expect(cloud.hazard).toBe(true);
    expect(cloud.radius).toBe(90);
    expect(Math.max(...cloud.stretch.toArray())).toBeLessThanOrEqual(1.08);
  });

  it('squeezes scenery unevenly, so that it does not look like a ball from afar', () => {
    for (const kind of ['emission', 'reflection', 'dark'] as const) {
      for (let seed = 1; seed <= 20; seed++) {
        const axes = resolveCloud(spec(kind, { seed })).stretch.toArray();
        expect(Math.max(...axes) / Math.min(...axes)).toBeGreaterThan(2.5);
      }
    }
  });

  it('takes fewer steps deep inside a hazard, where thick gas fills the screen', () => {
    const radius = 100;
    const stepsAt = (distance: number, hazard = true) => {
      const item = hazard
        ? { hazard: { kind: 'dust' as const, x: 0, y: 0, z: distance, radius, heatRate: 1 } }
        : spec('emission', { x: 0, y: 0, z: distance, radius });
      const field = createNebulaField(context('high'), [item]);
      field.update(frame());
      const { uniforms } = offscreen(field)[0]!.mesh.material as unknown as {
        uniforms: { uSteps: { value: number } };
      };
      return uniforms.uSteps.value;
    };
    expect(stepsAt(101)).toBe(40);
    expect(stepsAt(80)).toBeLessThan(40);
    expect(stepsAt(30)).toBe(24);
    expect(stepsAt(30, false)).toBe(40);
  });

  it('honours the step count of each tier, and lowers it on request', () => {
    const want = { low: 12, medium: 24, high: 40, ultra: 64 } as const;
    for (const tier of Object.keys(want) as QualityTier[]) {
      const field = createNebulaField(context(tier), [spec('emission')]);
      field.update(frame());
      const u = (
        offscreen(field)[0]!.mesh.material as unknown as { uniforms: { uSteps: { value: number } } }
      ).uniforms;
      expect(u.uSteps.value).toBe(want[tier]);
      field.setQualityScale(0.5);
      expect(field.steps).toBe(Math.max(8, want[tier] / 2));
      field.setQualityScale(9);
      expect(field.steps).toBe(want[tier]);
      field.dispose();
    }
  });

  it('draws far clouds first, whichever way the ship goes', () => {
    const ctx = context();
    const field = createNebulaField(ctx, [
      spec('emission', { z: 500 }),
      spec('dark', { z: 3000 }),
      spec('remnant', { z: 1500 }),
    ]);
    const order = () =>
      [...offscreen(field)]
        .sort((a, b) => a.mesh.renderOrder - b.mesh.renderOrder)
        .map((s) => s.cloud.center.z);
    field.update(frame());
    expect(order()).toEqual([-3000, -1500, -500]);
    setRelativity(ctx.shared, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -3500 }, false);
    field.update(frame());
    expect(order()).toEqual([-500, -1500, -3000]);
  });

  it('fades the air in from nothing at the edge of a cloud', () => {
    const ctx = context();
    const field = createNebulaField(ctx, [spec('emission', { z: 1000 })]);
    const veil = (z: number) => {
      setRelativity(ctx.shared, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z }, false);
      field.update(frame());
      const composite = field.object.getObjectByName('nebula-composite') as Mesh;
      return (composite.material as unknown as { uniforms: { uVeilOpacity: { value: number } } })
        .uniforms.uVeilOpacity.value;
    };
    expect(veil(-699)).toBe(0);
    expect(veil(-725)).toBeLessThan(0.01);
    expect(veil(-900)).toBeGreaterThan(0.05);
    let last = veil(-700);
    for (let z = -701; z > -1000; z--) {
      const now = veil(z);
      expect(Math.abs(now - last)).toBeLessThan(0.004);
      last = now;
    }
  });

  it('works with no clouds at all', () => {
    const field = createNebulaField(context(), []);
    expect(() => field.update(frame())).not.toThrow();
    field.dispose();
  });

  it('restores the renderer after its offscreen pass', () => {
    const calls: unknown[] = [];
    const renderer = {
      autoClear: true,
      getRenderTarget: () => 'before',
      setRenderTarget: (t: unknown) => calls.push(t),
      getClearColor: (c: Color) => c.set(0.1, 0.2, 0.3),
      getClearAlpha: () => 0.4,
      setClearColor: vi.fn(),
      clear: vi.fn(),
      render: vi.fn(),
    };
    const field = createNebulaField(context('high', renderer), [spec('emission')]);
    field.update(frame());
    field.prepare();
    // A strip of the still of this far cloud, and the clouds as they are now.
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(renderer.autoClear).toBe(true);
    expect(calls.at(-1)).toBe('before');
    expect(renderer.setClearColor.mock.lastCall?.[1]).toBe(0.4);
  });

  describe('stills of far clouds', () => {
    const renderer = () => ({
      autoClear: true,
      getRenderTarget: () => null,
      setRenderTarget: vi.fn(),
      getClearColor: (c: Color) => c,
      getClearAlpha: () => 1,
      setClearColor: vi.fn(),
      clear: vi.fn(),
      render: vi.fn(),
    });
    /** Frames until a far cloud has its still: one for each strip. */
    const PAINTED = 10;
    const flown = (items: NebulaItem[]) => {
      const gl = renderer();
      const ctx = context('high', gl);
      const field = createNebulaField(ctx, items);
      const at = (z: number, frames = 1) => {
        setRelativity(ctx.shared, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z }, false);
        gl.render.mockClear();
        for (let i = 0; i < frames; i++) {
          field.update(frame());
          field.prepare();
        }
        const [slot] = offscreen(field) as unknown as [{ mesh: Mesh; laid: Mesh }];
        return {
          isStill: slot.laid.visible,
          isMarched: slot.mesh.visible,
          passes: gl.render.mock.calls.length,
        };
      };
      return { field, at };
    };

    it('marches a cloud until its still is painted, and then no more', () => {
      const { at } = flown([spec('emission')]);
      expect(at(0, PAINTED - 1)).toEqual({
        isStill: false,
        isMarched: true,
        passes: 2 * (PAINTED - 1),
      });
      at(0, 2);
      // Only the very small picture that dims the stars inside it.
      expect(at(0, 10)).toEqual({ isStill: true, isMarched: false, passes: 10 });
    });

    it('paints again after the ship has moved enough to see it, and not before', () => {
      const { at } = flown([spec('emission')]);
      at(0, PAINTED + 1);
      expect(at(-1).passes).toBe(1);
      expect(at(-60).passes).toBe(2);
    });

    it('marches clouds that are near, or that a solid body stands before', () => {
      const { field, at } = flown([spec('emission')]);
      at(0, PAINTED + 1);
      expect(at(-500)).toMatchObject({ isStill: false, isMarched: true });
      expect(at(0).isStill).toBe(true);
      field.setSolids([{ position: new Vector3(0, 0, -500), radius: 40 }]);
      expect(at(0)).toMatchObject({ isStill: false, isMarched: true });
      field.setSolids([{ position: new Vector3(900, 0, -500), radius: 40 }]);
      expect(at(0).isStill).toBe(true);
    });

    it('lays a still in the scene itself, and draws no large picture for it', () => {
      const { field, at } = flown([spec('emission')]);
      const { composite, laid } = field as unknown as { composite: Mesh; laid: Group };
      at(0);
      expect(composite.visible).toBe(true);
      at(0, PAINTED + 1);
      expect(composite.visible).toBe(false);
      expect(field.object.children).toContain(laid);
      const material = (laid.children[0] as Mesh).material as ShaderMaterial;
      const depth = material.uniforms.uDepthAt!.value;
      expect(depth).toBeGreaterThan(-1);
      expect(depth).toBeLessThanOrEqual(1);
    });

    it('paints everything again when the graphics card has lost it', () => {
      const { field, at } = flown([spec('emission')]);
      at(0, PAINTED + 1);
      field.contextRestored();
      expect(at(0)).toMatchObject({ isStill: false, isMarched: true });
    });
  });

  it('disposes everything it made', () => {
    const items: NebulaItem[] = [
      ...KINDS.map((kind) => spec(kind)),
      { hazard: { kind: 'dust', x: 0, y: 0, z: 10, radius: 5, heatRate: 1 } },
      { hazard: { kind: 'darkCloud', x: 0, y: 0, z: 20, radius: 5, dragK: 1 } },
    ];
    const field = createNebulaField(context(), items);
    const alive = new Set<unknown>();
    const watch = (x: { addEventListener(type: 'dispose', f: () => void): void } | null) => {
      if (!x || alive.has(x)) return;
      alive.add(x);
      x.addEventListener('dispose', () => alive.delete(x));
    };
    const meshes = offscreen(field).map((s) => s.mesh);
    field.object.traverse((o) => {
      if (o instanceof Mesh || o instanceof Points) meshes.push(o as Mesh);
    });
    for (const mesh of meshes) {
      watch(mesh.geometry);
      const material = mesh.material as Material & {
        uniforms: Record<string, { value: { isTexture?: boolean } | null }>;
      };
      watch(material);
      for (const name of ['uNoise', 'uLines'])
        watch((material.uniforms[name]?.value ?? null) as never);
    }
    expect(meshes.length).toBe(2 * items.length + 3);
    field.dispose();
    expect(alive.size).toBe(0);
  });
});

describe('nebulae under a sky that is a nebula', () => {
  const [through, distant] = [spec('emission'), spec('reflection', { x: 2000 })];
  const leg = (kind?: string) =>
    ({
      landmarks: [{ kind: 'nebula', x: through.x, y: through.y, z: through.z, radius: 250 }],
      backdrop: {
        nebulae: [through, distant],
        placeFrom: kind && { kind, seed: 1, palette: 'rose' },
      },
    }) as unknown as LegSpec;

  it('keeps only those that the ship flies through', () => {
    expect(shownNebulae(leg('nebula'))).toEqual([through]);
    expect(shownNebulae(leg('remnant'))).toEqual([through]);
  });
  it('keeps all of them under any other sky', () => {
    expect(shownNebulae(leg('halo'))).toEqual([through, distant]);
    expect(shownNebulae(leg())).toEqual([through, distant]);
  });
});
