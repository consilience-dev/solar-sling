import { describe, expect, it } from 'vitest';
import type { PaletteId } from '@/contracts';
import { GAME_COLORS, PALETTES } from '../../core/palettes';
import { defaultQuality } from '../../core/quality';
import { createPainterlyFilter, setPainterly } from './painterly';
import { createPixelFilter, pixelGrid } from './pixel';
import { PIXEL_COLORS, pixelPalette, regionFromLift, WORLD_COLORS } from './pixelPalette';

const ctx = {
  glsl: (s: string) => s,
  registerChunk() {},
} as unknown as Parameters<typeof createPixelFilter>[0];
const REGIONS = Object.keys(PALETTES) as PaletteId[];

describe('pixelGrid', () => {
  it('is about 320 by 180 on common screens, in whole pixels', () => {
    expect(pixelGrid(1280, 720)).toEqual({ block: 4, columns: 320, rows: 180 });
    expect(pixelGrid(1920, 1080)).toEqual({ block: 6, columns: 320, rows: 180 });
    expect(pixelGrid(3840, 2160)).toEqual({ block: 12, columns: 320, rows: 180 });
  });
  it('covers screens that do not divide evenly, and tiny ones', () => {
    for (const [w, h] of [
      [1366, 768],
      [390, 844],
      [100, 50],
    ] as const) {
      const { block, columns, rows } = pixelGrid(w, h);
      expect(Number.isInteger(block) && block >= 1).toBe(true);
      expect(columns * block).toBeGreaterThanOrEqual(w);
      expect(rows * block).toBeGreaterThanOrEqual(h);
    }
  });
});

describe('pixelPalette', () => {
  it('has 32 different colours in every region', () => {
    for (const region of REGIONS) {
      const colors = pixelPalette(region).map((c) => c.getHexString());
      expect(colors).toHaveLength(PIXEL_COLORS);
      expect(new Set(colors).size, region).toBe(PIXEL_COLORS);
    }
  });
  it('keeps the gameplay colours out of the world, apart from white', () => {
    for (const region of REGIONS) {
      const world = pixelPalette(region)
        .slice(0, WORLD_COLORS)
        .map((c) => c.getHexString());
      expect(world.at(-1)).toBe('ffffff');
      for (const [name, c] of Object.entries(GAME_COLORS))
        if (name !== 'tetherCore')
          expect(world, `${region} ${name}`).not.toContain(c.getHexString());
    }
  });
  it('contains the five stops of its region', () => {
    for (const region of REGIONS) {
      const world = pixelPalette(region).map((c) => c.getHexString());
      for (const stop of PALETTES[region]) expect(world).toContain(stop.getHexString());
    }
  });
});

describe('regionFromLift', () => {
  it('recognises every region, also part way into a blend', () => {
    for (const region of REGIONS) {
      expect(regionFromLift(PALETTES[region][0]!)).toBe(region);
      const near = PALETTES[region][0]!.clone().lerp(PALETTES.abyss[0]!, 0.05);
      expect(regionFromLift(near)).toBe(region);
    }
  });
});

describe('switches', () => {
  it('follows the tier defaults, and pixel mode replaces painterly', () => {
    const painterly = createPainterlyFilter(ctx);
    const pixel = createPixelFilter(ctx);
    expect(painterly.enabled(defaultQuality('low'))).toBe(false);
    expect(painterly.enabled(defaultQuality('high'))).toBe(true);
    expect(pixel.enabled(defaultQuality('high'))).toBe(false);
    const both = { ...defaultQuality('high'), pixelMode: true };
    expect(pixel.enabled(both)).toBe(true);
    expect(painterly.enabled(both)).toBe(false);
  });
  it('skips painterly at strength 0', () => {
    const painterly = createPainterlyFilter(ctx);
    setPainterly(0);
    expect(painterly.enabled(defaultQuality('high'))).toBe(false);
    setPainterly(1);
  });
  it('renders a smaller world in pixel mode', () => {
    const { width, height } = createPixelFilter(ctx).worldSize!(1920, 1080);
    expect(width * height).toBeLessThan((1920 * 1080) / 4);
    expect(width / height).toBeCloseTo(16 / 9, 2);
  });
});
