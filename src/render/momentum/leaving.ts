import type { IUniform, Object3D, PerspectiveCamera, Vector3 } from 'three';
import type { LightInfo, RenderContext, SharedUniforms } from '../core/types';

/**
 * A big body of a course that another view can take over, as the crossing does at the gate. While the ship flies the
 * course it stands where it is hit, in its own colours. When the ship leaves it falls behind and is seen as it would be.
 */
export interface CourseBody {
  readonly object: Object3D;
  /** Draws it `back` from its place, as a ship at this share of light speed sees it. Null puts it back. */
  leave(back: Vector3 | null, beta?: number, beam?: number): void;
  update(camera: PerspectiveCamera, time: number, dt: number): void;
  lightOn?(ship: Vector3): LightInfo | undefined;
}

type Own = 'uRelBeta' | 'uRelGamma' | 'uRelBeam';

/** A context for things that keep out of the view's own relativity, and the way to give them some. */
export function bodyContext(ctx: RenderContext): {
  ctx: RenderContext;
  move(beta: number, beam: number): void;
} {
  const own: Record<Own, IUniform<number>> = {
    ...{ uRelBeta: { value: 0 }, uRelGamma: { value: 1 }, uRelBeam: { value: 1 } },
  };
  return {
    ctx: { ...ctx, shared: { ...ctx.shared, ...own } as SharedUniforms },
    move(beta, beam) {
      own.uRelBeta.value = beta;
      own.uRelGamma.value = 1 / Math.sqrt(1 - beta * beta);
      own.uRelBeam.value = beam;
    },
  };
}
