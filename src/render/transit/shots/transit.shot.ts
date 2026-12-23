import type { GameEvent, ReleasePreview, SystemSpec, TransitState } from '@/contracts';
import { atanh } from '@/core/dmath';
import { defaultPostParams } from '../../post/params';
import type { ShotContext, ShotDef } from '../../shots/types';
import { createTransitView } from '../index';
import { bodyState } from '../kepler';
import {
  binaryStage,
  freeState,
  releaseEvent,
  straightPath,
  sunlikeStage,
  swingState,
} from './fixtures';

const TIME = 12.4;

interface Moment {
  state: TransitState;
  preview?: ReleasePreview;
  events?: GameEvent[];
  /** Seconds the events have been playing for. */
  age?: number;
  path?: boolean;
}

/** Loads the stage, lets the ship trail and camera settle on the state, then draws one frame. */
async function render(shot: ShotContext, spec: SystemSpec, moment: Moment): Promise<void> {
  const { ctx, width, height } = shot;
  const post = defaultPostParams();
  const view = createTransitView({ ctx, post, modeBlend: 0, aspect: width / height });
  view.resize?.(width / height, height);
  await view.load(spec);
  const { state, preview = null, events = [], age = 0 } = moment;
  const path = straightPath(state, 1.5, 22);
  const count = moment.path === false ? 0 : 22;
  const draw = (dt: number, list: readonly GameEvent[]) => {
    ctx.shared.uTime.value = TIME;
    view.update(state, state, { alpha: 1, dt, time: TIME }, list, preview, path, count);
  };
  draw(0, events);
  if (age > 0) draw(age, []);
  shot.present(view.scene, view.camera);
  view.dispose();
}

/** A point next to a body at the default shot time, in ring radii at an angle. */
function beside(spec: SystemSpec, id: number, rings: number, angle: number) {
  const b = bodyState(spec, id, 4, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
  const r = rings * spec.bodies[id]!.anchor!.ringRadius;
  return { x: b.x + r * Math.cos(angle), y: b.y + r * Math.sin(angle) };
}

const expect = { minLuma: 0.03, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.06 };

const shots: ShotDef[] = [
  {
    id: 'scene-transit-sunlike-wide',
    expect,
    setup(shot) {
      const spec = sunlikeStage();
      return render(shot, spec, {
        state: freeState(spec, { x: 34, y: -62, w: 1.1, bearing: 0.2 }),
      });
    },
  },
  {
    id: 'scene-transit-tethered',
    expect,
    setup(shot) {
      const spec = sunlikeStage();
      const swing = {
        body: 2,
        radius: 17,
        angle: 0.55,
        dir: 1,
        wRel: 0.72,
        wIn: 0.62,
        sweep: 3.4,
      } as const;
      return render(shot, spec, swingState(spec, swing));
    },
  },
  {
    id: 'scene-transit-bad-release',
    expect,
    setup(shot) {
      const spec = sunlikeStage();
      const swing = {
        body: 2,
        radius: 19,
        angle: 3.7,
        dir: 1,
        wRel: 0.72,
        wIn: 0.66,
        sweep: 7.4,
      } as const;
      return render(shot, spec, swingState(spec, swing));
    },
  },
  {
    id: 'scene-transit-prehold',
    expect,
    setup(shot) {
      const spec = sunlikeStage();
      const at = beside(spec, 2, 0.93, -2);
      return render(shot, spec, { state: freeState(spec, { ...at, w: 0.6, bearing: 0.1 }) });
    },
  },
  {
    id: 'scene-transit-scoop',
    expect,
    setup(shot) {
      const spec = sunlikeStage();
      const at = beside(spec, 4, 0.55, -2.5);
      return render(shot, spec, { state: freeState(spec, { ...at, w: 0.7, bearing: -0.35 }) });
    },
  },
  {
    id: 'scene-transit-exit',
    expect,
    setup(shot) {
      const spec = sunlikeStage();
      return render(shot, spec, {
        state: freeState(spec, { x: 22, y: 462, w: 1.2, bearing: 0.05 }),
      });
    },
  },
  {
    id: 'scene-transit-fast',
    expect,
    setup(shot) {
      const spec = sunlikeStage();
      const w = atanh(0.99);
      return render(shot, spec, { state: freeState(spec, { x: 60, y: -96, w, bearing: 0.35 }) });
    },
  },
  {
    id: 'scene-transit-binary',
    expect,
    setup(shot) {
      const spec = binaryStage();
      return render(shot, spec, {
        state: freeState(spec, { x: 12, y: -78, w: 0.9, bearing: 0.1 }),
      });
    },
  },
  {
    id: 'scene-transit-release-fx',
    expect,
    setup(shot) {
      const spec = sunlikeStage();
      const at = beside(spec, 2, 0.8, 0.3);
      const state = freeState(spec, { ...at, w: 1.0, bearing: 0.1 });
      const pickup = {
        type: 'pickup',
        kind: 'snacks',
        amount: 1,
        id: 0,
        x: at.x - 14,
        y: at.y + 9,
        z: 0,
      } as const;
      return render(shot, spec, { state, events: [releaseEvent(state, 0.4), pickup], age: 0.16 });
    },
  },
];
export default shots;
