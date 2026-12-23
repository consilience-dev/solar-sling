// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PERKS, SUPPLIES, UPGRADES } from '@/content';
import {
  DEFAULT_BALANCE,
  MAX_UPGRADE_LEVEL,
  UPGRADE_IDS,
  type UpgradeCard,
  type UpgradeId,
} from '@/contracts';
import { createMockStore } from '../../mock';
import { type Mounted, mountForTest } from '../../test-utils';
import { describeCard, PERK_GAINS, prizeOf } from './effects';
import { doggyBag } from './index';
import { sellFor, showOffer } from './mock';
import { objectFor } from './objects';
import { remarkOn } from './remarks';

const card = (
  kind: UpgradeCard['kind'],
  id: string,
  scrap: number,
  exotic = 0,
  level = 0,
): UpgradeCard => ({ kind, id, level, cost: { scrap, exotic }, affordable: true });

const THREE = [
  card('upgrade', 'coolant', 45, 0, 2),
  card('perk', 'scanner', 0, 1),
  card('supply', 'rations', 25),
];
const KIOSK = { archetype: 'outpost' } as const;

let ui: Mounted;
let clock: ReturnType<typeof vi.spyOn>;
/** Moves past the moment in which presses still belong to the flight. */
const settle = () => clock.mockReturnValue(10_000);

beforeEach(() => {
  clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  doggyBag.value = 0;
});
afterEach(() => {
  ui?.unmount();
  vi.restoreAllMocks();
});

const cards = () => [...ui.root.querySelectorAll<HTMLElement>('.offer-card')];
const open = async (
  offered: readonly UpgradeCard[],
  patch = {},
  last = {},
  setup: (s: Mounted['store']) => void = () => {},
) => {
  ui = await mountForTest((s) => {
    setup(s);
    showOffer(s, offered, patch, last);
  });
  settle();
  return vi.spyOn(ui.store.actions, 'chooseUpgrade');
};

describe('the cards', () => {
  it.each([
    ['a click', () => ui.click(cards()[1]!)],
    ['its number key', () => ui.press('2')],
  ])('buys a card with %s, exactly once', async (_how, pick) => {
    const choose = await open(THREE);
    // The app has not answered yet.
    choose.mockImplementation(() => {});
    await pick();
    await pick();
    expect(choose.mock.calls).toEqual([[1]]);
  });

  it('skips once, with no card', async () => {
    const choose = await open(THREE);
    choose.mockImplementation(() => {});
    await ui.click(ui.button('Fly on'));
    await ui.click(ui.button('Fly on'));
    await ui.click(cards()[0]!);
    expect(choose.mock.calls).toEqual([[null]]);
  });

  it('never sells what the crew cannot pay for, and says what is missing', async () => {
    const choose = await open(THREE, { scrap: 30, exotic: 0 });
    // The first thing that can be bought is ready to press.
    expect(document.activeElement).toBe(cards()[2]);
    await ui.click(cards()[0]!);
    await ui.press('1');
    await ui.press('2');
    expect(choose).not.toHaveBeenCalled();
    expect(cards()[0]!.textContent).toContain('15 scrap short');
    expect(cards()[1]!.textContent).toContain('1 exotic short');
  });

  it('does not sell a refill there is no room for', async () => {
    const choose = await open([card('supply', 'refuel', 15)], { fuel: 100 });
    await ui.press('1');
    expect(choose).not.toHaveBeenCalled();
    expect(cards()[0]!.textContent).toContain('No room for more');
  });

  it('ignores presses meant for the ship in the first moment', async () => {
    const choose = await open(THREE);
    clock.mockReturnValue(100);
    await ui.press('1');
    expect(choose).not.toHaveBeenCalled();
  });

  it('leaves the number keys alone while the game is paused', async () => {
    const choose = await open(THREE);
    await act(() => {
      ui.store.paused.value = true;
    });
    await ui.press('1');
    expect(choose).not.toHaveBeenCalled();
  });

  it('sums up the stage', async () => {
    await open(THREE, {}, { wIn: 0.3, wOut: 0.5, dwPar: 0.45, damageTaken: 2, bestSling: 0.12 });
    const report = ui.text('.stage');
    for (const part of ['+0.200', '+0.120', '−2']) expect(report).toContain(part);
    expect(ui.root.querySelector('.remark')).toBeTruthy();
  });
});

describe('the medal', () => {
  it.each([
    [3, 'Three stars', ['Scrap+45', 'Exotic matter+1']],
    [2, 'Two stars', ['Scrap+25']],
    [1, 'One star', ['Scrap+10']],
    [0, 'No stars', []],
  ] as const)('%i shows its name, its prize and the stars so far', async (medal, name, prizes) => {
    await open(THREE, {}, { medal });
    const award = ui.text('.award');
    expect(award).toContain(name);
    for (const prize of prizes) expect(award).toContain(prize);
    if (prizes.length === 0) expect(award).not.toContain('+');
    expect(award).toContain('9 stars so far');
  });

  it('is absent when the run logic gives none', async () => {
    await open(THREE, {}, { medal: undefined });
    expect(ui.root.querySelector('.award')).toBeNull();
    expect(ui.root.querySelector('.stage')).toBeTruthy();
  });
});

describe('the free draft', () => {
  const deal = async (reroll: { scrap: number; exotic: number } | null, scrap = 12) => {
    await open(THREE, { scrap }, { medal: 2 });
    const spy = vi.fn();
    await act(() => {
      const data = ui.store.data.value;
      ui.store.actions.rerollUpgrades = spy;
      ui.store.data.value = { ...data, offer: { ...data.offer!, reroll } };
    });
    return spy;
  };
  const button = () => ui.root.querySelector<HTMLButtonElement>('.offer-reroll');

  it('says what the medal was worth', async () => {
    await open([card('supply', 'repair', 0)], {}, { medal: 0 });
    expect(ui.text('.offer-head h2')).toBe('For the road');
    expect(ui.text('.offer-head p')).toContain('Each star deals one more card.');
  });

  const free = (c: UpgradeCard): UpgradeCard => ({ ...c, cost: { scrap: 0, exotic: 0 } });
  const priced = card('upgrade', 'plating', 40, 0, 1);
  /** Answers like the run logic after a pick: these cards are left, now with a price. */
  const answer = (left: UpgradeCard[]) =>
    act(() => {
      const data = ui.store.data.value;
      ui.store.data.value = { ...data, offer: { cards: left, reroll: null } };
    });

  it('sells the other cards once the free one is picked, each under its own number', async () => {
    const four = [...THREE, priced];
    const choose = await open(four.map(free), { scrap: 60, exotic: 1 }, { medal: 3 });
    choose.mockImplementation(() => {});
    expect(cards()).toHaveLength(4);
    expect(ui.text('.offer-head p')).toContain('Pick one for free.');
    expect(ui.text('.offer-leave')).toBe('No, thank you');

    await ui.press('2');
    await answer([four[0]!, four[2]!, four[3]!]);
    expect(ui.text('.offer-head p')).toBe('Your free card is picked. Buy more, or fly on.');
    expect(ui.text('.offer-leave')).toBe('Fly on');
    expect(cards()[1]!.textContent).toContain('Yours now');
    expect(cards()[3]!.textContent).toContain('40');
    expect(cards().some((c) => c.textContent!.includes('Free'))).toBe(false);

    await ui.press('2');
    await ui.press('4');
    await answer([four[0]!, four[2]!]);
    await ui.press('3');
    // Cards 4 and 3 have moved up in the offer, but still answer to their own numbers.
    expect(choose.mock.calls).toEqual([[1], [2], [1]]);
  });

  it('shows only the new cards after another deal', async () => {
    const choose = await open(THREE.map(free), {}, { medal: 2 });
    choose.mockImplementation(() => {});
    await ui.press('1');
    await answer(THREE.slice(1));
    expect(cards()).toHaveLength(3);
    // The next level of the card just picked is a new card, not the sold one.
    await answer([card('upgrade', 'coolant', 80, 0, 3), THREE[2]!]);
    expect(cards()).toHaveLength(2);
    expect(ui.root.querySelector('[data-sold]')).toBeNull();
  });

  it('takes a tip nobody wanted off the table instead of calling it sold', async () => {
    const tip = card('supply', 'tip', 0);
    const choose = await open([free(priced), free(THREE[0]!), tip], {}, { medal: 2 });
    choose.mockImplementation(() => {});
    await ui.press('1');
    await answer([THREE[0]!]);
    expect(cards().map((c) => c.dataset.id)).toEqual(['plating', 'coolant']);
  });

  it('deals again once per offer', async () => {
    const spy = await deal({ scrap: 0, exotic: 0 });
    expect(button()!.textContent).toContain('free');
    await ui.click(button()!);
    await ui.click(button()!);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('shows the price, and refuses a crew that cannot pay it', async () => {
    await deal({ scrap: 10, exotic: 0 }, 9);
    expect(button()!.textContent).toContain('10');
    expect(button()!.disabled).toBe(true);
  });

  it('is hidden when there is no reroll', async () => {
    await deal(null);
    expect(button()).toBeNull();
  });
});

describe('without the word par', () => {
  it('sums up a slow stage calmly', async () => {
    await open(THREE, {}, { medal: 0, wIn: 0.3, wOut: 0.35, dwPar: 0.45 });
    expect(ui.root.textContent).not.toMatch(/\bpar\b/i);
    expect(ui.root.querySelector('.stage [data-tone="bad"]')).toBeNull();
  });
});

it('pays exotic matter for three stars only, however risky the system', () => {
  for (const boost of [0.5, 1, 2.5]) {
    expect([1, 2, 3].map((n) => prizeOf(n as 1 | 2 | 3, boost).exotic)).toEqual([0, 0, 1]);
  }
});

describe('the kiosk', () => {
  const stock = [
    card('upgrade', 'pantry', 25, 0, 1),
    card('upgrade', 'predictor', 35, 0, 2),
    card('supply', 'repair', 20),
  ];

  it('sells several things and keeps every card in its place', async () => {
    const choose = await open(stock, { scrap: 70 }, KIOSK, sellFor);
    await ui.press('1');
    expect(cards()).toHaveLength(3);
    expect(cards()[0]!.textContent).toContain('Yours now');
    expect(document.activeElement).toBe(cards()[0]);
    // Sold, so nothing happens.
    await ui.press('1');
    // Card 3 has moved up to place 1 in the offer, but still answers to its own number.
    await ui.press('3');
    await ui.click(ui.button('Back on the road'));
    expect(choose.mock.calls).toEqual([[0], [1], [null]]);
  });

  it('works out again what is affordable after each purchase', async () => {
    const choose = await open(stock, { scrap: 45 }, KIOSK, sellFor);
    await ui.press('1');
    await ui.press('2');
    expect(choose.mock.calls).toEqual([[0]]);
    expect(cards()[1]!.textContent).toContain('15 scrap short');
  });

  it('shows the doggy bag only when there was one', async () => {
    await open(stock, {}, KIOSK);
    expect(ui.root.querySelector('.doggy-bag')).toBeNull();
    await act(() => {
      doggyBag.value = 2.4;
    });
    expect(ui.text('.doggy-bag')).toContain('Nobody leaves hungry.');
    expect(ui.text('.doggy-bag')).toContain('Snacks in the doggy bag: 2');
  });

  it('notices a pantry filled past its brim without being told', async () => {
    await open(stock, { snacks: 9 }, KIOSK);
    expect(ui.root.querySelector('.doggy-bag')).toBeTruthy();
  });
});

describe('card texts', () => {
  const run = createMockStore().data.value.run!;
  // Hunger is off by default, and then nobody sells hydroponics. Its card must be right when hunger is on.
  const rules = DEFAULT_BALANCE.difficulty[run.config.difficulty];
  const { hungerMul } = rules;
  beforeEach(() => {
    rules.hungerMul = 1;
  });
  afterEach(() => {
    rules.hungerMul = hungerMul;
  });

  it.each(UPGRADE_IDS.map((id) => [id]))('describes every level of %s', (id) => {
    expect(objectFor(id)).toBeDefined();
    for (let level = 1; level <= MAX_UPGRADE_LEVEL; level++) {
      const effect = describeCard(card('upgrade', id, 1, 0, level), run);
      expect(effect.name).toBe(UPGRADES[id].name);
      expect(effect.gain).toMatch(/\d/);
      expect(effect.change?.to).not.toBe(effect.change?.from);
    }
  });

  it('takes the numbers from the balance', () => {
    const change = (id: UpgradeId, level: number) =>
      describeCard(card('upgrade', id, 1, 0, level), run);
    expect(change('coolant', 1).gain).toBe('Anchor holds 90° longer');
    const swing = Math.round((DEFAULT_BALANCE.ship.maxTetherAngle * 180) / Math.PI);
    expect(change('coolant', 1).change).toMatchObject({ from: `${swing}°`, to: `${swing + 90}°` });
    expect(change('tank', 1).change).toMatchObject({ from: '100', to: '125' });
    const reach = DEFAULT_BALANCE.ship.pickupRadius * 1.35;
    const upgraded = { ...run, stats: { ...run.stats, pickupRadius: reach } };
    expect(describeCard(card('upgrade', 'scoop', 1, 0, 2), upgraded).change).toMatchObject({
      from: '135%',
      to: '170%',
    });
  });

  it('has words, a number and a picture for every perk and supply', () => {
    expect(Object.keys(PERK_GAINS).sort()).toEqual(PERKS.map((p) => p.id).sort());
    for (const { id, name } of PERKS) {
      expect(describeCard(card('perk', id, 0, 1), run)).toMatchObject({ name });
      expect(objectFor(id), id).toBeDefined();
    }
    for (const id of Object.keys(SUPPLIES)) {
      expect(describeCard(card('supply', id, 1), run).gain, id).toMatch(/\d/);
      expect(objectFor(id), id).toBeDefined();
    }
  });

  it('never takes gift snacks away when topping up', () => {
    const stuffed = { ...run, res: { ...run.res, snacks: 9.5 } };
    expect(describeCard(card('supply', 'rations', 25), stuffed).change?.to).toBe('9');
  });
});

describe('the look of the shop', () => {
  it('shows the crew as painted aliens, not as initials', async () => {
    await open(THREE);
    const face = ui.root.querySelector('.remark-face');
    expect(face?.querySelector('canvas')).not.toBeNull();
    expect(face?.textContent).toBe('');
  });

  it('paints every thing on sale on its own ticket', async () => {
    await open(THREE);
    expect(cards()).toHaveLength(3);
    for (const card of cards()) expect(card.querySelectorAll('.offer-picture')).toHaveLength(1);
  });
});

describe('remarks', () => {
  const stage = createMockStore().data.value.run!.history[0]!;
  it('stays the same for the same stage and follows the damage', () => {
    const shop = { isKiosk: false, isGift: false };
    expect(remarkOn(stage, 7, shop)).toEqual(remarkOn(stage, 7, shop));
    const texts = (s: typeof stage) =>
      new Set(Array.from({ length: 40 }, (_, seed) => remarkOn(s, seed, shop).text));
    const calm = texts(stage);
    for (const text of texts({ ...stage, damageTaken: 1 })) expect(calm.has(text)).toBe(false);
  });

  it('follows the medal where there is one', () => {
    const text = (medal: 0 | 1 | 2 | 3) =>
      remarkOn({ ...stage, medal }, 7, { isKiosk: false, isGift: false }).text;
    expect(text(0)).toBe(text(1));
    expect(new Set([text(1), text(2), text(3)]).size).toBe(3);
  });
});
