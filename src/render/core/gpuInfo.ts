import { HalfFloatType, WebGLRenderer, WebGLRenderTarget } from 'three';
import type { QualityTier } from '@/contracts';
import { FullscreenPass } from '../post/fullscreen';
import { createRenderContext } from './context';
import { defaultQuality } from './quality';

const TUNING = {
  width: 960,
  height: 540,
  frames: 20,
  /** Milliseconds per test frame up to which a tier is chosen. First guesses: tune with playtest numbers. */
  ultraMs: 0.8,
  highMs: 2.5,
  mediumMs: 7,
};

const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;

export function gpuName(gl: WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

export function tierForFrameTime(ms: number): QualityTier {
  if (ms <= TUNING.ultraMs) return 'ultra';
  if (ms <= TUNING.highMs) return 'high';
  return ms <= TUNING.mediumMs ? 'medium' : 'low';
}

/**
 * Times a fixed heavy shader and picks a tier. Call it once at boot, before GameRenderer.init.
 * Software renderers (the cloud containers) always get `high`.
 */
export function pickTier(): QualityTier {
  const renderer = new WebGLRenderer({ canvas: document.createElement('canvas') });
  try {
    if (SOFTWARE.test(gpuName(renderer.getContext() as WebGL2RenderingContext))) return 'high';
    return tierForFrameTime(benchmark(renderer));
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

function benchmark(renderer: WebGLRenderer): number {
  const ctx = createRenderContext(renderer, defaultQuality('high'));
  const target = new WebGLRenderTarget(TUNING.width, TUNING.height, {
    type: HalfFloatType,
    depthBuffer: false,
  });
  const pass = new FullscreenPass(
    ctx.glsl(`#include <noise>
      uniform float uFrame;
      in vec2 vUv;
      out vec4 outColor;
      void main() {
        vec3 p = vec3(vUv * 6.0, uFrame);
        outColor = vec4(vec3(fbm(domainWarp(p, 0.6, 4), 6)), 1.0);
      }`),
    { uFrame: { value: 0 } },
  );
  const pixel = new Uint16Array(4);
  // Reading a pixel back is the only call that reliably waits for the GPU.
  const flush = () => renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixel);
  pass.render(renderer, target);
  flush();
  const start = performance.now();
  for (let i = 1; i <= TUNING.frames; i++) {
    pass.uniforms.uFrame.value = i * 0.1;
    pass.render(renderer, target);
  }
  flush();
  const ms = (performance.now() - start) / TUNING.frames;
  pass.dispose();
  target.dispose();
  return ms;
}
