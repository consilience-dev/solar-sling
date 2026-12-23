/** Ship numbers derived from the base ship, upgrades, perks and difficulty (07-economy §4). */
import type { BalanceConfig } from '@/contracts/balance';
import {
  type Difficulty,
  MAX_UPGRADE_LEVEL,
  type PerkId,
  type Resources,
  type ShipStats,
  type UpgradeId,
} from '@/contracts/run';
import { clamp } from '@/core/dmath';
import type { ModKey, Mods } from '../mods';
import { PERKS, type ShipNumbers } from './perks';

const TUNING = {
  /** Forgives sums like 24.9999999 when money is cut to whole pieces. */
  roundingSlack: 1e-6,
  /** Lowest value a "less is better" multiplier can be stacked down to. */
  minMul: 0.05,
  /** The injector raises the Oberth cap by this much per level, next to its `perLevel` boost gain. */
  injectorOberthPerLevel: 0.25,
};

export function shipStats(
  upgrades: Record<UpgradeId, number>,
  perks: readonly PerkId[],
  difficulty: Difficulty,
  balance: BalanceConfig,
): ShipStats {
  const s: ShipStats = { ...balance.ship };
  const mode = balance.difficulty[difficulty];
  const level = (id: UpgradeId): number => clamp(upgrades[id], 0, MAX_UPGRADE_LEVEL);
  const bonus = (id: UpgradeId): number => level(id) * balance.upgrades[id].perLevel;

  s.anchorRingMul += bonus('anchor');
  s.maxTetherAngle += bonus('coolant');
  s.steerRateMul += bonus('thrusters');
  s.fuelUseMul -= bonus('efficiency');
  s.maxFuel += bonus('tank');
  s.maxHull += bonus('plating') + mode.hullBonus;
  s.heatMul -= bonus('heatShield');
  s.pickupRadius *= 1 + bonus('scoop');
  s.scoopRateMul += bonus('scoop');
  s.maxSnacks += bonus('pantry');
  s.hungerMul -= bonus('hydroponics');
  s.predictorSeconds += bonus('predictor');
  s.boostDw += bonus('injector');
  s.oberthCap += level('injector') * TUNING.injectorOberthPerLevel;
  s.dustMul -= bonus('deflector');

  const mods: Mods = {};
  // Perks come in a set, so owning one twice or in another order changes nothing.
  for (const def of Object.values(PERKS)) {
    if (!perks.includes(def.id)) continue;
    for (const key of Object.keys(def.mul ?? {}) as (keyof ShipNumbers)[]) s[key] *= def.mul![key]!;
    for (const key of Object.keys(def.add ?? {}) as (keyof ShipNumbers)[]) s[key] += def.add![key]!;
    for (const key of Object.keys(def.mods ?? {}) as ModKey[]) {
      mods[key] = (mods[key] ?? 0) + def.mods![key]!;
    }
  }

  if (Object.keys(mods).length > 0) s.mods = mods;

  for (const key of ['fuelUseMul', 'heatMul', 'hungerMul', 'dustMul'] as const) {
    s[key] = Math.max(TUNING.minMul, s[key]);
  }
  // One number says whether hunger exists: the margins, tows and offers all read it.
  s.hungerMul = mode.starve === 'off' ? 0 : s.hungerMul * mode.hungerMul;
  s.maxHull = Math.max(1, s.maxHull);
  return s;
}

const wholePieces = (amount: number): number =>
  Math.max(0, Math.floor(amount + TUNING.roundingSlack));

/**
 * A copy of `res` held between zero and the ship's capacities. A kiosk can hand out more snacks than the
 * pantry holds, so pass the level the crew had before: it is allowed to stay. Scrap and exotic matter are
 * money and come in whole pieces, cut off like on the display, so that a price the player seems to have can
 * be paid. The sims can collect them in fractions.
 */
export function clampResources(res: Resources, stats: ShipStats, snacksBefore = 0): Resources {
  for (const [kind, value] of Object.entries(res)) {
    if (!Number.isFinite(value)) throw new Error(`run: resource ${kind} is ${value}`);
  }
  return {
    fuel: clamp(res.fuel, 0, stats.maxFuel),
    snacks: clamp(res.snacks, 0, Math.max(stats.maxSnacks, snacksBefore)),
    scrap: wholePieces(res.scrap),
    exotic: wholePieces(res.exotic),
    boost: clamp(res.boost, 0, stats.maxBoost),
    hull: clamp(res.hull, 0, stats.maxHull),
  };
}

/** Adds `gain` to `res` in place, up to the ship's capacities. Snacks above capacity are kept but not added to. */
export function grantResources(res: Resources, gain: Partial<Resources>, stats: ShipStats): void {
  const snacksBefore = res.snacks;
  for (const kind of Object.keys(gain) as (keyof Resources)[]) res[kind] += gain[kind]!;
  Object.assign(res, clampResources(res, stats, snacksBefore));
}

/** True when nothing eats the snacks. They are then only food for repairs. */
export const isHungerOff = (stats: Pick<ShipStats, 'hungerMul'>): boolean => stats.hungerMul === 0;
