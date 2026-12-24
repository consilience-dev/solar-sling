import {
  type CubeTexture,
  HalfFloatType,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { type BlackHoleVisual, type BodySpec, DT } from '@/contracts';
import { type BlackHoleView, createBlackHoleView } from '../bodies/blackhole';
import { SHADOW_RADIUS } from '../bodies/blackhole/geodesic';
import type { RenderContext } from '../core/types';
import type { CruiseLayer } from '../cruise/layers';
import { drawnRadius, type Reach, seenDistance } from './distance';
import { makeCap } from './world';

const TUNING = {
  /** Gas that glows from here to there, in horizon radii, and how hot it is at its inner edge, K. */
  gas: { inner: 3, outer: 8, tempK: 12_000 },
  spin: 0.5,
  /** Seconds for a turn of the gas, counted at one horizon radius. Kepler makes it 5.2 times as long at the inner edge. */
  orbitSeconds: 26,
  /** Light crosses so many cu in a second: 1 cu is 25 km on a map to scale. */
  light: 11_992,
};

export interface HoleSpec {
  position: Vector3;
  /** Of the horizon, cu. The dark disc in the sky is 2.6 times as large. */
  radius: number;
  seed: number;
  reach: Reach;
  /** Unit vector the glowing gas turns about. */
  axis: Vector3;
}

/**
 * Seconds for a turn of the gas at one horizon radius. Never less than the true time, 2 pi sqrt(2) times what light takes
 * for one horizon radius, or the gas of a very large hole would seem to outrun light.
 */
export const orbitSeconds = (radius: number): number =>
  Math.max(TUNING.orbitSeconds, (2 * Math.PI * Math.SQRT2 * radius) / TUNING.light);

/** Half the angle the dark disc covers in the sky, rad, for an eye at rest outside 1.5 horizon radii. */
export function shadowAngle(distance: number, radius: number, reach: Reach): number {
  const far = Math.max(1.5, seenDistance(distance, radius, reach) / radius);
  return Math.asin(Math.min(1, (SHADOW_RADIUS * Math.sqrt(1 - 1 / far)) / far));
}

/**
 * A large black hole in the flight. Like `World` it is one thing at every distance: the way of the light is worked out
 * for each pixel, from a point of light far away to gas and bent sky all round the ship.
 */
export class HeavyHole {
  readonly object: BlackHoleView['object'];
  private readonly view: BlackHoleView;
  private readonly cap = makeCap();
  private readonly eye = new Vector3();
  /** The sky of this frame and nothing else, for the hole to bend. */
  private readonly behind = new WebGLRenderTarget(2, 2, {
    type: HalfFloatType,
    depthBuffer: false,
  });
  private restSky: CubeTexture | null = null;

  constructor(
    private readonly ctx: RenderContext,
    readonly spec: HoleSpec,
  ) {
    const { radius, seed, axis, position } = spec;
    const { inner, outer, tempK } = TUNING.gas;
    const visual: BlackHoleVisual = {
      ...{ type: 'blackHole', horizonRadius: radius, spin: TUNING.spin, jets: false, seed },
      disk: { inner: inner * radius, outer: outer * radius, tempK },
    };
    const near = {
      cap: this.cap,
      frame: () => this.behind.texture,
      sky: () => this.restSky,
      orbitSeconds: orbitSeconds(radius),
    };
    this.view = createBlackHoleView({ radius } as BodySpec, visual, ctx, near);
    this.object = this.view.object;
    this.object.position.copy(position);
    this.object.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), axis));
  }

  /** Call after the camera has its place. */
  update(camera: PerspectiveCamera, time: number, dt = DT): void {
    const { position, radius, reach } = this.spec;
    const distance = this.eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(position);
    this.view.update(
      { time, dt, lights: [], camera, modeBlend: 1 },
      drawnRadius(distance, radius, reach),
    );
  }

  /** Offscreen work, just before the main pass and after that of the layers. `sky` is all that is far behind. */
  prepare(sky: readonly CruiseLayer[], camera: PerspectiveCamera): void {
    const { renderer, shared } = this.ctx;
    const { x, y } = shared.uResolution.value;
    if (this.behind.width !== x || this.behind.height !== y) this.behind.setSize(x, y);
    this.restSky = sky.find((layer) => layer.restSky)?.restSky ?? null;
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.setRenderTarget(this.behind);
    renderer.clear();
    renderer.autoClear = false;
    for (const { object } of sky) renderer.render(object, camera);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
  }

  dispose(): void {
    this.behind.dispose();
    this.object.removeFromParent();
    this.view.dispose();
    this.cap.dispose();
  }
}
