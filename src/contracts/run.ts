import type { ArchetypeId } from './galaxy';

/** Everything the player carries. All values are plain numbers so states clone cheaply. */
export interface Resources {
  /** Thruster propellant, 0..stats.maxFuel. Spent on steering in both modes. */
  fuel: number;
  /** Provisions in rations, 0..stats.maxSnacks. One ration = the par ship-time cost of one disk leg. Zero means the run ends (starved). */
  snacks: number;
  /** Common upgrade currency. */
  scrap: number;
  /** Rare upgrade currency from compact objects. */
  exotic: number;
  /** Boost charges, 0..stats.maxBoost (integers). */
  boost: number;
  /** Hull pips, 0..stats.maxHull (integers). Zero means the run ends (destroyed). */
  hull: number;
}
export type ResourceKind = keyof Resources;

export type UpgradeId =
  | 'anchor' // larger anchor rings
  | 'coolant' // longer tether hold
  | 'thrusters' // faster steering
  | 'efficiency' // less fuel per steer
  | 'tank' // more fuel capacity
  | 'plating' // more hull
  | 'heatShield' // slower heat build-up
  | 'scoop' // larger pickup radius, faster band scooping
  | 'pantry' // more snack capacity
  | 'hydroponics' // slower hunger
  | 'predictor' // longer trajectory preview
  | 'injector' // stronger boost charges, higher Oberth cap
  | 'deflector'; // less dust damage in Cruise

export const UPGRADE_IDS: readonly UpgradeId[] = [
  'anchor', 'coolant', 'thrusters', 'efficiency', 'tank', 'plating', 'heatShield',
  'scoop', 'pantry', 'hydroponics', 'predictor', 'injector', 'deflector',
];
export const MAX_UPGRADE_LEVEL = 3;

/** One-off run modifiers. Ids are defined in src/sim/run/perks.ts; content text in src/content. */
export type PerkId = string;

/** Derived ship numbers: base values from BalanceConfig + upgrades + perks. Computed by sim/run, read by both sims. */
export interface ShipStats {
  anchorRingMul: number;
  /** Radians a tether may sweep before it overheats and force-releases. */
  maxTetherAngle: number;
  /** Multiplier on steering angular rate (both modes). */
  steerRateMul: number;
  /** Multiplier on fuel burn. */
  fuelUseMul: number;
  maxFuel: number;
  maxHull: number;
  /** Multiplier on heat build-up (lower is better). */
  heatMul: number;
  /** Pickup collection radius, su (Transit). Cruise uses pickupRadius * balance.cruise.pickupRadiusScale. */
  pickupRadius: number;
  scoopRateMul: number;
  maxSnacks: number;
  /** Multiplier on ration consumption (lower is better). */
  hungerMul: number;
  /** Seconds of free-flight prediction shown. */
  predictorSeconds: number;
  /** Rapidity added by one boost charge before the Oberth multiplier. */
  boostDw: number;
  oberthCap: number;
  maxBoost: number;
  /** Multiplier on Cruise dust heat (lower is better). */
  dustMul: number;
  /** Free collisions negated per system (perk). */
  bumpers: number;
  /** Multiplier on tether reel speed (manual and automatic). */
  reelMul: number;
  /** Multiplier on rapidity gained by reeling in. */
  windMul: number;
  /** Named modifiers set by perks and read by the sims (keys listed in 07-economy §4). Optional; absent = none. */
  mods?: Record<string, number>;
}

export type Difficulty = 'appetizer' | 'main' | 'spicy';
export type RunLength = 'snack' | 'full';
/** Why the crew is going to the centre. 'hungry' is the default campaign; others are later mutators. */
export type ReasonId = 'hungry' | 'delivery' | 'reservation' | 'dateNight';

export interface RunConfig {
  seed: number;
  difficulty: Difficulty;
  length: RunLength;
  reason: ReasonId;
  /** ISO date for daily runs, otherwise null. */
  daily: string | null;
}

export type RunStatus = 'active' | 'won' | 'starved' | 'destroyed' | 'swallowed' | 'abandoned';
export type RunPhase = 'map' | 'cruise' | 'transit' | 'upgrade' | 'finale' | 'ended';

export interface StageResult {
  /** Medal earned in a system: 0 none, 1 bronze, 2 silver, 3 gold (07-economy §2). Optional. */
  medal?: 0 | 1 | 2 | 3;
  nodeId: number;
  archetype: ArchetypeId;
  wIn: number;
  wOut: number;
  /** Par rapidity gain for this stage (from the map). */
  dwPar: number;
  /** Certified best gain found by the solver, or 0 if unknown. */
  dwAce: number;
  damageTaken: number;
  tethers: number;
  /** Largest single-sling rapidity gain. */
  bestSling: number;
  systemSeconds: number;
  rationsUsed: number;
  pickups: Partial<Record<ResourceKind, number>>;
  exitBearing: number;
}

export interface UpgradeCost {
  scrap: number;
  exotic: number;
}
export interface UpgradeCard {
  kind: 'upgrade' | 'perk' | 'supply';
  /** UpgradeId, PerkId, or a supply id such as 'repair', 'refuel', 'rations'. */
  id: string;
  /** Level the upgrade would reach (upgrades only). */
  level: number;
  cost: UpgradeCost;
  affordable: boolean;
}
export interface UpgradeOffer {
  cards: UpgradeCard[];
  /** Optional (v7, free draft): what dealing new cards costs (0 scrap for the free one after a gold medal). Absent or null = no reroll. */
  reroll?: UpgradeCost | null;
}

export interface RunState {
  /** Stars earned so far (sum of medals plus flight stars). Optional; absent = 0. */
  stars?: number;
  config: RunConfig;
  status: RunStatus;
  phase: RunPhase;
  /** Layer index of the current node in the galaxy map (0 = home system). */
  layer: number;
  nodeId: number;
  /** Destination chosen on the map for the current or next leg, or -1. */
  targetNodeId: number;
  /** Ship rapidity in the galaxy frame. */
  w: number;
  maxW: number;
  res: Resources;
  upgrades: Record<UpgradeId, number>;
  perks: PerkId[];
  /** Once-per-run perks already spent (e.g. 'leftovers'). */
  usedPerks: PerkId[];
  stats: ShipStats;
  /** Elapsed ship proper time, years. */
  shipYears: number;
  /** Elapsed galaxy-frame time, years. */
  galaxyYears: number;
  /** Remaining distance to Sgr A*, light-years. */
  distanceLy: number;
  /** Bearing of the last Transit exit (rad from coreward). Initial Cruise heading. */
  exitBearing: number;
  /** Entry quality earned in the last Cruise, 0..1. */
  entryQuality: number;
  score: number;
  history: StageResult[];
  offer: UpgradeOffer | null;
}
