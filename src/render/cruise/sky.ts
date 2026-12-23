import {
  Color,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  Vector3,
  WebGLCubeRenderTarget,
} from 'three';
import type { CruiseBackdrop, QualityTier } from '@/contracts';
import { makeRng } from '@/core/prng';
import { PALETTES } from '../core/palettes';
import type { RenderContext } from '../core/types';
import { GAS_LUT_DEFINES, makeGasLUT } from './gas';
import vert from './glsl/fullscreen.vert.glsl?raw';
import frag from './glsl/sky.frag.glsl?raw';
import bakeFrag from './glsl/sky-bake.frag.glsl?raw';

const TUNING = {
  faceSize: { low: 256, medium: 512, high: 768, ultra: 1024 } satisfies Record<QualityTier, number>,
  seedSpread: 60,
  /** Radius of the galactic bulge, ly, and the limits of its angular size, rad. */
  bulgeLy: 5500,
  bulgeRange: [0.16, 0.75] as const,
};

const DEFINES = {
  STARLIGHT: '0.12',
  // Old, dust-reddened stars, so the core still looks golden when blue-shifted.
  STARLIGHT_K: '2700.0',
  DUST: '0.42',
  /** Dust along the way takes out the blue. */
  REDDENING: 'vec3(1.0, 0.8, 0.5)',
  DUST_K: '9000.0',
  GAS: '0.36',
  FLOOR: '1.6',
};

/** Columns take (s, t, 1) on a cube face to a direction, in OpenGL's face order. */
const FACES = [
  [0, 0, -1, 0, -1, 0, 1, 0, 0],
  [0, 0, 1, 0, -1, 0, -1, 0, 0],
  [1, 0, 0, 0, 0, 1, 0, 1, 0],
  [1, 0, 0, 0, 0, -1, 0, -1, 0],
  [1, 0, 0, 0, -1, 0, 0, 0, 1],
  [-1, 0, 0, 0, -1, 0, 0, 0, -1],
] as const;

/**
 * Milky Way, gas and dust seen from inside. Painted once per leg into a cube map at rest;
 * aberration and Doppler shift are applied per pixel. A layer can replace it.
 */
export class CruiseSky {
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly gas = makeGasLUT();
  private readonly target: WebGLCubeRenderTarget;
  private readonly bakeMaterial: ShaderMaterial;
  private readonly dark: readonly [Color, Color];
  private readonly light: readonly [Color, Color];
  private readonly deep: readonly [Color, Color];

  constructor(
    private readonly ctx: RenderContext,
    backdrop: CruiseBackdrop,
  ) {
    this.target = new WebGLCubeRenderTarget(TUNING.faceSize[ctx.quality.tier], {
      format: RGBAFormat,
      type: HalfFloatType,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    });
    const rng = makeRng(backdrop.seed).fork('cruise-sky');
    const spread = TUNING.seedSpread;
    const radius = Math.max(1, 0.5 * (backdrop.radiusLyFrom + backdrop.radiusLyTo));
    const [lo, hi] = TUNING.bulgeRange;
    this.bakeMaterial = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader:
        'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: ctx.glsl(bakeFrag),
      uniforms: {
        uFace: { value: new Matrix3() },
        uSeed: {
          value: new Vector3(rng.range(0, spread), rng.range(0, spread), rng.range(0, spread)),
        },
        uBulge: { value: Math.min(hi, Math.max(lo, Math.atan(TUNING.bulgeLy / radius))) },
        uStarDensity: { value: backdrop.starDensity },
      },
      depthTest: false,
      depthWrite: false,
    });
    const from = PALETTES[backdrop.paletteFrom];
    const to = PALETTES[backdrop.paletteTo];
    this.deep = [from[0]!, to[0]!];
    this.dark = [from[1]!, to[1]!];
    this.light = [from[2]!, to[2]!];
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: vert,
      fragmentShader: ctx.glsl(frag),
      uniforms: {
        ...ctx.shared,
        uSky: { value: this.target.texture },
        uDeep: { value: new Color() },
        uDustDark: { value: new Color() },
        uDustLight: { value: new Color() },
        uGas: { value: this.gas },
      },
      defines: { ...DEFINES, ...GAS_LUT_DEFINES },
      depthTest: false,
      depthWrite: false,
    });
    this.object = new Mesh(new PlaneGeometry(2, 2), material);
    this.object.name = 'cruise-sky';
    this.object.frustumCulled = false;
    this.object.renderOrder = -1000;
    this.bake();
    this.update(0);
  }

  /** Paints the cube map. Also needed after a lost context. */
  bake(): void {
    const { renderer } = this.ctx;
    const quad = new Mesh(new PlaneGeometry(2, 2), this.bakeMaterial);
    quad.frustumCulled = false;
    const camera = new OrthographicCamera();
    const before = renderer.getRenderTarget();
    FACES.forEach((face, i) => {
      (this.bakeMaterial.uniforms.uFace!.value as Matrix3).fromArray([...face]);
      renderer.setRenderTarget(this.target, i);
      renderer.render(quad, camera);
    });
    renderer.setRenderTarget(before);
    quad.geometry.dispose();
  }

  /** `progress` along the leg blends from the palette of one region to the next. */
  update(progress: number): void {
    const u = this.object.material.uniforms;
    (u.uDeep!.value as Color).lerpColors(this.deep[0], this.deep[1], progress);
    (u.uDustDark!.value as Color).lerpColors(this.dark[0], this.dark[1], progress);
    (u.uDustLight!.value as Color).lerpColors(this.light[0], this.light[1], progress);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
    this.bakeMaterial.dispose();
    this.target.dispose();
    this.gas.dispose();
  }
}
