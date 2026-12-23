import type { Difficulty, Resources, ShipStats, UpgradeId } from './run';

/**
 * Every tunable gameplay number. Semantics: 03-transit-spec, 04-cruise-spec, 07-economy-and-difficulty.
 * The defaults below are the planner's initial values; item B2 (balance) tunes them with Monte Carlo evidence.
 * Sims must read numbers from the BalanceConfig passed in, never from DEFAULT_BALANCE directly.
 */
export interface BalanceConfig {
  version: number;

  run: {
    /** Rapidity at the start of the run. */
    startW: number;
    /** Par rapidity on arrival at the finale (last layer). Par is linear in the layer index: parW(k) = startW + (endParW - startW) * k / (layers - 1). */
    endParW: number;
    /** Hard cap on rapidity. */
    maxW: number;
    /** Floor on rapidity (crashes and drag cannot go below). */
    minW: number;
    /** Number of disk and bulge systems in a full run, including the home system. Total layers = diskLayers + 3 (CMZ, nuclear cluster, Sgr A*). */
    diskLayers: number;
    /** Same for a snack run. */
    diskLayersSnack: number;
    /**
     * Pace: the app runs paceTransit (paceCruise) times gamma^paceGammaExp (paceCruiseGammaExp) sim seconds per real second,
     * capped at paceMax. The sims are unchanged; only the wall clock speeds up as the ship does.
     */
    paceTransit: number;
    paceCruise: number;
    paceGammaExp: number;
    /** Optional (v7, feel pass 1): while tethered the app eases the clock multiplier down to at most this (a moment of focus on every grab), over 0.15 s in and 0.3 s out. Absent = 1.6. */
    paceHold?: number;
    /** Optional (v7, slingshot feel thread): the hold focus deepens with spin. While tethered the clock multiplier is min(pace(w), paceHold, max(paceHoldMin, spinFocus / omega)), omega = the ship's angular speed about its anchor in rad per sim second. So the spin shown on screen never exceeds about spinFocus rad per real second and the perfect window never falls under about 75 real ms. Absent = 12 and 0.85. */
    spinFocus?: number;
    paceHoldMin?: number;
    /** Optional (v7, B2's medal measurement): on entering any Transit stage, boost charges are raised to at least ceil(boostRefillSystem * stats.maxBoost). Absent = 1 (full). */
    boostRefillSystem?: number;
    /** Optional (v7): on entering a flight, boost charges are raised to at least this many (never above stats.maxBoost). Absent = 1. */
    boostRefillFlight?: number;
    paceCruiseGammaExp: number;
    paceMax: number;
    /** Optional (v7, feel pass 3): the slingshot clock never exceeds this, whatever the speed (flights keep paceMax, because their length follows speed). Absent = 2.2. */
    paceTransitMax?: number;
    /** Candidate systems per layer on the map. */
    candidatesPerLayer: number;
    cmzRadiusLy: number;
    nscRadiusLy: number;
    /** Exit bearings beyond this (rad) need a tow before the next leg (the heading is then set to +-maxExitBearing). */
    maxExitBearing: number;
    start: Resources;
  };

  /** Base ship before upgrades. */
  ship: ShipStats;

  upgrades: Record<UpgradeId, {
    /** Effect per level; meaning depends on the upgrade (07-economy §4). */
    perLevel: number;
    costScrap: [number, number, number];
    costExotic: [number, number, number];
  }>;

  hunger: {
    /** Rations per second of system time in Transit, divided by gamma. */
    transitRationsPerSecond: number;
    /** Rations charged for a tow (bad exit bearing or zero-fuel drift). */
    towRations: number;
    /** Rations charged per capture radius of miss distance on arrival (capped at towRations). */
    missRationsPerRadius: number;
    /** Snacks at or below this emit snacksLow. */
    lowThreshold: number;
    /** What happens at zero snacks: 'off' nothing (hunger disabled), 'hull' lose one hull and regain starveRefill, 'death' the run ends. The run logic copies the difficulty's choice in here for each stage. */
    starveMode: 'off' | 'hull' | 'death';
    starveRefill: number;
    /** Food heals: at the end of a stage, each `snackHeal` rations held repair one missing hull pip (0 = off). */
    snackHeal: number;
  };

  transit: {
    /** Steering angular rate at w = 0, rad/s. Actual rate = steerRate * stats.steerRateMul / (1 + steerMassK * w). */
    steerRate: number;
    steerMassK: number;
    /** Fuel per second at full steer (times stats.fuelUseMul). */
    steerFuelPerSecond: number;
    /** Seconds after a release before the tether can engage again. */
    tetherCooldown: number;
    /** Fraction of rapidity lost in a bounce or burn. */
    crashWLoss: number;
    invulnSeconds: number;
    /** Heat lost per second outside heat zones. */
    heatCoolPerSecond: number;
    /** Extra Oberth multiplier at the anchor minRadius: M = 1 + oberthK * closeness, capped at stats.oberthCap. */
    oberthK: number;
    /** Sling quality thresholds as a fraction of the best gain available at release time. */
    qualityPerfect: number;
    qualityGood: number;
    qualityOk: number;
    /** Reel-in: while tethered the radius shrinks by the fraction (reelAuto + reelK * input.reel) * stats.reelMul per second, between the anchor minimum and the ring. */
    reelAuto: number;
    reelK: number;
    /** Wind-up (feel pass 1): reeling below the visit's smallest radius adds windK * (the body's own rapidity, atanh(|v_body| / C_SU)) * ln(rOld / rNew) to the body-frame rapidity. Proportional to the body's speed, so a system's wind-up budget scales with its swing budget. */
    windK: number;
    /** Optional (v7, feel pass 1): a boost fired while tethered also pulls the line in by this fraction of the current radius, winding as it goes. Absent = 0.2. */
    boostReel?: number;
    /** Optional (v7): share of a hold's wind-up kept at release, by release quality [perfect, good, ok, bad]; a forced (overheat) release keeps none. Absent = [1, 0.6, 0.3, 0]. */
    windKeep?: [number, number, number, number];
    /** Pickup combo: seconds to extend a chain, bonus per link, and the largest multiplier. */
    comboWindow: number;
    comboStep: number;
    comboMax: number;
    /** Scoop rate is multiplied by 1 + (tether angular speed / scoopSpinRef) while tethered inside a scoop band. */
    scoopSpinRef: number;
  };

  cruise: {
    /** Time constant (s) of the steering response: the turn rate eases toward the commanded rate. */
    steerResponse: number;
    /** Optional (v7, CCR FEEL-2): a boost in flight gives a real surge: for boostSurgeSeconds of sim time the distance covered each tick is multiplied by 1 + boostSurge * remaining / boostSurgeSeconds. A second boost restarts it. Absent = 0.6 and 0.8. */
    boostSurge?: number;
    boostSurgeSeconds?: number;
    /** Forward extent of every leg in cruise units. */
    legLengthCu: number;
    /** Forward speed = C_CU * (speedFloor + (1 - speedFloor) * beta). */
    speedFloor: number;
    /** Heading angular rate at w = 0, rad/s. Actual = steerRate * stats.steerRateMul / (1 + steerMassK * w). */
    steerRate: number;
    steerMassK: number;
    steerFuelPerSecond: number;
    /** Cruise pickup radius = stats.pickupRadius * pickupRadiusScale (cu). */
    pickupRadiusScale: number;
    /** Approach rings per destination and their radius (cu). */
    ringCount: number;
    ringRadius: number;
    /** Destination capture radius (cu). */
    captureRadius: number;
    /** Largest lateral offset of a destination from the leg axis (cu). */
    lateralSpreadCu: number;
    heatCoolPerSecond: number;
    crashWLoss: number;
    invulnSeconds: number;
    /** Dodge: sideways distance (cu) covered in dodgeSeconds, free of fuel. */
    dodgeDistance: number;
    dodgeSeconds: number;
    dodgeCooldown: number;
    /** Seconds after a dodge starts during which debris is smashed instead of hurting. */
    dodgeRamSeconds: number;
    /** Scrap for smashing a piece of debris. */
    demolishScrap: number;
    /** Flow: seconds of clean flying needed, the steer magnitude allowed while building, and the magnitude that breaks it. */
    flowDelay: number;
    flowSteerLimit: number;
    flowBreakSteer: number;
    /** Steering above flowBreakSteer must last this long (s, continuous) to end flow; dash ticks never count. */
    flowBreakGrace: number;
    /** While in flow: multiplier on ration use and on pickup radius. */
    flowHungerMul: number;
    flowPickupMul: number;
    /** A ring passed within this fraction of its radius is "clean". */
    cleanRingFraction: number;
    /** Fuel returned by an ordinary and a clean ring pass. */
    ringFuel: number;
    cleanRingFuel: number;
    /** Fuel in one small wisp and one big bloom (the leg generator writes these into pickups). */
    padWispFuel: number;
    padBloomFuel: number;
    /** Largest radius of a rogue body (cu). validateLeg rejects bigger ones. */
    rogueMaxRadius: number;
    /** Largest |y| of a destination: destYBase + destYTier * tier (cu). */
    destYBase: number;
    destYTier: number;
  };

  par: {
    /** Certified best gain must be at least aceFactor * dwPar * boostFactor. */
    aceFactor: number;
    /** A plan robust to +-simpleJitterMs timing error must reach at least simpleFactor * dwPar * boostFactor. */
    simpleFactor: number;
    simpleJitterMs: number;
    /**
     * Posted speed limit (07-economy §7): in the system at layer k and on the leg after it, rapidity is capped at
     * min(run.maxW, parW[k + 1] + leadCap). Applied by handing each stage a BalanceConfig copy with that run.maxW.
     */
    leadCap: number;
    /** Limits on certified plans: the ace line may use at most this many swings and seconds of stage time. */
    aceMaxSwings: number;
    aceMaxSeconds: number;
    /** The simple strategy may use at most this many swings and this much fuel for steering between them. */
    simpleMaxSwings: number;
    simpleMaxFuel: number;
    /** Lifeline rule: minimum ace-feasibility margin in rations (07-economy §6). */
    lifelineMargin: number;
    /** Expected par income per system, used by the feasibility estimate. */
    parSnackIncome: number;
    parFuelIncome: number;
  };

  difficulty: Record<Difficulty, {
    /** Multiplier on all ration consumption. */
    hungerMul: number;
    /** Added to run.start.snacks. */
    startSnacksBonus: number;
    /** Added to run.start.hull and ship.maxHull. */
    hullBonus: number;
    /** Copied into hunger.starveMode for each stage. */
    starve: 'off' | 'hull' | 'death';
  }>;

  /** Stage medals (07-economy §2): thresholds on dwEarned / (dwPar * boostFactor) and the rewards for bronze, silver, gold. */
  medals: {
    bronze: number;
    silver: number;
    gold: number;
    scrap: [number, number, number];
    exotic: [number, number, number];
    /** Stars needed for the three endings (counter seat, booth, chef's table) as fractions of the stars on offer. */
    tableFractions: [number, number, number];
    /** Optional (v7): the finale's second star needs a docking within this many seconds. Absent = 60. */
    finaleParSeconds?: number;
  };

  score: {
    perDw: number;
    perPickup: number;
    perfectSling: number;
    flawlessStage: number;
    beatPar: number;
    winBonus: number;
    perRationLeft: number;
    cleanRing: number;
    demolish: number;
    perFlowSecond: number;
  };
}

export const DEFAULT_BALANCE: BalanceConfig = {
  version: 1,
  run: {
    startW: 0.6,
    endParW: 3.0,
    maxW: 3.6,
    minW: 0.12,
    diskLayers: 9,
    diskLayersSnack: 5,
    paceTransit: 1.25,
    paceCruise: 1.2,
    paceGammaExp: 0.35,
    paceHold: 1.6,
    spinFocus: 12,
    paceHoldMin: 0.85,
    boostRefillSystem: 1,
    boostRefillFlight: 1,
    paceCruiseGammaExp: 0.3,
    paceMax: 3.5,
    paceTransitMax: 2.2,
    candidatesPerLayer: 3,
    cmzRadiusLy: 600,
    nscRadiusLy: 10,
    maxExitBearing: 1.35,
    start: { fuel: 60, snacks: 2, scrap: 0, exotic: 0, boost: 1, hull: 4 },
  },
  ship: {
    anchorRingMul: 1,
    maxTetherAngle: 7 * Math.PI,
    steerRateMul: 1,
    fuelUseMul: 1,
    maxFuel: 100,
    maxHull: 4,
    heatMul: 1,
    pickupRadius: 3,
    scoopRateMul: 1,
    maxSnacks: 8,
    hungerMul: 1,
    predictorSeconds: 1.5,
    boostDw: 0.05,
    oberthCap: 1.5,
    maxBoost: 3,
    dustMul: 1,
    bumpers: 0,
    reelMul: 1,
    windMul: 1,
  },
  upgrades: {
    anchor: { perLevel: 0.15, costScrap: [30, 60, 100], costExotic: [0, 0, 1] },
    coolant: { perLevel: Math.PI / 2, costScrap: [20, 45, 80], costExotic: [0, 0, 0] },
    thrusters: { perLevel: 0.2, costScrap: [25, 50, 90], costExotic: [0, 0, 1] },
    efficiency: { perLevel: 0.15, costScrap: [25, 50, 90], costExotic: [0, 0, 0] },
    tank: { perLevel: 25, costScrap: [20, 40, 70], costExotic: [0, 0, 0] },
    plating: { perLevel: 1, costScrap: [40, 80, 130], costExotic: [0, 1, 2] },
    heatShield: { perLevel: 0.2, costScrap: [25, 50, 90], costExotic: [0, 0, 1] },
    scoop: { perLevel: 0.35, costScrap: [20, 45, 80], costExotic: [0, 0, 0] },
    pantry: { perLevel: 1.5, costScrap: [25, 50, 90], costExotic: [0, 0, 0] },
    hydroponics: { perLevel: 0.08, costScrap: [35, 70, 110], costExotic: [0, 1, 1] },
    predictor: { perLevel: 0.75, costScrap: [15, 35, 60], costExotic: [0, 0, 0] },
    injector: { perLevel: 0.02, costScrap: [30, 60, 100], costExotic: [0, 1, 2] },
    deflector: { perLevel: 0.2, costScrap: [20, 45, 80], costExotic: [0, 0, 0] },
  },
  hunger: {
    transitRationsPerSecond: 0.002,
    towRations: 0.75,
    missRationsPerRadius: 0.25,
    lowThreshold: 1.5,
    starveMode: 'off',
    starveRefill: 2,
    snackHeal: 1,
  },
  transit: {
    steerRate: 1.6,
    steerMassK: 0.6,
    steerFuelPerSecond: 6,
    tetherCooldown: 0.1,
    crashWLoss: 0.12,
    invulnSeconds: 1.2,
    heatCoolPerSecond: 0.25,
    oberthK: 1,
    qualityPerfect: 0.9,
    qualityGood: 0.65,
    qualityOk: 0.25,
    reelAuto: 0.6,
    reelK: 0.9,
    windK: 0.6,
    boostReel: 0.2,
    windKeep: [1, 0.6, 0.3, 0],
    comboWindow: 1.2,
    comboStep: 0.25,
    comboMax: 3,
    scoopSpinRef: 3,
  },
  cruise: {
    steerResponse: 0.08,
    boostSurge: 0.6,
    boostSurgeSeconds: 0.8,
    legLengthCu: 6000,
    speedFloor: 0.55,
    steerRate: 0.9,
    steerMassK: 0.3,
    steerFuelPerSecond: 0,
    pickupRadiusScale: 6,
    ringCount: 3,
    ringRadius: 50,
    captureRadius: 220,
    lateralSpreadCu: 2600,
    heatCoolPerSecond: 0.2,
    crashWLoss: 0.1,
    invulnSeconds: 1.5,
    dodgeDistance: 70,
    dodgeSeconds: 0.3,
    dodgeCooldown: 1.5,
    dodgeRamSeconds: 0.35,
    demolishScrap: 5,
    flowDelay: 1.5,
    flowSteerLimit: 0.15,
    flowBreakSteer: 0.6,
    flowBreakGrace: 0.2,
    flowHungerMul: 0.9,
    flowPickupMul: 1.5,
    cleanRingFraction: 0.35,
    ringFuel: 1,
    cleanRingFuel: 3,
    padWispFuel: 2,
    padBloomFuel: 15,
    rogueMaxRadius: 120,
    destYBase: 40,
    destYTier: 160,
  },
  par: {
    aceFactor: 1.6,
    simpleFactor: 0.6,
    simpleJitterMs: 80,
    leadCap: 0.6,
    aceMaxSwings: 10,
    aceMaxSeconds: 60,
    simpleMaxSwings: 5,
    simpleMaxFuel: 10,
    lifelineMargin: 0.5,
    parSnackIncome: 0.7,
    parFuelIncome: 25,
  },
  difficulty: {
    appetizer: { hungerMul: 0, startSnacksBonus: 0, hullBonus: 1, starve: 'off' },
    main: { hungerMul: 0, startSnacksBonus: 0, hullBonus: 0, starve: 'off' },
    spicy: { hungerMul: 0, startSnacksBonus: 0, hullBonus: -1, starve: 'off' },
  },
  medals: {
    bronze: 0.5,
    silver: 1.0,
    gold: 1.4,
    scrap: [10, 25, 45],
    exotic: [0, 0, 1],
    tableFractions: [0, 0.45, 0.8],
    finaleParSeconds: 60,
  },
  score: {
    perDw: 1000,
    perPickup: 10,
    perfectSling: 150,
    flawlessStage: 300,
    beatPar: 250,
    winBonus: 5000,
    perRationLeft: 400,
    cleanRing: 40,
    demolish: 60,
    perFlowSecond: 10,
  },
};
