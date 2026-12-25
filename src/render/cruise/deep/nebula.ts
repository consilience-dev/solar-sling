import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  GLSL3,
  Group,
  Matrix3,
  OneFactor,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { QualityTier } from '@/contracts';
import { makeRng } from '@/core/prng';
import { BAKE_ORDER } from '../../core/bakeQueue';
import type { RenderContext } from '../../core/types';
import type { Baking, DeepBaker } from './baker';
import nebulaFrag from './glsl/nebula.frag.glsl?raw';
import bakeFrag from './glsl/nebula-bake.frag.glsl?raw';
import screenVert from './glsl/screen.vert.glsl?raw';
import sparksFrag from './glsl/sparks.frag.glsl?raw';
import sparksVert from './glsl/sparks.vert.glsl?raw';
import { frameAt, OVER, skyMesh } from './parts';

export type NebulaKind = 'cloud' | 'ring';

const TUNING = {
  kinds: {
    // Half its width and height as angles, rad; half its depth; the size of its picture on the `high` tier.
    cloud: { reach: [1.02, 0.87], depth: 1.1, size: [2048, 1744], tiles: [16, 16], gain: 1 },
    ring: { reach: [0.6, 0.6], depth: 1.2, size: [1536, 1536], tiles: [12, 12], gain: 1 },
  },
  scale: { low: 0.375, medium: 0.625, high: 1, ultra: 1.25 } satisfies Record<QualityTier, number>,
  /** Before the stars of the sky, which are at -900, so that dust hides them. */
  order: -850,
  referenceHeight: 1080,
  /** A guess at the time of one tile, ms, and how long it takes to come out, s. */
  ...{ ms: 2.5, appear: 1.5 },
  cluster: { stars: 34, spread: 0.17, at: [0.08, 0.128, 0.0] },
} as const;

const DEFINES = {
  LIGHT_MOST: '3.0',
  /** Distances of the slabs: the far ones slide less. */
  DEPTHS: 'vec3(0.74, 1.0, 1.35)',
  GRAIN: '0.55',
  GRAIN_SCALE: '3.1',
  DRIFT: '0.02',
  /** Where the shell of a ring ends and its fringe is combed, and the least and the most of the threads on each. */
  RIM: 'vec2(0.2, 0.27)',
  /** How far the gas bends the threads of a ring. */
  BENT: '0.07',
  VEINS: 'vec2(0.6, 0.95)',
  COMB: 'vec2(0.28, 2.5)',
  /** Of the light, K, for what speed does to it. */
  HEAT: '8000.0',
};

export interface NebulaLook {
  kind: NebulaKind;
  seed: number;
  /** Unit vector to its middle, world axes, and how it is turned, rad. */
  way: Vector3;
  tilt: number;
  hot: Color;
  warm: Color;
  cool: Color;
  ember: Color;
  /** Share of the full size of its picture. Absent = 1. */
  detail?: number;
}

/** The colours of pictures 11 and 12. */
export const NEBULA_COLORS = {
  cloud: {
    hot: new Color(0.2, 0.85, 1.05),
    warm: new Color(1.25, 0.32, 0.42),
    cool: new Color(0.55, 0.12, 0.75),
    ember: new Color(1.15, 0.42, 0.26),
  },
  ring: {
    hot: new Color(0.1, 0.62, 1.25),
    warm: new Color(0.95, 0.35, 0.3),
    cool: new Color(0.1, 0.22, 0.85),
    ember: new Color(1, 0.5, 0.2),
  },
} satisfies Record<NebulaKind, Pick<NebulaLook, 'hot' | 'warm' | 'cool' | 'ember'>>;

/** A cloud of gas in the far sky: painted once in three slabs, which slide against each other as the ship moves. */
export class DeepNebula {
  readonly object = new Group();
  /** The ship, in the cloud's own axes (right, up, forward). The cloud is 1 away and about 1 deep. */
  readonly eye = new Vector3();
  private readonly baking: Baking;
  /** It comes out slowly once it is painted. */
  private shown = 0;
  private readonly uniforms;
  private readonly sparks: Points<BufferGeometry, ShaderMaterial>;

  constructor(
    private readonly ctx: RenderContext,
    baker: DeepBaker,
    look: NebulaLook,
    order: number = BAKE_ORDER.sky,
  ) {
    const kind = TUNING.kinds[look.kind];
    const scale = TUNING.scale[ctx.quality.tier] * (look.detail ?? 1);
    const [width, height] = kind.size.map((s) => Math.round(s * scale)) as [number, number];
    const rng = makeRng(look.seed).fork('deep-nebula');
    // Seed 0 is the picture that PG picked.
    const place = () => (look.seed === 0 ? 0 : rng.range(0, 40));
    this.baking = baker.bake({
      ...{ name: `deep-${look.kind}`, order, ms: TUNING.ms },
      ...{ frag: bakeFrag, width, height, count: 3, tiles: kind.tiles },
      uniforms: {
        uSize: { value: new Vector2(width, height) },
        uReach: { value: new Vector2(...kind.reach) },
        uSeed: { value: new Vector3(place(), place(), place()) },
        uHot: { value: look.hot },
        uWarm: { value: look.warm },
        uCool: { value: look.cool },
        uEmber: { value: look.ember },
      },
      defines: {
        LIGHT_MOST: DEFINES.LIGHT_MOST,
        DEPTH: kind.depth.toFixed(2),
        ...(look.kind === 'ring' ? { RING: '' } : {}),
      },
    });
    const [near, mid, far] = this.baking.target.textures;
    this.uniforms = {
      uNear: { value: near },
      uMid: { value: mid },
      uFar: { value: far },
      uGrain: { value: baker.grain.texture },
      uFrame: { value: frameAt(look.way, look.tilt, new Matrix3()) },
      uReach: { value: new Vector2(...kind.reach) },
      uEye: { value: this.eye },
      uTime: { value: 0 },
      uFade: { value: 1 },
      uGain: { value: kind.gain },
      uScale: { value: 1 },
    };
    const mesh = skyMesh(
      ctx,
      { vert: screenVert, frag: nebulaFrag },
      this.uniforms,
      { ...DEFINES, ...(look.kind === 'ring' ? { RING: '' } : {}) },
      TUNING.order,
    );
    mesh.name = 'deep-nebula';
    this.sparks = this.makeSparks(look);
    this.object.add(mesh, this.sparks);
    this.object.visible = false;
  }

  /** The young stars in the hollow of a cloud, or the old one that threw off a ring. */
  private makeSparks(look: NebulaLook): Points<BufferGeometry, ShaderMaterial> {
    const { stars, spread, at } = TUNING.cluster;
    const rng = makeRng(look.seed).fork('deep-sparks');
    const spark: number[] = [];
    const tint: number[] = [];
    if (look.kind === 'ring') {
      spark.push(0, 0, 1, 7);
      tint.push(0.75, 0.9, 1.15);
    } else
      for (let i = 0; i < stars; i++) {
        const far = spread * Math.sqrt(rng.float());
        const v = new Vector3(rng.normal(), rng.normal(), 0.6 * rng.normal()).normalize();
        const bright = 0.25 + 5 * rng.float() ** 5;
        spark.push(at[0] + v.x * far, at[1] + v.y * far, 1 + v.z * far, bright);
        tint.push(0.72 + 0.2 * rng.float(), 0.88, 1.12);
      }
    const geometry = new BufferGeometry();
    geometry.setAttribute('aSpark', new Float32BufferAttribute(spark, 4));
    geometry.setAttribute('aTint', new Float32BufferAttribute(tint, 3));
    geometry.setDrawRange(0, spark.length / 4);
    const points = new Points(
      geometry,
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: this.ctx.glsl(sparksVert),
        fragmentShader: sparksFrag,
        uniforms: { ...this.ctx.shared, ...this.uniforms },
        ...OVER,
        blendDst: OneFactor,
      }),
    );
    points.frustumCulled = false;
    points.renderOrder = TUNING.order + 1;
    return points;
  }

  get isReady(): boolean {
    return this.baking.done;
  }
  want(): void {
    this.baking.want();
  }
  /** Paints the rest of it now, and shows it at once. */
  finish(): void {
    this.baking.finish();
    this.shown = 1;
  }
  restart(): void {
    this.baking.restart();
  }

  /** `dt` in s. */
  update(time: number, dt: number, fade = 1): void {
    if (this.isReady) this.shown = Math.min(1, this.shown + dt / TUNING.appear);
    this.uniforms.uTime.value = time;
    this.uniforms.uFade.value = fade * this.shown;
    this.uniforms.uScale.value = this.ctx.shared.uResolution.value.y / TUNING.referenceHeight;
    this.object.visible = this.isReady && fade > 0;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.baking.dispose();
    for (const o of this.object.children as (typeof this.sparks)[]) {
      o.geometry.dispose();
      o.material.dispose();
    }
  }
}
