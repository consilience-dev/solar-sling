import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  GLSL3,
  type IUniform,
  Points,
  ShaderMaterial,
} from 'three';
import type { CruiseBackdrop } from '@/contracts';
import { makeRng } from '@/core/prng';
import { TIERS } from '../core/quality';
import type { RenderContext } from '../core/types';
import frag from './glsl/stars.frag.glsl?raw';
import vert from './glsl/stars.vert.glsl?raw';

const TUNING = {
  /** Share of stars near enough to slide past. The rest only turn with the sky. */
  nearShare: 0.4,
  minK: 2800,
  maxK: 28_000,
  /** Above 1 favours cool stars. */
  coolBias: 1.9,
  /** Share and flux range of each class: tiny, medium, bright (art bible §2 rule 5). */
  classes: [
    { share: 0.9, lo: 0.02, hi: 0.2 },
    { share: 0.09, lo: 0.25, hi: 1.1 },
    { share: 0.01, lo: 2, hi: 7 },
  ],
  /** Share of far stars gathered toward the galactic plane, and how tightly. */
  planeShare: 0.5,
  planeWidth: 0.22,
  /** Star count at density 0, relative to the tier's budget, which density 1 uses in full. */
  sparse: 0.6,
  referenceHeight: 1080,
};

const DEFINES = {
  FAR_DISTANCE: '20000.0',
  BOX: '2400.0',
  NEAR_REFERENCE: '700.0',
  NEAR_MAX_GAIN: '12.0',
  SIZE_MIN: '4.5',
  SIZE_GAIN: '10.0',
  SIZE_MAX: '54.0',
  CORE_PX: '1.15',
  HALO: '0.055',
  GLINT_FROM: '3.0',
  CUTOFF: '0.004',
};

/** Point stars with temperature colours: a far shell and a near field with parallax. One draw call. */
export class CruiseStars {
  readonly object: Points<BufferGeometry, ShaderMaterial>;
  private readonly pixelScale: IUniform<number> = { value: 1 };

  constructor(
    private readonly ctx: RenderContext,
    backdrop: CruiseBackdrop,
  ) {
    const density = TUNING.sparse + (1 - TUNING.sparse) * backdrop.starDensity;
    const count = Math.round(TIERS[ctx.quality.tier].pointStars * density);
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: ctx.glsl(vert),
      fragmentShader: frag,
      uniforms: { ...ctx.shared, uPixelScale: this.pixelScale },
      defines: DEFINES,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.object = new Points(starGeometry(count, backdrop.seed), material);
    this.object.name = 'cruise-stars';
    this.object.frustumCulled = false;
    this.object.renderOrder = -900;
  }

  update(): void {
    this.pixelScale.value = this.ctx.shared.uResolution.value.y / TUNING.referenceHeight;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}

function starGeometry(count: number, seed: number): BufferGeometry {
  const rng = makeRng(seed).fork('cruise-stars');
  const { minK, maxK, coolBias, classes, nearShare, planeShare, planeWidth } = TUNING;
  const shares = classes.map((c) => c.share);
  const star = new Float32Array(count * 3);
  const light = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const near = rng.chance(nearShare);
    if (near) {
      star.set([rng.float(), rng.float(), rng.float()], i * 3);
    } else {
      const inPlane = rng.chance(planeShare);
      const y = inPlane ? Math.min(1, Math.max(-1, rng.normal(0, planeWidth))) : rng.range(-1, 1);
      const a = rng.range(0, 2 * Math.PI);
      const s = Math.sqrt(1 - y * y);
      star.set([s * Math.cos(a), y, s * Math.sin(a)], i * 3);
    }
    const { lo, hi } = classes[rng.weighted(shares)]!;
    const tempK = minK * (maxK / minK) ** (rng.float() ** coolBias);
    light.set([tempK, rng.range(lo, hi), near ? 1 : 0], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('aStar', new Float32BufferAttribute(star, 3));
  geometry.setAttribute('aLight', new Float32BufferAttribute(light, 3));
  return geometry;
}
