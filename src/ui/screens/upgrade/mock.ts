/** Offers for previews and tests. The numbers are plausible, not simulated. */
import {
  type ArchetypeId,
  DEFAULT_BALANCE,
  type PaletteId,
  type RunState,
  type StageResult,
  type SystemSpec,
  type UpgradeCard,
  type UpgradeId,
} from '@/contracts';
import type { Medal } from '../../components/medal';
import type { UiStore } from '../../store';
import { doggyBag } from './state';

const upgrade = (id: UpgradeId, level: number): UpgradeCard => {
  const price = DEFAULT_BALANCE.upgrades[id];
  return {
    kind: 'upgrade',
    id,
    level,
    cost: { scrap: price.costScrap[level - 1] ?? 0, exotic: price.costExotic[level - 1] ?? 0 },
    affordable: true,
  };
};
const perk = (id: string): UpgradeCard => ({
  kind: 'perk',
  id,
  level: 0,
  cost: { scrap: 0, exotic: 1 },
  affordable: true,
});
const supply = (id: string, scrap: number): UpgradeCard => ({
  kind: 'supply',
  id,
  level: 0,
  cost: { scrap, exotic: 0 },
  affordable: true,
});
const SUPPLIES = [supply('repair', 20), supply('refuel', 15), supply('rations', 25)];

/** Shows `cards` to a crew with this much scrap and exotic matter. */
export function showOffer(
  store: UiStore,
  cards: readonly UpgradeCard[],
  patch: Partial<RunState['res']> = {},
  last: Partial<StageResult> = {},
  palette: PaletteId = 'emerald',
): void {
  const data = store.data.peek();
  const run = data.run;
  const previous = run?.history.at(-1);
  if (!run || !previous) throw new Error('showOffer needs the mock run');
  const res = { ...run.res, ...patch };
  const offer = {
    cards: cards.map((c) => ({
      ...c,
      affordable: res.scrap >= c.cost.scrap && res.exotic >= c.cost.exotic,
    })),
  };
  const award = !('medal' in last) && last.archetype !== 'outpost' ? { medal: 2 as const } : {};
  const history = [...run.history.slice(0, -1), { ...previous, ...award, ...last }];
  store.data.value = {
    ...data,
    run: { ...run, res, history, offer, stars: run.stars ?? 9 },
    offer,
    nextSystem: { backdrop: { palette } } as SystemSpec,
  };
  store.mode.value = 'upgrade';
}

/** Lets the preview buy things: pays, takes the card off the list and shows the rest again. */
export function sellFor(store: UiStore): void {
  const leave = store.actions.chooseUpgrade;
  store.actions.chooseUpgrade = (index) => {
    const { run, offer } = store.data.peek();
    const card = index === null ? null : offer?.cards[index];
    if (!run || !offer || !card) return leave(index);
    showOffer(
      store,
      offer.cards.filter((c) => c !== card),
      { scrap: run.res.scrap - card.cost.scrap, exotic: run.res.exotic - card.cost.exotic },
      {},
      store.data.peek().nextSystem?.backdrop.palette,
    );
  };
}

const KIOSK_STOCK = [
  upgrade('scoop', 1),
  upgrade('predictor', 2),
  upgrade('injector', 3),
  upgrade('heatShield', 1),
  upgrade('plating', 1),
  ...SUPPLIES,
];
const KIOSK: Partial<StageResult> = {
  archetype: 'outpost' satisfies ArchetypeId,
  dwPar: 0,
  pickups: {},
};

const free = (card: UpgradeCard): UpgradeCard => ({ ...card, cost: { scrap: 0, exotic: 0 } });

/** The free draft after a system, with a reroll at this price in scrap. */
function draft(
  store: UiStore,
  medal: Medal,
  cards: readonly UpgradeCard[],
  reroll: number | null,
  last: Partial<StageResult> = {},
): undefined {
  // The free pick puts price tags on the other cards. Each of those is then sold like at a kiosk.
  const leave = store.actions.chooseUpgrade;
  let left = cards;
  store.actions.chooseUpgrade = (index) => {
    const { run, offer } = store.data.peek();
    const card = index === null ? null : offer?.cards[index];
    if (!run || !offer || !card) return leave(index);
    left = left.filter((c) => c.id !== card.id);
    const { scrap, exotic } = run.res;
    const res = { scrap: scrap - card.cost.scrap, exotic: exotic - card.cost.exotic };
    showOffer(store, left, res, { medal, ...last }, sky);
    const data = store.data.peek();
    const next = { ...data.offer!, reroll: { scrap: 10, exotic: 0 } };
    store.data.value = { ...data, run: { ...data.run!, offer: next }, offer: next };
  };
  const sky = (['crimson', 'amber', 'indigo', 'emerald'] as const)[medal];
  showOffer(store, cards.map(free), { scrap: 64, exotic: 1 }, { medal, ...last }, sky);
  const data = store.data.peek();
  const offer = {
    ...data.offer!,
    reroll: reroll === null ? null : { scrap: reroll, exotic: 0 },
  };
  store.data.value = { ...data, run: { ...data.run!, offer }, offer };
  store.actions.rerollUpgrades = () =>
    draft(store, medal, [upgrade('scoop', 1), perk('tailwind'), SUPPLIES[1]!], 10, last);
}

/** Perks that change how the ship plays, a few at a time. */
const PLAYSTYLE = [
  ['whipcrack', 'winchMotor', 'flywheel'],
  ['afterburner', 'ricochetPlating', 'solarSail'],
  ['gravitySurfer', 'longLine', 'coldLine'],
  ['cometTail', 'doubleDodge', 'wreckingBall'],
  ['secondHelping', 'chainLightning'],
];

const GOLD = [upgrade('coolant', 2), perk('oneMoreLine'), upgrade('plating', 1), SUPPLIES[2]!];

export const UPGRADE_PREVIEWS: Record<string, (s: UiStore) => undefined> = {
  ...Object.fromEntries(
    PLAYSTYLE.map((ids, i) => [
      `upgrade-playstyle-${i + 1}`,
      (s: UiStore) => draft(s, 2, ids.map(perk), 10),
    ]),
  ),
  upgrade: (s) => draft(s, 3, GOLD, 10),
  'upgrade-buy': (s) => {
    draft(s, 3, GOLD, 10);
    // The free card is picked once the screen has seen all four.
    queueMicrotask(() => s.actions.chooseUpgrade(1));
  },
  'upgrade-bronze': (s) => draft(s, 1, [upgrade('plating', 1), perk('coldFusion')], 10),
  'upgrade-single': (s) =>
    draft(s, 0, [SUPPLIES[0]!], null, {
      wOut: 0.28,
      damageTaken: 1,
      bestSling: 0.09,
      pickups: {},
    }),
  'upgrade-kiosk': (s) => {
    doggyBag.value = 0;
    sellFor(s);
    showOffer(s, KIOSK_STOCK, { scrap: 74, exotic: 1, fuel: 100 }, KIOSK, 'crimson');
    // One thing already bought, once the screen has seen the full stock.
    queueMicrotask(() => s.actions.chooseUpgrade(1));
  },
  'upgrade-doggybag': (s) => {
    doggyBag.value = 2.4;
    sellFor(s);
    showOffer(s, KIOSK_STOCK, { scrap: 10, exotic: 0, snacks: 8.6 }, KIOSK);
  },
};
