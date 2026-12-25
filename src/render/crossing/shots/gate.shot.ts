import { type PerspectiveCamera, Vector3 } from 'three';
import type { FrameInfo } from '@/contracts';
import { momentum } from '@/sim';
import { defaultQuality } from '../../core/quality';
import { createRenderer } from '../../core/renderer';
import { type CruiseSceneView, registerCruiseView } from '../../core/views';
import { createFlightView, type FlightView } from '../../momentum';
import { createFlightPose, interpolateFlight } from '../../momentum/pose';
import type { ShotContext, ShotDef } from '../../shots/types';
import { type CrossingView, createCrossingView } from '..';
import { sampleCrossing } from '../sample';

const STEP = 1 / 60;
const TICKS = 2;
/** Frames of flight before the gate: the skies are painted meanwhile. */
const LEAD = 90;
/** Off the gate's normal, and fast: about the worst way through it. */
const FAST = 420;
const ASKEW = (35 * Math.PI) / 180;

/** A patch of the galaxy's band beside the ship, in shares of the picture, and how far its light may step at the gate. */
const PATCH = { x: 0.72, y: 0.32, wide: 0.2, high: 0.06 };
const MAX_STEP = 2;

/** Mean light of that patch, 0 to 255. */
function patchLight({ renderer, canvas }: ShotContext): number {
  const gl = renderer.getContext();
  const [w, h] = [canvas.width, canvas.height];
  const [wide, high] = [Math.floor(PATCH.wide * w), Math.floor(PATCH.high * h)];
  const px = new Uint8Array(wide * high * 4);
  gl.readPixels(
    ...([Math.floor(PATCH.x * w), Math.floor(PATCH.y * h), wide, high] as const),
    ...([gl.RGBA, gl.UNSIGNED_BYTE, px] as const),
  );
  let sum = 0;
  px.forEach((v, i) => {
    if (i % 4 < 3) sum += v;
  });
  return sum / (3 * wide * high);
}

/** The flight and the crossing in one renderer, as a run has them. */
function twoViews() {
  const made = {} as { flight: FlightView; crossing: CrossingView; isCrossing: boolean };
  registerCruiseView((host) => {
    made.flight = createFlightView(host);
    made.crossing = createCrossingView(host);
    made.isCrossing = false;
    const now = () => (made.isCrossing ? made.crossing : made.flight);
    return {
      get scene() {
        return now().scene;
      },
      get camera() {
        return now().camera;
      },
      prepare: (frame: FrameInfo) => now().prepare?.(frame),
      resize(aspect: number, height: number) {
        made.flight.resize?.(aspect, height);
        made.crossing.resize?.(aspect, height);
      },
      dispose() {
        made.flight.dispose();
        made.crossing.dispose();
      },
    } as unknown as CruiseSceneView;
  });
  return made;
}

/** A big body beside the way out, in the axes of the leg. A course has one. */
const BODIES = {
  star: { x: -480, y: 160, z: 4250, radius: 230, kind: 'star', rock: 0 },
  /** Just passed, for a look back. */
  behind: { x: -350, y: 250, z: 1700, radius: 300, kind: 'star', rock: 0 },
  planet: { x: 900, y: 40, z: 4500, radius: 420, kind: 'planet', rock: 0 },
};

/** Flies through a gate and draws the picture `after` seconds later, or the last one of the flight. */
async function shoot(
  shot: ShotContext,
  after: number | null,
  body?: keyof typeof BODIES,
  isLookingBack = false,
): Promise<void> {
  const both = twoViews();
  const game = createRenderer({ renderer: shot.renderer, dynamicResolution: false });
  await game.init(shot.canvas, defaultQuality('high'));
  game.setMode('cruise');
  game.resize(shot.width, shot.height, 1);
  const { flight, crossing } = both;
  const leg = { ...momentum.makeLeg(3), rocks: [], gates: [], pickups: [] };
  if (body) Object.assign(leg, { landmark: BODIES[body] });
  const s = momentum.createFlight(leg, 0);
  const course = new Vector3(0, 0, -1);
  Object.assign(s, { z: 3000, vx: FAST * Math.sin(ASKEW), vy: 0, vz: FAST * Math.cos(ASKEW) });
  await flight.load(leg);
  flight.setCamera('free');
  if (isLookingBack) for (const view of [flight, crossing]) view.look(0, 1);
  // Its own shots have the bubble, whose painting takes long here.
  crossing.setLook('sky');
  await crossing.load({ distance: 4.2, from: leg, course, start: new Vector3(0, 0, -3000) });

  let frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
  for (let i = 0; i <= LEAD; i++) {
    frame = { alpha: 1, dt: i ? STEP : 0, time: 10 + i * STEP };
    if (i) {
      const hands = { ...momentum.idle(), pitch: i < 20 ? 0.6 : 0, roll: i < 30 ? 0.5 : 0 };
      for (let k = 0; k < TICKS; k++) momentum.stepFlight(s, hands, STEP / TICKS);
    }
    crossing.idle(frame);
    flight.update(s, s, frame, []);
    // The flight is drawn a few times, as in a run, so that all it needs is there.
    if (i > LEAD - 3) game.render(frame);
  }
  if (after === null) return;

  const before = patchLight(shot);
  const { info } = shot.renderer;
  const made = () => `${info.programs?.length} ${info.memory.geometries}`;
  const known = made();
  const pose = interpolateFlight(s, s, 1, createFlightPose());
  crossing.depart({
    ...pose,
    camera: flight.camera as PerspectiveCamera,
    bodies: flight.bodies(),
  });
  both.isCrossing = true;
  const sums = sampleCrossing({ ly: 4.2, short: 4 });
  const { time } = frame;
  const frames = Math.round(after / STEP);
  for (let i = 0; i <= frames; i++) {
    frame = { alpha: 1, dt: i ? STEP : 0, time: time + i * STEP };
    crossing.update(sums.at(i * STEP), frame);
    if (i === 0 || i === frames) game.render(frame);
    // A planet or a look back has other things there.
    const step = i === 0 && !body ? patchLight(shot) - before : 0;
    if (Math.abs(step) > MAX_STEP)
      throw new Error(`The sky steps by ${step.toFixed(1)} at the gate`);
  }
  if (made() !== known) throw new Error(`Something new was made: ${known} became ${made()}`);
}

const gate = (
  id: string,
  after: number | null,
  body?: keyof typeof BODIES,
  isLookingBack?: boolean,
): ShotDef => ({
  id: `crossing-gate-${id}`,
  expect: { maxClipped: 0.08 },
  setup: (shot) => shoot(shot, after, body, isLookingBack),
});

export default [
  gate('flight', null),
  gate('00', 0),
  gate('02', 0.2),
  gate('05', 0.5),
  gate('09', 0.9),
  gate('10', 1),
  gate('star-flight', null, 'star'),
  gate('star-00', 0, 'star'),
  gate('star-02', 0.2, 'star'),
  gate('star-04', 0.4, 'star'),
  gate('star-07', 0.7, 'star'),
  gate('back-00', 0, 'behind', true),
  gate('back-02', 0.2, 'behind', true),
  gate('back-04', 0.4, 'behind', true),
  gate('back-08', 0.8, 'behind', true),
  gate('planet-00', 0, 'planet'),
  gate('planet-02', 0.2, 'planet'),
  gate('planet-04', 0.4, 'planet'),
];
