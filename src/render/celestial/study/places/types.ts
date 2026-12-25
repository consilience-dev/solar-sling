import type {
  Camera,
  Color,
  Data3DTexture,
  Group,
  IUniform,
  Object3D,
  PerspectiveCamera,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { RenderContext } from '../../../core/types';
import type { CruiseLayer } from '../../../cruise/layers';

/** What the page of the look in motion gives to each of its places, and what it wants back. */

/** How finely a place is drawn: as in the picture that PG liked, or simplified for a machine that needs help. */
export type Level = 'drawn' | 'light';

export interface Kit {
  renderer: WebGLRenderer;
  ctx: RenderContext;
  /** Noise and its slope in a block that repeats: see `volume.glsl`. */
  volume: Data3DTexture;
  /** Seconds, the same for everything. It runs on when places change. */
  clock: IUniform<number>;
}

export interface Shown {
  object: Group;
  /** What the study adds, which is left out to see what it costs. */
  parts: Object3D[];
  /** Upright, degrees. */
  fov: number;
  /** Where the ship hangs, in the axes of the camera. */
  ship: Vector3;
  /** The ship flies straight ahead, its tail to us, instead of showing its side. */
  isStraight?: boolean;
  /** The painted sky of the game stands behind it. Without, the place draws all of the sky itself. */
  hasSky: boolean;
  /** The system of the game that is behind it, from `exhibits.ts`, and whether its bodies are seen. */
  system: { name: string; isSeen: boolean };
  /** It has a sun of its own, with shadows. */
  hasSun?: boolean;
  /** The light that the ship is in. */
  light?: { position: Vector3; color: Color };
  /** A plain thing in its place, for the metal of the ship to mirror. It is seen by nothing else. */
  double?: Object3D;
  /** Puts the camera where it is at a time. `turn` is how far the hand has turned it. */
  move(time: number, turn: { x: number; y: number }, camera: PerspectiveCamera): void;
  /** Called when the camera stands, before the frame is drawn. */
  update?(frame: {
    camera: PerspectiveCamera;
    time: number;
    dt: number;
    /** What the metal of the ship mirrors, for other metal here. */
    mirror: Texture | null;
    /** Where the ship is. */
    ship: Vector3;
    /** The width of a pixel, as an angle. */
    pixel: number;
  }): void;
  /** Passes of its own just before the frame, as `CruiseLayer.prepare` has them. */
  prepare?(layers: readonly CruiseLayer[], camera: Camera): void;
  setLevel(level: Level): void;
  /** Ways to leave something out, for the speed test to find out what it costs. Each gives back the way to undo it. */
  without?: Record<string, () => () => void>;
  dispose?(): void;
}

/** A place of the page. Every file `*.place.ts` in this folder has one or more as its default export: there is no list. */
export interface PlaceDef {
  id: string;
  /** On its button. */
  name: string;
  /** Where its button is in the row. */
  order: number;
  make(kit: Kit): Shown | Promise<Shown>;
}
