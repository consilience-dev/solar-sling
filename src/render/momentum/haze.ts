import { type PerspectiveCamera, type Texture, Vector2, Vector3 } from 'three';
import { registerPostFilter } from '../post/chain';
import { FullscreenPass } from '../post/fullscreen';
import type { PostFilterFactory } from '../post/params';
import hazeFrag from './glsl/haze.frag.glsl?raw';
import type { FlightPose } from './pose';

/**
 * The field bends light where it pushes: a tremble like hot air behind a dodge, and one lens that runs outward from
 * a stall. It moves the picture by a few hundredths of its height for a moment, so that rocks stay where the eye has them.
 */
const TUNING = {
  dodge: { seconds: 0.5, reach: 0.5 },
  stall: { seconds: 0.5, radius: 0.36, width: 0.075 },
  /** How far a point of the picture moves at most, for each, in picture heights. */
  bend: [0.01, 0.045] as const,
  /** Radius of the ship, cu. */
  ship: 4,
};

const uniforms = {
  tWorld: { value: null as Texture | null },
  uAspect: { value: 1 },
  uTime: { value: 0 },
  uCenter: { value: new Vector2(0.5, 0.5) },
  uJet: { value: new Vector3() },
  uBubble: { value: new Vector2() },
  uSize: { value: 0.1 },
};
/** One frame is drawn through the filter without any effect after a start, so that no dodge has to wait for it. */
let warm = false;

export const hazeIsOn = (): boolean =>
  warm || uniforms.uJet.value.z > 0 || uniforms.uBubble.value.y > 0;

const createHaze: PostFilterFactory = (ctx) => {
  const { dodge, stall, bend } = TUNING;
  const float = (x: number) => x.toFixed(5);
  const pass = new FullscreenPass(ctx.glsl(hazeFrag), uniforms, {
    defines: {
      ...{ REACH: float(dodge.reach), WIDTH: float(stall.width) },
      BEND: `vec2(${bend.map(float).join(', ')})`,
    },
  });
  return {
    id: 'haze',
    enabled: hazeIsOn,
    setSize() {},
    render({ renderer, source, target, width, height }) {
      uniforms.tWorld.value = source;
      uniforms.uAspect.value = width / height;
      pass.render(renderer, target);
      warm = false;
    },
    dispose: () => pass.dispose(),
  };
};
registerPostFilter(createHaze);

export class Haze {
  private jet = 0;
  private bubble = 0;
  /** Where a dodge pushes the ship. The air trembles on the other side. */
  private readonly push = new Vector3();
  private readonly at = new Vector3();
  private readonly to = new Vector3();

  /** For a new flight. */
  reset(): void {
    this.clear();
    warm = true;
  }

  dodge(way: Vector3): void {
    this.push.copy(way).normalize();
    this.jet = 1;
  }
  stall(): void {
    this.bubble = 1;
  }

  /** `strength` is the player's own choice of how much the picture may shake, 0 to 1. */
  update(
    { position }: FlightPose,
    camera: PerspectiveCamera,
    time: number,
    dt: number,
    strength: number,
  ): void {
    const { dodge, stall, ship } = TUNING;
    const { at, to } = this;
    this.jet = Math.max(0, this.jet - dt / dodge.seconds);
    this.bubble = Math.max(0, this.bubble - dt / stall.seconds);
    const { uTime, uCenter, uJet, uBubble, uSize } = uniforms;
    uTime.value = time;
    const away = position.distanceTo(camera.position);
    uSize.value = ship / (2 * away * Math.tan((camera.fov * Math.PI) / 360));
    at.copy(position).project(camera);
    uCenter.value.set(0.5 + 0.5 * at.x, 0.5 + 0.5 * at.y);
    // Seen along the push there is no way on the picture for it to go, and it fades.
    to.copy(this.push).negate().transformDirection(camera.matrixWorldInverse);
    const flat = Math.hypot(to.x, to.y);
    const along = flat > 1e-3 ? flat : 1;
    uJet.value.set(to.x / along, to.y / along, this.jet * Math.min(1, 2 * flat) * strength);
    const gone = 1 - this.bubble;
    uBubble.value.set(stall.radius * Math.sqrt(gone), this.bubble > 0 ? this.bubble * strength : 0);
  }

  /** Nothing of it stays for the next flight or another view. */
  clear(): void {
    this.jet = this.bubble = 0;
    uniforms.uJet.value.z = uniforms.uBubble.value.y = 0;
    warm = false;
  }
}
