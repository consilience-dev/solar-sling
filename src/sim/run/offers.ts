/** The draft after a system, the outpost shop and purchases (07-economy §4, FB2 section 4, FB3 section 11). */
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
  /** Cards in the draft, by medal: none, bronze, silver, gold. */
  draftCards: [1, 2, 3, 4],
  /** Scrap for new cards. */
  rerollScrap: 10,
  /** Chance that a card with no fixed role is an ordinary perk instead of an upgrade. */
  perkChance: 0.2,
  /** Cards in the shop next to the supplies, and how many of them change how the ship plays. */
  shopGoods: 5,
  shopPlaystyle: 2,
};

const FREE: UpgradeCost = { scrap: 0, exotic: 0 };
const REROLL: UpgradeCost = { scrap: TUNING.rerollScrap, exotic: 0 };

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

/**
 * Goods made for hunger. They are off the shelves while there is none. Some would still help a little, as
 * snacks repair hull, but `repair` does that better and at once.
 */
const HUNGER_GOODS: readonly string[] = [
  'hydroponics',
  'leftovers',
  'pantry',
  'rations',
  'secondBreakfast',
];
const isOnSale = (run: RunState, id: string): boolean =>
  !isHungerOff(run.stats) || !HUNGER_GOODS.includes(id);
const suppliesOnSale = (run: RunState): string[] =>
  Object.keys(SUPPLIES).filter((id) => isOnSale(run, id));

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

const ORDINARY_PERKS = Object.values(PERKS).filter((p) => !PLAYSTYLE_PERKS.includes(p));

const asGift = (run: RunState, c: UpgradeCard): UpgradeCard =>
  card(run, c.kind, c.id, FREE, c.level);

/** The same card at the price of the shop. */
function atPrice(run: RunState, c: UpgradeCard, balance: BalanceConfig): UpgradeCard {
  if (c.kind === 'upgrade') return upgradeCard(run, c.id as UpgradeId, balance);
  if (c.kind === 'perk') return card(run, 'perk', c.id, PERKS[c.id]!.cost);
  return supplyCard(run, c.id);
}

/** Puts prices on what is left of a draft. The tip has none: it is a gift, never goods. */
const priceTags = (
  run: RunState,
  cards: readonly UpgradeCard[],
  balance: BalanceConfig,
): UpgradeCard[] => cards.filter((c) => c.id !== TIP.id).map((c) => atPrice(run, c, balance));

const isFree = ({ cost }: UpgradeCard): boolean => cost.scrap === 0 && cost.exotic === 0;
/** A draft is dealt for free and gets its price tags once the free card is picked. */
const hasFreePick = (offer: UpgradeOffer): boolean => offer.cards.every(isFree);

/** One free supply the ship has use for. */
function giftSupply(run: RunState, rng: Rng): UpgradeCard {
  const useful = suppliesOnSale(run).filter((id) => isUseful(run, 'supply', id));
  return useful.length > 0 ? card(run, 'supply', rng.pick(useful), FREE) : tipCard(run);
}

/**
 * Draws `count` different free cards: a perk that changes how the ship plays, while one is left, and
 * then upgrades and ordinary perks. A single card is always a supply. Cards in `shown` come back only when
 * nothing new is left, except for the last
 * play-changing perk.
 */
function drawCards(
  run: RunState,
  count: number,
  shown: readonly UpgradeCard[],
  rng: Rng,
  balance: BalanceConfig,
): UpgradeCard[] {
  if (count === 1) return [giftSupply(run, rng)];
  const isOld = (c: UpgradeCard) => shown.some((o) => o.id === c.id);
  const newFirst = (pool: UpgradeCard[]): UpgradeCard[] => {
    return [...pool.filter((c) => !isOld(c)), ...pool.filter(isOld)];
  };
  const playstyle = newFirst(openPerks(run, rng, PLAYSTYLE_PERKS));
  const upgrades = newFirst(openUpgrades(run, rng, balance));
  const ordinary = newFirst(openPerks(run, rng, ORDINARY_PERKS));
  const drawn = playstyle.splice(0, 1);
  while (drawn.length < count) {
    const pools = rng.chance(TUNING.perkChance)
      ? [ordinary, upgrades, playstyle]
      : [upgrades, ordinary, playstyle];
    const hasNew = pools.find((pool) => pool[0] && !isOld(pool[0]));
    const next = (hasNew ?? pools.find((pool) => pool.length > 0))?.shift();
    // A ship that owns nearly everything gets a supply for the empty place.
    if (!next) return [...drawn.map((c) => asGift(run, c)), giftSupply(run, rng)];
    drawn.push(next);
  }
  return drawn.map((c) => asGift(run, c));
}

/** The price of the next reroll, or null when a new draw could only show the same goods again. */
function rerollFor(run: RunState, cards: readonly UpgradeCard[]): UpgradeCost | null {
  if (cards.length < 2) return null;
  const perks = Object.keys(PERKS).filter((id) => !run.perks.includes(id));
  const upgrades = UPGRADE_IDS.filter((id) => run.upgrades[id] < MAX_UPGRADE_LEVEL);
  const hasNew = [...perks, ...upgrades].some(
    (id) => isOnSale(run, id) && !cards.some((c) => c.id === id),
  );
  return hasNew ? { ...REROLL } : null;
}

const lastMedal = (run: RunState): number => run.history.at(-1)?.medal ?? 0;

/**
 * The offer for the current upgrade stop: a free draft sized by the medal of the system just flown, or the
 * outpost shop when one is open. Asking again returns the same offer, so a redraw cannot reroll it.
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

  const count = TUNING.draftCards[lastMedal(run)]!;
  const cards = drawCards(run, count, [], rng, balance);
  run.offer = { cards, reroll: rerollFor(run, cards) };
  return run.offer;
}

/**
 * Swaps the cards of a draft for new ones, which cost what the old ones did: nothing until the free card is
 * picked, and the price of the shop from then on. Returns false, changing nothing, when there is nothing to reroll
 * or too little scrap. `rng` must differ from the ones of the earlier draws.
 */
export function rerollOffer(
  run: RunState,
  spec: SystemSpec,
  rng: Rng,
  balance: BalanceConfig,
): boolean {
  requirePhase(run, 'rerollOffer', 'upgrade');
  requireSpec(run, spec, 'rerollOffer');
  const { offer } = run;
  if (!offer?.reroll || run.res.scrap < offer.reroll.scrap) return false;
  run.res.scrap -= offer.reroll.scrap;
  const drawn = drawCards(run, offer.cards.length, offer.cards, rng, balance);
  const cards = hasFreePick(offer) ? drawn : priceTags(run, drawn, balance);
  run.offer = { cards, reroll: rerollFor(run, cards) };
  return true;
}

/** Opens the outpost shop. Its stock depends only on the run seed, the node and what the ship owns. */
export function openShop(run: RunState, balance: BalanceConfig): void {
  const rng = makeRng(derive(run.config.seed, 'shop', run.nodeId));
  const playstyle = openPerks(run, rng, PLAYSTYLE_PERKS).slice(0, TUNING.shopPlaystyle);
  const upgrades = openUpgrades(run, rng, balance).slice(0, TUNING.shopGoods - playstyle.length);
  run.offer = {
    cards: [...upgrades, ...playstyle, ...suppliesOnSale(run).map((id) => supplyCard(run, id))],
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
 * The bought card is taken out of the list, so later indices shift. A shop stays open until the player
 * leaves. In a draft the first card is free and the others can then be bought. It closes by itself when
 * nothing left in it can be.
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

  const left = run.offer.cards.filter((_, i) => i !== cardIndex);
  if (isShop(run)) {
    run.offer.cards = left.map((c) => ({ ...c, affordable: canBuy(run, c) }));
    return true;
  }
  const cards = priceTags(run, left, balance);
  if (cards.some((c) => c.affordable)) run.offer = { cards, reroll: rerollFor(run, cards) };
  else leave(run);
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
