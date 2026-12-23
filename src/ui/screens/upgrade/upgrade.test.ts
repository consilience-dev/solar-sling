// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PERKS, SUPPLIES, UI, UPGRADES } from '@/content';
import {
  DEFAULT_BALANCE,
  MAX_UPGRADE_LEVEL,
  UPGRADE_IDS,
  type UpgradeCard,
  type UpgradeId,
} from '@/contracts';
import { createMockStore } from '../../mock';
import { type Mounted, mountForTest } from '../../test-utils';
import { describeCard, PERK_GAINS } from './effects';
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

describe('one of three', () => {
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
    await ui.click(ui.button('No, thank you'));
    await ui.click(ui.button('No, thank you'));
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
    [3, 'Gold medal', ['Scrap+45', 'Exotic matter+1']],
    [2, 'Silver medal', ['Scrap+25']],
    [1, 'Bronze medal', ['Scrap+10']],
    [0, 'No medal', []],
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
    expect(ui.text('.offer-head p')).toContain('A medal gets you a choice.');
  });

  it('does not promise a free choice while the cards still cost something', async () => {
    await open(THREE, {}, { medal: 2 });
    expect(ui.text('.offer-head p')).toBe(UI.upgrade.subtitle);
  });

  it('stops promising a free deal once gold has used it', async () => {
    await open([card('supply', 'repair', 0)], {}, { medal: 3 });
    const line = () => ui.text('.offer-head p');
    const price = async (scrap: number) => {
      const data = ui.store.data.value;
      await act(() => {
        const offer = { ...data.offer!, reroll: { scrap, exotic: 0 } };
        ui.store.data.value = { ...data, offer };
      });
    };
    await price(0);
    expect(line()).toContain('on the house');
    await price(10);
    expect(line()).not.toContain('on the house');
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
