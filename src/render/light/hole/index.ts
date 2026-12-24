import { type Material, type Points, Vector3, type WebGLRenderer } from 'three';
import type { FrameInfo, QualitySettings } from '@/contracts';
import type { ViewHost } from '../../core/views';
import { cruiseSkyLayer } from '../../cruise/sky/layer';
import { type LightView, type Mark, openView, throughCanopy } from '../index';
import { LightStage, type ShipMoment, type StageMarks, sceneOf, withBeam } from '../stage';
import { HoleBody } from './body';
import { Lens } from './lens';
import { darkAngle } from './light-paths';

const TUNING = {
  /** Of the gas and what else is near. The dust is drawn under the hole, so that the dark disc stays dark. */
  near: { beam: 0.2, dust: 160, dustOrder: -860 },
  /** Share of the true change in brightness of the sky. */
  sky: 0.6,
  /** The eye never counts as nearer than this, horizon radii: at the horizon nobody can hang still. */
  nearest: 1.02,
};

/** A ship beside a hole at the middle of the map. */
export interface PassMoment extends ShipMoment {
  /** Seconds of someone who hangs still, for the gas. */
  outside: number;
}

export interface PassMarks extends StageMarks {
  /** The hole's dark disc. */
  hole: Mark;
}

export interface PassView extends LightView {
  /** `horizon` in cu. */
  load(horizon: number): void;
  setGas(isLit: boolean): void;
  update(now: Readonly<PassMoment>, frame: FrameInfo): void;
  marks(): PassMarks;
}

/**
 * A black hole without spin as a ship near light speed sees it. The light comes in two stages. The hole bends it on its
 * way to where the ship is, the same for everyone there (lens.ts), and then the ship's speed crowds it together ahead,
 * as it does with any light. So the hole looks small for a ship that flies at it and large for one that leaves it.
 */
export function createPassView(host: ViewHost): PassView {
  const lens = new Lens();
  const plain = withBeam(host.ctx, TUNING.sky);
  const stage = new LightStage(host, TUNING.near, lens.context(plain), (spec, ctx, camera) => [
    cruiseSkyLayer(spec, ctx, camera),
  ]);
  const { scene, camera } = stage;
  const stars = scene.getObjectByName('sky-stars') as Points;
  const second = lens.secondStars(stars);
  const body = new HoleBody(stage.near, lens);
  scene.add(second, body.object);
  const toHole = new Vector3();
  let horizon = 1;
  let r = 10;

  return {
    ...sceneOf(stage),
    load(asked) {
      horizon = asked;
      stage.jump();
    },
    setGas: (isLit) => body.setGas(isLit),
    update(now, frame) {
      stage.update(now, frame, (level) => {
        plain.shared.uRelEye.value = throughCanopy(level);
        toHole.copy(camera.position).negate();
        r = Math.max(TUNING.nearest, toHole.length() / horizon);
        lens.update(r, toHole.normalize());
        body.update(r, camera, now.outside);
      });
    },
    marks() {
      const hole = stage.mark(0, 0, 0, horizon);
      return { ...stage.marks(), hole: { ...hole, radius: hole.radius * r * darkAngle(r) } };
    },
    dispose() {
      (second.material as Material).dispose();
      body.dispose();
      lens.dispose();
      stage.dispose();
    },
  };
}

export const openPass = (
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  renderer?: WebGLRenderer,
) => openView(createPassView, canvas, quality, renderer);
