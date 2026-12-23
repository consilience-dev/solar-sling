import {
  DataTexture,
  HalfFloatType,
  LinearFilter,
  RGFormat,
  RepeatWrapping,
  type Texture,
  Vector2,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { makeRng } from '@/core/prng';
import type { RenderContext } from '../../core/types';
import { FullscreenPass } from '../fullscreen';
import type { PostFilter, PostFilterInput } from '../params';
import bristle from './glsl/bristle.frag.glsl?raw';
import finish from './glsl/finish.frag.glsl?raw';
import flow from './glsl/flow.glsl?raw';
import kuwahara from './glsl/kuwahara.frag.glsl?raw';
import split from './glsl/split.frag.glsl?raw';
import smooth from './glsl/smooth.frag.glsl?raw';
import tensor from './glsl/tensor.frag.glsl?raw';
import { pixelEnabled } from './pixel';

/** Lengths are pixels at 1080p and scale with the picture. */
const TUNING = {
  designHeight: 1080,
  strength: 1,
  radius: 7,
  /** The brush never takes more samples than this many per radius, so 4K costs the same per pixel. */
  samplesPerRadius: 4,
  stretch: 1,
  sharpness: 220,
  tensorSigma: 5,
  /** Points of light up to this size are kept exactly as they are. */
  pointRing: 5.5,
  pointSoft: 0.02,
  /** Made-up flow for empty sky: strength of its tensor and curves per pixel. */
  rest: { gain: 2e-6, scale: 0.006 },
  /** Smoothed contrast at which the paint starts to thin out and is gone. */
  crisp: [0.16, 0.3] as const,
  /** [broad strokes, single hairs] */
  stroke: {
    width: [8, 2.8] as const,
    drag: [10, 4] as const,
    tone: [0.1, 0.06] as const,
    relief: 0.12,
    step: 7,
    gain: 4,
  },
  edge: { gain: 0.6, limit: 0.22 },
  canvas: { thread: 4, depth: 0.012 },
  noiseSize: 256,
};

let strength: number = TUNING.strength;

/** How much paint, 0 to 1, for as long as `QualitySettings.painterly` is on. 0 skips the filter. */
export function setPainterly(value: number): void {
  strength = Math.min(1, Math.max(0, value));
}

const texture = (): { value: Texture | null } => ({ value: null });
const target = (width = 2, height = 2) =>
  new WebGLRenderTarget(width, height, { type: HalfFloatType, depthBuffer: false });

function noiseTexture(): DataTexture {
  const size = TUNING.noiseSize;
  const rng = makeRng(size);
  const data = Uint8Array.from({ length: 2 * size * size }, () => rng.int(0, 255));
  const t = new DataTexture(data, size, size, RGFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function createPainterlyFilter(ctx: RenderContext): PostFilter {
  ctx.registerChunk('flow', flow);
  const half = [target(), target()] as const;
  const base = target();
  const painted = target();
  const strokes = target();
  const noise = noiseTexture();
  const texel = { value: new Vector2() };
  const rest = { value: new Vector4(0, 0, ...TUNING.crisp) };
  const world = texture();

  const splitPass = new FullscreenPass(ctx.glsl(split), {
    tWorld: world,
    uRing: { value: new Vector2() },
    uSoft: { value: TUNING.pointSoft },
  });
  const tensorPass = new FullscreenPass(ctx.glsl(tensor), {
    tBase: { value: base.texture },
    uStep: { value: new Vector2() },
  });
  const smoothPass = new FullscreenPass(ctx.glsl(smooth), {
    tTensor: texture(),
    uAxis: { value: new Vector2() },
    uSigma: { value: 1 },
  });
  const brushPass = new FullscreenPass(ctx.glsl(kuwahara), {
    tBase: { value: base.texture },
    tTensor: { value: half[0].texture },
    uTexel: texel,
    uRadius: { value: 1 },
    uSpacing: { value: 1 },
    uStretch: { value: TUNING.stretch },
    uSharpness: { value: TUNING.sharpness },
    uRest: rest,
  });
  const bristlePass = new FullscreenPass(ctx.glsl(bristle), {
    tTensor: { value: half[0].texture },
    tNoise: { value: noise },
    uRest: rest,
    uTexel: texel,
    uWidth: { value: new Vector2() },
    uStep: { value: 1 },
    uGain: { value: TUNING.stroke.gain },
  });
  const finishPass = new FullscreenPass(ctx.glsl(finish), {
    tWorld: world,
    tBase: { value: base.texture },
    tPainted: { value: painted.texture },
    tTensor: { value: half[0].texture },
    tBristle: { value: strokes.texture },
    uTexel: texel,
    uStrength: { value: 0 },
    uScale: { value: 1 },
    uRest: rest,
    uDrag: { value: new Vector2() },
    uTone: { value: new Vector2(...TUNING.stroke.tone) },
    uRelief: { value: TUNING.stroke.relief },
    uEdge: { value: new Vector2(TUNING.edge.gain, TUNING.edge.limit) },
    uCanvas: { value: new Vector2(1, TUNING.canvas.depth) },
  });

  /** Buffers are only made when the filter first runs, so players without it pay nothing. */
  function fit(width: number, height: number): void {
    if (painted.width === width && painted.height === height) return;
    base.setSize(width, height);
    painted.setSize(width, height);
    const w = Math.ceil(width / 2);
    const h = Math.ceil(height / 2);
    for (const t of [...half, strokes]) t.setSize(w, h);
    const scale = height / TUNING.designHeight;
    texel.value.set(1 / width, 1 / height);
    rest.value.x = TUNING.rest.gain;
    rest.value.y = TUNING.rest.scale / scale;
    tensorPass.uniforms.uStep.value.set(1 / w, 1 / h);
    splitPass.uniforms.uRing.value
      .set(1 / width, 1 / height)
      .multiplyScalar(TUNING.pointRing * scale);
    smoothPass.uniforms.uSigma.value = (TUNING.tensorSigma * scale) / 2;
    const radius = TUNING.radius * scale;
    brushPass.uniforms.uRadius.value = radius;
    brushPass.uniforms.uSpacing.value = Math.max(1, radius / TUNING.samplesPerRadius);
    bristlePass.uniforms.uWidth.value.set(...TUNING.stroke.width).multiplyScalar(scale);
    bristlePass.uniforms.uStep.value = TUNING.stroke.step * scale;
    finishPass.uniforms.uScale.value = scale;
    finishPass.uniforms.uDrag.value.set(...TUNING.stroke.drag).multiplyScalar(scale);
    finishPass.uniforms.uCanvas.value.x = TUNING.canvas.thread * scale;
  }

  return {
    id: 'painterly',
    enabled: (q) => q.painterly && !pixelEnabled(q.pixelMode) && strength > 0,
    setSize() {},
    render({ renderer, source, target: out, width, height }: PostFilterInput) {
      fit(width, height);
      world.value = source;
      splitPass.render(renderer, base);
      tensorPass.render(renderer, half[0]);
      const { tTensor, uAxis } = smoothPass.uniforms;
      tTensor.value = half[0].texture;
      uAxis.value.set(1 / half[0].width, 0);
      smoothPass.render(renderer, half[1]);
      tTensor.value = half[1].texture;
      uAxis.value.set(0, 1 / half[0].height);
      smoothPass.render(renderer, half[0]);
      brushPass.render(renderer, painted);
      bristlePass.render(renderer, strokes);
      finishPass.uniforms.uStrength.value = strength;
      finishPass.render(renderer, out);
    },
    dispose() {
      for (const t of [...half, strokes, base, painted, noise]) t.dispose();
      for (const p of [splitPass, tensorPass, smoothPass, brushPass, bristlePass, finishPass]) p.dispose();
    },
  };
}
