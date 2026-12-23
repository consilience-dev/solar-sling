import type { RegionId } from '@/contracts/galaxy';
import type { ResourceKind } from '@/contracts/run';
import type { BackdropSpec, PaletteId, PlanetVisual } from '@/contracts/system';

export type PlanetClass = PlanetVisual['class'];
export type Range = readonly [number, number];
export type Palette3 = [string, string, string];
type Feature = BackdropSpec['features'][number];

/** Every number the system generators share. Basis: 06-galaxy-and-systems.md section 3. Lengths in su. */
export const TABLES = {
  specVersion: 1,

  stage: {
    radius: [420, 700] as Range,
    /** Compact systems still get a stage this large, so there is room to turn. */
    smallest: [420, 480] as Range,
    /** Free space kept between the outermost anchor ring and the rim. */
    rimMargin: 16,
    /** Lane offsets as a fraction of the stage radius. */
    laneOffset: 0.45,
    /** The sim enters the ship this far inside the rim. */
    entryInset: 2,
  },

  speed: {
    /** Kept just under the 0.6 limit so rounding can never cross it. */
    maxBeta: 0.59,
    /** The fastest `parBodies` rapidities add up to gainShare * dwPar * boostFactor. */
    parBodies: 4,
    gainShare: 1.8,
    /** Outposts have a boost factor of 0, but their planets still have to move. */
    leastTarget: 0.12,
    /** Moon speed around its planet as a fraction of the planet's own speed. */
    moonShare: [0.35, 0.5] as Range,
  },

  /** Chains of swings, see chains.ts. Angles in the frame where bodies turn counter-clockwise. */
  chain: {
    /** Free flight between two rings, su, and the turn away from the body's own motion, rad. */
    gap: [60, 140] as Range,
    maxOff: 0.436,
    /** Links further toward the centre may turn more. */
    diveOff: 0.6,
    /** Links into small bodies that circle a moving hub, see hubs.ts. */
    hubOff: 0.8,
    /** Share of the tries that insist on a link from the first gate to the middle one. */
    linkedShare: 0.5,
    dives: [2, 4] as Range,
    /** How far inside the rim the gates orbit. That puts a ring within 100 su of every lane's start. */
    gateDepth: [76, 96] as Range,
    gateRing: 28,
    /** How far from the star's heat the centre lane passes, su. */
    laneClear: 2,
    /** Largest offset of the centre lane as a share of the stage radius. */
    widestCentre: 0.15,
    /** How far beside its lane a gate waits, as a share of its ring. */
    gateOffset: [0.6, 0.8] as Range,
    ring: [22, 28] as Range,
    /** Closest a line may be reeled in: this, or the surface plus `surface`. */
    minRadius: 4,
    surface: 1.8,
    /** Bodies besides the gates. */
    outer: [4, 6] as Range,
    inner: [3, 7] as Range,
    /** Everything with a ring, the star included. */
    mostBodies: 14,
    fewestBodies: 9,
    /** Space between the rings of neighbouring shells. */
    shellGap: [1, 6] as Range,
    search: 4,
    /** The outer chain keeps to this many shells, counted from the rim. */
    outerShells: 2,
    swapChance: 0.8,
    /** Where a release along the orbit leads out coreward, rad. */
    outerEnd: 0.9,
    /** Space between rings that share a shell. */
    clear: 4,
    turnStep: 0.04,
    maxTurn: 1.6,
    /** A normal hold, for the timing. */
    holdSeconds: 2,
    /** How much longer a player holds who winds all the way up. */
    windSeconds: 2.5,
    /** Largest turn of the first link inward after such a hold, rad. */
    lateOff: 0.5,
    /** All rapidities add up to `gain` times par, and no body has more than `most` of it. */
    gain: 2,
    /** Chains move at least this much when the centre offers a lot by itself. */
    leastGain: 0.8,
    most: 0.35,
    speedSteps: 30,
    /** Spacing of the points along a link, su. */
    pathStep: 9,
    tries: 80,
    /** Working layouts to choose from. */
    layouts: 6,
  },

  /** ring = max(ringFloor, ringPerRadius * radius); min = max(radius * minPerRadius, radius + minGap). */
  anchor: {
    /** Wide rings forgive late releases. Giants follow the same rule. */
    planet: { ringFloor: 28, ringPerRadius: 4.5, minPerRadius: 0, minGap: 2.5 },
    moon: { ringFloor: 16, ringPerRadius: 4.5, minPerRadius: 0, minGap: 2.5 },
    dwarfStar: { ringFloor: 0, ringPerRadius: 2.2, minPerRadius: 1.25, minGap: 0 },
    giantStar: { ringFloor: 0, ringPerRadius: 1.5, minPerRadius: 1.12, minGap: 0 },
    whiteDwarf: { ringFloor: 34, ringPerRadius: 0, minPerRadius: 0, minGap: 3 },
    neutronStar: { ringFloor: 44, ringPerRadius: 0, minPerRadius: 0, minGap: 4 },
    blackHole: { ringFloor: 0, ringPerRadius: 9, minPerRadius: 1.6, minGap: 0 },
    station: { ringFloor: 24, ringPerRadius: 0, minPerRadius: 0, minGap: 2 },
  },

  /**
   * Heat zone outer edge in body radii, and heat per second at the surface. The zones of dwarf stars end
   * inside their rings, so a ship can hold on without burning.
   */
  heat: {
    redDwarf: { extent: 1.8, rate: 0.7 },
    dwarf: { extent: 1.95, rate: 0.85 },
    giant: { extent: 1.6, rate: 0.7 },
    /** Absolute radius: a tiny star still cooks what hugs it. */
    whiteDwarf: { radius: 9, rate: 0.6 },
    neutronStar: { radius: 10, rate: 0.6 },
  },

  compact: {
    whiteDwarfRadius: 3,
    neutronStarRadius: 2,
    neutronSpinZone: 20,
    neutronSpinRate: 0.12,
    /** Multiples of the horizon radius. */
    holeIsco: 3,
    holeSpinZone: 4.5,
    holeSpinRate: 0.2,
    holeDecayRate: 6,
    holeDiskInner: 3,
    holeDiskOuter: 5.5,
    holeDiskHeat: 0.5,
    holeDiskTempK: 12000,
  },

  barycentreRadius: 1,

  dock: { radius: 3, holdSeconds: 1.2 },

  damage: { planet: 1, star: 2 },

  star: {
    sunlike: { radius: [14, 26] as Range, tempK: [4200, 7000] as Range, mass: [0.7, 1.4] as Range },
    redDwarf: { radius: [9, 14] as Range, tempK: [2600, 3700] as Range, mass: [0.1, 0.5] as Range },
    brownDwarf: {
      radius: [9, 12] as Range,
      tempK: [2400, 2700] as Range,
      mass: [0.02, 0.07] as Range,
    },
  },

  planet: {
    rockyRadius: [2.2, 3.6] as Range,
    giantRadius: [5, 8.5] as Range,
    moonRadius: [1, 1.8] as Range,
    /** Relative to a Sun-like star. Exaggerated: used for visuals only. */
    rockyMass: 0.00001,
    giantMass: 0.001,
    asteroidTints: ['#8d8378', '#7a6a5c', '#9a8f86', '#6f7480'],
    /** Moon orbit as a share of its planet's anchor ring. */
    moonOrbit: [0.5, 0.8] as Range,
    /** Orbit distance in stellar radii where each climate zone ends. */
    zones: { hot: 5.5, warm: 8.5, cool: 12 },
    ringChance: { gasGiant: 0.45, iceGiant: 0.3 } as Partial<Record<PlanetClass, number>>,
    ringSpan: { inner: [1.3, 1.5] as Range, outer: [1.9, 2.5] as Range },
    axisTilt: [0.7, 1.25] as Range,
    cityLightsChance: 0.2,
  },

  scoop: { inner: 1.5, outer: 6, fuelRate: 9, snackRate: 0.05, scrapRate: 5 },

  loot: {
    scrap: 35,
    /** Every snack pod is worth exactly 1, one hull pip. A stage has one, and a second with this chance. */
    secondSnack: { plain: 0.4, rich: 0.9 },
    exotic: 1,
    boost: 1,
    hull: 1,
    hullChance: 0.3,
    /** Multiplier for the kinds the map advertises for the node. */
    richMul: 1.6,
    /** Random spread of each total. Must stay below `tolerance`. */
    jitter: 0.1,
    tolerance: 0.25,
    piece: { fuel: 6, snacks: 1, scrap: 7, exotic: 1, boost: 1, hull: 1 } as Record<
      ResourceKind,
      number
    >,
  },

  pickups: {
    /** Harvest arcs around a body: 60 to 150 degrees long, at two or three radii. */
    arc: {
      perBody: [2, 3] as Range,
      count: [5, 9] as Range,
      span: [1.05, 2.6] as Range,
      /** Distance between neighbours, su. Even a slow spin gets that far within the combo window. */
      step: [4, 10] as Range,
      /** Least distance between two radii, su. Where there is room they take most of an even share. */
      gap: 5,
      evenShare: 0.75,
      /** Outermost radius as a share of the ring: a ship is on the line before it gets there. */
      reach: 0.85,
      /** Step of the search for a circle that no other body crosses, su. */
      search: 1,
      /**
       * The turn between two arcs is what a ship at `spinSpeed` su/s needs to reel in from one to the
       * other at full pull, `reelRate` of the radius per second.
       */
      spinSpeed: 32,
      reelRate: 0.8,
      /** Loot of each arc relative to the innermost. */
      weight: [1, 0.65, 0.45],
      /** The last pickup of an arc is worth this many of the others. */
      lastWorth: 2,
    },
    /** Bodies that get arcs. Fewer would be dull, more would spread the loot too thin. */
    hosts: [3, 4] as Range,
    /** How much luck there is in the choice of bodies, as a share of the stage radius. */
    hostShuffle: 0.15,
    /** Chance that the central body is one of them, at tier 0 and 1. */
    diveChance: [0.35, 0.8] as Range,
    /** Share of the fuel on a line where a good release leads, and its length. */
    trailShare: 0.3,
    trailCount: [3, 4] as Range,
    /** Spacing along that line, and how far out of the orbit it starts (share of the ring). */
    trailStep: 17,
    trailStart: 14,
    trailOffset: 0.65,
    /** Clear space kept around pickups. */
    clearance: 3,
    /** A hot body's innermost arc lies just inside its heat zone: going for it is a choice. */
    brink: 0.95,
  },

  /** How the first swings are lined up for a ship at par. */
  aim: {
    /** Miss distance as a share of the anchor ring. */
    offset: [0.4, 0.75] as Range,
  },

  /** Rapidities a stage may be entered at, relative to par for its tier. */
  entryW: { below: 0.5, above: 0.5, samples: 9 },

  /**
   * Speeds between those samples. They are spread evenly in the time taken to cross `crossing` su,
   * because slow ships give planets much more time to get in the way.
   */
  betweenW: { crossing: 1000, secondsApart: 2, samples: [5, 40] as Range },

  regionOrder: [
    'localArm',
    'sagittariusArm',
    'scutumArm',
    'normaArm',
    'bulge',
    'cmz',
    'nuclearCluster',
    'sgrA',
  ] as RegionId[],

  backdrop: {
    starDensity: [0.25, 1] as Range,
    nebulaDensity: [0.4, 0.9] as Range,
    /** Chance that primary and accent swap, so two systems of a region rarely look alike. */
    swapChance: 0.2,
    altAccentChance: 0.3,
    regions: {
      localArm: { main: 'indigo', accent: 'teal', alt: 'rose', features: ['galaxyBand'] },
      sagittariusArm: { main: 'crimson', accent: 'rose', alt: 'amber', features: ['dustLane'] },
      scutumArm: { main: 'emerald', accent: 'teal', alt: 'violet', features: ['distantCluster'] },
      normaArm: { main: 'violet', accent: 'indigo', alt: 'crimson', features: ['remnantWisps'] },
      bulge: { main: 'amber', accent: 'crimson', alt: 'violet', features: ['coreGlow'] },
      cmz: { main: 'rose', accent: 'amber', alt: 'violet', features: ['dustLane', 'coreGlow'] },
      nuclearCluster: { main: 'abyss', accent: 'amber', alt: 'rose', features: ['coreGlow'] },
      sgrA: { main: 'abyss', accent: 'violet', alt: 'amber', features: ['coreGlow'] },
    } as Record<
      RegionId,
      { main: PaletteId; accent: PaletteId; alt: PaletteId; features: Feature[] }
    >,
    /** Each entry is added with `extraChance` when the region does not already have it. */
    extras: ['dustLane', 'galaxyBand', 'distantCluster'] as Feature[],
    extraChance: 0.3,
  },

  atmosphere: {
    rocky: 0.15,
    lava: 0.35,
    desert: 0.4,
    ocean: 0.8,
    terran: 0.85,
    ice: 0.4,
    gasGiant: 0.7,
    iceGiant: 0.75,
  } as Record<PlanetClass, number>,

  /** Dark, mid, light. Each planet pairs a cool and a warm tone so it reads against any backdrop. */
  planetPalettes: {
    rocky: [
      ['#2b2433', '#8a6f6a', '#e8cdb0'],
      ['#1f2a3a', '#6d8195', '#dbe6ea'],
      ['#33211f', '#a8654a', '#f2c08a'],
      ['#2a2838', '#7a6c94', '#d9c6e8'],
      ['#26302b', '#7b8a66', '#e3e2b4'],
    ],
    lava: [
      ['#1c0b12', '#7a1f1c', '#ff8a3c'],
      ['#160d1e', '#6e1b45', '#ff6a5c'],
      ['#1a1210', '#8a3a12', '#ffc65c'],
      ['#120f1f', '#5b2a6e', '#ff9f6b'],
      ['#200a0a', '#a12a1a', '#ffd08a'],
    ],
    desert: [
      ['#4a2418', '#c9743a', '#ffdca0'],
      ['#3d1f2e', '#b8596a', '#ffc9a3'],
      ['#4a3212', '#cf9a3e', '#fff0b8'],
      ['#35263f', '#a66f8e', '#f7cfc0'],
      ['#4d2a10', '#d9861b', '#ffe6a8'],
    ],
    ocean: [
      ['#06214a', '#1673b8', '#a6f0ff'],
      ['#052f3f', '#12949a', '#c6ffe8'],
      ['#141a5a', '#3f5fd6', '#c4dcff'],
      ['#0a2a50', '#2a8fd0', '#ffe9c2'],
      ['#1b1450', '#5a4fd0', '#b8f2ff'],
    ],
    terran: [
      ['#0b2f5a', '#2f9a5a', '#f2f7e6'],
      ['#0a3550', '#6aa83a', '#fff3cf'],
      ['#1b2360', '#c06a4a', '#ffe8d0'],
      ['#083a48', '#b04f8a', '#ffe0f0'],
      ['#102a66', '#c9a23c', '#f6fff2'],
    ],
    ice: [
      ['#1e3a66', '#7fb8e0', '#f4fdff'],
      ['#2a2f6a', '#9a9be8', '#f6f2ff'],
      ['#14485a', '#6fd0d4', '#f0fff8'],
      ['#3a2f5e', '#c79ad0', '#fff2fb'],
      ['#24406a', '#8fc7c9', '#fff6e0'],
    ],
    gasGiant: [
      ['#5a2a1e', '#d98a4a', '#ffe9c4'],
      ['#4a1f3a', '#d4577a', '#ffd6b8'],
      ['#2a2360', '#8a6ad6', '#ffcfa8'],
      ['#5a3a10', '#e0a93c', '#fff4d0'],
      ['#123f4a', '#3fa89a', '#ffe0a8'],
    ],
    iceGiant: [
      ['#0c2f6a', '#3f8fe0', '#d2f6ff'],
      ['#0a4a5a', '#3cc4c8', '#eafff4'],
      ['#231f6e', '#6a6ff0', '#ffd9ec'],
      ['#123a5c', '#6ab0d8', '#fff1cf'],
      ['#31206a', '#a06ae8', '#d6f4ff'],
    ],
  } as Record<PlanetClass, Palette3[]>,
};
