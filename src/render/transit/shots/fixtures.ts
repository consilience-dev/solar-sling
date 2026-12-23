import type {
  BodySpec,
  BodyState,
  GameEvent,
  PickupSpec,
  PlanetVisual,
  ReleasePreview,
  ResourceKind,
  StarVisual,
  SystemSpec,
  TransitState,
} from '@/contracts';
import { C_SU, DEFAULT_BALANCE, SHIP_RADIUS_SU, ShipMode } from '@/contracts';
import { atan2, atanh, hypot, sinh, tanh } from '@/core/dmath';
import { addVel } from '@/core/lorentz';
import { makeRng } from '@/core/prng';
import { bodyState } from '../kepler';

/** Hand-built systems and states for shots and tests of the view. The sim's own fixtures live with the sim. */

const KEPLER = 122;
/** Period for a circular speed that falls with the square root of distance, su/s at 1 su = KEPLER. */
const periodAt = (a: number) => (2 * Math.PI * a * Math.sqrt(a)) / KEPLER;

const star = (over: Partial<StarVisual> = {}): StarVisual => ({
  type: 'star',
  tempK: 5800,
  lumClass: 'dwarf',
  activity: 0.5,
  coronaScale: 2.2,
  seed: 11,
  ...over,
});
const planet = (
  cls: PlanetVisual['class'],
  palette: PlanetVisual['palette'],
  seed: number,
  over: Partial<PlanetVisual> = {},
): PlanetVisual => ({
  type: 'planet',
  class: cls,
  palette,
  seed,
  atmosphere: 0.6,
  rings: null,
  axisTilt: 1.05,
  cityLights: false,
  ...over,
});

function body(over: Partial<BodySpec> & Pick<BodySpec, 'id' | 'visual' | 'radius'>): BodySpec {
  return {
    kind: 'planet',
    name: `body ${over.id}`,
    parent: -1,
    orbit: null,
    mass: 1,
    collide: 'bounce',
    damage: 1,
    anchor: { ringRadius: over.radius * 2 + 14, minRadius: over.radius * 1.35 + 1 },
    heat: null,
    scoop: null,
    spin: null,
    decay: null,
    pulsation: null,
    ...over,
  };
}
const orbit = (a: number, phase: number, e = 0, period = periodAt(a)) => ({
  a,
  e,
  argPeri: 0.6,
  meanAnomaly0: phase - 0.6,
  period,
  dir: 1 as const,
});

function scatter(count: number, seed: number, orbits: readonly number[]): PickupSpec[] {
  const rng = makeRng(seed);
  const kinds: ResourceKind[] = [
    'fuel',
    'snacks',
    'scrap',
    'fuel',
    'boost',
    'scrap',
    'exotic',
    'hull',
  ];
  return Array.from({ length: count }, (_, id) => ({
    id,
    kind: kinds[id % kinds.length]!,
    amount: 5,
    body: -1,
    r: rng.pick(orbits) + rng.range(-26, 26),
    angle0: rng.range(-Math.PI, Math.PI),
    angVel: 0,
  }));
}

const frame = (over: Partial<SystemSpec> & Pick<SystemSpec, 'bodies' | 'pickups'>): SystemSpec => ({
  version: 1,
  nodeId: 0,
  seed: 1,
  archetype: 'sunlike',
  region: 'localArm',
  name: 'Test stage',
  tier: 0.3,
  radius: 520,
  fields: [],
  hazards: [],
  entryLanes: [
    { offset: -120, label: 'port' },
    { offset: 0, label: 'centre' },
    { offset: 120, label: 'starboard' },
  ],
  exitBearings: [-0.5, 0.05, 0.62],
  dock: null,
  backdrop: {
    palette: 'indigo',
    accent: 'teal',
    seed: 5,
    nebulaDensity: 0.7,
    starDensity: 0.45,
    features: ['galaxyBand'],
  },
  codexKey: 'sunlike',
  dwPar: 0.25,
  ...over,
});

export function sunlikeStage(): SystemSpec {
  return frame({
    bodies: [
      body({ id: 0, kind: 'star', visual: star(), radius: 15, collide: 'burn', damage: 2 }),
      body({
        id: 1,
        radius: 4,
        orbit: orbit(74, 2.2),
        visual: planet('lava', ['#1c0d10', '#7a2b1c', '#ff9a4a'], 3),
      }),
      body({
        id: 2,
        radius: 5.5,
        orbit: orbit(128, -0.35),
        visual: planet('terran', ['#123a6b', '#2f8f5b', '#e8f2ff'], 7, { atmosphere: 0.9 }),
      }),
      body({
        id: 3,
        radius: 4.5,
        orbit: orbit(196, 3.5),
        visual: planet('desert', ['#5a2d18', '#c9793a', '#ffd9a0'], 9),
      }),
      body({
        id: 4,
        radius: 11,
        orbit: orbit(292, 0.42),
        scoop: { inner: 15, outer: 24, resource: 'fuel', rate: 6 },
        visual: planet('gasGiant', ['#6b3a2a', '#d99a5b', '#ffe9c4'], 21, {
          rings: { inner: 1.45, outer: 2.15, tint: '#e6cfa8' },
        }),
      }),
      body({
        id: 5,
        kind: 'moon',
        parent: 4,
        radius: 2.2,
        orbit: orbit(46, 2.1, 0, 26),
        visual: planet('rocky', ['#2b2b33', '#7d7a86', '#cfcbd6'], 31, { atmosphere: 0 }),
      }),
      body({
        id: 6,
        radius: 7.5,
        orbit: orbit(410, 1.9),
        visual: planet('iceGiant', ['#123a7a', '#3aa0d8', '#c9f4ff'], 41),
      }),
    ],
    pickups: scatter(36, 77, [74, 128, 196, 292, 410]),
  });
}

export function binaryStage(): SystemSpec {
  return frame({
    archetype: 'binary',
    region: 'sagittariusArm',
    backdrop: {
      palette: 'crimson',
      accent: 'rose',
      seed: 19,
      nebulaDensity: 0.75,
      starDensity: 0.5,
      features: ['dustLane'],
    },
    bodies: [
      body({
        id: 0,
        kind: 'star',
        radius: 13,
        orbit: orbit(38, 0.5, 0.1, 22),
        collide: 'burn',
        visual: star({ tempK: 9200, seed: 3 }),
      }),
      body({
        id: 1,
        kind: 'star',
        radius: 10,
        orbit: orbit(38, 0.5 + Math.PI, 0.1, 22),
        collide: 'burn',
        visual: star({ tempK: 3600, seed: 4, activity: 0.8 }),
      }),
      body({
        id: 2,
        radius: 5,
        orbit: orbit(118, 5.1),
        visual: planet('ocean', ['#0b2a5c', '#1f6fc2', '#d9f3ff'], 5),
      }),
      body({
        id: 3,
        radius: 6,
        orbit: orbit(190, 2.9),
        visual: planet('ice', ['#4a6a8c', '#a9d4ea', '#ffffff'], 6),
      }),
    ],
    pickups: scatter(24, 12, [60, 118, 190]),
  });
}

export interface StateSetup {
  t?: number;
  x: number;
  y: number;
  w: number;
  bearing: number;
}

export function freeState(spec: SystemSpec, at: StateSetup): TransitState {
  const { ship, run } = DEFAULT_BALANCE;
  const p = sinh(at.w);
  return {
    tick: 0,
    t: at.t ?? 4,
    spec,
    stats: { ...ship },
    balance: DEFAULT_BALANCE,
    x: at.x,
    y: at.y,
    px: p * Math.sin(at.bearing),
    py: p * Math.cos(at.bearing),
    w: at.w,
    bearing: at.bearing,
    mode: ShipMode.Free,
    tBody: -1,
    tRadius: 0,
    tAngle: 0,
    tDir: 1,
    tWRel: 0,
    tWIn: 0,
    tSweep: 0,
    anchorWasDown: false,
    anchorArmed: false,
    boostWasDown: false,
    cooldown: 0,
    invuln: 0,
    stun: 0,
    heat: 0,
    bumpersLeft: 0,
    dockTimer: 0,
    res: { ...run.start },
    pickupTaken: new Uint8Array(spec.pickups.length),
    rockGone: new Uint8Array(0),
    hazardFlag: new Uint8Array(spec.hazards.length),
    properSeconds: 0,
    rationsUsed: 0,
    damageTaken: 0,
    tethers: 0,
    bestSling: 0,
    dwGained: 0,
    collected: { fuel: 0, snacks: 0, scrap: 0, exotic: 0, boost: 0, hull: 0 },
    outcome: null,
    exitBearing: 0,
    events: [],
  };
}

export interface SwingSetup {
  body: number;
  radius: number;
  /** Ship angle around the body, rad from +x. */
  angle: number;
  dir: 1 | -1;
  wRel: number;
  wIn: number;
  sweep: number;
  t?: number;
}

/** A mid-swing state with the release preview the sim would report for it (03-transit-spec section 6.3). */
export function swingState(
  spec: SystemSpec,
  s: SwingSetup,
): { state: TransitState; preview: ReleasePreview } {
  const t = s.t ?? 4;
  const b: BodyState = bodyState(spec, s.body, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
  const speed = tanh(s.wRel);
  const tangent = { x: -s.dir * Math.sin(s.angle) * speed, y: s.dir * Math.cos(s.angle) * speed };
  const v = addVel({ x: b.vx, y: b.vy }, tangent, { x: 0, y: 0 });
  const w = atanh(hypot(v.x, v.y));
  const bearing = atan2(v.x, v.y);
  const state = freeState(spec, {
    t,
    x: b.x + s.radius * Math.cos(s.angle),
    y: b.y + s.radius * Math.sin(s.angle),
    w,
    bearing,
  });
  Object.assign(state, {
    mode: ShipMode.Tethered,
    tBody: s.body,
    tRadius: s.radius,
    tAngle: s.angle,
    tDir: s.dir,
    tWRel: s.wRel,
    tWIn: s.wIn,
    tSweep: s.sweep,
    anchorWasDown: true,
  });
  const preview = {
    w,
    dw: w - s.wIn,
    bearing,
    wBest: s.wRel + atanh(hypot(b.vx, b.vy)),
    bearingBest: atan2(b.vx, b.vy),
  };
  return { state, preview };
}

/** Straight-line stand-in for the sim's `predict`. */
export function straightPath(s: TransitState, seconds: number, points: number): Float32Array {
  const out = new Float32Array(points * 2);
  const speed = tanh(s.w) * C_SU;
  for (let i = 0; i < points; i++) {
    const d = SHIP_RADIUS_SU + (speed * seconds * (i + 1)) / points;
    out[i * 2] = s.x + Math.sin(s.bearing) * d;
    out[i * 2 + 1] = s.y + Math.cos(s.bearing) * d;
  }
  return out;
}

export const releaseEvent = (s: TransitState, dw: number): GameEvent => ({
  type: 'tetherRelease',
  body: s.tBody,
  dw,
  w: s.w,
  bearing: s.bearing,
  forced: false,
  quality: 'perfect',
});
