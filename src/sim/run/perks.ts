/** The perks (07-economy §4) as data. Names and descriptions live in src/content. */
import type { PerkId, Resources, ShipStats, UpgradeCost } from '@/contracts/run';
import type { Mods } from '../mods';
import { PLAYSTYLE_PERKS } from './playstyle';

/** The plain numbers of the ship, without the named modifiers. */
export type ShipNumbers = Omit<ShipStats, 'mods'>;

export interface PerkDef {
  id: PerkId;
  cost: UpgradeCost;
  /** Ship numbers multiplied by, then increased by, these amounts while the perk is owned. */
  mul?: Partial<ShipNumbers>;
  add?: Partial<ShipNumbers>;
  /** Added to `ShipStats.mods`, for the sims to act on. */
  mods?: Mods;
  /** Handed over once, on purchase. */
  grant?: Partial<Resources>;
}

/** Perks that act on the run instead of on the ship numbers. */
export const PERK_TUNING = {
  /** `haggler`: fraction taken off upgrade prices. */
  hagglerDiscount: 0.2,
  /** `tailwind`: rapidity added on every system entry. */
  tailwindDw: 0.02,
  /** `leftovers`: rations found when the pantry runs empty, once per run. */
  leftoversRations: 1,
  /** `tipJar`: scrap after a stage without damage. */
  tipJarScrap: 15,
  /** `gourmet`: extra share of every snack pickup. */
  gourmetBonus: 0.25,
};

const ONE_EXOTIC: UpgradeCost = { scrap: 0, exotic: 1 };

const PLAIN_PERKS: readonly PerkDef[] = [
  { id: 'secondBreakfast', cost: ONE_EXOTIC, add: { maxSnacks: 1 }, grant: { snacks: 2 } },
  { id: 'bumperCar', cost: ONE_EXOTIC, add: { bumpers: 1 } },
  { id: 'magnetBoots', cost: ONE_EXOTIC, mul: { pickupRadius: 1.5 } },
  { id: 'coldFusion', cost: ONE_EXOTIC, add: { fuelUseMul: -0.2 } },
  { id: 'heatSink', cost: ONE_EXOTIC, add: { heatMul: -0.25 } },
  { id: 'oneMoreLine', cost: ONE_EXOTIC, add: { maxBoost: 1 }, grant: { boost: 1 } },
  { id: 'scanner', cost: ONE_EXOTIC },
  { id: 'leftovers', cost: ONE_EXOTIC },
  { id: 'tipJar', cost: ONE_EXOTIC },
  { id: 'gourmet', cost: ONE_EXOTIC },
  { id: 'tailwind', cost: ONE_EXOTIC },
  { id: 'haggler', cost: ONE_EXOTIC },
];

export const PERKS: Record<string, PerkDef> = Object.fromEntries(
  [...PLAIN_PERKS, ...PLAYSTYLE_PERKS].map((d) => [d.id, d]),
);
