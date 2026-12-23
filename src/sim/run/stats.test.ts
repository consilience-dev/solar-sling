import { describe, expect, it } from 'vitest';
import { UPGRADE_IDS, type UpgradeId } from '@/contracts/run';
import type { Mods } from '../mods';
import { PERKS, type ShipNumbers } from './perks';
import { PLAYSTYLE_PERKS } from './playstyle';
import { shipStats } from './stats';
import { B, FED } from './test-fixtures';

const levels = (over: Partial<Record<UpgradeId, number>> = {}, fill = 0) =>
  ({ ...Object.fromEntries(UPGRADE_IDS.map((id) => [id, fill])), ...over }) as Record<
    UpgradeId,
    number
  >;
const base = B.ship;

/** Stats after levels 1, 2 and 3 of each upgrade, worked out by hand from 07-economy §4. */
const UPGRADES: Record<UpgradeId, Partial<Record<keyof ShipNumbers, number[]>>> = {
  anchor: { anchorRingMul: [1.15, 1.3, 1.45] },
  coolant: { maxTetherAngle: [0.5, 1, 1.5].map((half) => base.maxTetherAngle + half * Math.PI) },
  thrusters: { steerRateMul: [1.2, 1.4, 1.6] },
  efficiency: { fuelUseMul: [0.85, 0.7, 0.55] },
  tank: { maxFuel: [125, 150, 175] },
  plating: { maxHull: [5, 6, 7] },
  heatShield: { heatMul: [0.8, 0.6, 0.4] },
  scoop: { pickupRadius: [4.05, 5.1, 6.15], scoopRateMul: [1.35, 1.7, 2.05] },
  pantry: { maxSnacks: [9.5, 11, 12.5] },
  hydroponics: { hungerMul: [0.92, 0.84, 0.76] },
  predictor: { predictorSeconds: [2.25, 3, 3.75] },
  injector: { boostDw: [0.16, 0.2, 0.24], oberthCap: [2.25, 2.5, 2.75] },
  deflector: { dustMul: [0.8, 0.6, 0.4] },
};

/** Perks that change the ship numbers. The rest must leave them alone. */
const PERK_EFFECTS: Record<string, Partial<ShipNumbers>> = {
  secondBreakfast: { maxSnacks: 9 },
  bumperCar: { bumpers: 1 },
  magnetBoots: { pickupRadius: 4.5 },
  coldFusion: { fuelUseMul: 0.8 },
  heatSink: { heatMul: 0.75 },
  oneMoreLine: { maxBoost: 4 },
  winchMotor: { reelMul: 1.4 },
  flywheel: { windMul: 1.3, maxTetherAngle: 0.5 * base.maxTetherAngle },
  longLine: { anchorRingMul: 1.2, reelMul: 0.8 },
  coldLine: { maxTetherAngle: base.maxTetherAngle + 2 * Math.PI },
};

/** Perks that the sims act on by name. */
const PERK_MODS: Record<string, Mods> = {
  whipcrack: { whip: 0.25 },
  afterburner: { after: 0.25 },
  coldLine: { cold: 0.1 },
  chainLightning: { chain: 1 },
  ricochetPlating: { ricochet: 1 },
  solarSail: { sail: 1 },
  gravitySurfer: { surf: 0.04 },
  cometTail: { tail: 4 },
  doubleDodge: { dodge2: 1 },
  wreckingBall: { wreck: 0.03 },
  secondHelping: { heal2: 1 },
};

function expectStats(got: ShipNumbers, changed: Partial<ShipNumbers>): void {
  const want = { ...base, ...changed };
  for (const key of Object.keys(want) as (keyof ShipNumbers)[]) {
    expect(got[key], key).toBeCloseTo(want[key], 12);
  }
}

describe('shipStats', () => {
  it('is the base ship without upgrades, and does not touch the balance', () => {
    const before = structuredClone(B);
    expect(shipStats(levels(), [], 'main', B)).toEqual(base);
    shipStats(levels({}, 3), Object.keys(PERKS), 'spicy', B);
    expect(B).toEqual(before);
  });

  it.each(UPGRADE_IDS)('%s changes only its own numbers, by the right amount', (id) => {
    for (const level of [1, 2, 3]) {
      const changed = Object.fromEntries(
        Object.entries(UPGRADES[id]).map(([key, values]) => [key, values[level - 1]]),
      );
      expectStats(shipStats(levels({ [id]: level }), [], 'main', B), changed);
    }
  });

  it('has the twelve plain perks of the plan and those that change how the ship plays', () => {
    expect(Object.keys(PERKS)).toHaveLength(12 + PLAYSTYLE_PERKS.length);
    for (const [id, def] of Object.entries(PERKS)) expect(def.id).toBe(id);
  });

  it.each(Object.keys(PERKS))('perk %s has its effect once', (id) => {
    expectStats(shipStats(levels(), [id], 'main', B), PERK_EFFECTS[id] ?? {});
    expectStats(shipStats(levels(), [id, id], 'main', B), PERK_EFFECTS[id] ?? {});
    expect(shipStats(levels(), [id, id], 'main', B).mods).toEqual(PERK_MODS[id]);
  });

  it('gives every play-changing perk an effect, and stacks them all', () => {
    for (const { id } of PLAYSTYLE_PERKS)
      expect(PERK_EFFECTS[id] ?? PERK_MODS[id], id).toBeTruthy();
    const all = shipStats(levels(), Object.keys(PERKS), 'main', B);
    expect(all.mods).toEqual(Object.assign({}, ...Object.values(PERK_MODS)));
  });

  it('applies difficulty to hunger and hull', () => {
    expect(shipStats(levels({ hydroponics: 2 }), [], 'spicy', B).hungerMul).toBeCloseTo(0.84 * 1.2);
    expect(shipStats(levels(), [], 'appetizer', B).hungerMul).toBeCloseTo(0.8);
    expect(shipStats(levels(), [], 'appetizer', B).maxHull).toBe(5);
    expect(shipStats(levels(), [], 'spicy', B).maxHull).toBe(3);
  });

  it('keeps every number positive with everything stacked, even on an extreme balance', () => {
    const extreme = structuredClone(B);
    for (const id of UPGRADE_IDS) extreme.upgrades[id].perLevel = 1;
    for (const balance of [B, extreme]) {
      const { mods, ...numbers } = shipStats(levels({}, 3), Object.keys(PERKS), 'spicy', balance);
      for (const value of [...Object.values(numbers), ...Object.values(mods!)]) {
        expect(value).toBeGreaterThan(0);
      }
    }
  });

  it('switches hunger off with the difficulty, whatever else is owned', () => {
    for (const difficulty of ['appetizer', 'main', 'spicy'] as const) {
      expect(shipStats(levels(), [], difficulty, FED).hungerMul).toBe(0);
      expect(shipStats(levels({ hydroponics: 3 }), [], difficulty, FED).hungerMul).toBe(0);
    }
    expect(shipStats(levels(), [], 'main', FED)).toMatchObject({ reelMul: 1, windMul: 1 });
  });
});
