import { WebGLRenderer } from 'three';
import { shots } from './registry';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** Renders one shot and reports through `window.__shot`. */
export async function runShot(
  id: string,
  scale: number,
  canvas: HTMLCanvasElement,
  ui: HTMLElement,
): Promise<void> {
  window.__shot = { ready: false, id };
  try {
    const def = shots.get(id);
    if (!def) throw new Error(`unknown shot '${id}', have: ${[...shots.keys()].join(', ')}`);
    if (def.id !== id) throw new Error(`${id}.shot.ts declares id '${def.id}', they must match`);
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
    await def.setup({ canvas, renderer, ui, width: w, height: h, scale });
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
