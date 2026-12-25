import { Color, Group, Matrix3, type Mesh, Vector3 } from 'three';
import type { QualityTier } from '@/contracts';
import { BAKE_ORDER } from '../../core/bakeQueue';
import type { RenderContext } from '../../core/types';
import type { Baking, DeepBaker } from './baker';
import galaxyFrag from './glsl/galaxy.frag.glsl?raw';
import bakeFrag from './glsl/galaxy-bake.frag.glsl?raw';
import patchVert from './glsl/patch.vert.glsl?raw';
import screenVert from './glsl/screen.vert.glsl?raw';
import { BEHIND_STARS, skyMesh } from './parts';

const TUNING = {
  size: { low: 1024, medium: 2048, high: 3072, ultra: 4096 } satisfies Record<QualityTier, number>,
  tiles: [8, 8],
  /** Behind the stars of the sky, in front of its painted glow. */
  order: -950,
  /** One that reaches further from its middle than this, tan, is drawn over the whole screen. */
  small: 0.35,
  gain: 1,
  /** A guess at the time of one tile of the map, ms, and how long a galaxy takes to come out, s. */
  ...{ ms: 1.5, appear: 1.5 },
} as const;

/** What the painting of a galaxy and the drawing of it both know. */
const MAP = {
  /** Half the width of the map, in radii of the disc. */
  REACH: '1.3',
  YOUNG_MOST: '4.0',
  DUST_MOST: '2.5',
  RED_MOST: '2.0',
  PITCH: '0.34',
};
const DEFINES = {
  ...MAP,
  THIN: '0.012',
  DUST: '1.15',
  /** Least pixels between two stars, how many sizes of them there are, and their light. */
  STAR_CELL: '5.0',
  STAR_SIZES: '4',
  STAR_GAIN: '0.5',
  /** Least and most of the fine threads in the light of the arms and in their dust. */
  SILK: 'vec2(0.45, 2.6)',
  SOOT: 'vec2(0.7, 0.8)',
  HIDE: '5.0',
  HEAT: '6500.0',
};

export const GALAXY_COLORS = {
  old: new Color(1.15, 0.8, 0.5),
  young: new Color(0.36, 0.62, 1.35),
  red: new Color(1.3, 0.28, 0.42),
};

/** The painted map of one kind of spiral. Many galaxies can use it, each seen from its own side. */
export class GalaxyMap {
  readonly baking: Baking;
  readonly grain;
  constructor(ctx: RenderContext, baker: DeepBaker, seed: Vector3, detail = 1) {
    const size = Math.round(TUNING.size[ctx.quality.tier] * detail);
    this.grain = baker.grain.texture;
    this.baking = baker.bake({
      ...{ name: 'deep-galaxy', order: BAKE_ORDER.later, ms: TUNING.ms },
      ...{ frag: bakeFrag, width: size, height: size, count: 1, tiles: TUNING.tiles },
      uniforms: { uSize: { value: size }, uSeed: { value: seed } },
      defines: MAP,
    });
  }
}

export interface GalaxyLook {
  /** Unit vector to its heart, world axes. */
  way: Vector3;
  /** Distance in radii of its disc. */
  away: number;
  /** Axis of the disc, a unit vector in world axes, and how far it has turned, rad. */
  pole: Vector3;
  turned: number;
  gain?: number;
}

/** A spiral galaxy, far away or close by. */
export class DeepGalaxy {
  readonly object = new Group();
  /** How far the ship has come from where `look` was seen from, in radii of the disc, world axes. */
  readonly moved = new Vector3();
  /** 0 until its map is there, then it comes out. 1 shows it at once. */
  shown = 0;
  private readonly uniforms;
  private readonly wide: Mesh;
  private readonly patch: Mesh;
  private readonly heart: Vector3;
  private readonly toOwn: Matrix3;

  constructor(
    private readonly ctx: RenderContext,
    private readonly map: GalaxyMap,
    look: GalaxyLook,
  ) {
    const side = new Vector3(1, 0, 0);
    if (Math.abs(look.pole.x) > 0.9) side.set(0, 0, 1);
    const x = side.projectOnPlane(look.pole).normalize().applyAxisAngle(look.pole, look.turned);
    const z = new Vector3().crossVectors(x, look.pole);
    const frame = new Matrix3().set(
      ...([x.x, look.pole.x, z.x] as const),
      ...([x.y, look.pole.y, z.y] as const),
      ...([x.z, look.pole.z, z.z] as const),
    );
    this.toOwn = frame.clone().transpose();
    this.heart = look.way.clone().multiplyScalar(look.away);
    this.uniforms = {
      uMap: { value: map.baking.target.texture },
      uGrain: { value: map.grain },
      uFrame: { value: frame },
      uEye: { value: new Vector3() },
      uFade: { value: 1 },
      uGain: { value: (look.gain ?? 1) * TUNING.gain },
      uPoints: { value: 1 },
      uOld: { value: GALAXY_COLORS.old },
      uYoung: { value: GALAXY_COLORS.young },
      uRed: { value: GALAXY_COLORS.red },
      uWay: { value: new Vector3() },
      uWide: { value: 0 },
    };
    this.wide = skyMesh(
      ctx,
      { vert: screenVert, frag: galaxyFrag },
      this.uniforms,
      DEFINES,
      TUNING.order,
      BEHIND_STARS,
    );
    this.patch = skyMesh(
      ctx,
      { vert: patchVert, frag: galaxyFrag },
      this.uniforms,
      DEFINES,
      TUNING.order,
      BEHIND_STARS,
    );
    this.object.add(this.wide, this.patch);
  }

  update(dt: number, fade = 1): void {
    if (this.map.baking.done) this.shown = Math.min(1, this.shown + dt / TUNING.appear);
    const u = this.uniforms;
    const to = u.uWay.value.copy(this.heart).sub(this.moved);
    const away = to.length();
    u.uEye.value.copy(to).negate().applyMatrix3(this.toOwn);
    to.divideScalar(away);
    const reach = Number(MAP.REACH) / Math.max(away, 1e-3);
    u.uWide.value = reach / Math.sqrt(Math.max(1 - reach * reach, 0.01));
    u.uFade.value = fade * this.shown;
    const isReady = this.map.baking.done && fade > 0;
    // At speed the sky ahead is squeezed too much for a flat window.
    const isSmall = u.uWide.value < TUNING.small && this.ctx.shared.uRelBeta.value < 0.9;
    this.patch.visible = isReady && isSmall;
    this.wide.visible = isReady && !isSmall;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const o of this.object.children as (typeof this.wide)[]) {
      o.geometry.dispose();
      (o.material as { dispose(): void }).dispose();
    }
  }
}
