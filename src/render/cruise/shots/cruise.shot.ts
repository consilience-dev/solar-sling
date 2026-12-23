import { Vector3 } from 'three';
import {
  type CruiseState,
  DEFAULT_BALANCE,
  type FrameInfo,
  type GameEvent,
  type LegSpec,
  type ShipStats,
} from '@/contracts';
import { cruise as sim } from '@/sim';
import { defaultQuality } from '../../core/quality';
import { createRenderer } from '../../core/renderer';
import type { ShotContext, ShotDef } from '../../shots/types';
import '..';
import type { CruiseGameView } from '..';

const FPS = 60;

interface Pose {
  leg?: LegSpec;
  beta: number;
  /** Sim position; the ship looks along `heading` or toward the target. */
  at?: [number, number, number];
  heading?: [number, number, number];
  target?: number;
  /** Extra state, for effects that the sim would produce. */
  state?: Record<string, unknown>;
  /** Turn rate while the shot settles, rad/s, positive to the right. */
  turn?: number;
  exact?: boolean;
  targetCam?: boolean;
  /** Events fired this many seconds before the picture is taken. */
  events?: { before: number; list: GameEvent[] };
  /** Seconds of flight before the picture. */
  settle?: number;
}

function makeState(p: Pose): CruiseState {
  const leg = p.leg ?? sim.fxFork;
  const { start } = DEFAULT_BALANCE.run;
  const stats: ShipStats = {
    anchorRingMul: 1,
    maxTetherAngle: 6,
    steerRateMul: 1,
    fuelUseMul: 1,
    maxFuel: 100,
    maxHull: 3,
    heatMul: 1,
    pickupRadius: 3,
    scoopRateMul: 1,
    maxSnacks: 3,
    hungerMul: 1,
    predictorSeconds: 1,
    boostDw: 0.15,
    oberthCap: 1,
    maxBoost: 3,
    dustMul: 1,
  } as ShipStats;
  const s = sim.create(
    leg,
    { bearing: 0, w: Math.atanh(p.beta), targetNode: p.target ?? 2 },
    stats,
    { ...start },
    DEFAULT_BALANCE,
  );
  return s;
}

/** Flies the view for a moment so that camera, trail and effects are settled, then draws one frame. */
async function shoot(shot: ShotContext, p: Pose): Promise<void> {
  const game = createRenderer({ renderer: shot.renderer, dynamicResolution: false });
  const quality = { ...defaultQuality('high'), exactBeaming: p.exact ?? false };
  await game.init(shot.canvas, quality);
  game.resize(shot.width, shot.height, 1);
  game.setMode('cruise');
  const view = game.cruise as CruiseGameView;
  const s = makeState(p);
  await view.load(s.leg);
  view.setTargetCam(p.targetCam ?? false);
  const at = p.at ?? [0, 0, 40];
  const target = s.leg.destinations.find((d) => d.nodeId === s.targetNode)!;
  const forward = p.heading
    ? new Vector3(...p.heading).normalize()
    : new Vector3(target.x - at[0], target.y - at[1], s.leg.length - at[2]).normalize();
  const { speedFloor } = s.balance.cruise;
  const speed = 150 * (speedFloor + (1 - speedFloor) * p.beta);
  const frames = Math.round((p.settle ?? 1.2) * FPS);
  const heading = new Vector3();
  const position = new Vector3(...at);
  // Walk backwards from the wanted pose, so the ship arrives at it on the last frame.
  const path: Array<{ position: Vector3; heading: Vector3 }> = [];
  for (let i = 0; i <= frames; i++) {
    const angle = (-(p.turn ?? 0) * i) / FPS;
    heading.copy(forward).applyAxisAngle(new Vector3(0, 1, 0), angle);
    path.unshift({ position: position.clone(), heading: heading.clone() });
    position.addScaledVector(heading, -speed / FPS);
  }
  Object.assign(s, p.state);
  let frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
  path.forEach((step, i) => {
    [s.x, s.y, s.z] = step.position.toArray();
    [s.nx, s.ny, s.nz] = step.heading.toArray();
    s.t = i / FPS;
    frame = { alpha: 1, dt: i === 0 ? 0 : 1 / FPS, time: 10 + i / FPS };
    const fire = p.events && i === frames - Math.round(p.events.before * FPS);
    view.update(s, s, frame, fire ? p.events!.list : []);
  });
  game.render(frame);
}

const cruise = (id: string, pose: Pose, expect: ShotDef['expect'] = {}): ShotDef => ({
  id: `scene-cruise-${id}`,
  expect: { minLuma: 0.02, maxLuma: 0.6, minCoverage: 0.6, maxClipped: 0.08, ...expect },
  setup: (shot) => shoot(shot, pose),
});

export default [
  cruise('start-b030', { beta: 0.3 }),
  cruise('b090', { beta: 0.9, at: [0, 0, 600] }),
  cruise('b099', { beta: 0.99, at: [0, 0, 600] }),
  cruise('b0995', { beta: 0.995, at: [0, 0, 600] }),
  cruise('exact', { beta: 0.9, at: [0, 0, 600], exact: true }),
  cruise('rings', { beta: 0.75, at: [10, -28, 4170] }),
  cruise('turning', { beta: 0.6, at: [40, 20, 900], target: 3, heading: [0.05, 0, 1], turn: 0.4 }),
];
