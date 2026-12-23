import type { Object3D } from 'three';

/**
 * Objects on this layer are drawn after tonemapping, at full canvas resolution, always in front of
 * the world and untouched by bloom and the painterly filter. Colours come out exactly as authored.
 * Push a colour above 1 to make it glow: the hue stays, the excess becomes the glow.
 */
export const OVERLAY_LAYER = 1;

/** Moves an object and all its current children to the overlay layer. Returns the object. */
export function toOverlay<T extends Object3D>(object: T): T {
  object.traverse((o) => o.layers.set(OVERLAY_LAYER));
  return object;
}
