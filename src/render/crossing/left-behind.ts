import { type Object3D, type PerspectiveCamera, type Scene, Vector3 } from 'three';
import type { FrameInfo } from '@/contracts';
import type { LightInfo } from '../core/types';
import type { CourseBody } from '../momentum/leaving';
import type { CrossingMoment } from './moment';

const TUNING = {
  /** Light speed, cu/s, at 25 km to the cu. */
  light: 299_792.458 / 25,
  /** Beyond this level they are red-shifted out of sight, and so far behind that they are given back. */
  gone: 5,
  /**
   * How much of the true dimming is shown. All of it would put a star out in a third of a second, before anyone has
   * seen it turn red.
   */
  beam: 0.3,
};

/**
 * How far a ship has come, cu, that has pushed evenly from rest for so long and now has this level. Along the straight
 * way it is c k (cosh r - 1), with r its rapidity and k the time in which that grows by 1.
 */
export function wayGone(seconds: number, level: number): number {
  const r = level * Math.LN2;
  if (r <= 0 || seconds <= 0) return 0;
  // cosh r - 1, without taking two nearly equal numbers from each other.
  return (TUNING.light * seconds * 2 * Math.sinh(r / 2) ** 2) / r;
}

/** The star and the big bodies of the system that a ship leaves. They are the flight's own, on loan. */
export class LeftBehind {
  private taken: { body: CourseBody; home: Object3D | null }[] = [];
  private readonly back = new Vector3();

  constructor(private readonly scene: Scene) {}

  take(bodies: readonly CourseBody[]): void {
    this.giveBack();
    this.taken = bodies.map((body) => ({ body, home: body.object.parent }));
    for (const { body } of this.taken) this.scene.add(body.object);
  }

  giveBack(): void {
    for (const { body, home } of this.taken) {
      body.leave(null);
      if (home) home.add(body.object);
      else body.object.removeFromParent();
    }
    this.taken = [];
  }

  /** Call when the camera is in its place. */
  update(
    { seconds, level, burn }: CrossingMoment,
    course: Vector3,
    beta: number,
    camera: PerspectiveCamera,
    { time, dt }: FrameInfo,
  ): void {
    if (this.taken.length === 0) return;
    if (level > TUNING.gone || seconds > burn) {
      this.giveBack();
      return;
    }
    this.back.copy(course).multiplyScalar(-wayGone(seconds, level));
    for (const { body } of this.taken) {
      body.leave(this.back, beta, TUNING.beam);
      body.update(camera, time, dt);
    }
  }

  /** The strongest of their lights on the ship. */
  lightOn(ship: Vector3): LightInfo | undefined {
    let most: LightInfo | undefined;
    for (const { body } of this.taken) {
      const light = body.lightOn?.(ship);
      if (light && light.intensity > (most?.intensity ?? 0)) most = light;
    }
    return most;
  }
}
