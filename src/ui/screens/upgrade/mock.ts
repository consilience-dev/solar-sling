/** Offers for previews and tests. The numbers are plausible, not simulated. */
import {
  type ArchetypeId,
  DEFAULT_BALANCE,
  type RunState,
  type StageResult,
  type UpgradeCard,
  type UpgradeId,
} from '@/contracts';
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
  const history = [...run.history.slice(0, -1), { ...previous, ...last }];
  store.data.value = { ...data, run: { ...run, res, history, offer }, offer };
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
    );
  };
}

const KIOSK_STOCK = [
  upgrade('pantry', 1),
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

/** Perks that change how the ship plays, three at a time as in an offer. */
const PLAYSTYLE = [
  ['whipcrack', 'winchMotor', 'flywheel'],
  ['afterburner', 'ricochetPlating', 'solarSail'],
  ['gravitySurfer', 'longLine', 'coldLine'],
  ['cometTail', 'doubleDodge', 'wreckingBall'],
  ['secondHelping', 'chainLightning'],
];

export const UPGRADE_PREVIEWS: Record<string, (s: UiStore) => undefined> = {
  ...Object.fromEntries(
    PLAYSTYLE.map((ids, i) => [
      `upgrade-playstyle-${i + 1}`,
      (s: UiStore) => showOffer(s, ids.map(perk), { exotic: 1 }) as undefined,
    ]),
  ),
  upgrade: (s) =>
    showOffer(s, [upgrade('coolant', 2), upgrade('plating', 1), SUPPLIES[2]!], {
      snacks: 4.6,
    }) as undefined,
  'upgrade-perk': (s) =>
    showOffer(
      s,
      [upgrade('scoop', 1), perk('coldFusion'), supply('tip', 0)],
      { scrap: 12, exotic: 1, hull: 2 },
      { wOut: 0.58, damageTaken: 1, bestSling: 0.09, pickups: {} },
    ) as undefined,
  'upgrade-kiosk': (s) => {
    doggyBag.value = 0;
    sellFor(s);
    showOffer(s, KIOSK_STOCK, { scrap: 74, exotic: 1, fuel: 100 }, KIOSK);
    // One thing already bought, once the screen has seen the full stock.
    queueMicrotask(() => s.actions.chooseUpgrade(1));
  },
  'upgrade-doggybag': (s) => {
    doggyBag.value = 2.4;
    sellFor(s);
    showOffer(s, KIOSK_STOCK, { scrap: 10, exotic: 0, snacks: 8.6 }, KIOSK);
  },
};
