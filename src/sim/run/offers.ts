/** Upgrade offers, the outpost shop and purchases (07-economy §4). */
import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import {
  MAX_UPGRADE_LEVEL,
  type Resources,
  type RunState,
  UPGRADE_IDS,
  type UpgradeCard,
  type UpgradeCost,
  type UpgradeId,
  type UpgradeOffer,
} from '@/contracts/run';
import type { SystemSpec } from '@/contracts/system';
import { derive, makeRng } from '@/core/prng';
import { requirePhase, requireSpec } from './guards';
import { PERK_TUNING, PERKS, type PerkDef } from './perks';
import { PLAYSTYLE_PERKS } from './playstyle';
import { grantResources, isHungerOff, shipStats } from './stats';

const TUNING = {
  /** Chance that an ordinary perk takes the place of the upgrade card, if the player can pay for it. */
  perkChance: 0.2,
  /** Cards in the shop next to the supplies, and how many of them change how the ship plays. */
  shopGoods: 5,
  shopPlaystyle: 2,
};

const SUPPLIES: Record<string, { scrap: number; gives: Partial<Resources> }> = {
  repair: { scrap: 20, gives: { hull: 1 } },
  refuel: { scrap: 15, gives: { fuel: 30 } },
  rations: { scrap: 25, gives: { snacks: 1 } },
};
/** Shown when no supply is of use or within reach. */
const TIP = { id: 'tip', gives: { scrap: 10 } };

/** What an upgrade hands over on purchase, as a share of its `perLevel`. */
const UPGRADE_GRANTS: Partial<Record<UpgradeId, keyof Resources>> = {
  tank: 'fuel',
  plating: 'hull',
};

/** False for a supply that would be poured into a full tank, pantry or hull. */
function isUseful(run: RunState, kind: UpgradeCard['kind'], id: string): boolean {
  if (kind !== 'supply') return true;
  const { res, stats } = run;
  if (id === 'repair') return res.hull < stats.maxHull;
  if (id === 'refuel') return res.fuel < stats.maxFuel;
  if (id === 'rations') return res.snacks < stats.maxSnacks;
  return true;
}

/** What `UpgradeCard.affordable` means: the player can pay for the card and gets something for it. */
const canBuy = (run: RunState, c: Pick<UpgradeCard, 'kind' | 'id' | 'cost'>): boolean =>
  run.res.scrap >= c.cost.scrap && run.res.exotic >= c.cost.exotic && isUseful(run, c.kind, c.id);

function card(
  run: RunState,
  kind: UpgradeCard['kind'],
  id: string,
  cost: UpgradeCost,
  level = 0,
): UpgradeCard {
  return { kind, id, level, cost: { ...cost }, affordable: canBuy(run, { kind, id, cost }) };
}

function upgradeCard(run: RunState, id: UpgradeId, balance: BalanceConfig): UpgradeCard {
  const owned = run.upgrades[id];
  const price = balance.upgrades[id];
  const share = run.perks.includes('haggler') ? 1 - PERK_TUNING.hagglerDiscount : 1;
  const cost = {
    scrap: Math.round(price.costScrap[owned]! * share),
    exotic: Math.round(price.costExotic[owned]! * share),
  };
  return card(run, 'upgrade', id, cost, owned + 1);
}

const supplyCard = (run: RunState, id: string): UpgradeCard =>
  card(run, 'supply', id, { scrap: SUPPLIES[id]!.scrap, exotic: 0 });

const tipCard = (run: RunState): UpgradeCard =>
  card(run, 'supply', TIP.id, { scrap: 0, exotic: 0 });

/** Goods that only slow or survive hunger. They are off the shelves while there is none. */
const HUNGER_GOODS: readonly string[] = ['hydroponics', 'leftovers'];
const isOnSale = (run: RunState, id: string): boolean =>
  !isHungerOff(run.stats) || !HUNGER_GOODS.includes(id);

/** Every upgrade on sale that still has a level left, in a random order. */
function openUpgrades(run: RunState, rng: Rng, balance: BalanceConfig): UpgradeCard[] {
  const ids = UPGRADE_IDS.filter((id) => run.upgrades[id] < MAX_UPGRADE_LEVEL && isOnSale(run, id));
  return rng.shuffle(ids).map((id) => upgradeCard(run, id, balance));
}

/** The perks on sale out of `defs` that the ship does not own yet, in a random order. */
function openPerks(run: RunState, rng: Rng, defs: readonly PerkDef[]): UpgradeCard[] {
  const left = defs.filter((p) => !run.perks.includes(p.id) && isOnSale(run, p.id));
  return rng.shuffle(left).map((p) => card(run, 'perk', p.id, p.cost));
}

/** The first card the player can pay for, or else the first. */
const reachable = (cards: UpgradeCard[]): UpgradeCard | undefined =>
  cards.find((c) => c.affordable) ?? cards[0];

const ORDINARY_PERKS = Object.values(PERKS).filter((p) => !PLAYSTYLE_PERKS.includes(p));

function pickSupply(run: RunState, rng: Rng): UpgradeCard {
  const cards = Object.keys(SUPPLIES)
    .map((id) => supplyCard(run, id))
    .filter((c) => c.affordable);
  return cards.length > 0 ? rng.pick(cards) : tipCard(run);
}

/**
 * The offer for the current upgrade stop: always three cards, or the outpost shop when one is open.
 * The cards are an upgrade, a perk that changes how the ship plays, and a supply.
 * Asking again returns the same offer, so a redraw cannot reroll it.
 */
export function makeOffer(
  run: RunState,
  spec: SystemSpec,
  rng: Rng,
  balance: BalanceConfig,
): UpgradeOffer {
  requirePhase(run, 'makeOffer', 'upgrade');
  requireSpec(run, spec, 'makeOffer');
  if (run.offer) return run.offer;

  const upgrades = openUpgrades(run, rng, balance);
  const playstyle = openPerks(run, rng, PLAYSTYLE_PERKS);
  const ordinary = openPerks(run, rng, ORDINARY_PERKS);
  const luckyPerk = rng.chance(TUNING.perkChance) ? ordinary.find((c) => c.affordable) : undefined;
  const first = luckyPerk ?? reachable(upgrades);
  const second = reachable(playstyle) ?? [...upgrades, ...ordinary].find((c) => c.id !== first?.id);

  run.offer = {
    // Tips fill the slots of a ship that has bought everything.
    cards: [first ?? tipCard(run), second ?? tipCard(run), pickSupply(run, rng)],
  };
  return run.offer;
}

/** Opens the outpost shop. Its stock depends only on the run seed, the node and what the ship owns. */
export function openShop(run: RunState, balance: BalanceConfig): void {
  const rng = makeRng(derive(run.config.seed, 'shop', run.nodeId));
  const playstyle = openPerks(run, rng, PLAYSTYLE_PERKS).slice(0, TUNING.shopPlaystyle);
  const upgrades = openUpgrades(run, rng, balance).slice(0, TUNING.shopGoods - playstyle.length);
  run.offer = {
    cards: [...upgrades, ...playstyle, ...Object.keys(SUPPLIES).map((id) => supplyCard(run, id))],
  };
}

/** Only a docked outpost reaches the upgrade phase, so the last stage tells the two kinds apart. */
const isShop = (run: RunState): boolean => run.history.at(-1)?.archetype === 'outpost';

function leave(run: RunState): void {
  run.offer = null;
  run.phase = 'map';
}

/**
 * Buys a card, or leaves with `null`. Returns false, changing nothing, when the card is too expensive
 * or a supply would be wasted.
 * An ordinary offer closes after one purchase. In a shop the bought card is taken out of the list
 * (so later indices shift) and the shop stays open until the player leaves.
 */
export function acceptCard(
  run: RunState,
  cardIndex: number | null,
  balance: BalanceConfig,
): boolean {
  requirePhase(run, 'acceptCard', 'upgrade');
  if (cardIndex === null) {
    leave(run);
    return true;
  }
  const bought = run.offer?.cards[cardIndex];
  if (!run.offer || !bought) throw new Error(`run.acceptCard: the offer has no card ${cardIndex}`);
  if (!canBuy(run, bought)) return false;

  run.res.scrap -= bought.cost.scrap;
  run.res.exotic -= bought.cost.exotic;
  applyCard(run, bought, balance);

  if (!isShop(run)) {
    leave(run);
    return true;
  }
  run.offer.cards.splice(cardIndex, 1);
  for (const c of run.offer.cards) c.affordable = canBuy(run, c);
  return true;
}

function applyCard(run: RunState, bought: UpgradeCard, balance: BalanceConfig): void {
  let gives: Partial<Resources> = {};
  if (bought.kind === 'upgrade') {
    const id = bought.id as UpgradeId;
    run.upgrades[id] = bought.level;
    const kind = UPGRADE_GRANTS[id];
    if (kind) gives = { [kind]: balance.upgrades[id].perLevel };
  } else if (bought.kind === 'perk') {
    run.perks.push(bought.id);
    gives = PERKS[bought.id]?.grant ?? {};
  } else {
    gives = bought.id === TIP.id ? TIP.gives : SUPPLIES[bought.id]!.gives;
  }
  run.stats = shipStats(run.upgrades, run.perks, run.config.difficulty, balance);
  grantResources(run.res, gives, run.stats);
}
