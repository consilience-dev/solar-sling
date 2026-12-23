import { fill, type Reason, reasonOf, UPGRADES } from '@/content';
import {
  DEFAULT_BALANCE,
  type GalaxyMap,
  MAX_UPGRADE_LEVEL,
  type MapNode,
  type ResourceKind,
  type RunState,
  UPGRADE_IDS,
  type UpgradeId,
} from '@/contracts';
import { tanh } from '@/core';
import { formatPercent } from '../../format';
import { redlineOf } from './route';

/** What a stop puts within reach, in the terms of its headline. Pure. */

const TUNING = {
  /** Rungs of the ladder to light speed, as rapidity: 90%, 99%, 99.9%, 99.99%. */
  rungs: [
    { w: 1.4722, name: '90%' },
    { w: 2.6467, name: '99%' },
    { w: 3.8002, name: '99.9%' },
    { w: 4.9517, name: '99.99%' },
  ],
  /** Promised speeds have no decimals below the first, one below the second. */
  roundFrom: 0.99,
  fineFrom: 0.999,
  /** Upgrades made for hunger, which is off: no kiosk sells them. */
  notSold: ['pantry', 'hydroponics'] as readonly UpgradeId[],
};

const TEXT = {
  speed: 'About {n} light speed',
  mend: 'Snacks mend your hull',
  shop: 'Repairs and a shop',
  easy: 'An easy ride',
  exotic: 'Rare exotic matter',
  scrap: 'Plenty of scrap',
  fuel: 'Plenty of fuel',
  diner: 'A table is waiting',
  price: 'You have {n}. {item} costs {price}.',
  stock: 'You have {n}.',
};

export interface Stake {
  reason: Reason;
  /** At most four words. */
  text: string;
  /** Fast: speed now and after a par flight, as rapidity. */
  speed?: { from: number; to: number };
  /** Safe: hull now and when whole. */
  hull?: { now: number; max: number };
  /** Rich: what is found there, and what it could buy. */
  prize?: { kind: ResourceKind; text: string };
}

/** The last rung passed and the next one to reach, with the way between them, 0 to 1. */
export function rungOf(w: number): { next: string | null; done: number } {
  const i = TUNING.rungs.findIndex((r) => w < r.w);
  if (i < 0) return { next: null, done: 1 };
  const from = TUNING.rungs[i - 1]?.w ?? 0;
  const { w: to, name } = TUNING.rungs[i]!;
  return { next: name, done: Math.max(w - from, 0) / (to - from) };
}

export const lightSpeed = (w: number): string => formatPercent(tanh(w));

/** A promised speed, no finer than a promise can be, unless it would then read the same as today's. */
export function aboutSpeed(w: number, now: number): string {
  const { roundFrom, fineFrom } = TUNING;
  const beta = tanh(w);
  const steps = beta < roundFrom ? 1 : beta < fineFrom ? 10 : 0;
  const rough = (b: number) => `${Math.floor(b * 100 * steps) / steps}%`;
  return steps === 0 || rough(beta) === rough(tanh(now)) ? lightSpeed(w) : rough(beta);
}

/** The cheapest upgrade the crew cannot pay for yet. */
function outOfReach(run: RunState, kind: 'scrap' | 'exotic') {
  const offers = UPGRADE_IDS.flatMap((id) => {
    const level = run.upgrades[id];
    if (level >= MAX_UPGRADE_LEVEL || TUNING.notSold.includes(id)) return [];
    const { costScrap, costExotic } = DEFAULT_BALANCE.upgrades[id];
    const price = (kind === 'scrap' ? costScrap : costExotic)[level] ?? 0;
    return price > run.res[kind] ? [{ item: UPGRADES[id].name, price }] : [];
  });
  return offers.sort((a, b) => a.price - b.price)[0];
}

function prizeOf(node: MapNode, run: RunState): NonNullable<Stake['prize']> {
  const kind = (['exotic', 'scrap', 'fuel'] as const).find((k) => node.preview.loot.includes(k));
  if (!kind || kind === 'fuel') {
    return { kind: 'fuel', text: fill(TEXT.stock, { n: Math.floor(run.res.fuel) }) };
  }
  const n = Math.floor(run.res[kind]);
  const goal = outOfReach(run, kind);
  return { kind, text: goal ? fill(TEXT.price, { n, ...goal }) : fill(TEXT.stock, { n }) };
}

export function stakeOf(node: MapNode, map: GalaxyMap, run: RunState): Stake {
  const reason = reasonOf(node.archetype);
  if (node.archetype === 'sgrA') return { reason, text: TEXT.diner };
  if (reason === 'fast') {
    const step = (map.parW[node.layer + 1] ?? 0) - (map.parW[node.layer] ?? 0);
    const { limit } = redlineOf(map, { ...run, layer: node.layer });
    const to = Math.max(Math.min(run.w + Math.max(step, 0) * node.boostFactor, limit), run.w);
    return {
      reason,
      text: fill(TEXT.speed, { n: aboutSpeed(to, run.w) }),
      speed: { from: run.w, to },
    };
  }
  if (reason === 'safe') {
    const hull = { now: Math.max(Math.round(run.res.hull), 0), max: run.stats.maxHull };
    const hurt = hull.now < hull.max;
    const text =
      node.archetype === 'outpost'
        ? TEXT.shop
        : hurt && node.preview.loot.includes('snacks')
          ? TEXT.mend
          : TEXT.easy;
    return { reason, text, hull };
  }
  const prize = prizeOf(node, run);
  return { reason, text: TEXT[prize.kind as 'exotic' | 'scrap' | 'fuel'], prize };
}

/** Whether the crew meets this kind of system for the first time in this run. */
export function isNewKind(node: MapNode, map: GalaxyMap, run: RunState): boolean {
  const seen = [run.nodeId, ...run.history.map((h) => h.nodeId)];
  return !seen.some((id) => map.nodes[id]?.archetype === node.archetype);
}
