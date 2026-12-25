import type { Color, PerspectiveCamera, Vector3 } from 'three';
import type { FrameInfo } from '@/contracts';
import { createLightspeed, type Lightspeed } from '../celestial/lightspeed';
import { bowAt, LEVELS } from '../celestial/lightspeed/trip';
import { BAKE_ORDER, type Bake } from '../core/bakeQueue';
import type { RenderContext } from '../core/types';
import { type CrossingMoment, driveAt } from './moment';

/**
 * The bubble of light in a red cloud (../celestial/lightspeed). A burn takes a ship through dozens of levels in a few
 * seconds, and the bubble would be there and gone within one. So it is not shown at the true level, but at one that
 * takes the whole burn to grow, and the brake to shrink again. Everything else in the picture is seen at that level too.
 */
const TUNING = {
  /** Share of the burn, and the level shown then. In the cloud it stays for a moment before the sides go black. */
  burn: [
    [0, 0],
    [0.62, LEVELS.cloud],
    [0.74, LEVELS.cloud],
    [1, LEVELS.black],
  ],
  /** The last level for a ring that goes on closing until it is one point of light. */
  point: 6.6,
  /** One slice of its bake, ms. */
  slice: 3,
  /** The painted sky is left out once this much of it is covered. */
  covered: 0.999,
} as const;

export type BubbleEnd = 'bubble' | 'point';

/** The level that is shown. Both ends of a crossing are at rest, and it changes softly at each row. */
export function bubbleLevel({ seconds, total, burn }: CrossingMoment, end: BubbleEnd): number {
  const rows = TUNING.burn;
  const share = burn > 0 ? Math.min(seconds, total - seconds) / burn : 0;
  if (share <= 0) return 0;
  const last = rows.length - 1;
  const top = end === 'point' ? TUNING.point : rows[last]![1];
  if (share >= 1) return top;
  const i = rows.findIndex(([at]) => at > share);
  const [[from, a], [to, level]] = [rows[i - 1]!, rows[i]!];
  const b = i === last ? top : level;
  const s = (share - from) / (to - from);
  return a + (b - a) * s * s * (3 - 2 * s);
}

export class Bubble {
  private readonly sky: Lightspeed = createLightspeed();
  private readonly bake: Bake;
  readonly object = this.sky.object;

  constructor(private readonly ctx: RenderContext) {
    const { renderer, bakes, quality } = ctx;
    this.sky.setSimple(quality.tier === 'low');
    this.object.visible = false;
    this.object.name = 'light-speed-bubble';
    this.bake = bakes.add({
      ...{ name: 'lightspeed', order: BAKE_ORDER.later, ms: TUNING.slice, isLazy: true },
      meshes: this.sky.bakeMeshes,
      slice: () => this.sky.prepare(renderer),
    });
  }

  /** Paints all of it now, for the loading. Done once, it is there for every later crossing. */
  ready(): void {
    this.bake.finish();
  }

  /** How much of the painted sky it covers at a level, and whether that sky can be left out. */
  static covers(level: number): { share: number; isAll: boolean } {
    const share = bowAt(level).cover;
    return { share, isAll: share > TUNING.covered };
  }

  update(
    level: number,
    moment: CrossingMoment,
    { course, roof, camera }: { course: Vector3; roof: Vector3; camera: PerspectiveCamera },
    { time, dt }: FrameInfo,
  ): void {
    const { sky, ctx } = this;
    // Only if this view was chosen after the loading, or the graphics card has lost it.
    if (level > 0) this.bake.finish();
    const isBraking = moment.seconds > moment.total / 2;
    const push = driveAt(moment) * (isBraking ? -1 : 1);
    camera.updateMatrixWorld();
    const { y: height } = ctx.shared.uResolution.value;
    sky.pixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, height);
    sky.update({ level, push, ahead: course, up: roof, camera, time, dt });
  }

  /** The light from ahead on the hull. */
  static light(level: number, color: Color): number {
    color.setRGB(0.55, 0.76, 1);
    return Bubble.covers(level).share;
  }

  contextRestored(): void {
    this.sky.contextRestored();
    this.bake.again();
  }

  dispose(): void {
    this.bake.cancel();
    this.object.removeFromParent();
    this.sky.dispose();
  }
}
