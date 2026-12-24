import { type PerspectiveCamera, Vector3, type WebGLRenderer } from 'three';
import type { FrameInfo, QualitySettings } from '@/contracts';
import type { momentum } from '@/sim';
import { createRenderer } from '../core/renderer';
import {
  type CruiseSceneView,
  registerCruiseView,
  type SceneSource,
  type ViewHost,
} from '../core/views';
import { type CrossingMoment, type CrossingView, createCrossingView } from '../crossing';
import { createFlightView, type FlightView } from '../momentum';
import { signFont } from '../momentum/labels';
import { createFlightPose, interpolateFlight } from '../momentum/pose';
import { defaultPostParams } from '../post/params';
import { Behind, Held } from './borrowed';

/**
 * The picture of a whole run: the flight through a system and the crossing, both kept built, in one renderer. Changing
 * from one to the other is only a matter of which of them is drawn.
 */
export interface RunView extends SceneSource {
  readonly flight: FlightView;
  readonly crossing: CrossingView;
  /** Which of the two the next frame draws. Each keeps its own exposure, bloom and lift meanwhile. */
  show(which: 'flight' | 'crossing'): void;
  /**
   * From the flight to the crossing with no cut, once, when the ship is through the gate. The flight's view must have
   * been updated to `ship` as it is, so that its camera stands where the crossing goes on, `lightYears` long.
   */
  leave(ship: momentum.Flight, lightYears: number): void;
  /** One frame of a crossing. What stood in the system falls behind for as long as it can be seen. */
  cross(moment: CrossingMoment, frame: FrameInfo): void;
  dispose(): void;
}

const TUNING = {
  /** cu in a light-year, at 25 km to the cu. */
  cuPerLy: 9.4607e12 / 25,
  /** So far behind, nothing of the system is larger than a point, cu. */
  gone: 50_000,
  /** The marks round the ship are gone after so long in the crossing, s. */
  marks: 0.4,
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

function createRunView(host: ViewHost): RunView {
  const flight = createFlightView(host);
  const crossing = createCrossingView(host);
  const looks = { flight: defaultPostParams(), crossing: defaultPostParams() };
  let shown: 'flight' | 'crossing' = 'flight';
  const view = (): SceneSource => (shown === 'flight' ? flight : crossing);
  const last = createFlightPose();
  /** What stood in the system, while the crossing's view draws it. */
  const behind = new Behind();
  const marks = new Held();
  const way = new Vector3();
  const back = new Vector3();
  let whole = 0;
  const giveBack = () => {
    if (!behind.isEmpty) behind.giveBack(flight.scene);
    if (marks.isEmpty) return;
    marks.giveBack(flight.scene);
    flight.fadeMarks(1);
  };
  const run: RunView = {
    flight,
    crossing,
    get scene() {
      return view().scene;
    },
    get camera() {
      return view().camera;
    },
    show(which) {
      giveBack();
      if (which === shown) return;
      // It gives the star and the planet back to the flight.
      if (which === 'flight') crossing.jump();
      const { lift, ...rest } = host.post;
      Object.assign(looks[shown], rest).lift.copy(lift);
      shown = which;
      const { lift: next, ...others } = looks[which];
      Object.assign(host.post, others).lift.copy(next);
    },
    leave(ship, lightYears) {
      const { position, velocity, nose, up } = interpolateFlight(ship, ship, 1, last);
      const camera = flight.camera as PerspectiveCamera;
      crossing.depart({ position, velocity, nose, up, camera, bodies: flight.bodies() });
      run.show('crossing');
      way.copy(wayOut(ship.leg).course);
      whole = lightYears;
      behind.take(flight.things());
      marks.hold(camera);
      marks.take(flight.marks());
      crossing.scene.add(behind.object, marks.object);
    },
    cross(moment, frame) {
      crossing.update(moment, frame);
      if (!marks.isEmpty) {
        const left = 1 - moment.seconds / TUNING.marks;
        if (left > 0) flight.fadeMarks(left);
        else {
          marks.giveBack(flight.scene);
          flight.fadeMarks(1);
        }
      }
      if (behind.isEmpty) return;
      const cu = (whole - moment.leftLy) * TUNING.cuPerLy;
      behind.fall(back.copy(way).multiplyScalar(-cu));
      if (cu > TUNING.gone) behind.giveBack(flight.scene);
    },
    prepare: (frame) => view().prepare?.(frame),
    resize(aspect, heightPx) {
      flight.resize?.(aspect, heightPx);
      crossing.resize?.(aspect, heightPx);
    },
    contextRestored() {
      flight.contextRestored?.();
      crossing.contextRestored?.();
    },
    dispose() {
      giveBack();
      flight.dispose();
      crossing.dispose();
    },
  };
  return run;
}

/** The game's renderer with a run in it. Update the view that is shown, then call `game.render(frame)`. */
export async function openRun(
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  renderer?: WebGLRenderer,
) {
  registerCruiseView((host) => createRunView(host) as unknown as CruiseSceneView);
  await signFont();
  const game = createRenderer(renderer ? { renderer, dynamicResolution: false } : {});
  await game.init(canvas, quality);
  game.setMode('cruise');
  return { game, view: game.cruise as unknown as RunView };
}
