import { type Color, NearestFilter, type Texture, Vector2, WebGLRenderTarget } from 'three';
import type { PaletteId } from '@/contracts';
import type { RenderContext } from '../../core/types';
import { FullscreenPass } from '../fullscreen';
import type { PostFilter } from '../params';
import blocks from './glsl/blocks.frag.glsl?raw';
import marks from './glsl/marks.frag.glsl?raw';
import oklab from './glsl/oklab.glsl?raw';
import pixel from './glsl/pixel.frag.glsl?raw';
import { PIXEL_COLORS, pixelPalette, regionFromLift, WORLD_COLORS } from './pixelPalette';

const TUNING = {
  /** Blocks from top to bottom, before rounding to a whole number of canvas pixels per block. */
  rows: 180,
  /** World pixels per block and side while the mode is on. */
  worldPerBlock: 2,
  star: [0.12, 0.3] as const,
  glint: 0.9,
  crisp: 0.6,
  calm: 0.3,
  /** Shares of a second colour below this stay flat, so big areas are clean. */
  flat: 0.14,
  chroma: 1.08,
  line: [0.5, 0.06] as const,
  faint: 0.9,
};

export interface PixelGrid {
  /** Canvas pixels per block. */
  block: number;
  columns: number;
  rows: number;
}

/** Blocks are a whole number of pixels, so they are all the same size. The last row or column may be cut. */
export function pixelGrid(width: number, height: number): PixelGrid {
  const block = Math.max(1, Math.round(height / TUNING.rows));
  return { block, columns: Math.ceil(width / block), rows: Math.ceil(height / block) };
}

const blockTarget = () =>
  new WebGLRenderTarget(2, 2, {
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
  });

export function createPixelFilter(ctx: RenderContext): PostFilter {
  ctx.registerChunk('oklab', oklab);
  const defines = { COLORS: PIXEL_COLORS, WORLD: WORLD_COLORS };
  const overlayMarks = blockTarget();
  const picture = blockTarget();
  const cell = { value: new Vector2() };
  const palette: { value: Color[] } = { value: pixelPalette('indigo') };
  let region: PaletteId = 'indigo';

  const marksPass = new FullscreenPass(
    ctx.glsl(marks),
    { tOverlay: { value: null as Texture | null }, uCell: cell, uPalette: palette },
    { defines },
  );
  const pixelPass = new FullscreenPass(
    ctx.glsl(pixel),
    {
      tWorld: { value: null as Texture | null },
      tMarks: { value: overlayMarks.texture },
      uCell: cell,
      uPalette: palette,
      uStar: { value: new Vector2(...TUNING.star) },
      uGlint: { value: TUNING.glint },
      uCrisp: { value: TUNING.crisp },
      uCalm: { value: TUNING.calm },
      uFlat: { value: TUNING.flat },
      uChroma: { value: TUNING.chroma },
      uLine: { value: new Vector2(...TUNING.line) },
      uFaint: { value: TUNING.faint },
    },
    { defines },
  );
  const blocksPass = new FullscreenPass(ctx.glsl(blocks), {
    tBlocks: { value: picture.texture },
    uBlock: { value: 1 },
  });

  return {
    id: 'pixel',
    stage: 'final',
    enabled: (q) => q.pixelMode,
    worldSize(canvasWidth, canvasHeight) {
      const { block } = pixelGrid(canvasWidth, canvasHeight);
      const scale = Math.min(1, TUNING.worldPerBlock / block);
      return { width: Math.ceil(canvasWidth * scale), height: Math.ceil(canvasHeight * scale) };
    },
    setSize() {},
    render({ renderer, source, target, width, height, params, overlay }) {
      const { block, columns, rows } = pixelGrid(width, height);
      overlayMarks.setSize(columns, rows);
      picture.setSize(columns, rows);
      cell.value.set(block / width, block / height);
      const now = regionFromLift(params.lift);
      if (now !== region) {
        region = now;
        palette.value = pixelPalette(now);
      }
      if (overlay) {
        marksPass.uniforms.tOverlay.value = overlay;
        marksPass.render(renderer, overlayMarks);
      } else {
        renderer.setRenderTarget(overlayMarks);
        renderer.clear();
      }
      pixelPass.uniforms.tWorld.value = source;
      pixelPass.render(renderer, picture);
      blocksPass.uniforms.uBlock.value = block;
      blocksPass.render(renderer, target);
    },
    dispose() {
      for (const t of [overlayMarks, picture]) t.dispose();
      for (const p of [marksPass, pixelPass, blocksPass]) p.dispose();
    },
  };
}
