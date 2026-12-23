import type { GameEvent, ReleasePreview, SystemSpec, TransitState } from '@/contracts';
import { atanh } from '@/core/dmath';
import { transit } from '@/sim';
import { defaultPostParams } from '../../post/params';
import type { ShotContext, ShotDef } from '../../shots/types';
import { createTransitView } from '../index';
import {
  COAST,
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
): Flight {
  const s = launch(spec, start);
  const frames: Flight = [];
  let ticks = 0;
  flyUntil(s, hold ? HOLD : COAST, (now, preview) => {
    if (ticks++ % 2 === 0) {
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
  extra: { events?: (s: TransitState) => GameEvent[]; ago?: number } = {},
): Promise<void> {
  const { ctx, width, height } = shot;
  const post = defaultPostParams();
  const view = createTransitView({ ctx, post, modeBlend: 0, aspect: width / height });
  view.resize?.(width / height, height);
  await view.load(spec);
  const path = new Float32Array(PATH.points * 2);
  const stride = Math.round((PATH.seconds * 120) / PATH.points);
  flight.forEach(([prev, curr], i) => {
    const left = flight.length - 1 - i;
    const time = TIME - left * FRAME;
    ctx.shared.uTime.value = time;
    const count = transitSim.predict(curr, PATH.seconds, stride, path);
    const events = left === extra.ago ? (extra.events?.(curr) ?? []) : [];
    view.update(prev, curr, { alpha: 1, dt: FRAME, time }, events, previewOf(curr), path, count);
  });
  shot.present(view.scene, view.camera, { exposure: post.exposure });
  view.dispose();
}

const expect = { minLuma: 0.03, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.06 };
const shot = (id: string, setup: ShotDef['setup']): ShotDef => ({
  id: `scene-transit-${id}`,
  expect,
  setup,
});

const release = (s: TransitState, dw: number): GameEvent => ({
  type: 'tetherRelease',
  body: s.tBody,
  dw,
  w: s.w,
  bearing: s.bearing,
  forced: false,
  quality: 'perfect',
});

const shots: ShotDef[] = [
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
];
export default shots;
