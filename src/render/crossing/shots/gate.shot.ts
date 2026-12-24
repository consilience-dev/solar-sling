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

/** Flies through a gate and draws the picture `after` seconds later, or the last one of the flight. */
async function shoot(shot: ShotContext, after: number | null): Promise<void> {
  const both = twoViews();
  const game = createRenderer({ renderer: shot.renderer, dynamicResolution: false });
  await game.init(shot.canvas, defaultQuality('high'));
  game.setMode('cruise');
  game.resize(shot.width, shot.height, 1);
  const { flight, crossing } = both;
  const leg = { ...momentum.makeLeg(3), rocks: [], gates: [], pickups: [] };
  const s = momentum.createFlight(leg, 0);
  const course = new Vector3(0, 0, -1);
  Object.assign(s, { z: 3000, vx: FAST * Math.sin(ASKEW), vy: 0, vz: FAST * Math.cos(ASKEW) });
  await flight.load(leg);
  flight.setCamera('free');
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

  const { info } = shot.renderer;
  const made = () => `${info.programs?.length} ${info.memory.geometries}`;
  const known = made();
  const pose = interpolateFlight(s, s, 1, createFlightPose());
  crossing.depart({ ...pose, camera: flight.camera as PerspectiveCamera });
  both.isCrossing = true;
  const sums = sampleCrossing({ ly: 4.2, short: 4 });
  const { time } = frame;
  const frames = Math.round(after / STEP);
  for (let i = 0; i <= frames; i++) {
    frame = { alpha: 1, dt: i ? STEP : 0, time: time + i * STEP };
    crossing.update(sums.at(i * STEP), frame);
    if (i === 0 || i === frames) game.render(frame);
  }
  if (made() !== known) throw new Error(`Something new was made: ${known} became ${made()}`);
}

const gate = (id: string, after: number | null): ShotDef => ({
  id: `crossing-gate-${id}`,
  expect: { maxClipped: 0.08 },
  setup: (shot) => shoot(shot, after),
});

export default [
  gate('flight', null),
  gate('00', 0),
  gate('02', 0.2),
  gate('05', 0.5),
  gate('09', 0.9),
];
