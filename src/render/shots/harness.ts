import { WebGLRenderer } from 'three';
import type { QualitySettings } from '@/contracts';
import { hashString } from '@/core/prng';
import { createRenderContext } from '../core/context';
import { createPresent } from './present';
import { loadShots } from './registry';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const SHOT_QUALITY: QualitySettings = {
  tier: 'high',
  resolutionScale: 1,
  painterly: false,
  pixelMode: false,
  bloom: 1,
  reducedFlashing: false,
  exactBeaming: false,
  shake: 0,
};

/** Renders one shot (or, for an empty id, lists them all) and reports through `window.__shot`. */
export async function runShot(
  id: string,
  scale: number,
  canvas: HTMLCanvasElement,
  ui: HTMLElement,
): Promise<void> {
  window.__shot = { ready: false, id };
  const { shots, problems } = await loadShots();
  if (id === '') {
    window.__shot = { ready: true, id, ids: [...shots.keys()].sort(), problems };
    return;
  }
  try {
    const def = shots.get(id);
    if (!def) throw new Error(`unknown shot '${id}', have: ${[...shots.keys()].join(', ')}`);
    const { width = 1280, height = 720 } = def;
    for (const el of [canvas, ui]) {
      el.style.inset = '0 auto auto 0';
      el.style.width = `${width}px`;
      el.style.height = `${height}px`;
    }
    const renderer = new WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    const ctx = createRenderContext(renderer, { ...SHOT_QUALITY });
    ctx.shared.uResolution.value.set(w, h);
    const present = createPresent(ctx, w, h);
    const seed = hashString(id);
    await def.setup({ ctx, present, seed, canvas, renderer, ui, width: w, height: h, scale });
    await document.fonts.ready;
    const glError = renderer.getContext().getError();
    if (glError !== 0) throw new Error(`WebGL error 0x${glError.toString(16)}`);
    await nextFrame();
    await nextFrame();
    window.__shot = { ready: true, id, meta: { width, height, expect: def.expect ?? {} } };
  } catch (e) {
    window.__shot = { ready: false, id, error: e instanceof Error ? e.message : String(e) };
  }
}
