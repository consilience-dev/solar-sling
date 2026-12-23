import { Vector3 } from 'three';
import type { GameEvent, ReleasePreview, SystemSpec, TransitState } from '@/contracts';
import { atanh } from '@/core/dmath';
import { transit } from '@/sim';
import { defaultPostParams } from '../../post/params';
import type { ShotContext, ShotDef } from '../../shots/types';
import { LAYERS, skySubject, viewWindow } from '../backdrop/compose';
import type { PlaceKind } from '../backdrop/place-types';
import { createTransitView } from '../index';
import {
  bodyAt,
  COAST,
  type Extras,
  flyUntil,
  HOLD,
  launch,
  motionOf,
  near,
  previewOf,
  type Start,
  transitSim,
} from './flights';

const { fxBinary, fxDock, fxSunlike } = transit;

const TIME = 12.4;
const FRAME = 1 / 60;
/** Frames drawn before the last one, so the trail and the camera are where they would be in play. */
const LEAD_IN = 24;
const PATH = { points: 22, seconds: 1.5 };

type Flight = Array<[TransitState, TransitState]>;

/** Flies on for the lead-in, then until `done`, keeping one pair of states per rendered frame. */
function film(
  spec: SystemSpec,
  start: Start,
  hold: boolean,
  done: (s: TransitState, preview: ReleasePreview | null) => boolean = () => true,
  /** Sim ticks per frame. 2 is normal speed. */
  pace = 2,
): Flight {
  const s = launch(spec, start);
  const frames: Flight = [];
  let ticks = 0;
  flyUntil(s, hold ? HOLD : COAST, (now, preview) => {
    if (ticks++ % pace === 0) {
      const last = frames.at(-1)?.[1] ?? now;
      frames.push([transitSim.clone(last), transitSim.clone(now)]);
    }
    return frames.length >= LEAD_IN && done(now, preview);
  });
  return frames;
}

async function render(
  shot: ShotContext,
  spec: SystemSpec,
  flight: Flight,
  /** Events and how many frames before the picture they happen. */
  extra: {
    events?: (s: TransitState) => GameEvent[];
    ago?: number;
    state?: Extras;
    /** Slides the play layer over the sky, so the ship lies at this spot of the painting. */
    over?: { x: number; y: number };
  } = {},
): Promise<void> {
  const { ctx, width, height } = shot;
  const post = defaultPostParams();
  const view = createTransitView({ ctx, post, modeBlend: 0, aspect: width / height });
  view.resize?.(width / height, height);
  await view.load(spec);
  const path = new Float32Array(PATH.points * 2);
  const stride = Math.round((PATH.seconds * 120) / PATH.points);
  flight.forEach(([prev, curr], i) => {
    Object.assign(curr, extra.state);
    const left = flight.length - 1 - i;
    const time = TIME - left * FRAME;
    ctx.shared.uTime.value = time;
    const count = transitSim.predict(curr, PATH.seconds, stride, path);
    const events = left === extra.ago ? (extra.events?.(curr) ?? []) : [];
    view.update(prev, curr, { alpha: 1, dt: FRAME, time }, events, previewOf(curr), path, count);
  });
  if (extra.over) {
    const { camera } = view;
    camera.updateMatrixWorld();
    const { x, y } = flight.at(-1)![1];
    const ship = new Vector3(x, y, 0);
    const depth = ship.clone().project(camera).z;
    const at = (ndcX: number, ndcY: number) => new Vector3(ndcX, ndcY, depth).unproject(camera);
    const { x: camX, y: camY } = camera.position;
    const viewHeight = at(0, 1).distanceTo(at(0, -1));
    const sky = viewWindow(LAYERS.sky, camX, camY, viewHeight, width / height);
    const spot = at(
      (2 * (extra.over.x - sky.shiftX)) / sky.spanX,
      (2 * (extra.over.y - sky.shiftY)) / sky.spanY,
    );
    camera.position.add(ship.sub(spot));
    camera.updateMatrixWorld();
  }
  shot.present(view.scene, view.camera, { exposure: post.exposure });
  view.dispose();
}

const expect = { minLuma: 0.03, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.06 };
const shot = (id: string, setup: ShotDef['setup']): ShotDef => ({
  id: `scene-transit-${id}`,
  expect,
  setup,
});

/** Holds on until this share of the line's sweep is used up. The spin is fastest just before 1. */
const held = (share: number) => (s: TransitState) => s.tSweep > share * s.stats.maxTetherAngle;

const release = (s: TransitState, dw: number, lost = false): GameEvent => ({
  type: 'tetherRelease',
  body: s.tBody,
  dw,
  w: s.w,
  bearing: s.bearing,
  forced: lost,
  quality: lost ? 'bad' : 'perfect',
});

/** Worst case for reading the play layer: a swing right on the brightest part of a kind of sky. */
const overSubject = (kind: PlaceKind, seed: number, name: string = kind): ShotDef =>
  shot(`over-${name}`, (s) => {
    const backdrop = { ...fxSunlike.backdrop, kind, seed };
    const spec: SystemSpec = { ...fxSunlike, backdrop };
    const start = near(spec, 2, 24, -1.9, 0.6, 1.2);
    const flight = film(spec, start, true, (_, p) => p !== null && p.dw > 0.12);
    return render(s, spec, flight, { over: skySubject(kind, seed)! });
  });

/** A dock with a speed limit, as in the finale. */
const dinerSpec: SystemSpec = { ...fxDock, dock: { ...fxDock.dock!, maxRelBeta: 0.25 } };
/** The way from planet 3 to planet 1. */
const onward = {
  x: bodyAt(fxSunlike, 1).x - bodyAt(fxSunlike, 3).x,
  y: bodyAt(fxSunlike, 1).y - bodyAt(fxSunlike, 3).y,
};

const shots: ShotDef[] = [
  overSubject('cluster', 977, 'young-cluster'),
  overSubject('cluster', 55862, 'old-cluster'),
  overSubject('bulge', 977),
  overSubject('halo', 977),
  shot('sunlike-wide', (s) =>
    render(s, fxSunlike, film(fxSunlike, { x: 46, y: -96, w: 1.0, bearing: 0.25 }, false)),
  ),
  shot('tethered', (s) =>
    render(
      s,
      fxSunlike,
      film(
        fxSunlike,
        near(fxSunlike, 2, 24, -1.9, 0.6, 1.2),
        true,
        (_, p) => p !== null && p.dw > 0.12,
      ),
    ),
  ),
  shot('bad-release', (s) =>
    render(
      s,
      fxSunlike,
      film(
        fxSunlike,
        near(fxSunlike, 2, 22, -0.4, 0.6, motionOf(fxSunlike, 2, 0.4)),
        true,
        (_, p) => p !== null && p.dw < -0.12,
      ),
    ),
  ),
  shot('prehold', (s) =>
    render(s, fxSunlike, film(fxSunlike, near(fxSunlike, 3, 40, -2.4, 0.6, 0.55), false)),
  ),
  {
    ...shot('portrait', (s) =>
      render(s, fxSunlike, film(fxSunlike, near(fxSunlike, 0, 50, -1.2, 0.7, 1.2), true)),
    ),
    width: 390,
    height: 844,
  },
  shot('scoop', (s) =>
    render(s, fxSunlike, film(fxSunlike, near(fxSunlike, 4, 30, -2.2, 0.7, 0.1), false)),
  ),
  shot('exit', (s) =>
    render(s, fxSunlike, film(fxSunlike, { x: 14, y: 448, w: 1.2, bearing: 0.02 }, false)),
  ),
  shot('fast', (s) =>
    render(s, fxSunlike, film(fxSunlike, { x: 60, y: -130, w: atanh(0.99), bearing: 0.35 }, false)),
  ),
  shot('binary', (s) =>
    render(s, fxBinary, film(fxBinary, { x: 30, y: -96, w: 0.9, bearing: 0 }, false)),
  ),
  shot('dock', (s) =>
    render(s, fxDock, film(fxDock, near(fxDock, fxDock.dock!.body, 40, -1.7, 0.4, 0.3), true)),
  ),
  shot('release-fx', (s) =>
    render(s, fxSunlike, film(fxSunlike, near(fxSunlike, 2, 20, 0.1, 1.0, 0.1), false), {
      ago: 9,
      events: (now) => [
        release(now, 0.4),
        { type: 'pickup', kind: 'snacks', amount: 1, id: 0, x: now.x - 14, y: now.y + 14, z: 0 },
      ],
    }),
  ),
  shot('damage', (s) =>
    render(s, fxBinary, film(fxBinary, near(fxBinary, 2, 9, -1.4, 0.7, 2.4), false), {
      ago: 6,
      events: (now) => [
        { type: 'collision', body: 2, x: now.x, y: now.y + 1 },
        { type: 'damage', amount: 1, cause: 'planet', hull: 2 },
      ],
    }),
  ),
  shot('spin', (s) =>
    render(s, fxSunlike, film(fxSunlike, near(fxSunlike, 3, 30, -1.9, 0.6, 1.2), true, held(0.4)), {
      state: { combo: 3, comboTimer: 0.9, dwEarned: 0.16 },
    }),
  ),
  shot('spin-full', (s) =>
    render(
      s,
      fxSunlike,
      film(fxSunlike, near(fxSunlike, 3, 30, -1.9, 0.8, 1.2), true, held(0.92)),
      {
        state: { combo: 6, comboTimer: 0.6, dwEarned: 0.32 },
      },
    ),
  ),
  shot('spin-wound', (s) =>
    render(
      s,
      fxSunlike,
      film(
        fxSunlike,
        near(fxSunlike, 3, 12, -1.9, 0.9, 1.2),
        true,
        (now) => now.tRadius < 7.51 && now.tSweep > 0.97 * now.stats.maxTetherAngle,
      ),
      { state: { dwEarned: 0.2 } },
    ),
  ),
  // The ring just left is grey, the next one gold, and both are in the picture with the ship between them.
  shot('chain', (s) =>
    render(
      s,
      fxSunlike,
      film(fxSunlike, near(fxSunlike, 3, 34, 1.2, 1, Math.atan2(onward.x, onward.y)), false),
      { state: { bodyBest: fxSunlike.bodies.map((b) => (b.id === 3 ? 0.6 : 0)), dwEarned: 0.2 } },
    ),
  ),
  shot('diner', (s) =>
    render(
      s,
      dinerSpec,
      film(dinerSpec, near(dinerSpec, dinerSpec.dock!.body, 60, -1.2, 0.9, -0.5), false),
    ),
  ),
  shot('diner-pointer', (s) =>
    render(
      s,
      dinerSpec,
      film(dinerSpec, near(dinerSpec, dinerSpec.dock!.body, 200, 0.4, 1.1, 1.4), false),
    ),
  ),
  shot('spin-star', (s) =>
    render(s, fxSunlike, film(fxSunlike, near(fxSunlike, 0, 60, -1.9, 0.9, 1.2), true, held(0.3)), {
      state: { dwEarned: 0.05 },
    }),
  ),
  shot('spin-pace3', (s) =>
    render(
      s,
      fxSunlike,
      film(fxSunlike, near(fxSunlike, 3, 30, -1.9, 0.8, 1.2), true, held(0.92), 6),
      { state: { combo: 6, comboTimer: 0.6, dwEarned: 0.32 } },
    ),
  ),
  shot('sling-big', (s) =>
    render(s, fxSunlike, film(fxSunlike, near(fxSunlike, 2, 20, 0.1, 1.0, 0.1), false), {
      ago: 6,
      state: { combo: 4, comboTimer: 1, dwEarned: 0.6 },
      events: (now) => [
        release(now, 0.55),
        { type: 'pickup', kind: 'scrap', amount: 1, id: 0, x: now.x - 14, y: now.y + 14, z: 0 },
      ],
    }),
  ),
  shot('spin-lost', (s) => {
    const flight = film(fxSunlike, near(fxSunlike, 3, 30, -1.9, 0.8, 1.2), true, held(0.85));
    const free = transitSim.clone(flight.at(-1)![1]);
    for (let i = 0; i < 9; i++) {
      const from = transitSim.clone(free);
      for (let k = 0; k < 2; k++) transitSim.step(free, COAST);
      flight.push([from, transitSim.clone(free)]);
    }
    return render(s, fxSunlike, flight, { ago: 8, events: (now) => [release(now, -0.1, true)] });
  }),
];
export default shots;
