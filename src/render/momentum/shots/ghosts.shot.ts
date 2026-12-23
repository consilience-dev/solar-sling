import { type PerspectiveCamera, Vector3 } from 'three';
import type { FrameInfo } from '@/contracts';
import { ghosts, momentum } from '@/sim';
import { defaultQuality } from '../../core/quality';
import type { ShotContext, ShotDef } from '../../shots/types';
import { openFlight } from '..';
import { GHOST_COLORS, type GhostShip, GhostShips } from '../ghosts';

const DT = 1 / 120;
const TICKS = 4;
const SEED = 3;
const COURSE = { kind: 'track', id: 'shot', version: 1, options: {} };
/** 3 draw calls, and a sign and a small saucer for each of four ghosts. */
const MAX_DRAW_CALLS = 11;

type Hands = (seconds: number) => Partial<momentum.FlightInput>;
interface Ghost {
  rung: ghosts.Rung;
  label: string;
  hands: Hands;
}

const tap = (t: number, from: number, to: number) => (t >= from && t < to ? 1 : 0);
const leg = { ...momentum.makeLeg(SEED), rocks: [] };
const tuning = { ...momentum.FLIGHT_TUNING };
/** So much of a flight is enough for a picture, s. */
const LONG = 6;

function record({ rung, label, hands }: Ghost): ghosts.GhostRun {
  const flight = momentum.createFlight(leg, 0.8, tuning);
  const recorder = new ghosts.FlightRecorder(flight, COURSE);
  while (flight.seconds < LONG) {
    const input = ghosts.roundInput({ ...momentum.idle(), ...hands(flight.seconds) }, tuning);
    momentum.stepFlight(flight, input, DT);
    recorder.step(input);
  }
  // Only a flight that has ended is kept.
  flight.outcome = 'arrived';
  return recorder.finish({ name: label, rung, when: 0 })!;
}

/** Flies the pilot and the ghosts to a moment, through the real view, and draws the last frame. */
async function shoot(shot: ShotContext, seconds: number, mine: Hands, flyers: Ghost[]) {
  const { game, view } = await openFlight(shot.canvas, defaultQuality('high'), shot.renderer);
  game.resize(shot.width, shot.height, 1);
  await view.load(leg);
  view.setCamera('free');
  const camera = view.camera as PerspectiveCamera;
  const drawn = new GhostShips(shot.ctx);
  view.scene.add(drawn.object);
  const runs = flyers.map(record);
  const poses = runs.map(() => ghosts.newPose());
  const s = momentum.createFlight(leg, 0.8, tuning);
  let frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
  const at = new Vector3();
  let before = 0;
  while (s.seconds < seconds) {
    for (let k = 0; k < TICKS; k++)
      momentum.stepFlight(s, { ...momentum.idle(), ...mine(s.seconds) }, DT);
    frame = { alpha: 1, dt: TICKS * DT, time: 10 + s.seconds };
    view.update(s, s, frame, []);
    view.camera.updateMatrixWorld();
    const ships = runs.map(
      (run, i): GhostShip => ({
        pose: ghosts.poseAt(run, s.seconds, poses[i]!),
        events: ghosts.eventsBetween(run, before, s.seconds),
        color: GHOST_COLORS[run.pilot.rung],
        label: run.pilot.name,
        isAhead: true,
      }),
    );
    drawn.update(ships, at.set(s.x, s.y, -s.z), camera, frame.dt);
    before = s.seconds;
  }
  game.render(frame);
  const all = game.stats().drawCalls;
  drawn.object.visible = false;
  game.render(frame);
  const own = all - game.stats().drawCalls;
  if (own > MAX_DRAW_CALLS) throw new Error(`Ghosts take ${own} draw calls`);
  drawn.object.visible = true;
  game.render(frame);
}

const shot = (id: string, seconds: number, mine: Hands, flyers: Ghost[]): ShotDef => ({
  id: `ghosts-${id}`,
  expect: { minLuma: 0.01, maxLuma: 0.6 },
  setup: (context) => shoot(context, seconds, mine, flyers),
});

/** Ahead and to one side, by pushing off that way for a moment. */
const ahead =
  (yaw: number, pitch: number, more: Hands = () => ({})): Hands =>
  (t) => ({
    ...{ yaw: yaw * tap(t, 0, 0.25), pitch: pitch * tap(t, 0, 0.25), thrust: t > 0.3 && t < 1.4 },
    ...more(t),
  });
const coast: Hands = () => ({});
const cadet: Ghost = { rung: 'cadet', label: 'Cadet', hands: ahead(-1, 0.5) };
const pilot: Ghost = { rung: 'pilot', label: 'Pilot', hands: ahead(0.9, 0.45) };
const ace: Ghost = { rung: 'ace', label: 'Ace', hands: ahead(0.12, 0.62) };
const doing = (ghost: Ghost, more: Hands): Ghost => {
  const { hands } = ghost;
  return { ...ghost, hands: (t) => ({ ...hands(t), ...more(t) }) };
};

export default [
  shot('three', 2.6, coast, [cadet, pilot, ace]),
  shot('moves', 1.8, coast, [
    doing(cadet, (t) => ({ dodge: t > 1.62 })),
    doing(pilot, (t) => ({ yaw: t > 1.6 ? 1 : 0.9 * tap(t, 0, 0.25), dodge: t > 1.66 })),
    doing(ace, (t) => ({ boost: t > 1.65 })),
  ]),
  // Just past the pilot, rolled over and seen from behind.
  shot('near', 1.25, coast, [
    doing({ ...pilot, hands: ahead(-0.8, 0.5) }, (t) => ({ roll: tap(t, 0.5, 0.8) })),
  ]),
  // Left behind and to the upper left: only the arrow at the edge shows where it is.
  shot('arrow', 3, (t) => ({ thrust: 1, boost: tap(t, 0.2, 0.3) > 0 }), [cadet]),
  // The ghost flies the very same line, so nothing of it may be seen.
  shot('covered', 1.5, coast, [{ rung: 'ace', label: 'Ace', hands: coast }]),
];
