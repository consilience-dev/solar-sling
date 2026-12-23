import { DataTexture, FloatType, WebGLRenderTarget } from 'three';
import type { QualityTier } from '@/contracts';
import { makeRng } from '@/core/prng';
import { defaultQuality } from '../../../core/quality';
import type { ShotContext, ShotDef } from '../../../shots/types';
import { defaultPostParams } from '../../params';
import { createPainterlyFilter, setPainterly } from '../painterly';
import { pixelGrid } from '../pixel';
import { PIXEL_COLORS } from '../pixelPalette';
import { openChain } from './frame';
import { stage } from './scenes';

const TIERS: QualityTier[] = ['low', 'medium', 'high', 'ultra'];

function pixels({ renderer, width, height }: ShotContext): Uint8Array {
  const gl = renderer.getContext();
  renderer.setRenderTarget(null);
  const data = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
  return data;
}

/** Runs the filter itself at strength 0, where the chain would normally skip it. */
function checkStrengthZero(shot: ShotContext): void {
  const { ctx, renderer } = shot;
  const [width, height] = [96, 64];
  const rng = makeRng(shot.seed);
  const input = Float32Array.from({ length: width * height * 4 }, () => rng.float());
  const source = new DataTexture(input, width, height, undefined, FloatType);
  source.needsUpdate = true;
  const target = new WebGLRenderTarget(width, height, { type: FloatType, depthBuffer: false });
  const filter = createPainterlyFilter(ctx);
  setPainterly(0);
  if (filter.enabled({ ...ctx.quality, painterly: true }))
    throw new Error('strength 0 must skip the filter');
  const params = defaultPostParams();
  filter.render({
    renderer,
    source,
    target,
    width,
    height,
    overlay: null,
    params,
    quality: ctx.quality,
  });
  setPainterly(1);
  const out = new Float32Array(input.length);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, out);
  const worst = out.reduce(
    (m, v, i) => (i % 4 === 3 ? m : Math.max(m, Math.abs(v - input[i]!))),
    0,
  );
  if (worst > 0.5 / 255) throw new Error(`strength 0 changed the picture by ${worst}`);
  for (const t of [filter, source, target]) t.dispose();
}

function checkPixels(shot: ShotContext, tier: QualityTier): void {
  const data = pixels(shot);
  const { width, height } = shot;
  const { block } = pixelGrid(width, height);
  const colors = new Set<number>();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (cx: number, cy: number) => {
        const i = (cy * width + cx) * 4;
        return (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
      };
      const color = at(x, y);
      colors.add(color);
      if (color !== at(x - (x % block), y - (y % block)))
        throw new Error(`${tier}: the block at ${x}, ${y} is not one flat colour`);
    }
  }
  if (colors.size > PIXEL_COLORS) throw new Error(`${tier}: ${colors.size} colours`);
}

/** Share of the overlay's own pixels that painterly changes. The marks are found by drawing with and without them. */
function checkMarksUntouched(shot: ShotContext): void {
  const view = stage(shot);
  const chain = openChain(shot);
  const white = (data: Uint8Array) => {
    let n = 0;
    for (let i = 0; i < data.length; i += 4)
      if (data[i]! > 253 && data[i + 1]! > 253 && data[i + 2]! > 253) n++;
    return n;
  };
  chain.draw(view, {});
  const before = pixels(shot);
  chain.draw(view, { painterly: 1 });
  const after = pixels(shot);
  chain.dispose();
  const [a, b] = [white(before), white(after)];
  if (a === 0 || Math.abs(a - b) > 0.05 * a)
    throw new Error(`tether pixels went from ${a} to ${b}`);
}

/** Both looks at every tier, plus the promises that a picture cannot show. */
const checks: ShotDef = {
  id: 'filter-checks',
  expect: { minLuma: 0.02, maxLuma: 0.6, minCoverage: 0.9, maxClipped: 0.1 },
  setup(shot) {
    checkStrengthZero(shot);
    checkMarksUntouched(shot);
    const view = stage(shot);
    for (const tier of TIERS) {
      Object.assign(shot.ctx.quality, defaultQuality(tier));
      const chain = openChain(shot);
      chain.draw(view, { painterly: 1 });
      if (new Set(pixels(shot)).size < 32) throw new Error(`${tier}: painterly drew nothing`);
      chain.draw(view, { pixel: true });
      checkPixels(shot, tier);
      chain.dispose();
    }
  },
};
export default checks;
