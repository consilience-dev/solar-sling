import { describe, expect, it } from 'vitest';
import type { BackdropSpec, PlaceKind } from '@/contracts';
import { composeBackdrop, EXTENT, scatterStars } from './compose';
import placeChunk from './place.glsl?raw';
import { describePlace, isYoungCluster, PLACE_KINDS, skySubject, YOUNG_CLUSTER } from './places';

const NEBULA: BackdropSpec = {
  palette: 'indigo',
  accent: 'teal',
  seed: 11,
  nebulaDensity: 0.55,
  starDensity: 0.3,
  features: [],
};
const FAR = 2948693565;
const NEAR = 1069794527;
const SEEDS = Array.from({ length: 400 }, (_, i) => 7919 * i + 3);

const digest = (values: Float32Array): number => {
  let h = 0x811c9dc5;
  for (const byte of new Uint8Array(values.buffer)) h = Math.imul(h ^ byte, 0x01000193);
  return h >>> 0;
};

describe('a sky without a kind', () => {
  it('is a nebula, down to the last star', () => {
    expect(scatterStars(NEBULA, 'far')).toEqual(scatterStars({ ...NEBULA, kind: 'nebula' }, 'far'));
    expect(composeBackdrop(NEBULA)).toEqual(composeBackdrop({ ...NEBULA, kind: 'nebula' }));
  });

  // Recorded before the kinds existed: a change here moves the stars of every system in the game.
  it('keeps the stars it had before there were kinds', () => {
    expect(digest(scatterStars(NEBULA, 'far').star)).toBe(FAR);
    expect(digest(scatterStars(NEBULA, 'near').star)).toBe(NEAR);
  });
});

describe('kinds of place', () => {
  it('have the same numbers here and in the shaders', () => {
    const inShader = [...placeChunk.matchAll(/const int (\w+) = (\d+);/g)];
    const upper = (kind: string) => kind.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase();
    expect(inShader.map((m) => m[1])).toEqual(PLACE_KINDS.map(upper));
    expect(inShader.map((m) => Number(m[2]))).toEqual(PLACE_KINDS.map((_, i) => i));
    expect(placeChunk).toContain(`YOUNG_CLUSTER = ${YOUNG_CLUSTER};`);
  });

  it.each(PLACE_KINDS)('%s is the same for the same seed and differs between seeds', (kind) => {
    const at = (seed: number) => composeBackdrop({ ...NEBULA, kind, seed });
    expect(at(5)).toEqual(at(5));
    expect(at(5)).not.toEqual(at(6));
  });

  it.each(['cluster', 'halo', 'bulge', 'darkCloud', 'remnant'] as PlaceKind[])(
    '%s shows its subject on a 16:9 screen, on either side',
    (kind) => {
      const spots = SEEDS.map((seed) => skySubject(kind, seed)!);
      for (const s of spots) {
        expect(Math.abs(s.x)).toBeLessThan(0.75);
        expect(Math.abs(s.y)).toBeLessThan(0.45);
      }
      const right = spots.filter((s) => s.x > 0).length / spots.length;
      expect(right).toBeGreaterThan(0.4);
      expect(right).toBeLessThan(0.6);
    },
  );

  it('slants the band both ways', () => {
    const up = SEEDS.filter((seed) => skySubject('plane', seed)!.angle > 0).length / SEEDS.length;
    expect(up).toBeGreaterThan(0.4);
    expect(up).toBeLessThan(0.6);
  });

  it('gathers cluster stars around the subject', () => {
    const spec: BackdropSpec = { ...NEBULA, kind: 'cluster' };
    const at = skySubject('cluster', spec.seed)!;
    const near = (s: BackdropSpec) => {
      const { count, star } = scatterStars(s, 'far');
      let n = 0;
      for (let i = 0; i < count; i++)
        if (Math.hypot(star[i * 4]! - at.x, star[i * 4 + 1]! - at.y) < 0.2) n++;
      return n;
    };
    expect(near(spec)).toBeGreaterThan(5 * near(NEBULA));
  });

  it('tells old clusters from young ones, whatever the densities', () => {
    const young = SEEDS.filter(isYoungCluster);
    expect(young.length / SEEDS.length).toBeGreaterThan(0.35);
    expect(young.length / SEEDS.length).toBeLessThan(0.55);
    for (const seed of SEEDS.slice(0, 40)) {
      const { variant } = describePlace({ ...NEBULA, kind: 'cluster', seed });
      expect(isYoungCluster(seed)).toBe(variant > YOUNG_CLUSTER);
    }
  });

  it('keeps far galaxies apart and inside the painting', () => {
    for (const seed of SEEDS) {
      const seen = describePlace({ ...NEBULA, kind: 'open', seed }).farGalaxies;
      for (const [i, a] of seen.entries()) {
        expect(Math.abs(a.x)).toBeLessThan(EXTENT.x / 2);
        for (const b of seen.slice(i + 1)) expect(Math.abs(a.x - b.x)).toBeGreaterThan(0.09);
      }
    }
  });

  it('leaves the extras of a nebula sky to nebulae', () => {
    const features: BackdropSpec['features'] = ['coreGlow', 'distantCluster'];
    expect(describePlace({ ...NEBULA, features }).features).toEqual(features);
    expect(describePlace({ ...NEBULA, features, kind: 'bulge' }).features).toEqual([]);
  });
});
