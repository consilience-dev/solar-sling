import type { WebGLRenderer } from 'three';
import type { FrameInfo, QualitySettings } from '@/contracts';
import type { light } from '@/sim';
import { createRenderer } from '../core/renderer';
import {
  type CruiseSceneView,
  registerCruiseView,
  type SceneSource,
  type ViewHost,
} from '../core/views';
import { cruiseLayerMakers } from '../cruise/layers';
import { YardBodies } from './bodies';
import { Hoops } from './hoops';
import type { Mark } from './marks';
import { LightStage, type ShipMoment, type StageMarks, sceneOf, withBeam } from './stage';

export type { Mark } from './marks';
export type { ShipMoment, StageMarks } from './stage';

const TUNING = {
  /**
   * How much of the true change in brightness is shown, 1 for all of it. At level 3 the planet ahead would be some
   * hundred times too bright to see its bands, and the one behind as much too dark. Its colour changes in full.
   */
  near: { beam: 0.12, dust: 240 },
  sky: 0.6,
  /** The canopy darkens for the sky as it crowds together ahead: its light at level `at`, against the light at rest. */
  canopy: { least: 0.2, at: 2.5 },
};

/** What the canopy lets through of the sky's light at a level. */
export function throughCanopy(level: number): number {
  const { least, at } = TUNING.canopy;
  return 1 - (1 - least) * Math.min(1, level / at);
}

/** A moment of a flight through a yard. */
export interface YardMoment extends ShipMoment {
  /** The gate to fly through now. */
  next: number;
}

export interface YardMarks extends StageMarks {
  gate: Mark;
  /** One for each body of the yard. */
  bodies: Mark[];
}

export interface LightView extends SceneSource {
  /** The next `update` shows another flight. */
  jump(): void;
  look(x: number, y: number): void;
  setZoom(on: boolean): void;
  dispose(): void;
}

export interface YardView extends LightView {
  load(yard: light.Yard): void;
  update(now: Readonly<YardMoment>, frame: FrameInfo): void;
  /** Where things are in the last picture, for signs over it. */
  marks(): YardMarks;
}

/**
 * A yard as a ship near light speed sees it. Everything in it is at rest, so the light that arrives is the light that
 * someone standing still would get at the same place. Only where it comes from, its colour and its strength change with
 * the ship's speed, and those the relativity chunk works out for each corner of each thing.
 */
export function createYardView(host: ViewHost): YardView {
  const { ctx } = host;
  const sky = withBeam(ctx, TUNING.sky);
  const stage = new LightStage(host, TUNING.near, sky, (spec, own, camera) =>
    cruiseLayerMakers(spec, own, camera).map((make) => make()),
  );
  const { scene, camera } = stage;
  let yard: light.Yard | null = null;
  let bodies: YardBodies | null = null;
  let hoops: Hoops | null = null;
  let next = 0;

  function clear(): void {
    bodies?.dispose();
    hoops?.dispose();
  }

  return {
    ...sceneOf(stage),
    load(asked) {
      clear();
      yard = asked;
      bodies = new YardBodies(stage.near, asked.bodies, asked.sun);
      hoops = new Hoops(ctx, asked.gates);
      scene.add(bodies.object, hoops.object);
      stage.jump();
    },
    update(now, frame) {
      next = now.next;
      stage.update(now, frame, (level) => {
        sky.shared.uRelEye.value = throughCanopy(level);
      });
      bodies?.update({ time: frame.time, dt: frame.dt, camera });
      hoops?.update(next);
    },
    marks() {
      const gate = yard!.gates[Math.min(next, yard!.gates.length - 1)]!;
      return {
        ...stage.marks(),
        gate: stage.mark(gate.x, gate.y, gate.z, gate.radius),
        bodies: yard!.bodies.map((b) => stage.mark(b.x, b.y, b.z, b.radius)),
      };
    },
    dispose() {
      clear();
      stage.dispose();
    },
  };
}

/** The game's renderer with a view of a flight near light speed in place of its own. Call `game.render(frame)`. */
export async function openView<View extends LightView>(
  create: (host: ViewHost) => View,
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  renderer?: WebGLRenderer,
) {
  registerCruiseView((host) => create(host) as unknown as CruiseSceneView);
  const game = createRenderer(renderer ? { renderer, dynamicResolution: false } : {});
  await game.init(canvas, quality);
  game.setMode('cruise');
  return { game, view: game.cruise as unknown as View };
}

export const openYard = (
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  renderer?: WebGLRenderer,
) => openView(createYardView, canvas, quality, renderer);
