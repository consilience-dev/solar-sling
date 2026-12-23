import type { CubeTexture, Object3D, PerspectiveCamera } from 'three';
import type { CruiseState, FrameInfo, GameEvent, LegSpec } from '@/contracts';
import type { RenderContext } from '../core/types';

/** Built-in scenery that a layer can take over. */
export type CruiseBuiltin = 'sky' | 'stars' | 'nebulae' | 'clouds';

/** Extra scenery for the 3D flight. Every world material in it must include `<relativity>`. */
export interface CruiseLayer {
  object: Object3D;
  /** Built-ins that this layer replaces. They are then not created at all. */
  readonly replaces?: readonly CruiseBuiltin[];
  /** Called after the camera and the relativity uniforms are set for the frame. */
  update(
    prev: CruiseState,
    curr: CruiseState,
    frame: FrameInfo,
    events: readonly GameEvent[],
  ): void;
  /** Offscreen work, just before the main pass. */
  prepare?(frame: FrameInfo): void;
  /** The sky at rest without its stars, for bodies that bend light. Null until it is baked. */
  readonly restSky?: CubeTexture | null;
  /** Redraw baked textures after a lost context. */
  contextRestored?(): void;
  dispose(): void;
}
/** `camera` is the view's own camera. It is already in place when `update` and `prepare` run. */
export type CruiseLayerFactory = (
  leg: LegSpec,
  ctx: RenderContext,
  camera: PerspectiveCamera,
) => CruiseLayer;

const factories: CruiseLayerFactory[] = [];

/** Call at module load. Returns a function that removes the layer again, for tests and shots. */
export function registerCruiseLayer(factory: CruiseLayerFactory): () => void {
  factories.push(factory);
  return () => {
    const i = factories.indexOf(factory);
    if (i >= 0) factories.splice(i, 1);
  };
}

/** One function per layer, so that a loading view can make them one by one. */
export const cruiseLayerMakers = (
  leg: LegSpec,
  ctx: RenderContext,
  camera: PerspectiveCamera,
): (() => CruiseLayer)[] => factories.map((factory) => () => factory(leg, ctx, camera));
