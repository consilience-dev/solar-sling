/**
 * What the view needs beside the ship and the bodies. The page fills it from the sim's state every frame,
 * so nothing in `view/` depends on how the rules keep their numbers.
 */
export const STAGES = ['white', 'gold', 'red'] as const;
export type Stage = (typeof STAGES)[number];

export interface HoldPicture {
  stage: Stage;
  /** Share of the time until the line snaps, 0..1. */
  tension: number;
  /** The same share at the end of white and at the end of gold. */
  ends: readonly [number, number];
  /** The gain is at its most: holding on wins nothing more. */
  max: boolean;
  /** Less than a moment is left. */
  isLast: boolean;
  /** The line holds out for a green arrow: its time stands still. */
  isWaiting: boolean;
  inWindow: boolean;
  /** The arc to let go in: angle around the body, rad from +x, and its half width. */
  windowAt: number;
  windowHalf: number;
}

/** The path ahead, in flight or for a release right now. */
export interface CoursePicture {
  /** (x, y) pairs. */
  points: Float32Array;
  count: number;
  /** It reaches a ring that still pays, or the gate. */
  isGood: boolean;
  /** That ring's world, the gate, or null. */
  goal: number | 'gate' | null;
}

export interface Gate {
  /** Rad from +y, positive toward +x, as in SystemSpec.exitBearings. */
  bearing: number;
  half: number;
  name: string;
}

export interface Meter {
  /** 0..1 */
  level: number;
  /** Charges it is cut into, 1 for a plain tank. */
  parts: number;
  /** 1 just after a pickup or a use, then falling to 0. */
  pulse: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rock {
  x: number;
  y: number;
  radius: number;
}

export interface Picture {
  hold: HoldPicture | null;
  course: CoursePicture;
  /** One good way through the system, drawn on the overview: its corners, or null. */
  route: readonly Point[] | null;
  /** The two arcs beside the ship. null = not taught yet, so not drawn. */
  fuel: Meter | null;
  boost: Meter | null;
  boosting: boolean;
  /** Seconds of stun left; the line is broken and cannot be thrown. */
  stun: number;
  /** Seconds in which nothing can hit again. */
  invuln: number;
  /** 0..1 */
  hull: number;
  /** The body to go to next, or -1 for the gate. */
  next: number;
  /** While holding: the worlds a release can lead to, nearest first, -1 for the gate. Fixed at the grab. */
  ways: readonly number[];
  /** Outside the gate the rim is a wall that hurts. */
  isWalled: boolean;
  /** Worlds to mark at the edge while they are out of the picture. */
  marked: readonly number[];
  /** The middle of the gate, to be marked the same way, or null without marks. */
  gateMark: Point | null;
  /** Show the whole system instead of the ship. */
  isOverview: boolean;
  gate: Gate;
  /** Everything in a belt that hits, where it is now. */
  rocks: readonly Rock[];
  /** On the overview: where the rocks are going, or null. */
  ghosts: readonly Rock[] | null;
  /** One flag per body: it has paid already. */
  used: readonly boolean[];
}

/** What just happened, for effects, sound and labels. */
export type Cue =
  | { type: 'grab'; body: number }
  | { type: 'stage'; stage: Stage }
  /** The gain is full: holding on wins nothing more. */
  | { type: 'max' }
  /** `from` and `to` are rapidities. */
  | {
      type: 'release';
      body: number;
      from: number;
      to: number;
      max: boolean;
      inWindow: boolean;
    }
  | { type: 'snap'; body: number }
  | {
      type: 'hit';
      what: 'body' | 'hot' | 'rock' | 'wall';
      from: number;
      to: number;
      x: number;
      y: number;
      hull: boolean;
    }
  | { type: 'pickup'; kind: 'fuel' | 'boost'; amount: number; x: number; y: number }
  /** A pickup met with a full tank. */
  | { type: 'full'; kind: 'fuel' | 'boost' }
  | { type: 'boost'; onLine: boolean; from: number; to: number }
  | { type: 'rung'; index: number }
  | { type: 'gate' }
  | { type: 'dead' };
export type CueOf<T extends Cue['type']> = Extract<Cue, { type: T }>;
