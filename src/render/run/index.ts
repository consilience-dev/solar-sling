import type { WebGLRenderer } from 'three';
import type { QualitySettings } from '@/contracts';
import { createRenderer } from '../core/renderer';
import {
  type CruiseSceneView,
  registerCruiseView,
  type SceneSource,
  type ViewHost,
} from '../core/views';
import { type CrossingView, createCrossingView } from '../crossing';
import { createFlightView, type FlightView } from '../momentum';
import { signFont } from '../momentum/labels';
import { defaultPostParams } from '../post/params';

/**
 * The picture of a whole run: the flight through a system and the crossing, both kept built, in one renderer. Changing
 * from one to the other is only a matter of which of them is drawn.
 */
export interface RunView extends SceneSource {
  readonly flight: FlightView;
  readonly crossing: CrossingView;
  /** Which of the two the next frame draws. Each keeps its own exposure, bloom and lift meanwhile. */
  show(which: 'flight' | 'crossing'): void;
  dispose(): void;
}

function createRunView(host: ViewHost): RunView {
  const flight = createFlightView(host);
  const crossing = createCrossingView(host);
  const looks = { flight: defaultPostParams(), crossing: defaultPostParams() };
  let shown: 'flight' | 'crossing' = 'flight';
  const view = (): SceneSource => (shown === 'flight' ? flight : crossing);
  return {
    flight,
    crossing,
    get scene() {
      return view().scene;
    },
    get camera() {
      return view().camera;
    },
    show(which) {
      if (which === shown) return;
      const { lift, ...rest } = host.post;
      Object.assign(looks[shown], rest).lift.copy(lift);
      shown = which;
      const { lift: next, ...others } = looks[which];
      Object.assign(host.post, others).lift.copy(next);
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
      flight.dispose();
      crossing.dispose();
    },
  };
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
