import type { Group } from 'three';
import type { FrameInfo } from '@/contracts';
import type { FlightView as RealView } from '@/render/momentum';
import type { CameraMode, CameraValues, FreeLooks, UpRule } from '@/render/momentum/camera';
import type { GhostShip } from '@/render/momentum/ghosts';
import type { GrooveSign } from '@/render/momentum/groove-sign';
import type { HeldWay } from '@/render/momentum/held-way';
import type { ThrowAhead } from '@/render/momentum/throw-ahead';
import type { StyleId } from '@/render/ship/engines/styles';
import type { momentum } from '@/sim';
import type { RingAim } from '@/sim/map';
import type { Approach, Taken } from './approach';
import type { Picture } from './tune';

/** What is drawn by the ship: how much is left of what it burns. */
export interface Gauges {
  /** Fuel, 0 to 1. */
  fuel: number;
  /** Boost charges left. */
  boosts: number;
}

/** What the page asks of a picture of the flight. The real view and the sketch both answer to it. */
export interface FlightView {
  /** Builds the picture of a course. Also for a restart. */
  load(leg: momentum.FlightLeg): Promise<void>;
  /**
   * Draws one frame between two ticks of the model; `frame.alpha` is the share of the way from `prev` to
   * `curr`. `events` holds those of every tick since the frame before.
   */
  update(
    prev: Readonly<momentum.FlightState>,
    curr: Readonly<momentum.FlightState>,
    frame: Readonly<FrameInfo>,
    events: readonly momentum.FlightEvent[],
    gauges: Readonly<Gauges>,
  ): void;
  /** The other ships of the next frame. A ship keeps its place in the list, and null is an empty one. */
  setShips(ships: readonly (GhostShip | null)[]): void;
  setCamera(mode: CameraMode): void;
  /** The ring that is marked and that the ring camera looks at: its index, or -1 for the destination. */
  setLock(ring: number): void;
  /** The right stick, right and pulled back positive. */
  look(x: number, y: number): void;
  setCameraValues(values: Readonly<CameraValues>): void;
  setRoofRules(rules: Readonly<Record<CameraMode, UpRule>>): void;
  setFreeLooks(looks: FreeLooks): void;
  /** The mark for where the nose has to go to get to the ring. */
  setPushMark(on: boolean): void;
  setEdgeRush(on: boolean): void;
  /** No meters round the ship, and a hook that is easy to see. The sketch has neither. */
  setPlain?(on: boolean): void;
  /** Keeps the camera on a place of the leg, or lets go of it and of a look that stayed. */
  setWatch?(at: { x: number; y: number; z: number } | null): void;
  /** An outline round what the camera would stay on, or stays on: faint before, clear once it does. */
  setPick?(what: { x: number; y: number; z: number; radius: number; isHeld: boolean } | null): void;
  /** The look stays where the right stick leaves it, instead of springing back. */
  setLookStays?(on: boolean): void;
  /** How hot the star has made the ship, 0 to 1. Burnt up it is gone until the next `jump`. */
  setHeat?(heat: number, isBurnt: boolean): void;
  /** Near a big world the view's down turns toward it. */
  setWorldIsDown(on: boolean): void;
  /** The computer's safe way through a system, as arrows. */
  setGuide(on: boolean): void;
  /** The saucer shows the wheels that it turns against. */
  setWheels(on: boolean): void;
  /** Another hull for the ship, or null for its own. The sketch has none. */
  setHull?(build: (() => Group) | null): void;
  /** How the engines of such a hull look. */
  setEngines?(style: StyleId): void;
  /** A gate of the new look in place of today's, or null. */
  setGate?: RealView['setGate'];
  setPicture(picture: Picture): void;
  /** The camera's right and up in leg axes, so that the held direction can follow what is seen. */
  cameraRight(): Readonly<momentum.Dir>;
  cameraUp(): Readonly<momentum.Dir>;
  /** The picture marks a thing that the present drift leads into: its name in capitals, such as ROCK or STAR, or null. */
  rockAhead(): string | null;
  /** Pairs of buoys passed on the way into a ring, counted since the course was built. */
  buoysPassed(): number;
  /** Which side of the picture the ring of those buoys is on, -1 left to 1 right. */
  buoySide(): number;
  /** Which pair was passed last: 0 is the farthest from its ring. */
  buoyStep(): number;
  /** How the ship comes to the ring that is marked: on the way through, still able to, or too fast. */
  setApproach(state: Approach | null): void;
  /** Where the ship crosses the plane of a ring with hands off: it is drawn there. `ring` is as for `setLock`. */
  setAim(aim: (RingAim & { ring: number; isBlocked?: boolean }) | null): void;
  /** The way with the sling held on, for a page whose sling holds at full speed: drawn in place of the quarter turn. */
  setHeld(way: HeldWay | null): void;
  /** How the ship lies to the plane where a star can hold it. */
  setGroove(sign: GrooveSign | null): void;
  /** Where a sling thrown now would grip gas that moves. */
  setThrow(ahead: ThrowAhead | null): void;
  /** The gas has flung the ship by so much, cu/s, or below 0 held it back. */
  flung(by: number): void;
  /** What the ship will do at the surface that it is about to meet, or null. */
  setLanding(landing: momentum.Landing | null): void;
  /** The marker of the ship's drift warns, or not. */
  setDriftWarning(on: boolean): void;
  /** The next frame shows another moment: trails, sparks and the camera begin anew. */
  jump(): void;
  /** Frames that the graphics card has not finished yet. */
  framesBehind(): number;
  /** What the ship takes in the next seconds with hands off: it gets a bright rim. */
  setAhead(taken: Readonly<Taken>): void;
  resize(): void;
}
