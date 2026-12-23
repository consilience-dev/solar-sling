import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { CruiseBackdrop } from '@/contracts';
import { BAKE_TIERS, FACES } from './bake';
import {
  galacticPosition,
  MAX_PIECES,
  PIECE_KIND,
  pieceUniforms,
  skyGain,
  skyPieces,
  starDensityAt,
} from './galaxy';
import { makeStarField } from './stars';

const leg: CruiseBackdrop = {
  regionFrom: 'normaArm',
  regionTo: 'bulge',
  radiusLyFrom: 12_000,
  radiusLyTo: 9000,
  lateralFrom: 0,
  lateralTo: 0,
  paletteFrom: 'violet',
  paletteTo: 'amber',
  starDensity: 0.5,
  nebulae: [],
  seed: 7,
};

describe('place in the galaxy', () => {
  it('keeps the distance to the centre and puts the centre ahead', () => {
    for (const lateral of [-1, 0, 0.5, 1]) {
      const p = galacticPosition(20_000, lateral);
      expect(Math.hypot(p.x, p.z)).toBeCloseTo(20, 9);
      expect(p.clone().negate().normalize().z).toBeLessThan(-0.95);
    }
    expect(galacticPosition(20_000, 1).x).toBeGreaterThan(0);
  });

  it('has a finite place and exposure at the very centre', () => {
    expect(galacticPosition(0, 0).length()).toBeGreaterThan(0);
    expect(skyGain(0).x).toBeGreaterThan(0);
    expect(skyGain(0).toArray()).toEqual(skyGain(10).toArray());
  });

  it('exposes less the closer the ship is, without jumps', () => {
    let last = skyGain(5).x;
    for (let ly = 5; ly < 40_000; ly *= 1.05) {
      const now = skyGain(ly).x;
      expect(now).toBeGreaterThanOrEqual(last * 0.999);
      expect(now / last).toBeLessThan(1.15);
      last = now;
    }
  });
});

describe('star density', () => {
  it('starts at the value of the leg and rises toward a denser region', () => {
    expect(starDensityAt(leg, 0)).toBe(0.5);
    expect(starDensityAt(leg, 1)).toBeGreaterThan(starDensityAt(leg, 0.5));
    expect(starDensityAt({ ...leg, starDensity: 1 }, 1)).toBe(1);
  });
  it('never falls toward an emptier region', () => {
    expect(starDensityAt({ ...leg, regionFrom: 'bulge', regionTo: 'localArm' }, 1)).toBe(0.5);
  });
});

describe('set pieces', () => {
  it('fit the shader, stay apart and repeat for the same seed', () => {
    for (let seed = 0; seed < 200; seed++) {
      const pieces = skyPieces(seed);
      expect(pieces.length).toBeLessThanOrEqual(MAX_PIECES);
      expect(pieces.filter((p) => p.kind === PIECE_KIND.spiral)).toHaveLength(1);
      pieces.forEach((p, i) => {
        expect(p.direction.length()).toBeCloseTo(1, 9);
        for (const q of pieces.slice(i + 1))
          expect(p.direction.angleTo(q.direction)).toBeGreaterThan(p.size + q.size);
      });
    }
    expect(skyPieces(3)).toEqual(skyPieces(3));
    expect(pieceUniforms(skyPieces(3)).at).toHaveLength(MAX_PIECES);
  });
});

describe('star field', () => {
  const count = 20_000;
  const { star, light } = makeStarField(count, 5);
  const flux = Array.from({ length: count }, (_, i) => light[i * 3 + 1]!);

  it('is the same for the same seed', () => {
    expect(makeStarField(500, 9)).toEqual(makeStarField(500, 9));
  });
  it('gives far stars unit directions and near stars a cell', () => {
    for (let i = 0; i < count; i++) {
      const v = new Vector3().fromArray(star, i * 4);
      if (star[i * 4 + 3]! < 0) expect(v.length()).toBeCloseTo(1, 5);
      else expect(v.toArray().every(Number.isInteger)).toBe(true);
    }
  });
  it('is mostly dim cool stars, with hot stars common among the bright', () => {
    const bright = flux.map((f, i) => ({ f, k: light[i * 3]! })).filter((s) => s.f > 0.6);
    expect(bright.length / count).toBeLessThan(0.1);
    expect(flux.filter((f) => f > 3).length / count).toBeLessThan(0.02);
    const hot = (list: Array<{ k: number }>) => list.filter((s) => s.k > 8000).length / list.length;
    expect(hot(bright)).toBeGreaterThan(0.35);
    const cool = Array.from({ length: count }, (_, i) => light[i * 3]!).filter((k) => k < 5500);
    expect(cool.length / count).toBeGreaterThan(0.6);
  });
});

it('covers the sphere with six proper cube faces', () => {
  const axes = FACES.map((f) => new Vector3(f[6], f[7], f[8]));
  expect(axes.reduce((sum, a) => sum.add(a), new Vector3()).length()).toBe(0);
  expect(new Set(axes.map((a) => a.toArray().join())).size).toBe(6);
});

it('splits every bake into whole strips of rows', () => {
  for (const { size, steps, bands } of Object.values(BAKE_TIERS)) {
    expect(size % bands).toBe(0);
    expect(steps % 2).toBe(0);
  }
});
