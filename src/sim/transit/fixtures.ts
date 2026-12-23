/**
 * Hand-authored systems for tests, bots and the app until the generators exist.
 * Bodies move on Kepler orbits: speed falls with the square root of the distance.
 */
import type {
  AnchorSpec,
  ArchetypeId,
  BodySpec,
  BodyVisual,
  FlareEvent,
  OrbitSpec,
  PaletteId,
  PickupSpec,
  PlanetVisual,
  ResourceKind,
  StarVisual,
  SystemSpec,
} from '@/contracts';
import { C_SU } from '@/contracts';
import { PI, TAU } from '@/core/dmath';

export interface TransitFixture {
  spec: SystemSpec;
  /** Lanes that a ship at the start rapidity can coast through without touching anything. */
  safeLanes: number[];
}

/* ---------- builders ---------- */

type Extras = Partial<Omit<BodySpec, 'kind' | 'name' | 'radius' | 'visual'>>;

function body(
  kind: BodySpec['kind'],
  name: string,
  radius: number,
  visual: BodyVisual,
  extras: Extras,
): BodySpec {
  return {
    id: 0, // set by `system`
    kind,
    name,
    parent: -1,
    orbit: null,
    radius,
    mass: 1,
    collide: 'bounce',
    damage: 1,
    anchor: null,
    heat: null,
    scoop: null,
    spin: null,
    decay: null,
    pulsation: null,
    visual,
    ...extras,
  };
}

const ring = (minRadius: number, ringRadius: number): AnchorSpec => ({ minRadius, ringRadius });

/** Orbit of size `a` whose mean speed is `beta`, starting at mean anomaly `at`. */
function orbit(a: number, beta: number, at: number, extras: Partial<OrbitSpec> = {}): OrbitSpec {
  return {
    a,
    e: 0,
    argPeri: 0,
    meanAnomaly0: at,
    period: (TAU * a) / (beta * C_SU),
    dir: 1,
    ...extras,
  };
}

/** Circular-orbit speed at `a` around a mass that gives speed `beta1` at distance `a1`. */
const kepler = (a: number, a1: number, beta1: number): number => beta1 * Math.sqrt(a1 / a);

const starLook = (tempK: number, extras: Partial<StarVisual> = {}): StarVisual => ({
  type: 'star',
  tempK,
  lumClass: 'dwarf',
  activity: 0.4,
  coronaScale: 1.8,
  seed: 11,
  ...extras,
});

const PLANET_PALETTES: Record<PlanetVisual['class'], [string, string, string]> = {
  rocky: ['#3b2f2a', '#8a6f5a', '#d6bfa3'],
  lava: ['#1b0d0c', '#7a1f12', '#ff8a3c'],
  desert: ['#5c3a21', '#c08a4e', '#f1d9a0'],
  ocean: ['#0a2747', '#1f6fa8', '#bfeaf5'],
  terran: ['#123a5a', '#2f8f6a', '#e6f2d8'],
  ice: ['#4a6a8a', '#a8cfe6', '#f4fbff'],
  gasGiant: ['#6b3f2a', '#d19a66', '#f7e3c1'],
  iceGiant: ['#1c3f7a', '#4f9fd6', '#c8f0f7'],
};

const planetLook = (
  kind: PlanetVisual['class'],
  seed: number,
  extras: Partial<PlanetVisual> = {},
): PlanetVisual => ({
  type: 'planet',
  class: kind,
  palette: PLANET_PALETTES[kind],
  seed,
  atmosphere: 0.5,
  rings: null,
  axisTilt: 1.1,
  cityLights: false,
  ...extras,
});

const planet = (
  name: string,
  look: PlanetVisual,
  radius: number,
  ringRadius: number,
  path: OrbitSpec,
  extras: Extras = {},
): BodySpec =>
  body('planet', name, radius, look, {
    mass: 0.01,
    orbit: path,
    anchor: ring(radius + 3, ringRadius),
    ...extras,
  });

const sun = (name: string, radius: number, look: StarVisual, extras: Extras = {}): BodySpec =>
  body('star', name, radius, look, {
    collide: 'burn',
    damage: 2,
    anchor: ring(radius + 6, radius * 4),
    heat: { radius: radius * 2.6, rate: 0.6 },
    ...extras,
  });

type Loot = Omit<PickupSpec, 'id'>;

/** `count` pickups evenly spaced on a circle around a body, or around the origin with body -1. */
function circleOf(
  kind: ResourceKind,
  amount: number,
  bodyId: number,
  r: number,
  count: number,
  angle0: number,
  angVel = 0,
): Loot[] {
  return Array.from({ length: count }, (_, i) => ({
    kind,
    amount,
    body: bodyId,
    r,
    angle0: angle0 + (i * TAU) / count,
    angVel,
  }));
}

interface Draft {
  archetype: ArchetypeId;
  name: string;
  bodies: BodySpec[];
  radius?: number;
  /** Lateral offsets of the port, centre and starboard lanes. */
  lanes?: [number, number, number];
  loot?: Loot[];
  palette?: PaletteId;
  fields?: SystemSpec['fields'];
  hazards?: SystemSpec['hazards'];
  dock?: SystemSpec['dock'];
}

function system(d: Draft): SystemSpec {
  const [port, centre, starboard] = d.lanes ?? [-150, 45, 150];
  return {
    version: 1,
    nodeId: 0,
    seed: 1,
    archetype: d.archetype,
    region: 'localArm',
    name: d.name,
    tier: 0.2,
    radius: d.radius ?? 420,
    bodies: d.bodies.map((b, id) => ({ ...b, id })),
    fields: d.fields ?? [],
    hazards: d.hazards ?? [],
    pickups: (d.loot ?? []).map((p, id) => ({ ...p, id })),
    entryLanes: [
      { offset: port, label: 'port' },
      { offset: centre, label: 'centre' },
      { offset: starboard, label: 'starboard' },
    ],
    exitBearings: [-0.5, 0, 0.5],
    dock: d.dock ?? null,
    backdrop: {
      palette: d.palette ?? 'indigo',
      accent: null,
      seed: 7,
      nebulaDensity: 0.5,
      starDensity: 0.4,
      features: ['galaxyBand'],
    },
    codexKey: d.archetype,
    dwPar: 0.3,
  };
}

/* ---------- the systems ---------- */

const sunK = (a: number): number => kepler(a, 90, 0.34);

export const fxSunlike: SystemSpec = system({
  archetype: 'sunlike',
  name: 'Test Sun',
  radius: 520,
  lanes: [-200, 60, 200],
  palette: 'amber',
  bodies: [
    sun('Sunny', 14, starLook(5800), {
      anchor: ring(22, 58),
      scoop: { inner: 18, outer: 30, resource: 'boost', rate: 0.25 },
    }),
    planet('Cinder', planetLook('lava', 21), 3.5, 24, orbit(90, sunK(90), 5.2)),
    planet(
      'Marble',
      planetLook('terran', 22, { cityLights: true }),
      5,
      32,
      orbit(150, sunK(150), 3.6),
    ),
    planet('Dune', planetLook('desert', 23), 4.5, 32, orbit(215, sunK(215), 0.4), {
      scoop: { inner: 6, outer: 12, resource: 'scrap', rate: 6 },
    }),
    planet('Goliath', planetLook('gasGiant', 24), 12, 56, orbit(310, sunK(310), 5.5), {
      mass: 0.1,
      anchor: ring(17, 56),
      scoop: { inner: 14, outer: 26, resource: 'fuel', rate: 14 },
    }),
    planet('Hoar', planetLook('ice', 25), 6, 40, orbit(425, sunK(425), 1.9), {
      scoop: { inner: 8, outer: 14, resource: 'snacks', rate: 0.3 },
    }),
    body('moon', 'Pebble', 1.6, planetLook('rocky', 26, { atmosphere: 0 }), {
      parent: 2,
      orbit: orbit(15, 0.08, 1),
      mass: 0.001,
      anchor: ring(3.2, 7),
    }),
  ],
  loot: [
    ...circleOf('fuel', 8, 1, 14, 3, 0.4, 0.5),
    ...circleOf('scrap', 5, 2, 24, 3, 1.1, 0.3),
    ...circleOf('snacks', 0.3, 3, 20, 3, 0.2, 0.3),
    ...circleOf('fuel', 10, 4, 34, 4, 0.7, 0.2),
    ...circleOf('scrap', 5, -1, 260, 6, 0.5),
    ...circleOf('boost', 1, -1, 120, 1, 1.4),
  ],
});

export const fxBinary: SystemSpec = system({
  archetype: 'binary',
  name: 'Test Binary',
  palette: 'teal',
  lanes: [-190, 80, 190],
  bodies: [
    sun('Castor', 10, starLook(6400), {
      orbit: orbit(30, 0.24, 0),
      anchor: ring(15, 40),
      heat: { radius: 24, rate: 0.6 },
    }),
    sun('Pollux', 9, starLook(4600, { seed: 12 }), {
      orbit: orbit(30, 0.24, PI),
      anchor: ring(14, 38),
      heat: { radius: 22, rate: 0.5 },
    }),
    planet('Janus', planetLook('ocean', 31), 5, 36, orbit(155, 0.25, 3.4)),
    planet('Gemma', planetLook('iceGiant', 32), 9, 48, orbit(275, 0.19, 0.2), {
      scoop: { inner: 11, outer: 20, resource: 'fuel', rate: 12 },
    }),
  ],
  loot: [...circleOf('scrap', 6, 2, 22, 4, 0), ...circleOf('fuel', 8, -1, 210, 5, 0.3)],
});

export const fxBlackHole: SystemSpec = system({
  archetype: 'blackHole',
  name: 'Test Black Hole',
  palette: 'violet',
  lanes: [-200, 90, 200],
  bodies: [
    body(
      'blackHole',
      'Maw',
      8,
      {
        type: 'blackHole',
        horizonRadius: 8,
        disk: { inner: 16, outer: 34, tempK: 9000 },
        spin: 0.8,
        jets: false,
        seed: 41,
      },
      {
        mass: 10,
        collide: 'horizon',
        damage: 0,
        anchor: ring(12, 90),
        heat: { radius: 34, rate: 0.35 },
        scoop: { inner: 16, outer: 34, resource: 'exotic', rate: 0.4 },
        spin: { zoneRadius: 48, rate: 0.3, sense: 1 },
        decay: { iscoRadius: 28, rate: 9 },
      },
    ),
    planet('Crumb', planetLook('rocky', 42), 5, 36, orbit(170, 0.34, 3.7)),
    planet('Morsel', planetLook('ice', 43), 6, 42, orbit(290, 0.26, 0.3)),
  ],
  fields: [{ kind: 'gravity', body: 0, mu: 420, soft: 10, maxRadius: 160 }],
  loot: circleOf('exotic', 1, 0, 40, 4, 0.2, 0.6),
});

const BELT_ROCKS = 60;
/** Golden-angle spacing, so that the rocks look scattered without randomness. */
const GOLDEN_ANGLE = 2.399963229728653;
const beltRocks = Array.from({ length: BELT_ROCKS }, (_, i) => ({
  r: 200 + ((i * 17) % 40),
  angle0: i * GOLDEN_ANGLE,
  radius: 1.2 + (i % 4) * 0.4,
}));
const beltHazard: SystemSpec['hazards'][number] = {
  kind: 'belt',
  body: 0,
  rRef: 220,
  angVelRef: (0.2 * C_SU) / 220,
  dir: 1,
  damage: 1,
  rocks: beltRocks,
};

export const fxBelt: SystemSpec = system({
  archetype: 'sunlike',
  name: 'Test Belt',
  palette: 'rose',
  lanes: [-290, 50, 290],
  bodies: [
    sun('Hearth', 12, starLook(5200)),
    planet('Inner', planetLook('desert', 51), 5, 34, orbit(110, 0.3, 4.4)),
    planet('Outer', planetLook('gasGiant', 52), 10, 50, orbit(330, 0.17, 1.2)),
  ],
  hazards: [beltHazard],
  loot: circleOf('scrap', 6, -1, 220, 10, 0.1, (0.2 * C_SU) / 220),
});

export const fxPulsar: SystemSpec = system({
  archetype: 'pulsar',
  name: 'Test Pulsar',
  palette: 'teal',
  lanes: [-330, 60, 330],
  bodies: [
    body(
      'neutronStar',
      'Metronome',
      4,
      { type: 'neutronStar', beams: true, beamHalfAngle: 0.07, magnetar: false, seed: 61 },
      {
        mass: 1.4,
        damage: 2,
        anchor: ring(8, 60),
        spin: { zoneRadius: 34, rate: 0.35, sense: 1 },
        scoop: { inner: 7, outer: 20, resource: 'exotic', rate: 0.5 },
      },
    ),
    planet('Tick', planetLook('rocky', 62), 4.5, 34, orbit(130, 0.32, 3.9)),
    planet('Tock', planetLook('lava', 63), 5, 38, orbit(225, 0.24, 0.6)),
  ],
  hazards: [
    {
      kind: 'beam',
      body: 0,
      count: 2,
      halfWidth: 0.07,
      innerRadius: 6,
      length: 300,
      angVel: 0.55,
      phase0: 0.3,
      damage: 1,
      stunSeconds: 0.7,
    },
  ],
  loot: circleOf('exotic', 1, 0, 45, 3, 0.4, 0.3),
});

const flareEvent = (t0: number, angle: number): FlareEvent => ({
  t0,
  warn: 1.5,
  angle,
  halfWidth: 0.45,
  speed: 45,
  range: 240,
  thickness: 6,
});

export const fxFlare: SystemSpec = system({
  archetype: 'redDwarf',
  name: 'Test Flare Star',
  palette: 'crimson',
  lanes: [-290, 55, 290],
  bodies: [
    sun('Grump', 9, starLook(3000, { activity: 1 })),
    planet('Near', planetLook('lava', 71), 3.5, 26, orbit(75, 0.33, 2.2)),
    planet('Mid', planetLook('ocean', 72), 4.5, 34, orbit(140, 0.24, 4.6)),
    planet('Far', planetLook('ice', 73), 5, 38, orbit(235, 0.186, 0.3)),
  ],
  hazards: [
    {
      kind: 'flare',
      body: 0,
      damage: 1,
      events: [flareEvent(4, -PI / 2), flareEvent(11, 0.2), flareEvent(18, 2.1), flareEvent(25, 1)],
    },
  ],
  loot: circleOf('fuel', 8, -1, 180, 6, 0.2),
});

export const fxShell: SystemSpec = system({
  archetype: 'supernovaRemnant',
  name: 'Test Remnant',
  palette: 'emerald',
  bodies: [
    body(
      'neutronStar',
      'Ember',
      4,
      { type: 'neutronStar', beams: false, beamHalfAngle: 0, magnetar: false, seed: 81 },
      { mass: 1.4, damage: 2, anchor: ring(8, 60) },
    ),
    planet('Husk', planetLook('rocky', 82), 5, 38, orbit(150, 0.28, 3.8)),
    planet('Shard', planetLook('lava', 83), 5, 38, orbit(260, 0.21, 0.4)),
  ],
  hazards: [
    {
      kind: 'shell',
      body: 0,
      t0: 2,
      speed: 26,
      thickness: 10,
      maxRadius: 400,
      heat: 0.4,
      kick: 0.15,
    },
  ],
  loot: circleOf('exotic', 1, -1, 200, 4, 0.6),
});

export const fxJet: SystemSpec = system({
  archetype: 'xrayBinary',
  name: 'Test Jet',
  palette: 'violet',
  lanes: [-180, 100, 180],
  bodies: [
    body(
      'blackHole',
      'Geyser',
      7,
      {
        type: 'blackHole',
        horizonRadius: 7,
        disk: { inner: 14, outer: 30, tempK: 12000 },
        spin: 0.9,
        jets: true,
        seed: 91,
      },
      {
        mass: 8,
        collide: 'horizon',
        damage: 0,
        anchor: ring(11, 70),
        decay: { iscoRadius: 22, rate: 8 },
      },
    ),
    sun('Donor', 13, starLook(9000, { seed: 92 }), {
      orbit: orbit(95, 0.3, 2.6),
      anchor: ring(19, 48),
      heat: { radius: 32, rate: 0.6 },
    }),
    planet('Spray', planetLook('iceGiant', 93), 7, 44, orbit(250, 0.24, 0.2)),
  ],
  hazards: [
    {
      kind: 'jet',
      body: 0,
      angle: PI / 2,
      halfWidth: 0.16,
      innerRadius: 10,
      length: 330,
      dwPerSecond: 0.25,
      heatRate: 0.2,
    },
    {
      kind: 'jet',
      body: 0,
      angle: -PI / 2,
      halfWidth: 0.16,
      innerRadius: 10,
      length: 330,
      dwPerSecond: 0.25,
      heatRate: 0.2,
    },
  ],
  loot: circleOf('fuel', 8, -1, 200, 4, 0.2),
});

export const fxDock: SystemSpec = system({
  archetype: 'outpost',
  name: 'Test Kiosk',
  palette: 'amber',
  radius: 360,
  lanes: [-150, 0, 150],
  bodies: [
    sun('Lamp', 9, starLook(4200), {
      orbit: orbit(70, 0.05, 2.4),
      anchor: ring(14, 40),
      heat: { radius: 22, rate: 0.5 },
    }),
    body(
      'station',
      'Snack Kiosk',
      5,
      { type: 'station', style: 'kiosk', seed: 101 },
      {
        orbit: orbit(60, 0.05, -PI / 2 - 0.75),
        mass: 0,
        collide: 'none',
        damage: 0,
        anchor: ring(7, 36),
      },
    ),
    planet('Signpost', planetLook('desert', 102), 5, 36, orbit(200, 0.15, 0.4)),
  ],
  dock: { body: 1, radius: 16, maxRelBeta: 1, holdSeconds: 1 },
});

export const fxEccentric: SystemSpec = system({
  archetype: 'hotJupiter',
  name: 'Test Comet World',
  palette: 'rose',
  lanes: [-280, 60, 280],
  bodies: [
    sun('Anchor', 11, starLook(5600)),
    planet(
      'Swoop',
      planetLook('gasGiant', 111),
      8,
      46,
      orbit(150, 0.22, 2.4, { e: 0.6, argPeri: 0.7 }),
    ),
    planet('Steady', planetLook('ocean', 112), 5, 36, orbit(330, 0.15, 1.5)),
  ],
  loot: circleOf('fuel', 8, 1, 26, 4, 0.2, 0.4),
});

export const fxEmpty: SystemSpec = system({
  archetype: 'sunlike',
  name: 'Test Lone Star',
  radius: 300,
  lanes: [-100, 45, 100],
  bodies: [sun('Solo', 12, starLook(5800))],
});

/** Pulsating giant: covers pulsation, wind and drag. */
export const fxGiant: SystemSpec = system({
  archetype: 'redGiant',
  name: 'Test Giant',
  palette: 'crimson',
  lanes: [-200, 110, 200],
  bodies: [
    sun('Bellows', 40, starLook(3300, { lumClass: 'giant' }), {
      anchor: ring(50, 105),
      heat: { radius: 75, rate: 0.5 },
      pulsation: { period: 9, amplitude: 0.18, phase0: 0 },
    }),
    planet('Cling', planetLook('lava', 121), 5, 34, orbit(165, 0.27, 5.2)),
    planet('Drift', planetLook('gasGiant', 122), 10, 50, orbit(280, 0.21, 0.2)),
  ],
  fields: [
    { kind: 'wind', body: 0, strength: 0.05, radius: 260 },
    { kind: 'drag', body: 0, inner: 0, outer: 85, k: 0.05 },
  ],
});

/** Merging black holes: covers gravitational-wave ripples and two moving horizons. */
export const fxRipples: SystemSpec = system({
  archetype: 'binaryBlackHole',
  name: 'Test Merger',
  palette: 'abyss',
  lanes: [-220, 100, 220],
  bodies: [0, PI].map((at, i) =>
    body(
      'blackHole',
      i === 0 ? 'Hum' : 'Thrum',
      6,
      { type: 'blackHole', horizonRadius: 6, disk: null, spin: 0.6, jets: false, seed: 131 + i },
      {
        mass: 20,
        collide: 'horizon',
        damage: 0,
        orbit: orbit(28, 0.4, at),
        anchor: ring(10, 44),
        decay: { iscoRadius: 16, rate: 8 },
      },
    ),
  ),
  fields: [{ kind: 'gwave', body: 0, amplitude: 0.04, wavelength: 90, omega: 0.857, radius: 300 }],
  loot: circleOf('exotic', 1, -1, 110, 4, 0.3),
});

/** Twelve bodies and a belt of 60 rocks: the performance benchmark. */
export const fxBusy: SystemSpec = system({
  archetype: 'sunlike',
  name: 'Test Crowd',
  radius: 520,
  lanes: [-290, 60, 290],
  bodies: [
    sun('Hub', 14, starLook(5900)),
    ...[80, 120, 165, 275, 330, 385, 450].map((a, i) =>
      planet(
        `Planet ${i + 1}`,
        planetLook('rocky', 141 + i),
        4 + (i % 3),
        26 + i * 2,
        orbit(a, kepler(a, 80, 0.34), i * 1.7 + 0.5, { e: i === 4 ? 0.05 : 0 }),
      ),
    ),
    ...[2, 3, 4, 5].map((parent, i) =>
      body('moon', `Moon ${i + 1}`, 1.4, planetLook('ice', 151 + i), {
        parent,
        orbit: orbit(14, 0.06, i),
        mass: 0.001,
        anchor: ring(3, 7),
      }),
    ),
  ],
  hazards: [beltHazard],
  loot: circleOf('scrap', 5, -1, 240, 12, 0.3),
});

/** Every fixture by name, for tests, bots and menus. */
export const TRANSIT_FIXTURES = {
  fxSunlike: { spec: fxSunlike, safeLanes: [0, 1, 2] },
  fxBinary: { spec: fxBinary, safeLanes: [0, 1, 2] },
  fxBlackHole: { spec: fxBlackHole, safeLanes: [0, 1, 2] },
  fxBelt: { spec: fxBelt, safeLanes: [0, 1, 2] },
  fxPulsar: { spec: fxPulsar, safeLanes: [0, 2] },
  fxFlare: { spec: fxFlare, safeLanes: [0, 2] },
  fxShell: { spec: fxShell, safeLanes: [0, 1, 2] },
  fxJet: { spec: fxJet, safeLanes: [0, 1, 2] },
  fxDock: { spec: fxDock, safeLanes: [0, 1, 2] },
  fxEccentric: { spec: fxEccentric, safeLanes: [0, 1, 2] },
  fxEmpty: { spec: fxEmpty, safeLanes: [0, 1, 2] },
  fxGiant: { spec: fxGiant, safeLanes: [0, 1, 2] },
  fxRipples: { spec: fxRipples, safeLanes: [0, 1, 2] },
  fxBusy: { spec: fxBusy, safeLanes: [0, 1, 2] },
} satisfies Record<string, TransitFixture>;
