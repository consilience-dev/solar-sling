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
  RGBAFormat,
  RGBFormat,
  type Texture,
  UnsignedInt101111Type,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { BackdropSpec, QualityTier } from '@/contracts';
import type { RenderContext } from '../../core/types';
import type { Parts } from '../../core/views';
import { composeBackdrop, EXTENT } from './compose';
import fieldFrag from './field.glsl?raw';
import finishFrag from './finish.glsl?raw';
import heightFrag from './height.glsl?raw';
import layerFrag from './layer.frag.glsl?raw';
import noiseChunk from './noise2.glsl?raw';
import paintFrag from './paint.glsl?raw';
import paletteChunk from './palette5.glsl?raw';
import { linearStops } from './palettes';
import placeChunk from './place.glsl?raw';
import type { SkySpec } from './place-types';
import quadVert from './quad.vert.glsl?raw';
import subjectsChunk from './subjects.glsl?raw';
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
  /** Strips in which each pass is painted when the work is spread over frames. */
  strips: { field: 1, height: 2, paint: 6, finish: 3, veil: 2 },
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
  /** The same in small steps, for one frame each. Until it has finished the textures are incomplete. */
  painting(): Parts;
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
  ctx.registerChunk('backdropPlace', placeChunk);
  ctx.registerChunk('backdropSubjects', subjectsChunk);
}

function specUniforms(spec: SkySpec): Record<string, IUniform> {
  const c = composeBackdrop(spec);
  const o = c.offsets;
  const { place } = c;
  const { recipe } = place;
  const s = place.subject ?? { x: 0, y: 0, radius: 1, angle: 0, squash: 1 };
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
    uNebula: { value: place.nebulaDensity },
    uStars: { value: place.starDensity },
    uPlace: { value: place.index },
    uCloud: { value: new Vector4(recipe.river, recipe.patches, recipe.bias, recipe.dark) },
    uHeat: { value: recipe.heat },
    uSubject: { value: new Vector4(s.x, s.y, s.radius, s.angle) },
    uSubject2: { value: new Vector2(s.squash, place.variant) },
    uFar: { value: place.farGalaxies.map((g) => new Vector4(g.x, g.y, g.radius, g.angle)) },
    uFarSquash: { value: new Vector3(...place.farGalaxies.map((g) => g.squash)) },
    uFeatures: { value: FEATURES.map((f) => (place.features.includes(f) ? 1 : 0)) },
  };
}

interface TargetOptions {
  /** Sampled later at other scales, so it needs mipmaps. */
  final?: boolean;
  /** Opaque colour in 4 bytes per texel instead of 8. */
  packed?: boolean;
  count?: number;
}

function createTarget(
  w: number,
  h: number,
  { final = false, packed = false, count = 1 }: TargetOptions = {},
): WebGLRenderTarget {
  return new WebGLRenderTarget(w, h, {
    count,
    format: packed ? RGBFormat : RGBAFormat,
    type: packed ? UnsignedInt101111Type : HalfFloatType,
    internalFormat: packed ? 'R11F_G11F_B10F' : null,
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

type PassName = 'field' | 'height' | 'paint' | 'finish' | 'veil' | 'copy';

const FRAGMENTS: Record<PassName, string> = {
  field: fieldFrag,
  height: heightFrag,
  paint: paintFrag,
  finish: finishFrag,
  veil: veilFrag,
  copy: layerFrag,
};

/**
 * Pass materials live as long as their renderer: disposing one also drops its compiled program, and
 * these are the heaviest shaders to compile in the game.
 */
const passes = new WeakMap<WebGLRenderer, Map<PassName, RawShaderMaterial>>();

function passMaterial(
  ctx: RenderContext,
  name: PassName,
  uniforms: Record<string, IUniform>,
): RawShaderMaterial {
  let cache = passes.get(ctx.renderer);
  if (!cache) {
    cache = new Map();
    passes.set(ctx.renderer, cache);
  }
  let material = cache.get(name);
  if (!material) {
    material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: quadVert,
      fragmentShader: ctx.glsl(FRAGMENTS[name]),
      uniforms: Object.fromEntries(Object.keys(uniforms).map((key) => [key, { value: null }])),
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
    cache.set(name, material);
  }
  for (const [key, uniform] of Object.entries(uniforms)) {
    material.uniforms[key]!.value = uniform.value;
  }
  return material;
}

/** Lets go of the baked-in textures, so a cached material does not keep them alive. */
function releaseTextures(material: RawShaderMaterial): void {
  for (const [key, uniform] of Object.entries(material.uniforms)) {
    if (key.startsWith('t')) uniform.value = null;
  }
}

export function createBake(spec: SkySpec, ctx: RenderContext): BackdropBake {
  registerBackdropChunks(ctx);
  const { renderer } = ctx;
  const { w, h } = bakeSize(ctx.quality.tier, renderer.capabilities.maxTextureSize);
  const sky = createTarget(w, h, { final: true, packed: true });
  const veil = createTarget(Math.round(w * TUNING.veilScale), Math.round(h * TUNING.veilScale), {
    final: true,
  });
  const camera = new OrthographicCamera();

  function* painting(): Parts {
    const fieldH = Math.round((TUNING.fieldSize * EXTENT.y) / EXTENT.x);
    const field = createTarget(TUNING.fieldSize, fieldH, { count: 2 });
    const height = createTarget(w, h);
    const paint = createTarget(w, h, { final: true, packed: true });
    const uniforms = {
      ...specUniforms(spec),
      tWarp: { value: field.textures[0]! },
      tMask: { value: field.textures[1]! },
      tHeight: { value: height.texture },
      tPaint: { value: paint.texture },
    };
    const quad = new Mesh(new PlaneGeometry(2, 2));
    quad.frustumCulled = false;
    const steps: Array<[Exclude<PassName, 'copy'>, WebGLRenderTarget]> = [
      ['field', field],
      ['height', height],
      ['paint', paint],
      ['finish', sky],
      ['veil', veil],
    ];
    try {
      for (const [name, target] of steps) {
        const strips = TUNING.strips[name];
        const hasMipmaps = target.texture.generateMipmaps;
        for (let i = 0; i < strips; i++) {
          const from = Math.round((target.height * i) / strips);
          const to = Math.round((target.height * (i + 1)) / strips);
          target.scissorTest = strips > 1;
          target.scissor.set(0, from, target.width, to - from);
          // The smaller levels are made once, after the last strip.
          target.texture.generateMipmaps = hasMipmaps && i === strips - 1;
          const material = passMaterial(ctx, name, uniforms);
          drawPass(renderer, quad, camera, material, target);
          releaseTextures(material);
          yield 'frame';
        }
      }
    } finally {
      quad.geometry.dispose();
      for (const target of [field, height, paint]) target.dispose();
    }
  }

  return {
    sky: sky.texture,
    veil: veil.texture,
    paint() {
      for (const _ of painting());
    },
    painting,
    sample(size) {
      const small = new WebGLRenderTarget(size, size, {
        type: HalfFloatType,
        depthBuffer: false,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
      });
      const quad = new Mesh(new PlaneGeometry(2, 2));
      quad.frustumCulled = false;
      const copy = passMaterial(ctx, 'copy', {
        tLayer: { value: sky.texture },
        uGain: { value: 1 },
      });
      drawPass(renderer, quad, camera, copy, small);
      const pixels = new Uint16Array(size * size * 4);
      renderer.readRenderTargetPixels(small, 0, 0, size, size, pixels);
      releaseTextures(copy);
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
