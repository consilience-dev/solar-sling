import { DT, type FrameInfo } from '@/contracts';
import { momentum } from '@/sim';
import { defaultQuality } from '../../core/quality';
import type { ShotContext, ShotDef } from '../../shots/types';
import { type CameraMode, openFlight } from '..';

type FlightEvent = momentum.FlightEvent;
type FlightState = momentum.FlightState;
type Input = momentum.FlightInput;

const TICKS_PER_FRAME = 2;
/** Frames drawn before the picture, so that camera, fire and streaks have settled. */
const LEAD = 60;
/** Frames kept so that a picture can be taken before an event. */
const BEFORE = 120;
const SEED = 3;
/** The prototype's budget for a MacBook. */
const MAX_DRAW_CALLS = 60;

interface Take {
  /** Seconds of flight before the picture. */
  seconds?: number;
  w?: number;
  /** Who flies: a pilot of the model's own, or hands. */
  pilot?: momentum.Pilot;
  hands?: (seconds: number) => Partial<Input>;
  camera?: CameraMode;
  fuel?: number;
  /** Stop this long after the first event of this kind instead, or before it if negative. */
  after?: { type: FlightEvent['type']; seconds: number };
}

const IDLE: Input = {
  ...{ engine: 'rocket', pitch: 0, yaw: 0, roll: 0, dirX: 0, dirY: 0 },
  ...{ thrust: false, boost: false, dodge: false },
};
const LONGEST = 60;

/** Flies the real model and returns the last frames as pairs of ticks. */
function fly(take: Take) {
  const s = momentum.createFlight(momentum.makeLeg(SEED), take.w ?? 0.8);
  if (take.fuel !== undefined) s.fuel = take.fuel;
  const frames: Array<{ prev: FlightState; curr: FlightState; events: FlightEvent[] }> = [];
  const freeze = (): FlightState => ({
    ...s,
    nose: [...s.nose],
    up: [...s.up],
    right: [...s.right],
    push: [...s.push],
    wispTaken: s.wispTaken.slice(),
    orbTaken: s.orbTaken.slice(),
    gateTaken: s.gateTaken.slice(),
    rockHit: s.rockHit.slice(),
  });
  let end = take.seconds ?? LONGEST;
  let seen = false;
  while (s.seconds < end && s.outcome === null) {
    let prev = freeze();
    const events: FlightEvent[] = [];
    for (let i = 0; i < TICKS_PER_FRAME; i++) {
      prev = freeze();
      momentum.stepFlight(s, take.pilot?.(s) ?? { ...IDLE, ...take.hands?.(s.seconds) }, DT);
      events.push(...s.events.map((e) => ({ ...e })));
    }
    if (take.after && !seen && events.some((e) => e.type === take.after?.type)) {
      seen = true;
      end = s.seconds + take.after.seconds;
    }
    frames.push({ prev, curr: freeze(), events });
    if (frames.length > LEAD + BEFORE) frames.shift();
  }
  if (take.after && !seen) throw new Error(`No ${take.after.type} on this flight`);
  const cut = Math.max(0, Math.round(-(take.after?.seconds ?? 0) / (TICKS_PER_FRAME * DT)));
  return { leg: s.leg, frames: frames.slice(0, frames.length - cut).slice(-LEAD) };
}

async function shoot(shot: ShotContext, take: Take): Promise<void> {
  const { game, view } = await openFlight(shot.canvas, defaultQuality('high'), shot.renderer);
  game.resize(shot.width, shot.height, 1);
  const { leg, frames } = fly(take);
  await view.load(leg);
  view.setCamera(take.camera ?? 'target');
  let frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
  frames.forEach(({ prev, curr, events }, i) => {
    frame = { alpha: 1, dt: i === 0 ? 0 : TICKS_PER_FRAME * DT, time: 10 + curr.seconds };
    view.update(prev, curr, frame, events);
  });
  game.render(frame);
  const { drawCalls } = game.stats();
  if (drawCalls > MAX_DRAW_CALLS) throw new Error(`${drawCalls} draw calls`);
}

const flight = (id: string, take: Take): ShotDef => ({
  id: `momentum-${id}`,
  expect: { minLuma: 0.02, maxLuma: 0.6, minCoverage: 0.6, maxClipped: 0.08 },
  setup: (shot) => shoot(shot, take),
});
const tap = (t: number, from: number, to: number) => (t >= from && t < to ? 1 : 0);

export default [
  flight('start', { seconds: 1 }),
  // Turns the nose up and to the side, then burns.
  flight('thrust', {
    seconds: 2.4,
    hands: (t) => ({ yaw: tap(t, 0.9, 1.1), pitch: tap(t, 0, 0.2), thrust: t > 1.2 }),
  }),
  flight('ship-cam', {
    ...{ seconds: 2, camera: 'ship' },
    hands: (t) => ({ roll: tap(t, 0, 0.25), yaw: tap(t, 0, 0.15), thrust: t > 1.2 }),
  }),
  // The nose points back at the camera while the ship coasts on, low on fuel.
  flight('backward', { seconds: 2.2, fuel: 12, hands: (t) => ({ yaw: tap(t, 0, 0.75) }) }),
  flight('boost', {
    after: { type: 'boost', seconds: 0.08 },
    hands: (t) => ({ yaw: tap(t, 0, 0.12), pitch: tap(t, 0, 0.12), boost: t > 1.1 }),
  }),
  // The gravity drive has no front: the hull leans, and an arrow shows the push.
  flight('drive', {
    seconds: 1.5,
    hands: (t) => ({ engine: 'drive', dirX: t > 0.8 ? -0.8 : 0, dirY: t > 0.8 ? 0.6 : 0 }),
  }),
  flight('field', { seconds: 9, pilot: momentum.carefulPilot() }),
  flight('fast', { seconds: 9, w: 2.4, pilot: momentum.carefulPilot() }),
  // The rock on the ship's path has its red outline.
  flight('threat', {
    pilot: momentum.straightPilot(),
    after: { type: 'hit', seconds: -0.8 },
  }),
  flight('hit', { pilot: momentum.straightPilot(), after: { type: 'hit', seconds: 0.12 } }),
  flight('gate', { pilot: momentum.carefulPilot(), after: { type: 'gate', seconds: 0.1 } }),
];
