import { describe, expect, it } from 'vitest';
import { REGION_IDS } from '@/contracts';
import { makeRng } from '@/core/prng';
import { backdropForRegion } from './backdropPresets';
import { bakeSize } from './bake';
import {
  composeBackdrop,
  EXTENT,
  LAYERS,
  type ParallaxLayer,
  STAGE_RADIUS,
  scatterStars,
  viewWindow,
} from './compose';

const spec = backdropForRegion('localArm', makeRng(1));

// The painted pixels themselves are checked in Chrome by the `backdrop-deterministic` shot.
describe('composition', () => {
  it('depends on the spec alone', () => {
    expect(composeBackdrop(spec)).toEqual(composeBackdrop({ ...spec }));
    expect(composeBackdrop({ ...spec, seed: spec.seed + 1 })).not.toEqual(composeBackdrop(spec));
  });

  it('scatters the same stars for the same seed, and different ones per layer', () => {
    expect(scatterStars(spec, 'far')).toEqual(scatterStars(spec, 'far'));
    expect(scatterStars(spec, 'far').star[0]).not.toBe(scatterStars(spec, 'near').star[0]);
  });
});

describe('stars', () => {
  it('follow the value hierarchy: about 1 to 3% glint, most are dim', () => {
    const { count, star } = scatterStars({ ...spec, starDensity: 1 }, 'far');
    let glints = 0;
    for (let i = 0; i < count; i++) if (star[i * 4 + 3]! > 0) glints++;
    expect(glints / count).toBeGreaterThan(0.01);
    expect(glints / count).toBeLessThan(0.03);
  });

  it('get denser with starDensity', () => {
    const at = (starDensity: number) => scatterStars({ ...spec, starDensity }, 'far').count;
    expect(at(0)).toBeGreaterThan(0);
    expect(at(1)).toBeGreaterThan(4 * at(0.3));
  });
});

describe('viewWindow', () => {
  it('never leaves the painting, for any camera in the stage, zoom or screen shape', () => {
    for (const layer of Object.values<ParallaxLayer>(LAYERS)) {
      for (const aspect of [0.46, 1, 16 / 9, 21 / 9, 32 / 9]) {
        for (const height of [1, 150, 600, 1700, 5000]) {
          const v = viewWindow(layer, STAGE_RADIUS, -STAGE_RADIUS, height, aspect);
          expect(v.spanY).toBeGreaterThan(0);
          expect(v.shiftX + v.spanX / 2).toBeLessThan(EXTENT.x / 2);
          expect(-v.shiftY + v.spanY / 2).toBeLessThan(EXTENT.y / 2);
        }
      }
    }
  });

  it('moves near layers more than far ones', () => {
    const shift = (l: ParallaxLayer) => viewWindow(l, 300, 0, 600, 16 / 9).shiftX;
    const order = [LAYERS.sky, LAYERS.farStars, LAYERS.veil, LAYERS.nearStars].map(shift);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[3]! / order[0]!).toBeGreaterThan(3);
  });
});

describe('bakeSize', () => {
  it('spends the pixel budget of the tier and respects the texture limit', () => {
    const { w, h } = bakeSize('high', 16384);
    expect(Math.abs((w * h) / 2048 ** 2 - 1)).toBeLessThan(0.02);
    expect(bakeSize('ultra', 4096).w).toBeLessThanOrEqual(4096);
  });
});

it('has a look for every region', () => {
  for (const region of REGION_IDS) {
    const s = backdropForRegion(region, makeRng(3));
    expect(s.nebulaDensity).toBeLessThanOrEqual(1);
    expect(s.palette).not.toBe(s.accent);
  }
});
