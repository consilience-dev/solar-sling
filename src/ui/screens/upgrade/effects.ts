/** What each card does, in plain words with the numbers that change. */

import { PERKS, SUPPLIES, UPGRADES } from '@/content';
import {
  DEFAULT_BALANCE,
  type Resources,
  type RunState,
  type ShipStats,
  type UpgradeCard,
  type UpgradeId,
} from '@/contracts';
import type { Medal } from '../../components/medal';
import { formatStock } from '../../format';

const TUNING = {
  /** Mirrors the supplies in `sim/run/offers.ts`, which the interface may not import. */
  /** From this boost factor up, silver and gold pay extra exotic matter. */
  riskyBoost: 2,
  riskyExotic: 1,
  supplies: { hull: 1, fuel: 30, snacks: 1, tipScrap: 10 },
  /** Lowest value a "less is better" number can reach, as in `sim/run/stats.ts`. */
  minMul: 0.05,
  /** Room left in a store below which it counts as full. */
  fullSlack: 0.05,
};

export interface Effect {
  name: string;
  /** The headline: one short sentence with the number in it. */
  gain: string;
  /** A second line of flavour, when the headline does not say everything. */
  note: string | null;
  /** The ship number before and after buying. */
  change: { label: string; from: string; to: string } | null;
}

const trim = (n: number, digits = 1): string => String(Number(n.toFixed(digits)));
const percent = (n: number): string => `${Math.round(n * 100)}%`;
const degrees = (rad: number): string => `${Math.round((rad * 180) / Math.PI)}°`;

type Row = Pick<Effect, 'gain' | 'change'>;
type UpgradeRule = (now: ShipStats, step: number, level: number, hunger: number) => Row;

const row = (gain: string, label: string, from: string, to: string): Row => ({
  gain,
  change: { label, from, to },
});
const less = (now: number, step: number): string => percent(Math.max(TUNING.minMul, now - step));

const UPGRADE_RULES: Record<UpgradeId, UpgradeRule> = {
  anchor: (s, d) =>
    row(
      `Grab planets from ${percent(d)} farther`,
      'Anchor reach',
      percent(s.anchorRingMul),
      percent(s.anchorRingMul + d),
    ),
  coolant: (s, d) =>
    row(
      `Anchor holds ${degrees(d)} longer`,
      'Longest swing',
      degrees(s.maxTetherAngle),
      degrees(s.maxTetherAngle + d),
    ),
  thrusters: (s, d) =>
    row(
      `Turn ${percent(d)} faster`,
      'Turning',
      percent(s.steerRateMul),
      percent(s.steerRateMul + d),
    ),
  efficiency: (s, d) =>
    row(
      `Steering burns ${percent(d)} less fuel`,
      'Fuel use',
      percent(s.fuelUseMul),
      less(s.fuelUseMul, d),
    ),
  tank: (s, d) =>
    row(`Carry ${d} more fuel, filled now`, 'Fuel tank', trim(s.maxFuel), trim(s.maxFuel + d)),
  plating: (s, d) =>
    row(`Survive ${d} more hit, patched now`, 'Hull', trim(s.maxHull), trim(s.maxHull + d)),
  heatShield: (s, d) =>
    row(`Heat builds ${percent(d)} slower`, 'Heating', percent(s.heatMul), less(s.heatMul, d)),
  scoop: (s, d, level) => {
    // The scoop multiplies the reach, so the next level is a ratio of the current one.
    const now = s.pickupRadius / DEFAULT_BALANCE.ship.pickupRadius;
    return row(
      `Collect from ${percent(d)} farther and scoop faster`,
      'Pickup reach',
      percent(now),
      percent((now * (1 + d * level)) / (1 + d * (level - 1))),
    );
  },
  pantry: (s, d) =>
    row(
      `Store ${trim(d)} more repairs`,
      'Room for repairs',
      trim(s.maxSnacks),
      trim(s.maxSnacks + d),
    ),
  hydroponics: (s, d, _level, hunger) =>
    row(
      `The crew eats ${percent(d)} less`,
      'Appetite',
      percent(s.hungerMul),
      less(s.hungerMul, d * hunger),
    ),
  predictor: (s, d) =>
    row(
      `See ${trim(d, 2)} seconds farther ahead`,
      'Path shown',
      `${trim(s.predictorSeconds, 2)} s`,
      `${trim(s.predictorSeconds + d, 2)} s`,
    ),
  injector: (s, d) => {
    const base = DEFAULT_BALANCE.ship.boostDw;
    return row(
      `Boosts hit ${percent(d / base)} harder, more near a body`,
      'Boost power',
      percent(s.boostDw / base),
      percent((s.boostDw + d) / base),
    );
  },
  deflector: (s, d) =>
    row(`Dust heats you ${percent(d)} less`, 'Dust heat', percent(s.dustMul), less(s.dustMul, d)),
};

/** The number behind each perk. The words come from the content. Mirrors `sim/run/perks.ts`. */
export const PERK_GAINS: Record<string, string> = {
  secondBreakfast: '2 hull repairs, and room for 1 more',
  bumperCar: '1 free crash per system',
  magnetBoots: 'Pickup reach +50%',
  coldFusion: 'Fuel use −20%',
  heatSink: 'Heating −25%',
  oneMoreLine: '+1 boost, filled now',
  scanner: 'Full map, free choice of entry',
  leftovers: '+1 snack when you run out',
  tipJar: '+15 scrap per clean system',
  gourmet: 'Snack pickups +25%',
  tailwind: '+0.02 speed on every entry',
  haggler: 'Upgrades −20%',
  whipcrack: 'Perfect release: +25% of the wind-up',
  winchMotor: 'Reel in 40% faster',
  flywheel: 'Wind-up +30%, half the hold',
  afterburner: 'Swing boosts pull the line in 25%',
  chainLightning: '1 boost for every 3 quick catches',
  ricochetPlating: '1 free bounce per system',
  solarSail: 'Flares give +0.08 speed, not damage',
  gravitySurfer: 'Up to +0.04 speed per close pass',
  longLine: 'Anchor reach +20%, reel −20%',
  coldLine: 'One more lap, and it keeps winding up',
  cometTail: 'Pickup reach ×4 in flow',
  doubleDodge: '2 dodges before the cooldown',
  wreckingBall: '+0.03 speed per rock, boost every 3rd',
  secondHelping: '+1 hull from every snack',
};

const { supplies } = TUNING;
const SUPPLY_RULES: Record<string, { gain: string; label: string; kind: keyof Resources }> = {
  repair: { gain: `Repairs ${supplies.hull} hull`, label: 'Hull', kind: 'hull' },
  refuel: { gain: `Adds ${supplies.fuel} fuel`, label: 'Fuel', kind: 'fuel' },
  rations: {
    gain: `${supplies.snacks} hull repair for later`,
    label: 'Repairs stored',
    kind: 'snacks',
  },
  tip: { gain: `${supplies.tipScrap} scrap, no strings`, label: 'Scrap', kind: 'scrap' },
};
const SUPPLY_AMOUNT: Partial<Record<keyof Resources, number>> = {
  hull: supplies.hull,
  fuel: supplies.fuel,
  snacks: supplies.snacks,
  scrap: supplies.tipScrap,
};

function capacity(stats: ShipStats, kind: keyof Resources): number {
  if (kind === 'hull') return stats.maxHull;
  if (kind === 'fuel') return stats.maxFuel;
  return kind === 'snacks' ? stats.maxSnacks : Number.POSITIVE_INFINITY;
}

/** True for a supply that would be poured away, because there is no room for it. */
export function isFull(card: UpgradeCard, run: RunState): boolean {
  const rule = card.kind === 'supply' ? SUPPLY_RULES[card.id] : undefined;
  if (!rule) return false;
  return run.res[rule.kind] >= capacity(run.stats, rule.kind) - TUNING.fullSlack;
}

function supplyEffect(id: string, run: RunState): Effect {
  const text = SUPPLIES[id as keyof typeof SUPPLIES];
  const rule = SUPPLY_RULES[id];
  if (!text || !rule) return { name: id, gain: '', note: null, change: null };
  const now = run.res[rule.kind];
  const max = capacity(run.stats, rule.kind);
  // Gift rations can stand above the capacity, so a purchase never appears to take some away.
  const after = Math.max(now, Math.min(max, now + (SUPPLY_AMOUNT[rule.kind] ?? 0)));
  return {
    name: text.name,
    gain: rule.gain,
    note: text.description,
    change: { label: rule.label, from: formatStock(now), to: formatStock(after) },
  };
}

export function describeCard(card: UpgradeCard, run: RunState): Effect {
  if (card.kind === 'supply') return supplyEffect(card.id, run);
  if (card.kind === 'perk') {
    const text = PERKS.find((p) => p.id === card.id);
    return {
      name: text?.name ?? card.id,
      gain: PERK_GAINS[card.id] ?? '',
      note: text?.description ?? null,
      change: null,
    };
  }
  const id = card.id as UpgradeId;
  const step = DEFAULT_BALANCE.upgrades[id].perLevel;
  const hunger = DEFAULT_BALANCE.difficulty[run.config.difficulty].hungerMul;
  const { gain, change } = UPGRADE_RULES[id](run.stats, step, card.level, hunger);
  return { name: UPGRADES[id].name, gain, note: null, change };
}

/** What a medal paid. Mirrors `payMedal` in `sim/run/medals.ts`. */
export function prizeOf(medal: Medal, boostFactor: number): { scrap: number; exotic: number } {
  if (medal === 0) return { scrap: 0, exotic: 0 };
  const { scrap, exotic } = DEFAULT_BALANCE.medals;
  const isRisky = medal >= 2 && boostFactor >= TUNING.riskyBoost;
  return {
    scrap: Math.round(scrap[medal - 1]! * boostFactor),
    exotic: exotic[medal - 1]! + (isRisky ? TUNING.riskyExotic : 0),
  };
}

/** What is still needed to pay for a card. */
export function shortfall(card: UpgradeCard, res: Resources): { scrap: number; exotic: number } {
  return {
    scrap: Math.max(0, Math.ceil(card.cost.scrap - res.scrap)),
    exotic: Math.max(0, Math.ceil(card.cost.exotic - res.exotic)),
  };
}
