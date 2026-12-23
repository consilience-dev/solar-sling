import {
  ClampToEdgeWrapping,
  GLSL3,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MirroredRepeatWrapping,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RawShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { BackdropSpec, QualityTier } from '@/contracts';
import type { RenderContext } from '../../core/types';
import { composeBackdrop, EXTENT } from './compose';
import fieldFrag from './field.glsl?raw';
import finishFrag from './finish.glsl?raw';
import heightFrag from './height.glsl?raw';
import noiseChunk from './noise2.glsl?raw';
import paintFrag from './paint.glsl?raw';
import paletteChunk from './palette5.glsl?raw';
import { linearStops } from './palettes';
import quadVert from './quad.vert.glsl?raw';
import veilFrag from './veil.glsl?raw';

const TUNING = {
  /** Square size whose pixel count each tier may spend (art bible §6). */
  texels: { low: 1024, medium: 2048, high: 2048, ultra: 4096 } satisfies Record<
    QualityTier,
    number
  >,
  fieldSize: 512,
  /** Veil resolution relative to the sky. */
  veilScale: 0.5,
} as const;

const FEATURES: ReadonlyArray<BackdropSpec['features'][number]> = [
  'dustLane',
  'galaxyBand',
  'distantCluster',
  'remnantWisps',
  'coreGlow',
];

export interface BackdropBake {
  readonly sky: Texture;
  readonly veil: Texture;
  /** Paints both textures. Call again after the WebGL context was lost and restored. */
  paint(): void;
  /** RGBA half-float sample of the sky, `size`² texels, for tests. */
  sample(size: number): Uint16Array;
  dispose(): void;
}

/** Same number of texels as the tier's square bake, but in the shape of the painting. */
export function bakeSize(tier: QualityTier, maxTextureSize: number): { w: number; h: number } {
  const side = TUNING.texels[tier];
  const h = Math.round((side * Math.sqrt(EXTENT.y / EXTENT.x)) / 8) * 8;
  const w = Math.round((h * EXTENT.x) / EXTENT.y / 8) * 8;
  const fit = Math.min(1, maxTextureSize / w);
  return { w: Math.floor(w * fit), h: Math.floor(h * fit) };
}

export function registerBackdropChunks(ctx: RenderContext): void {
  ctx.registerChunk('backdropNoise', noiseChunk);
  ctx.registerChunk('backdropPalette', paletteChunk);
}

function specUniforms(spec: BackdropSpec): Record<string, IUniform> {
  const c = composeBackdrop(spec);
  const o = c.offsets;
  return {
    uExtent: { value: new Vector2(EXTENT.x, EXTENT.y) },
    uPal: { value: linearStops(spec.palette) },
    uAcc: { value: linearStops(spec.accent ?? spec.palette) },
    uOffsets: { value: [new Vector4(o[0], o[1], o[2], o[3]), new Vector4(o[4], o[5], o[6], o[7])] },
    uSpine: { value: new Vector4(c.spine.dirX, c.spine.dirY, c.spine.offset, c.spine.bend) },
    uKnots: { value: c.knots.map((k) => new Vector3(k.x, k.y, k.radius)) },
    uBank: { value: new Vector4(c.bank.dirX, c.bank.dirY, c.bank.distance, c.bank.amount) },
    uLight: { value: new Vector2(c.light.x, c.light.y) },
    uGalaxy: { value: new Vector4(c.galaxy.x, c.galaxy.y, c.galaxy.radius, c.galaxy.angle) },
    uRemnant: { value: new Vector4(c.remnant.x, c.remnant.y, c.remnant.radius, 0) },
    uBand: { value: new Vector4(c.band.dirX, c.band.dirY, c.band.offset, 0) },
    uLane: { value: new Vector4(c.lane.dirX, c.lane.dirY, c.lane.offset, 0) },
    uNebula: { value: spec.nebulaDensity },
    uStars: { value: spec.starDensity },
    uFeatures: { value: FEATURES.map((f) => (spec.features.includes(f) ? 1 : 0)) },
  };
}

function createTarget(w: number, h: number, final: boolean, count = 1): WebGLRenderTarget {
  return new WebGLRenderTarget(w, h, {
    count,
    type: HalfFloatType,
    depthBuffer: false,
    generateMipmaps: final,
    minFilter: final ? LinearMipmapLinearFilter : LinearFilter,
    magFilter: LinearFilter,
    wrapS: final ? MirroredRepeatWrapping : ClampToEdgeWrapping,
    wrapT: final ? MirroredRepeatWrapping : ClampToEdgeWrapping,
  });
}

/** Draws one full-screen pass and leaves the renderer as it was. */
function drawPass(
  renderer: WebGLRenderer,
  quad: Mesh,
  camera: OrthographicCamera,
  material: RawShaderMaterial,
  target: WebGLRenderTarget,
): void {
  const previous = renderer.getRenderTarget();
  const autoClear = renderer.autoClear;
  renderer.autoClear = false;
  quad.material = material;
  renderer.setRenderTarget(target);
  renderer.render(quad, camera);
  renderer.setRenderTarget(previous);
  renderer.autoClear = autoClear;
}

export function createBake(spec: BackdropSpec, ctx: RenderContext): BackdropBake {
  registerBackdropChunks(ctx);
  const { renderer } = ctx;
  const { w, h } = bakeSize(ctx.quality.tier, renderer.capabilities.maxTextureSize);
  const sky = createTarget(w, h, true);
  const veil = createTarget(
    Math.round(w * TUNING.veilScale),
    Math.round(h * TUNING.veilScale),
    true,
  );
  const camera = new OrthographicCamera();

  const pass = (fragment: string, uniforms: Record<string, IUniform>) =>
    new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: quadVert,
      fragmentShader: ctx.glsl(fragment),
      uniforms,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });

  return {
    sky: sky.texture,
    veil: veil.texture,
    paint() {
      const fieldH = Math.round((TUNING.fieldSize * EXTENT.y) / EXTENT.x);
      const field = createTarget(TUNING.fieldSize, fieldH, false, 2);
      const height = createTarget(w, h, false);
      const paint = createTarget(w, h, true);
      const uniforms = {
        ...specUniforms(spec),
        tWarp: { value: field.textures[0]! },
        tMask: { value: field.textures[1]! },
        tHeight: { value: height.texture },
        tPaint: { value: paint.texture },
      };
      const quad = new Mesh(new PlaneGeometry(2, 2));
      quad.frustumCulled = false;
      const steps: Array<[RawShaderMaterial, WebGLRenderTarget]> = [
        [pass(fieldFrag, uniforms), field],
        [pass(heightFrag, uniforms), height],
        [pass(paintFrag, uniforms), paint],
        [pass(finishFrag, uniforms), sky],
        [pass(veilFrag, uniforms), veil],
      ];
      for (const [material, target] of steps) {
        drawPass(renderer, quad, camera, material, target);
        material.dispose();
      }
      quad.geometry.dispose();
      for (const target of [field, height, paint]) target.dispose();
    },
    sample(size) {
      const small = new WebGLRenderTarget(size, size, {
        type: HalfFloatType,
        depthBuffer: false,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
      });
      const quad = new Mesh(new PlaneGeometry(2, 2));
      quad.frustumCulled = false;
      const copy = pass(
        `precision highp float;
        uniform sampler2D tLayer;
        in vec2 vUv;
        out vec4 outColor;
        void main() { outColor = texture(tLayer, vUv); }`,
        { tLayer: { value: sky.texture } },
      );
      drawPass(renderer, quad, camera, copy, small);
      const pixels = new Uint16Array(size * size * 4);
      renderer.readRenderTargetPixels(small, 0, 0, size, size, pixels);
      copy.dispose();
      quad.geometry.dispose();
      small.dispose();
      return pixels;
    },
    dispose() {
      sky.dispose();
      veil.dispose();
    },
  };
}
