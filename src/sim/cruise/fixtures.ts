import { DEFAULT_BALANCE } from '@/contracts/balance';
import type {
  CruiseHazard,
  CruisePickup,
  LegDestination,
  LegSpec,
  NebulaSpec,
} from '@/contracts/cruise';
import { hypot, lerp, sin, TAU, tan } from '@/core/dmath';
import { makeRng } from '@/core/prng';

/**
 * Hand-made legs for tests, bots and the app until the leg generator exists. They are shared and read-only.
 * They pass `validateLeg` at tier 0.5 (`fxCore` at tier 1), except `fxHazards`, which blocks its own axis.
 */
const TUNING = {
  length: 6000,
  ringRadius: 60,
  captureRadius: 220,
  /** Ring planes as fractions of the leg (04-cruise-spec §5). */
  ringPlanes: [0.72, 0.79, 0.86, 0.92, 0.97],
  /** Sideways swing of the ring S-curve, as a fraction of the ring radius. */
  ringSwing: 0.4,
  /** Fuel pads (04-cruise-spec §5): chains of small wisps on the lines, big blooms off them. */
  padGap: 120,
  /** Sideways weave of a pad chain around its line, cu. */
  padWeave: 12,
  podRations: 0.15,
  scrap: 5,
  diskLegLy: 2900,
  coreLegLy: 590,
  tauStarYears: 5000,
};

const DEBRIS_CHAIN = { stepZ: 45, radius: 12 };

const { length, ringRadius, captureRadius } = TUNING;

/** Rings on the straight line from the origin to (x, y), displaced sideways along one S-curve. */
function approachRings(x: number, y: number): number[] {
  const first = TUNING.ringPlanes[0]!;
  return TUNING.ringPlanes.flatMap((f) => {
    const swing = ringRadius * TUNING.ringSwing * sin((TAU * (f - first)) / (1 - first));
    return [x * f + swing, y * f, length * f];
  });
}

function destination(nodeId: number, bearing: number, y: number, ringed = true): LegDestination {
  const x = length * tan(bearing);
  return { nodeId, x, y, captureRadius, rings: ringed ? approachRings(x, y) : [] };
}

type PickupRow = [kind: CruisePickup['kind'], amount: number, x: number, y: number, z: number];

const pickupList = (rows: PickupRow[]): CruisePickup[] =>
  rows.map(([kind, amount, x, y, z], id) => ({ id, kind, amount, x, y, z }));

const { podRations, scrap } = TUNING;
const { padWispFuel, padBloomFuel } = DEFAULT_BALANCE.cruise;

/** Fuel wisps that weave gently around the straight line to a destination. */
function padChain({ x, y }: LegDestination, fromZ: number, count: number): PickupRow[] {
  return Array.from({ length: count }, (_, i) => {
    const z = fromZ + i * TUNING.padGap;
    const weave = TUNING.padWeave * sin((TAU * i) / count);
    return ['fuel', padWispFuel, (x * z) / length + weave, (y * z) / length, z];
  });
}

type Point = readonly [x: number, y: number, z: number];

/** Fuel wisps on a straight course from one line across to another. */
function padLink(from: Point, to: Point, count: number): PickupRow[] {
  return Array.from({ length: count }, (_, i) => {
    const f = i / (count - 1);
    return [
      'fuel',
      padWispFuel,
      lerp(from[0], to[0], f),
      lerp(from[1], to[1], f),
      lerp(from[2], to[2], f),
    ];
  });
}

/** Three rocks, each one dodge to the right of and a little behind the one before. */
function debrisChain(x: number, y: number, z: number): CruiseHazard[] {
  const { dodgeDistance } = DEFAULT_BALANCE.cruise;
  return [0, 1, 2].map((i) => ({
    kind: 'debris',
    x: x + i * dodgeDistance,
    y,
    z: z + i * DEBRIS_CHAIN.stepZ,
    radius: DEBRIS_CHAIN.radius,
    damage: 1,
  }));
}

interface LegParts {
  seed: number;
  destinations: LegDestination[];
  hazards?: CruiseHazard[];
  pickups?: CruisePickup[];
  nebulae?: NebulaSpec[];
}

function diskLeg(parts: LegParts): LegSpec {
  const { seed, destinations, hazards = [], pickups = [], nebulae = [] } = parts;
  return {
    version: 1,
    seed,
    fromNode: 0,
    legLy: TUNING.diskLegLy,
    length,
    tauStarYears: TUNING.tauStarYears,
    ringRadius,
    destinations,
    hazards,
    pickups,
    backdrop: {
      regionFrom: 'localArm',
      regionTo: 'sagittariusArm',
      radiusLyFrom: 26700,
      radiusLyTo: 23800,
      lateralFrom: 0,
      lateralTo: 0,
      paletteFrom: 'teal',
      paletteTo: 'rose',
      starDensity: 0.25,
      nebulae,
      seed,
    },
  };
}

/** One destination dead ahead and nothing else. */
export const fxStraight: LegSpec = diskLeg({
  seed: 1,
  destinations: [destination(1, 0, 0, false)],
});

const forkDestinations = [
  destination(1, -0.2, 100),
  destination(2, 0, -50),
  destination(3, 0.2, 120),
] as const;

/**
 * The everyday leg: three destinations with a pad chain each and one linking them, two blooms off the
 * lines, a chain of rocks to smash, and one flyby to dare.
 */
export const fxFork: LegSpec = diskLeg({
  seed: 2,
  destinations: [...forkDestinations],
  hazards: [
    { kind: 'debris', x: 60, y: -30, z: 1200, radius: 8, damage: 1 },
    { kind: 'dust', x: -150, y: 20, z: 1500, radius: 90, heatRate: 0.5 },
    { kind: 'debris', x: 410, y: 60, z: 1700, radius: 9, damage: 1 },
    { kind: 'darkCloud', x: 260, y: -40, z: 2200, radius: 130, dragK: 0.15 },
    {
      kind: 'rogue',
      body: 'planet',
      x: 130,
      y: 40,
      z: 2600,
      radius: 40,
      damage: 1,
      flybyRadius: 110,
      flybyDw: 0.08,
    },
    { kind: 'dust', x: -300, y: 60, z: 3000, radius: 140, heatRate: 0.4 },
    { kind: 'darkCloud', x: -920, y: -80, z: 3700, radius: 120, dragK: 0.2 },
    ...debrisChain(75, -30, 3500),
  ],
  pickups: pickupList([
    ...padChain(forkDestinations[0], 2400, 5),
    ...padChain(forkDestinations[1], 1000, 5),
    ...padChain(forkDestinations[2], 2400, 5),
    ...padLink([30, 0, 900], [230, 25, 1380], 5),
    // Behind the first dust cloud, and beside the flyby.
    ['fuel', padBloomFuel, -200, 20, 2250],
    ['fuel', padBloomFuel, 250, 60, 2600],
    ['snacks', podRations, -70, -12, 1400],
    ['snacks', podRations, 590, 50, 2560],
    ['scrap', scrap, -470, 45, 2700],
    ['scrap', scrap, 130, 105, 2600],
    ['boost', 1, -800, 40, 4000],
  ]),
  nebulae: [
    { x: -2600, y: 500, z: 3500, radius: 1200, kind: 'emission', palette: 'rose', seed: 21 },
    { x: 2400, y: -700, z: 4800, radius: 900, kind: 'reflection', palette: 'indigo', seed: 22 },
    { x: 900, y: 2300, z: 5600, radius: 1100, kind: 'planetary', palette: 'teal', seed: 23 },
  ],
});

/** One of each hazard kind, all dead ahead. Coasting at w = 1 costs three hull pips and still arrives. */
export const fxHazards: LegSpec = diskLeg({
  seed: 3,
  destinations: [destination(1, 0, 0)],
  hazards: [
    { kind: 'dust', x: 0, y: 0, z: 1200, radius: 150, heatRate: 0.45 },
    { kind: 'darkCloud', x: 0, y: 0, z: 2000, radius: 150, dragK: 0.05 },
    { kind: 'debris', x: 0, y: 0, z: 2800, radius: 10, damage: 1 },
    {
      kind: 'rogue',
      body: 'brownDwarf',
      x: 0,
      y: 0,
      z: 3600,
      radius: 40,
      damage: 1,
      flybyRadius: 120,
      flybyDw: 0.1,
    },
  ],
});

/** Debris on a jittered grid, with a clear lane around the straight line to every destination. */
function debrisField(seed: number, destinations: readonly LegDestination[]): CruiseHazard[] {
  const field = { from: 1000, to: 4200, gap: 160, across: 5, spacing: 120, jitter: 45, lane: 60 };
  const rng = makeRng(seed);
  const hazards: CruiseHazard[] = [];
  for (let z = field.from; z <= field.to; z += field.gap) {
    for (let column = -field.across; column <= field.across; column++) {
      const x = column * field.spacing + rng.range(-field.jitter, field.jitter);
      const y = rng.range(-field.spacing, field.spacing);
      const radius = rng.range(6, 14);
      const isClear = destinations.every((d) => {
        const dx = x - (d.x * z) / length;
        const dy = y - (d.y * z) / length;
        // Both the straight line and the level course of a ship that never steers.
        return Math.min(hypot(dx, dy), hypot(dx, y)) > radius + field.lane;
      });
      if (isClear && rng.chance(0.35)) {
        hazards.push({ kind: 'debris', x, y, z, radius, damage: 1 });
      }
    }
  }
  return hazards;
}

const coreDestinations = [destination(1, -0.08, 150), destination(2, 0.08, -180)] as const;

/** Galactic-centre leg: thick debris, few light-years. */
export const fxCore: LegSpec = {
  ...diskLeg({
    seed: 4,
    destinations: [...coreDestinations],
    hazards: [...debrisField(4, coreDestinations), ...debrisChain(-70, 0, 3800)],
    pickups: pickupList([
      ...padChain(coreDestinations[0], 1600, 5),
      ...padChain(coreDestinations[1], 1600, 5),
      ...padLink([-90, 0, 2300], [110, 0, 2780], 5),
      ['fuel', padBloomFuel, 0, 0, 3000],
      ['fuel', padBloomFuel, -460, 0, 3500],
      ['fuel', padBloomFuel, 480, 0, 3700],
      ['exotic', 1, 20, 60, 2700],
      ['snacks', podRations, 200, -10, 1600],
      ['boost', 1, 0, -20, 4100],
    ]),
  }),
  legLy: TUNING.coreLegLy,
  backdrop: {
    regionFrom: 'cmz',
    regionTo: 'nuclearCluster',
    radiusLyFrom: 600,
    radiusLyTo: 10,
    lateralFrom: 0,
    lateralTo: 0,
    paletteFrom: 'amber',
    paletteTo: 'crimson',
    starDensity: 1,
    nebulae: [
      { x: 1900, y: 400, z: 4000, radius: 900, kind: 'remnant', palette: 'amber', seed: 41 },
      { x: -2100, y: -500, z: 5200, radius: 1000, kind: 'dark', palette: 'abyss', seed: 42 },
      { x: -700, y: 1900, z: 5600, radius: 800, kind: 'emission', palette: 'crimson', seed: 43 },
    ],
    seed: 4,
  },
};
