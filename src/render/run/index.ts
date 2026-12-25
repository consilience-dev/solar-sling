import {
  HalfFloatType,
  PerspectiveCamera,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { FrameInfo, QualitySettings } from '@/contracts';
import { momentum } from '@/sim';
import { createRenderer } from '../core/renderer';
import { seeingAll } from '../core/sharp';
import {
  type CruiseSceneView,
  registerCruiseView,
  type SceneSource,
  type ViewHost,
} from '../core/views';
import {
  type ArrivalStar,
  type CrossingMoment,
  type CrossingView,
  createCrossingView,
  STAR_LOOK,
} from '../crossing';
import { createFlightView, type FlightView } from '../momentum';
import { signFont } from '../momentum/labels';
import { createFlightPose, interpolateFlight } from '../momentum/pose';
import { legFor } from '../momentum/stand-in';
import { defaultPostParams } from '../post/params';
import { Behind, Held } from './borrowed';

/** One system of a run and the crossing that leaves it. */
export interface RunStage {
  leg: momentum.FlightLeg;
  /** The way into the system and the roof of a ship that comes in, map axes, and how far before the star it arrives. */
  arrival?: { course: momentum.Dir; up: momentum.Dir; before: number };
  /** The radius of the star that a ship comes in beside, cu. */
  star?: number;
  /** How long the crossing after it is. */
  lightYears: number;
}

/**
 * The picture of a whole run: every system and every crossing, all kept built, in one renderer. Changing from one to
 * the next is only a matter of which of them is drawn, so nothing is loaded on the way.
 */
export interface RunView extends SceneSource {
  /** Those of the stage now flown. */
  readonly flight: FlightView;
  /** The crossing that leaves the stage. That of stage -1 is the opening, which comes to the first system. */
  readonly crossing: CrossingView;
  readonly flights: readonly FlightView[];
  readonly crossings: readonly CrossingView[];
  /** `opening`: how long the crossing is that ends at the first system, light-years. Left out, there is none. */
  load(stages: readonly RunStage[], maxHull: number, opening?: number): Promise<void>;
  /** What the next frame draws. Each view keeps its own exposure, bloom and lift meanwhile. */
  show(which: 'flight' | 'crossing', stage: number): void;
  /**
   * From the flight to the crossing with no cut, once, when the ship is through the gate. The flight's view must have
   * been updated to `ship` as it is, so that its camera stands where the crossing goes on.
   */
  leave(ship: momentum.Flight): void;
  /**
   * One frame of a crossing. What stood in the system falls behind for as long as it can be seen, and what stands in
   * the next one comes up.
   */
  cross(moment: CrossingMoment, frame: FrameInfo): void;
  /** From the crossing into the next system with no cut, after the `cross` in which the ship arrived. */
  arrive(): void;
  dispose(): void;
}

const TUNING = {
  /** cu in a light-year, at 25 km to the cu. */
  cuPerLy: 9.4607e12 / 25,
  /** So far behind, nothing of the system is larger than a point, cu. */
  gone: 50_000,
  /** The next system is there from this speed level on. Above it nothing but its star is larger than a point. */
  near: 4,
  /** The marks round the ship are gone after so long in the crossing, s. */
  marks: 0.4,
  /** A crossing's view moves the ship at this speed whatever it does, cu/s. */
  speed: 160,
  /** Size in pixels of the picture that makes a system ready. */
  warm: 16,
};

/** The gate at the end of a leg as the crossing's view asks for it, world axes: its middle, and the way out of it. */
export function wayOut({ destination: { x, y, z, normal } }: momentum.Flight['leg']) {
  if (!normal) throw new Error('A run leaves a system through a gate, and a gate has a normal.');
  // The world's z runs against the flight's, as in `interpolateFlight`.
  return {
    start: new Vector3(x, y, -z),
    course: new Vector3(normal[0], normal[1], -normal[2]).normalize(),
  };
}

/** The look of a star that is drawn by its own system as soon as it is more than a point. */
const starAhead = (course: Vector3, radius: number): ArrivalStar => ({
  // `arriveAt` gives the true place.
  offset: course.clone().multiplyScalar(2 * radius),
  radius,
  look: STAR_LOOK,
});

const world = ([x, y, z]: Readonly<momentum.Dir>) => new Vector3(x, y, -z);

function createRunView(host: ViewHost, { stages: count, hasOpening }: RunSize): RunView {
  const each = <T>(length: number, make: () => T) => Array.from({ length }, make);
  const flights = each(count, () => createFlightView(host));
  /** So many crossings come before that of the first stage. */
  const before = hasOpening ? 1 : 0;
  const crossings = each(before + count, () => createCrossingView(host));
  const looks = {
    flight: flights.map(() => defaultPostParams()),
    crossing: crossings.map(() => defaultPostParams()),
  };
  let stages: readonly RunStage[] = [];
  let shown: { which: 'flight' | 'crossing'; stage: number } = { which: 'flight', stage: 0 };
  /** Its place among the views of its kind. */
  const placeOf = ({ which, stage }: typeof shown) => stage + (which === 'crossing' ? before : 0);
  const view = (): SceneSource => (shown.which === 'flight' ? flights : crossings)[placeOf(shown)]!;
  const last = createFlightPose();
  /** What stood in the system, and what stands in the next one, while the crossing's view draws them. */
  const behind = new Behind();
  const ahead = new Behind();
  const marks = new Held();
  const way = new Vector3();
  const back = new Vector3();
  const eye = new PerspectiveCamera();
  const giveBack = () => {
    const { flight } = run;
    if (!ahead.isEmpty) ahead.giveBack(flights[shown.stage + 1]!.scene);
    if (!behind.isEmpty) behind.giveBack(flight.scene);
    if (marks.isEmpty) return;
    marks.giveBack(flight.scene);
    flight.fadeMarks(1);
  };

  /** Draws a system once where nobody sees it: its first picture on the way would hold up a frame. */
  function warm(flight: FlightView, leg: momentum.FlightLeg): void {
    const { renderer } = host.ctx;
    const frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
    const ship = momentum.createFlight(leg, 0);
    flight.update(ship, ship, frame, []);
    const target = new WebGLRenderTarget(TUNING.warm, TUNING.warm, { type: HalfFloatType });
    const before = renderer.getRenderTarget();
    flight.prepare?.(frame);
    renderer.setRenderTarget(target);
    seeingAll(flight.camera, () => renderer.render(flight.scene, flight.camera));
    renderer.setRenderTarget(before);
    target.dispose();
    flight.jump();
  }

  /** The next system, on the last stretch of the way to it. */
  function comeUp({ level, leftLy, total, seconds }: CrossingMoment, frame: FrameInfo): void {
    const next = stages[shown.stage + 1];
    if (!next?.arrival || seconds < total / 2 || level > TUNING.near) return;
    const { crossing } = run;
    const flight = flights[shown.stage + 1]!;
    if (ahead.isEmpty) {
      ahead.take(flight.arriving());
      crossing.scene.add(ahead.object);
      crossing.hasStar = false;
    }
    // The shift draws what is ahead together: half the angle's tangent goes down by 2 to the power of the level. So it
    // is drawn that much farther off, which is exact near the way and at the arrival.
    const { before } = next.arrival;
    const left = (leftLy * TUNING.cuPerLy + before) * 2 ** level - before;
    const off = left - TUNING.speed * (total - seconds);
    ahead.fall(back.copy(world(next.arrival.course)).multiplyScalar(off));
    eye.copy(crossing.camera as PerspectiveCamera);
    eye.position.sub(back);
    eye.updateMatrixWorld();
    flight.faceStars(eye, frame.time, frame.dt);
  }

  const run: RunView = {
    flights,
    crossings,
    get flight() {
      return flights[shown.stage]!;
    },
    get crossing() {
      return crossings[shown.stage + before]!;
    },
    get scene() {
      return view().scene;
    },
    get camera() {
      return view().camera;
    },
    async load(asked, maxHull, opening) {
      stages = asked;
      /** What a crossing is told of the system that it comes to. */
      const into = (next: RunStage | undefined) => {
        const arrival = next?.arrival && {
          course: world(next.arrival.course),
          up: world(next.arrival.up),
        };
        return {
          ...(next && { to: legFor(next.leg) }),
          ...(arrival && { arrival }),
          ...(arrival && next.star && { star: starAhead(arrival.course, next.star) }),
        };
      };
      if (hasOpening && opening) await crossings[0]!.load({ distance: opening, ...into(asked[0]) });
      for (const [i, { leg, lightYears }] of asked.entries()) {
        await flights[i]!.load(leg, maxHull);
        warm(flights[i]!, leg);
        await crossings[i + before]!.load({
          ...{ distance: lightYears, from: leg, ...wayOut(leg) },
          ...into(asked[i + 1]),
        });
      }
    },
    show(which, stage) {
      giveBack();
      if (which === shown.which && stage === shown.stage) return;
      // It gives the star and the planet back to the flight.
      if (shown.which === 'crossing') run.crossing.jump();
      const { lift, ...rest } = host.post;
      Object.assign(looks[shown.which][placeOf(shown)]!, rest).lift.copy(lift);
      shown = { which, stage };
      const { lift: next, ...others } = looks[which][placeOf(shown)]!;
      Object.assign(host.post, others).lift.copy(next);
    },
    leave(ship) {
      const { flight, crossing } = run;
      const { position, velocity, nose, up } = interpolateFlight(ship, ship, 1, last);
      const camera = flight.camera as PerspectiveCamera;
      run.show('crossing', shown.stage);
      crossing.depart({ position, velocity, nose, up, camera, bodies: flight.bodies() });
      way.copy(wayOut(ship.leg).course);
      behind.take(flight.things());
      marks.hold(camera);
      marks.take(flight.marks());
      crossing.scene.add(behind.object, marks.object);
    },
    cross(moment, frame) {
      const { crossing, flight } = run;
      crossing.update(moment, frame);
      if (!marks.isEmpty) {
        const left = 1 - moment.seconds / TUNING.marks;
        if (left > 0) flight.fadeMarks(left);
        else {
          marks.giveBack(flight.scene);
          flight.fadeMarks(1);
        }
      }
      if (!behind.isEmpty) {
        const { lightYears } = stages[shown.stage]!;
        const cu = (lightYears - moment.leftLy) * TUNING.cuPerLy;
        behind.fall(back.copy(way).multiplyScalar(-cu));
        if (cu > TUNING.gone) behind.giveBack(flight.scene);
      }
      comeUp(moment, frame);
    },
    arrive() {
      const from = run.crossing.arrival();
      const next = flights[shown.stage + 1]!;
      next.enter(from);
      run.show('flight', shown.stage + 1);
    },
    prepare(frame) {
      view().prepare?.(frame);
      // The sky of the next system is painted on the way there.
      if (shown.which === 'crossing') flights[shown.stage + 1]?.prepare?.(frame);
    },
    resize(aspect, heightPx) {
      for (const one of [...flights, ...crossings]) one.resize?.(aspect, heightPx);
    },
    contextRestored() {
      for (const one of [...flights, ...crossings]) one.contextRestored?.();
    },
    dispose() {
      giveBack();
      for (const one of [...flights, ...crossings]) one.dispose();
    },
  };
  return run;
}

export interface RunSize {
  stages: number;
  /** The run begins on the way into its first system. */
  hasOpening?: boolean;
}

/** The game's renderer with a run of that size in it. Update the view that is shown, then call `game.render(frame)`. */
export async function openRun(
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  size: RunSize,
  renderer?: WebGLRenderer,
) {
  registerCruiseView((host) => createRunView(host, size) as unknown as CruiseSceneView);
  await signFont();
  const game = createRenderer(renderer ? { renderer, dynamicResolution: false } : {});
  await game.init(canvas, quality);
  game.setMode('cruise');
  return { game, view: game.cruise as unknown as RunView };
}
