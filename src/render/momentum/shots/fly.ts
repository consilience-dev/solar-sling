import { DT, type FrameInfo } from '@/contracts';
import { momentum } from '@/sim';
import { defaultQuality } from '../../core/quality';
import type { ShotContext, ShotDef } from '../../shots/types';
import { type Approach, type CameraMode, type Landing, openFlight, type Taken } from '..';

type FlightEvent = momentum.FlightEvent;
type FlightState = momentum.FlightState;
type Input = momentum.FlightInput;

const TICKS_PER_FRAME = 2;
/** Frames gone through before the picture, so that camera, fire and streaks have settled. */
const LEAD = 60;
/** Frames kept so that a picture can be taken before an event. */
const BEFORE = 120;
const SEED = 3;
/** The prototype's budget for a MacBook. */
const MAX_DRAW_CALLS = 60;
const MAX_TRIANGLES = 400_000;

export interface Take {
  /** The course to fly. Without it, the model's own simple one. */
  leg?: momentum.FlightLeg;
  /** Seconds of flight before the picture. */
  seconds?: number;
  w?: number;
  /** The ship's own speed at the start, cu/s, along its nose. */
  speed?: number;
  /** Who flies: a pilot of the model's own, or hands. */
  pilot?: momentum.Pilot;
  hands?: (seconds: number) => Partial<Input>;
  camera?: CameraMode;
  /** A locked ring, and the right stick. */
  lock?: number;
  look?: [x: number, y: number];
  /** What gets the rim of things that the drift will take. */
  ahead?: Taken;
  /** What the model says of the surface ahead. */
  landing?: Landing;
  /** What the flight says of the locked ring. */
  approach?: Approach;
  /** Changes the state just before the picture, for flights that the model cannot do yet. */
  pose?: (s: FlightState) => void;
  fuel?: number;
  /** Frames to go through before the picture, for a camera that has to come level first. */
  lead?: number;
  /** Fly it a second time, and fail if that compiles the shader of the signs again. */
  again?: boolean;
  /** Stop this long after the first event of this kind instead, or the `nth`, or before it if negative. */
  after?: { type: FlightEvent['type']; seconds: number; nth?: number };
}

const IDLE: Input = {
  ...{ engine: 'rocket', pitch: 0, yaw: 0, roll: 0, dirX: 0, dirY: 0 },
  ...{ thrust: false, boost: false, dodge: false },
};
const LONGEST = 60;

/** Flies the real model and returns the last frames as pairs of ticks. */
function fly(take: Take) {
  const s = momentum.createFlight(take.leg ?? momentum.makeLeg(SEED), take.w ?? 0.8);
  if (take.speed !== undefined) s.vz = take.speed;
  if (take.fuel !== undefined) s.fuel = take.fuel;
  const lead = take.lead ?? LEAD;
  const frames: Array<{ prev: FlightState; curr: FlightState; events: FlightEvent[] }> = [];
  const freeze = (): FlightState => ({
    ...s,
    nose: [...s.nose],
    up: [...s.up],
    right: [...s.right],
    push: [...s.push],
    keel: [...s.keel],
    gas: [...s.gas],
    sling: s.sling && { ...s.sling, gas: [...s.sling.gas] },
    wispTaken: s.wispTaken.slice(),
    orbTaken: s.orbTaken.slice(),
    gateTaken: s.gateTaken.slice(),
    rockHit: s.rockHit.slice(),
  });
  let end = take.seconds ?? LONGEST;
  let seen = false;
  let count = 0;
  while (s.seconds < end && s.outcome === null) {
    let prev = freeze();
    const events: FlightEvent[] = [];
    for (let i = 0; i < TICKS_PER_FRAME; i++) {
      prev = freeze();
      momentum.stepFlight(s, take.pilot?.(s) ?? { ...IDLE, ...take.hands?.(s.seconds) }, DT);
      events.push(...s.events.map((e) => ({ ...e })));
    }
    count += events.filter((e) => e.type === take.after?.type).length;
    if (take.after && !seen && count >= (take.after.nth ?? 1)) {
      seen = true;
      end = s.seconds + take.after.seconds;
    }
    const curr = freeze();
    take.pose?.(prev);
    take.pose?.(curr);
    frames.push({ prev, curr, events });
    if (frames.length > lead + BEFORE) frames.shift();
  }
  if (take.after && !seen) throw new Error(`No ${take.after.type} on this flight`);
  const cut = Math.max(0, Math.round(-(take.after?.seconds ?? 0) / (TICKS_PER_FRAME * DT)));
  return { leg: s.leg, frames: frames.slice(0, frames.length - cut).slice(-lead) };
}

async function shoot(shot: ShotContext, take: Take): Promise<void> {
  const { game, view } = await openFlight(shot.canvas, defaultQuality('high'), shot.renderer);
  game.resize(shot.width, shot.height, 1);
  const { leg, frames } = fly(take);
  // `renderer.info` has the type of a program, but not its own types.
  const signs = () => {
    const all = (shot.renderer.info.programs ?? []) as unknown as { id: number; type: string }[];
    return new Set(all.filter((p) => p.type === 'SpriteMaterial').map((p) => p.id));
  };
  const known = await show();
  if (take.again) {
    const fresh = [...(await show())].filter((id) => !known.has(id));
    if (known.size === 0) throw new Error('No sign on this flight');
    if (fresh.length > 0) throw new Error('The signs were compiled again');
  }

  async function show() {
    await view.load(leg);
    if (take.lock !== undefined) view.setLock(take.lock);
    view.look(...(take.look ?? [0, 0]));
    view.setCamera(take.camera ?? 'ring');
    view.setLanding(take.landing ?? null);
    view.setApproach(take.approach ?? null);
    if (take.ahead) view.setAhead(take.ahead);
    let frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
    frames.forEach(({ prev, curr, events }, i) => {
      frame = { alpha: 1, dt: i === 0 ? 0 : TICKS_PER_FRAME * DT, time: 10 + curr.seconds };
      view.update(prev, curr, frame, events);
    });
    game.render(frame);
    return signs();
  }
  const { drawCalls, triangles } = game.stats();
  if (drawCalls > MAX_DRAW_CALLS) throw new Error(`${drawCalls} draw calls`);
  if (triangles > MAX_TRIANGLES) throw new Error(`${triangles} triangles`);
}

export const flight = (id: string, take: Take): ShotDef => ({
  id: `momentum-${id}`,
  expect: { minLuma: 0.02, maxLuma: 0.6, minCoverage: 0.6, maxClipped: 0.08 },
  setup: (shot) => shoot(shot, take),
});
/** A key that is held from one moment to another. */
export const tap = (t: number, from: number, to: number) => (t >= from && t < to ? 1 : 0);
