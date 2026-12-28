/**
 * What the film page asks of each engine. An engine is a module of its own, with its own copy of three.js. It draws the
 * shots it can on the canvas it is given, whenever it is told to. It has no clock, no loop and no sound of its own.
 */

/** The mouth of a voice at a moment: one object, written anew for each picture. joined/mouth/README.md says what is in it. */
export interface Mouth {
  face: Record<string, number>;
  tongue: Record<string, number>;
  brow: Record<string, number>;
  lips: number;
  bite: number;
  breath: number;
  speaking: number;
  level: number;
  force: number;
}

/** What is said at a moment of the film. */
export interface Cue {
  /** For an engine whose own person speaks: that mouth. Null for everybody else's words, and while nobody speaks. */
  mouth: Mouth | null;
  /** Who speaks, as film.json names them. */
  speaking: string | null;
  /** How loud the voice is, from 0 to 1. */
  level: number;
}

/** A line that the engine's own person says during a shot, once it is recorded. */
export interface SpokenLine {
  id: string;
  /** The second of the shot at which its sound file begins. It can lie before the shot. */
  at: number;
  /** Its mouth track. */
  track: unknown;
}

export interface ShotInfo {
  /** How long it lasts, in seconds. */
  dur: number;
  voice?: SpokenLine[];
  /** Her window seen from outside: the camera at the first and the last picture, eye and aim, in cm from its middle. */
  window?: { from: [Point, Point]; to: [Point, Point]; fov: number };
}
export type Point = [number, number, number];

export interface Engine {
  /** The shots it can draw. */
  readonly shots: readonly string[];
  /** Gets everything for these shots onto the graphics chip, behind the start screen. */
  warm(ids: readonly string[]): Promise<void>;
  /** A shot begins. Quick: this happens between two pictures. */
  enter(id: string, info: ShotInfo): void;
  /** Draws a shot `t` seconds after it began, `dt` seconds after the last picture. */
  draw(id: string, t: number, dt: number, cue: Cue): void;
  /** Its next shot begins in `left` seconds: called for each picture of the last half second before, to spread the work. */
  ahead?(id: string, left: number): void;
  /** Others draw now. */
  sleep(): void;
  /** The size of the page's picture in pixels, and the share of it to draw at. */
  resize(width: number, height: number, scale: number): void;
}

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  /** The address of the folder with the engine's own files, with a slash at its end. */
  base: string;
  /** Draw with WebGL, also where WebGPU is there. */
  webgl?: boolean;
  onProgress?(share: number): void;
}
export type CreateEngine = (options: EngineOptions) => Promise<Engine>;
