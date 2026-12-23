import type { GameEvent, SystemSpec, TransitState } from '@/contracts';
import { transit } from '@/sim';
import { defaultPostParams } from '../../post/params';
import type { ShotContext, ShotDef } from '../../shots/types';
import { createTransitView } from '../index';
import { bodyState } from '../kepler';
import { freeState, straightPath } from '../shots/fixtures';
import './index';

/** One shot per hazard kind on the sim's own test systems, seen through the real Transit view. */

const PATH = { seconds: 1.5, points: 22 };
const NO_EVENTS: readonly GameEvent[] = [];
const { fxPulsar, fxFlare, fxBelt, fxShell, fxJet, fxSunlike, fxGiant, fxRipples, fxBlackHole } =
  transit;

interface Moment {
  t: number;
  x: number;
  y: number;
  w: number;
  bearing: number;
  tweak?: (s: TransitState) => void;
}

async function render(shot: ShotContext, spec: SystemSpec, m: Moment): Promise<void> {
  const { ctx, width, height } = shot;
  const view = createTransitView({
    ctx,
    post: defaultPostParams(),
    modeBlend: 0,
    aspect: width / height,
  });
  view.resize?.(width / height, height);
  await view.load(spec);
  const state = freeState(spec, m);
  state.rockGone = new Uint8Array(
    spec.hazards.reduce((n, h) => n + (h.kind === 'belt' ? h.rocks.length : 0), 0),
  );
  m.tweak?.(state);
  const path = straightPath(state, PATH.seconds, PATH.points);
  ctx.shared.uTime.value = m.t;
  view.update(state, state, { alpha: 1, dt: 0, time: m.t }, NO_EVENTS, null, path, PATH.points);
  shot.present(view.scene, view.camera);
  view.dispose();
}

const expect = { minLuma: 0.03, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.06 };
const shot = (id: string, spec: SystemSpec, m: Moment): ShotDef => ({
  id,
  expect,
  setup: (s) => render(s, spec, m),
});

/** A point near a body at time t. */
function near(spec: SystemSpec, id: number, t: number, d: number, angle: number) {
  const b = bodyState(spec, id, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
  return { x: b.x + d * Math.cos(angle), y: b.y + d * Math.sin(angle) };
}

/** A flaring pulsar inside a belt of 120 rocks with an old shell passing through: four kinds at once. */
const busy: SystemSpec = {
  ...fxPulsar,
  name: 'Test Everything',
  hazards: [
    ...fxPulsar.hazards,
    ...fxBelt.hazards.map((h) =>
      h.kind === 'belt'
        ? {
            ...h,
            rocks: [0, 1].flatMap((k) =>
              h.rocks.map((r) => ({ ...r, r: r.r - 128, angle0: r.angle0 + k * 1.3 })),
            ),
          }
        : h,
    ),
    ...fxShell.hazards,
    ...fxFlare.hazards.map((h) =>
      h.kind === 'flare' ? { ...h, events: [{ ...h.events[0]!, t0: 5.4, angle: -2.3 }] } : h,
    ),
  ],
};

const shots: ShotDef[] = [
  shot('hazard-beam', fxPulsar, { t: 5.2, x: 34, y: -70, w: 0.7, bearing: 0.25 }),
  shot('hazard-flare-warn', fxFlare, { t: 3.5, x: 6, y: -86, w: 0.6, bearing: 0.1 }),
  shot('hazard-flare-front', fxFlare, { t: 5.1, x: 6, y: -92, w: 0.6, bearing: 0.1 }),
  shot('hazard-belt', fxBelt, {
    t: 6,
    x: 40,
    y: -212,
    w: 0.7,
    bearing: 0.05,
    tweak: (s) => s.rockGone.fill(1, 0, 6),
  }),
  shot('hazard-shell', fxShell, { t: 5, x: 24, y: -104, w: 0.6, bearing: 0 }),
  shot('hazard-jet', fxJet, { t: 5, x: 8, y: -88, w: 0.6, bearing: 0.15 }),
  shot('hazard-heat', fxSunlike, { t: 4, x: 22, y: -29, w: 0.6, bearing: 0.35 }),
  shot('hazard-wind-drag', fxGiant, { t: 2.2, x: 74, y: -84, w: 0.6, bearing: -0.1 }),
  shot('hazard-gwave', fxRipples, { t: 6, x: 58, y: -72, w: 0.7, bearing: -0.2 }),
  shot('hazard-blackhole-zones', fxBlackHole, { t: 4, x: 45, y: -44, w: 0.8, bearing: -0.1 }),
  shot('hazard-busy', busy, { t: 4.7, ...near(busy, 0, 4.7, 92, -1.2), w: 0.7, bearing: 0.1 }),
];
export default shots;
