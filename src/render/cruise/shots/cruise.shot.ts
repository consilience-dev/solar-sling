import { Vector3 } from 'three';
import {
  type CruiseState,
  DEFAULT_BALANCE,
  type FrameInfo,
  type GameEvent,
  type LegLandmark,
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
  /** Part of a leg to change, for scenes the fixtures do not have. */
  edit?: Partial<LegSpec>;
  /** Sideways speed during the last moments, cu/s, for a dodge. */
  slide?: { seconds: number; velocity: [number, number] };
  /** Turn rate while the shot settles, rad/s, positive to the right. */
  turn?: number;
  exact?: boolean;
  targetCam?: boolean;
  /** Events fired this many seconds before the picture is taken. */
  events?: { before: number; list: GameEvent[] };
  /** Seconds of flight before the picture. */
  settle?: number;
}

/** A chain of wisps along the way and a bloom off to the side, as the leg generator will lay them. */
const PADS: Partial<LegSpec> = {
  pickups: [
    ...Array.from({ length: 6 }, (_, i) => ({
      id: i,
      kind: 'fuel' as const,
      amount: 3,
      x: 6 + 9 * i + 1.5 * i * i,
      y: -13 + 4 * i,
      z: 925 + 50 * i,
    })),
    { id: 6, kind: 'fuel', amount: 25, x: -70, y: 8, z: 1040 },
    { id: 7, kind: 'fuel', amount: 25, x: -260, y: 60, z: 2100 },
    { id: 8, kind: 'snacks', amount: 0.15, x: -16, y: -8, z: 930 },
    { id: 9, kind: 'scrap', amount: 5, x: 40, y: 12, z: 960 },
  ],
};

/** Open space with places in it: two drifting rock fields, a planet beside the way and one far off. */
const rocks = (x: number, y: number, z: number, spread: number, count: number) =>
  Array.from({ length: count }, (_, i) => {
    const a = i * 2.399;
    const r = spread * Math.sqrt((i + 0.5) / count);
    return {
      kind: 'debris' as const,
      x: x + r * Math.cos(a),
      y: y + 0.6 * r * Math.sin(a),
      z: z + spread * (((i * 0.618) % 1) - 0.5),
      radius: 7 + 9 * ((i * 0.37) % 1),
      damage: 1,
      vx: 4 * Math.sin(i),
    };
  });
const rogue = (x: number, y: number, z: number, radius: number) => ({
  kind: 'rogue' as const,
  body: 'planet' as const,
  x,
  y,
  z,
  radius,
  damage: 1,
  flybyRadius: radius * 2.2,
  flybyDw: 0.08,
});
const gate = (x: number, y: number, z: number, depth: number) => ({
  gap: { ax: x, ay: y, az: z - depth, bx: x, by: y, bz: z + depth, radius: 90 },
});
const LANDMARKS: LegLandmark[] = [
  { kind: 'asteroids', x: 260, y: 60, z: 1250, radius: 280, ...gate(120, 20, 1250, 200) },
  { kind: 'wreck', x: -170, y: 60, z: 560, radius: 120, ...gate(-60, 20, 560, 100) },
  { kind: 'nebula', x: -1000, y: 420, z: 3000, radius: 420, ...gate(-900, 380, 3000, 300) },
  { kind: 'pulsar', x: 900, y: 380, z: 2600, radius: 120, ...gate(700, 300, 2600, 100) },
];
const FIELD: Partial<LegSpec> = {
  landmarks: LANDMARKS,
  hazards: [
    ...rocks(260, 60, 1250, 260, 26),
    ...rocks(-1100, 420, 3600, 380, 18),
    rogue(-330, -60, 1300, 80),
    rogue(900, 260, 4200, 110),
  ],
};

function makeState(p: Pose): CruiseState {
  const leg = { ...(p.leg ?? sim.fxFork), ...p.edit };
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
  // The app's clock: 1.2 * gamma^0.3 sim seconds per real second, at most 3.5.
  const pace = Math.min(3.5, 1.2 * (1 - p.beta ** 2) ** -0.15);
  const speed = 150 * (speedFloor + (1 - speedFloor) * p.beta) * pace;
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
    if (p.slide && i < p.slide.seconds * FPS) {
      position.x -= p.slide.velocity[0] / FPS;
      position.y -= p.slide.velocity[1] / FPS;
    }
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
  { ...cruise('portrait', { beta: 0.55, at: [0, 0, 600] }), width: 780, height: 1688 },
  cruise('start-b030', { beta: 0.3 }),
  cruise('b090', { beta: 0.9, at: [0, 0, 600] }),
  cruise('b099', { beta: 0.99, at: [0, 0, 600] }),
  cruise('b097', { beta: 0.97, at: [0, 0, 600] }),
  cruise('b0995', { beta: 0.995, at: [0, 0, 600] }),
  cruise('exact', { beta: 0.9, at: [0, 0, 600], exact: true }),
  cruise('rings', { beta: 0.75, at: [10, -28, 4170] }),
  cruise('turning', { beta: 0.6, at: [40, 20, 900], target: 3, heading: [0.05, 0, 1], turn: 0.8 }),
  cruise('boost', {
    beta: 0.93,
    at: [30, 10, 1000],
    events: { before: 0.12, list: [{ type: 'boost', dw: 0.15, oberth: 1 }] },
  }),
  // The target is below the heading, right where the ship is drawn.
  cruise('over', { beta: 0.6, at: [0, 0, 600], heading: [0, 0.27, 1] }),
  cruise('field', { beta: 0.8, at: [0, 0, 300], edit: FIELD }),
  cruise('landmarks', { beta: 0.55, at: [-60, 40, 380], heading: [-0.08, 0.05, 1], edit: FIELD }),
  cruise('flyby', { beta: 0.7, at: [52, 10, 2330], heading: [0, 0, 1] }),
  // Rocks drifting across the way: two that will be on the path, one that will have left it.
  cruise('drift', {
    beta: 0.7,
    at: [0, 0, 600],
    heading: [0, 0, 1],
    edit: {
      landmarks: [],
      hazards: [
        { kind: 'debris', x: -80, y: 20, z: 960, radius: 16, damage: 1, vx: 26 },
        { kind: 'debris', x: 95, y: -30, z: 1080, radius: 18, damage: 1, vx: -24, vy: 6 },
        { kind: 'debris', x: 10, y: 0, z: 1200, radius: 15, damage: 1, vx: 20, vy: 12 },
      ],
    },
  }),
  // Near light speed the planet, its ring and its outline have to be in one place.
  cruise('flyby-fast', { beta: 0.97, at: [-230, -20, 500], heading: [0, 0, 1], edit: FIELD }),
  cruise('dust', { beta: 0.6, at: [-150, 20, 1440], heading: [0, 0, 1], state: { heat: 0.6 } }),
  cruise('dark', { beta: 0.5, at: [230, -40, 1880], heading: [0, 0, 1] }),
  cruise('debris', { beta: 0.5, at: [-52, 22, 1826], heading: [0, 0, 1] }),
  cruise('pads', { beta: 0.6, at: [0, -6, 880], heading: [0.02, 0, 1], edit: PADS }),
  cruise('dodge', {
    beta: 0.75,
    at: [20, 0, 1010],
    slide: { seconds: 0.14, velocity: [233, 0] },
    state: { dodgeTimer: 0.16, dodgeCooldown: 1.0 },
    events: { before: 0.14, list: [{ type: 'dodge', x: 1, y: 0, z: 0 }] },
  }),
  cruise('flow', {
    beta: 0.92,
    at: [0, -30, 4500],
    settle: 2,
    state: { flowActive: true, flowTimer: 3 },
  }),
  cruise('demolish', {
    beta: 0.7,
    at: [-70, 25, 1900],
    state: {
      ramTimer: 0.2,
      dodgeCooldown: 0,
      hazardFlag: Uint8Array.of(0, 0, 0, 1, 0, 0, 0, 0, 0, 0),
    },
    events: { before: 0.17, list: [{ type: 'demolish', hazard: 3 }] },
    settle: 1,
  }),
  cruise('clean-ring', {
    beta: 0.8,
    at: [0, -36, 4345],
    events: {
      before: 0.13,
      list: [{ type: 'ringPass', destination: 1, index: 0, clean: true }, { type: 'dodgeReset' }],
    },
  }),
  cruise('targetcam', {
    beta: 0.6,
    at: [300, 40, 2700],
    heading: [0.25, 0.05, 1],
    targetCam: true,
    settle: 2,
  }),
  cruise('core', { leg: sim.fxCore, target: 1, beta: 0.85, at: [-60, 10, 1400] }),
];
