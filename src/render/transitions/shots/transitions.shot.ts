import type { CruiseState, FrameInfo, SystemSpec, TransitState } from '@/contracts';
import { DEFAULT_BALANCE, DT } from '@/contracts';
import { cruise, transit } from '@/sim';
import { defaultQuality } from '../../core/quality';
import { createRenderer } from '../../core/renderer';
import type { ShotContext, ShotDef } from '../../shots/types';
import { COAST, launch, near, type Start } from '../../transit/shots/flights';
import { type CinematicContext, type CinematicKind, type SwoopKind, transitions } from '..';

const { transitSim, fxSunlike, fxDock, fxBinary } = transit;
const { cruiseSim, fxFork } = cruise;

const FRAME = 1 / 60;
/** Frames drawn before the picture that counts, so the exhaust and the exposure have a past. */
const LEAD_IN = 3;

const BETA = 0.82;
const W = Math.atanh(BETA);

/** A ship that has just crossed the rim of the sample system, coreward and a little to starboard. */
function leaving(spec: SystemSpec): TransitState {
  const bearing = 0.3;
  const r = spec.radius - 4;
  const s = launch(spec, { x: r * Math.sin(bearing), y: r * Math.cos(bearing), w: W, bearing });
  for (let i = 0; i < 2 / DT && s.outcome === null; i++) transitSim.step(s, COAST);
  return s;
}
function entering(spec: SystemSpec): TransitState {
  const { ship, run } = DEFAULT_BALANCE;
  return transitSim.create(spec, { lane: 1, w: 0.7 }, ship, run.start, DEFAULT_BALANCE);
}
function flying(bearing: number, z: number, w = W): CruiseState {
  const { ship, run } = DEFAULT_BALANCE;
  const target = fxFork.destinations[1]!;
  const s = cruiseSim.create(
    fxFork,
    { bearing, w, targetNode: target.nodeId },
    ship,
    { ...run.start },
    DEFAULT_BALANCE,
  );
  s.z = z;
  s.x = (target.x * z) / fxFork.length;
  s.y = (target.y * z) / fxFork.length;
  return s;
}

interface Scene {
  spec?: SystemSpec;
  stage: TransitState;
  flight: CruiseState;
  shows: 'transit' | 'cruise';
}

/** The real renderer with both real views, each drawn from a real state. */
async function open(shot: ShotContext, scene: Scene) {
  const game = createRenderer({ renderer: shot.renderer, dynamicResolution: false });
  await game.init(shot.canvas, defaultQuality('high'));
  game.resize(shot.width, shot.height, 1);
  transitions.reducedMotion = false;
  await game.transit.load(scene.stage.spec);
  await game.cruise.load(scene.flight.leg);
  let time = 12;
  const path = new Float32Array(0);
  const update = (dt: number): FrameInfo => {
    time += dt;
    const frame = { alpha: 1, dt, time };
    game.transit.update(scene.stage, scene.stage, frame, [], null, path, 0);
    game.cruise.update(scene.flight, scene.flight, frame, []);
    return frame;
  };
  game.setMode(scene.shows);
  // Settles the springs of both cameras and fills the exhaust trails, without drawing.
  for (let i = 0; i < 30; i++) update(FRAME);
  return { game, update };
}

async function film(shot: ShotContext, kind: SwoopKind, at: number): Promise<void> {
  const scene: Scene =
    kind === 'depart'
      ? { stage: leaving(fxSunlike), flight: flying(0.3, 0), shows: 'cruise' }
      : { stage: entering(fxSunlike), flight: flying(0.05, fxFork.length - 30), shows: 'transit' };
  const { game, update } = await open(shot, scene);
  void transitions.play(kind);
  const swoop = transitions.swoop!;
  if (at <= 0) game.render(update(0));
  else {
    game.render(update(0));
    const step = FRAME / swoop.seconds;
    swoop.progress = at - LEAD_IN * step;
    for (let i = 0; i < LEAD_IN; i++) game.render(update(FRAME));
  }
  transitions.stop();
}

export async function cine(
  shot: ShotContext,
  kind: CinematicKind,
  seconds: number,
  scene: Scene,
  context: CinematicContext = {},
): Promise<void> {
  const { game, update } = await open(shot, scene);
  transitions.cinematic(kind, context);
  // The title loads its own system.
  await new Promise((resolve) => setTimeout(resolve));
  game.render(update(0));
  const take = transitions.cinema!;
  take.time = seconds - LEAD_IN * FRAME;
  for (let i = 0; i < LEAD_IN; i++) game.render(update(FRAME));
  transitions.stop();
}

const expect = { minLuma: 0.015, maxLuma: 0.6, minCoverage: 0.5, maxClipped: 0.08 };
const strip = (kind: SwoopKind): ShotDef[] =>
  [0, 0.25, 0.5, 0.75, 1].map((at) => ({
    id: `tr-${kind}-${String(at * 100).padStart(2, '0')}`,
    expect,
    setup: (shot) => film(shot, kind, at),
  }));

export const beside = (spec: SystemSpec, id: number, distance: number, angle: number): Start =>
  near(spec, id, distance, angle, 0.5, 0.4);

export const stageOnly = (spec: SystemSpec, start: Start): Scene => ({
  stage: launch(spec, start),
  flight: flying(0, 0),
  shows: 'transit',
});

const dark = { ...expect, minLuma: 0.002, minCoverage: 0.02 };
const cinemas: ShotDef[] = [
  {
    id: 'cine-dock',
    expect,
    setup: (s) => cine(s, 'dock', 9, stageOnly(fxDock, beside(fxDock, 1, 11, -1.2))),
  },
  {
    id: 'cine-destroyed',
    expect,
    setup: (s) => cine(s, 'destroyed', 1.1, stageOnly(fxBinary, beside(fxBinary, 0, 24, -1.2))),
  },
  {
    id: 'cine-destroyed-flight',
    expect,
    setup: (s) =>
      cine(s, 'destroyed', 1.1, {
        ...stageOnly(fxSunlike, { x: 0, y: -200, w: 1, bearing: 0 }),
        flight: flying(0, 900),
        shows: 'cruise',
      }),
  },
  {
    id: 'cine-swallowed',
    expect: dark,
    setup: (s) =>
      cine(
        s,
        'swallowed',
        1.7,
        stageOnly(transit.fxBlackHole, beside(transit.fxBlackHole, 0, 12, -1.2)),
      ),
  },
  {
    id: 'cine-starved',
    expect: dark,
    setup: (s) =>
      cine(s, 'starved', 5, {
        ...stageOnly(fxSunlike, { x: 0, y: -200, w: 1, bearing: 0 }),
        flight: flying(0, 900),
        shows: 'cruise',
      }),
  },
  {
    id: 'cine-title',
    expect,
    setup: (s) => cine(s, 'title', 4, stageOnly(fxSunlike, { x: 0, y: -200, w: 1, bearing: 0 })),
  },
];

export default [...strip('depart'), ...strip('arrive'), ...cinemas];
