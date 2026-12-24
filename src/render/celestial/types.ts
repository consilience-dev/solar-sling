import type { Object3D, PerspectiveCamera, Vector3 } from 'three';
import type { bodies } from '@/sim';
import type { LightInfo, RenderContext } from '../core/types';
import type { CruiseLayer } from '../cruise/layers';

/** A body of a system as its look sees it: all lengths in cu, in the world of the picture. */
export interface Member {
  body: bodies.Body;
  radius: number;
  /** Where it is now. The system view moves it, before every update. */
  position: Vector3;
  /** Unit vector it spins about, by the right hand. */
  axis: Vector3;
  /** Its own turn, rad/s of the flight. 0 if its data give none. */
  turn: number;
}

/** Two members that go round each other. */
export interface Partners {
  first: Member;
  second: Member;
  /** Where the first balances with the second, now. */
  middle: Vector3;
  /** Unit vector they go round, by the right hand. */
  normal: Vector3;
  /** Half the length of the orbit, cu. How far it is from a circle. Once round, s. */
  apart: number;
  stretch: number;
  seconds: number;
}

export interface SkyFrame {
  camera: PerspectiveCamera;
  /** Seconds of the flight. Everything follows from it, so any moment can be shown. */
  time: number;
  dt: number;
}

/** What one look draws. */
export interface Part {
  readonly object: Object3D;
  /** After the camera and the members have moved. */
  update(frame: SkyFrame): void;
  /** Offscreen work, just before the main pass and after that of the layers behind it. */
  prepare?(layers: readonly CruiseLayer[], camera: PerspectiveCamera): void;
  /** The light on a ship at a place, one for each body that shines. */
  lightOn(ship: Vector3): LightInfo[];
  /** How far its first member reaches on the way to a place, cu, where that is no ball. */
  surfaceTo?(place: Vector3): number;
  /** Where it hits its second member: the way from that one's middle, unit. After `update`. */
  hits?(way: Vector3): Vector3;
  /** Something hits its first member there. */
  strike?(way: Vector3): void;
  dispose(): void;
}

/** The one entry of a folder in `looks`. Every folder is loaded by itself, and only when a system needs it. */
export interface Look {
  make(ctx: RenderContext, members: Member[], partners: Partners | null): Part;
}
