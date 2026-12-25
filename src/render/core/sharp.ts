import {
  AdditiveBlending,
  AlwaysStencilFunc,
  type Camera,
  EqualStencilFunc,
  KeepStencilOp,
  type Material,
  type Object3D,
  ReplaceStencilOp,
} from 'three';
import { OVERLAY_LAYER } from './overlay';

/**
 * What is drawn at the full resolution of the screen, whatever the world is drawn at: the eye judges how sharp a
 * picture is by the ship and the stars. `post/sharp-pass.ts` draws it and `post/output.glsl` lays it over the world.
 */
export const STAR_LAYER = 2;
export const SHARP_LAYER = 3;
/** Objects on it are in the world too. They are drawn once more over the ship, where they are in front of it. */
export const FRONT_LAYER = 4;

const TUNING = { hullMark: 1 };

/** Where in the scene something sharp is, so that only that part of the screen is drawn. */
export interface SharpBounds {
  /** Its place in the world is the middle. */
  middle: Object3D;
  /** Everything sharp of it is within this distance, world units. */
  reach: number;
}

const materialsOf = (o: Object3D): Material[] => {
  const { material } = o as { material?: Material | Material[] };
  return material ? [material].flat() : [];
};

/** Light that is only added. Glass is additive too, but it mirrors its surroundings, which should be sharp. */
const isGlow = (m: Material) =>
  m.transparent && m.blending === AdditiveBlending && !('metalness' in m);

/**
 * Point stars: anything endlessly far that only adds light. They are hidden by the alpha of the world's picture, so
 * their shader has to include `<star-cover>` and multiply by `starCover()`. Returns the object.
 */
export function toStars<T extends Object3D>(object: T): T {
  object.traverse((o) => o.layers.set(STAR_LAYER));
  return object;
}

/**
 * Draws an object and all its current children sharp. Things that touch it or fly near it go through `toFront`. Glow
 * among the children does so by itself. Returns the object.
 */
export function toSharp<T extends Object3D>(object: T, bounds: SharpBounds): T {
  object.userData.sharp = bounds;
  object.traverse((o) => {
    const materials = materialsOf(o);
    if (materials.length === 0 || o.layers.isEnabled(OVERLAY_LAYER)) return;
    if (materials.every(isGlow)) return void toFront(o);
    o.layers.set(SHARP_LAYER);
    // The hull leaves a mark, and what comes in front is drawn only where the mark is.
    for (const m of materials) {
      if (m.transparent) continue;
      m.stencilWrite = true;
      m.stencilRef = TUNING.hullMark;
      m.stencilFunc = AlwaysStencilFunc;
      m.stencilZPass = ReplaceStencilOp;
    }
  });
  return object;
}

/**
 * For transparent things that can be between the camera and the ship: dust, trails, fields, shields. Without this the
 * ship covers them. Call it after adding children. Returns the object.
 */
export function toFront<T extends Object3D>(object: T): T {
  object.traverse((o) => {
    const materials = materialsOf(o).filter((m) => m.transparent);
    if (materials.length === 0 || !o.layers.isEnabled(0)) return;
    o.layers.enable(FRONT_LAYER);
    // The world's own target has no stencil, and there this changes nothing.
    for (const m of materials) {
      m.stencilWrite = true;
      m.stencilRef = TUNING.hullMark;
      m.stencilFunc = EqualStencilFunc;
      m.stencilZPass = KeepStencilOp;
    }
  });
  return object;
}

/** Runs `job` with a camera that sees the stars and the ship too: for any drawing of a scene outside the post chain. */
export function seeingAll(camera: Camera, job: () => void): void {
  const { mask } = camera.layers;
  camera.layers.enable(STAR_LAYER);
  camera.layers.enable(SHARP_LAYER);
  try {
    job();
  } finally {
    camera.layers.mask = mask;
  }
}
