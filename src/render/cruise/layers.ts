import type { Object3D } from 'three';
import type { CruiseState, FrameInfo, GameEvent, LegSpec } from '@/contracts';
import type { RenderContext } from '../core/types';

/** Built-in scenery that a layer can take over. */
export type CruiseBuiltin = 'sky' | 'stars' | 'nebulae';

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
  /** Redraw baked textures after a lost context. */
  contextRestored?(): void;
  dispose(): void;
}
export type CruiseLayerFactory = (leg: LegSpec, ctx: RenderContext) => CruiseLayer;

const factories: CruiseLayerFactory[] = [];

/** Call at module load. Returns a function that removes the layer again, for tests and shots. */
export function registerCruiseLayer(factory: CruiseLayerFactory): () => void {
  factories.push(factory);
  return () => {
    const i = factories.indexOf(factory);
    if (i >= 0) factories.splice(i, 1);
  };
}

export const createCruiseLayers = (leg: LegSpec, ctx: RenderContext): CruiseLayer[] =>
  factories.map((factory) => factory(leg, ctx));
