import { ShaderMaterial, Vector3, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import type { BodyVisual } from '@/contracts';
import { createPlaceholderView } from '../bodies/placeholder';
import { createBodyView, registerBodyView } from '../bodies/registry';
import { mipSizes } from '../post/bloom';
import { SAMPLE_VISUALS, sampleBody } from '../shots/debugSpecs';
import { blueNoiseRanks } from './blueNoise';
import { createRenderContext } from './context';
import { debugBodyPosition } from './debugViews';
import { DynamicResolution } from './dynamicResolution';
import { tierForFrameTime } from './gpuInfo';
import { GAME_COLORS, PALETTES } from './palettes';
import { defaultQuality, TIERS } from './quality';

const context = () => createRenderContext({} as WebGLRenderer, defaultQuality('high'));

describe('quality tiers', () => {
  it('match the art bible table', () => {
    const row = <T>(get: (t: (typeof TIERS)['low']) => T) => Object.values(TIERS).map(get);
    expect(row((t) => t.resolution.max)).toEqual([0.6, 0.8, 1, 1]);
    expect(row((t) => t.msaaSamples)).toEqual([0, 0, 4, 4]);
    expect(row((t) => t.bloomMips)).toEqual([4, 5, 6, 6]);
    expect(row((t) => t.backdropSize)).toEqual([1024, 2048, 2048, 4096]);
    expect(row((t) => t.nebula?.steps ?? 0)).toEqual([0, 24, 40, 64]);
    expect(row((t) => t.pointStars)).toEqual([4000, 8000, 16000, 32000]);
    expect(row((t) => t.painterly)).toEqual([false, false, true, true]);
    expect(row((t) => t.particles)).toEqual([0.25, 0.5, 1, 1.5]);
  });
  it('are picked from fast to slow', () => {
    expect([0.1, 2, 5, 50].map((ms) => tierForFrameTime(ms))).toEqual([
      'ultra',
      'high',
      'medium',
      'low',
    ]);
  });
  it('stay below ultra on graphics that share the main memory', () => {
    const metal = (chip: string) =>
      `ANGLE (Apple, ANGLE Metal Renderer: Apple ${chip}, Unspecified)`;
    expect(tierForFrameTime(0.1, metal('M3'))).toBe('high');
    expect(tierForFrameTime(0.1, metal('M3 Max'))).toBe('ultra');
    expect(tierForFrameTime(0.1, 'NVIDIA GeForce RTX 4070')).toBe('ultra');
  });
});

describe('DynamicResolution', () => {
  const run = (d: DynamicResolution, frames: number, ms: number, gpu: number | null) => {
    for (let i = 0; i < frames; i++) d.update(ms, gpu);
    return d.scale;
  };
  it('steps down under load, stays in range, and recovers', () => {
    const d = new DynamicResolution(0.7, 1);
    expect(run(d, 45, 20, 20)).toBe(1);
    expect(run(d, 60, 20, 20)).toBeCloseTo(0.95);
    expect(run(d, 2000, 30, 28)).toBe(0.7);
    expect(run(d, 3000, 16.7, 6)).toBe(1);
  });
  it('settles when the load follows the resolution', () => {
    const d = new DynamicResolution(0.5, 1);
    const cost = () => 24 * d.scale * d.scale;
    for (let i = 0; i < 3000; i++) d.update(16.7, cost());
    const settled = d.scale;
    expect(cost()).toBeLessThan(16.6 * 1.12);
    let changes = 0;
    for (let i = 0; i < 3000; i++) if (d.update(16.7, cost())) changes++;
    expect(changes).toBe(0);
    expect(d.scale).toBe(settled);
  });
  it('reacts within two seconds at five frames per second, and never to a single hitch', () => {
    expect(run(new DynamicResolution(0.5, 1), 10, 220, null)).toBeLessThan(1);
    const d = new DynamicResolution(0.5, 1);
    run(d, 100, 16.6, null);
    expect(run(d, 1, 250, null)).toBe(1);
    expect(run(d, 60, 16.6, null)).toBe(1);
  });
  it('ignores a slow CPU when the GPU is fast, and long gaps', () => {
    const d = new DynamicResolution(0.5, 1);
    expect(run(d, 500, 40, 5)).toBe(1);
    expect(run(d, 500, 2000, null)).toBe(1);
  });
  it('without GPU timing, probes upward and backs off after a failed probe', () => {
    const d = new DynamicResolution(0.5, 1, 0.8);
    let ups = 0;
    const gaps: number[] = [];
    let since = 0;
    for (let i = 0; i < 12000; i++) {
      const before = d.scale;
      d.update(before > 0.8 ? 33.3 : 16.6, null);
      since++;
      if (d.scale > before) {
        ups++;
        gaps.push(since);
        since = 0;
      }
    }
    expect(ups).toBeGreaterThan(2);
    expect(gaps.at(-1)!).toBeGreaterThan(2 * gaps[0]!);
  });
});

describe('shader chunks', () => {
  it('resolve from the shaders folder and from registration, once each', () => {
    const ctx = context();
    ctx.registerChunk('mine', '#include <common>\nfloat mine;');
    const out = ctx.glsl(
      '#include <common>\n#include <noise>\n#include <palette>\n#include <mine>',
    );
    expect(out.match(/float luminance3\(/g)).toHaveLength(1);
    expect(out).toContain('vec3 samplePalette(');
    expect(out).toContain('float mine;');
    expect(() => ctx.registerChunk('mine', 'other')).toThrow('<mine>');
  });
});

describe('palettes', () => {
  it('are linear, five stops each, and convert back to the art bible hex', () => {
    expect(Object.keys(PALETTES)).toHaveLength(8);
    for (const stops of Object.values(PALETTES)) expect(stops).toHaveLength(5);
    expect(PALETTES.crimson[2]!.getHexString()).toBe('b3234f');
    expect(PALETTES.crimson[2]!.r).toBeCloseTo(((0xb3 / 255 + 0.055) / 1.055) ** 2.4, 5);
    expect(GAME_COLORS.anchor.getHexString()).toBe('6ff2ff');
  });
});

describe('blue noise', () => {
  it('is a deterministic permutation with little low-frequency energy', () => {
    const size = 64;
    const ranks = blueNoiseRanks();
    expect(new Set(ranks).size).toBe(size * size);
    expect(blueNoiseRanks()).toEqual(ranks);
    // Averages over 8 x 8 blocks of white noise would vary by about 0.036.
    let variance = 0;
    for (let by = 0; by < 8; by++)
      for (let bx = 0; bx < 8; bx++) {
        let sum = 0;
        for (let i = 0; i < 64; i++) sum += ranks[(by * 8 + (i >> 3)) * size + bx * 8 + (i & 7)]!;
        variance += (sum / 64 / 4096 - 0.5) ** 2 / 64;
      }
    expect(Math.sqrt(variance)).toBeLessThan(0.012);
  });
});

describe('bloom', () => {
  it('halves each mip and never reaches zero', () => {
    expect(mipSizes(1280, 720, 6)[5]).toEqual([20, 12]);
    expect(mipSizes(3, 2, 6)[5]).toEqual([2, 2]);
  });
});

describe('body registry', () => {
  it('fills every lookup texture in a new context', () => {
    const { uBlueNoise, uBlackbodyLUT, uSpectrumLUT } = context().shared;
    for (const u of [uBlueNoise, uBlackbodyLUT, uSpectrumLUT]) expect(u.value).not.toBeNull();
  });
  it('draws every visual type with a placeholder and disposes it', () => {
    const ctx = context();
    expect(new Set(SAMPLE_VISUALS.map((v) => v.type)).size).toBe(6);
    for (const visual of SAMPLE_VISUALS) {
      const view = createPlaceholderView(sampleBody(0, visual), visual, ctx);
      let disposed = 0;
      const { material } = view.object as unknown as { material: ShaderMaterial };
      expect(material).toBeInstanceOf(ShaderMaterial);
      material.addEventListener('dispose', () => disposed++);
      view.dispose();
      expect(disposed).toBe(1);
    }
  });
  it('prefers a registered factory', () => {
    const seen: BodyVisual[] = [];
    registerBodyView('asteroid', (body, visual, ctx) => {
      seen.push(visual);
      return createPlaceholderView(body, visual, ctx);
    });
    const visual = SAMPLE_VISUALS.find((v) => v.type === 'asteroid')!;
    createBodyView(sampleBody(0, visual), context());
    expect(seen).toEqual([visual]);
  });
});

describe('debug orbits', () => {
  it('starts at periapsis, reaches apoapsis at half a period and follows its parent', () => {
    const orbit = { a: 10, e: 0.4, argPeri: 0, meanAnomaly0: 0, period: 8, dir: 1 as const };
    const bodies = [
      sampleBody(0, SAMPLE_VISUALS[0]!, { orbit }),
      sampleBody(1, SAMPLE_VISUALS[1]!, { parent: 0, orbit: { ...orbit, a: 2, e: 0 } }),
    ];
    const at = (id: number, t: number) => debugBodyPosition(bodies, id, t, new Vector3());
    expect(at(0, 0).x).toBeCloseTo(6);
    expect(at(0, 4).x).toBeCloseTo(-14);
    expect(at(1, 0).x).toBeCloseTo(8);
  });
});
