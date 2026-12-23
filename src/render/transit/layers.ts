import type { Object3D } from 'three';
import type { FrameInfo, GameEvent, SystemSpec, TransitState } from '@/contracts';
import type { RenderContext } from '../core/types';

/**
 * An add-on drawn inside the Transit stage (hazards, fields). `object` joins the Transit scene:
 * sim (x, y) is world (x, y, 0), +z faces the camera, and drawing order follows LAYER_Z.
 * Meshes on layer 0 go through bloom and tonemapping. Pass crisp gameplay marks through `toOverlay`.
 */
export interface TransitLayer {
  object: Object3D;
  update(
    prev: TransitState,
    curr: TransitState,
    frame: FrameInfo,
    events: readonly GameEvent[],
  ): void;
  dispose(): void;
}
export type TransitLayerFactory = (spec: SystemSpec, ctx: RenderContext) => TransitLayer;

/** World z of each depth slot, back to front. The camera looks down from above all of them. */
export const LAYER_Z = {
  backdrop: -400,
  fields: -60,
  /** The dark pool under the ship. It dims the sky and the fields, never a planet or a hazard. */
  shade: -30,
  bodies: 0,
  hazards: 60,
  ship: 100,
} as const;

const factories = new Set<TransitLayerFactory>();

/** Adds a layer to every stage loaded from now on. Returns a function that removes it again. */
export function registerTransitLayer(factory: TransitLayerFactory): () => void {
  factories.add(factory);
  return () => {
    factories.delete(factory);
  };
}

export function createTransitLayers(spec: SystemSpec, ctx: RenderContext): TransitLayer[] {
  return [...factories].map((make) => make(spec, ctx));
}
