import { describe, expect, it } from 'vitest';
import { type Resources, type RunState, UPGRADE_IDS } from '@/contracts/run';
import { makeRng } from '@/core/prng';
import * as api from './index';
import { PLAYSTYLE_PERKS } from './playstyle';
import { B, config, FED, makeMap, makeSpec, transitResult } from './test-fixtures';

const PLAYSTYLE_IDS = PLAYSTYLE_PERKS.map((p) => p.id);
const map = makeMap();
const spec = makeSpec(0);

function atOffer(res: Partial<Resources> = {}, perks: string[] = []): RunState {
  const run = api.createRun(config(), B);
  run.perks = perks;
  Object.assign(run.res, res);
  api.applyTransitResult(run, map, spec, transitResult(run), 0, B);
  return run;
}
function atShop(res: Partial<Resources> = {}): RunState {
  const run = api.createRun(config(), B);
  Object.assign(run.res, res);
  const outpost = makeSpec(0, 'outpost');
  api.applyTransitResult(run, map, outpost, transitResult(run, { outcome: 'docked' }), 0, B);
  return run;
}
/** Puts one card in front of the player. */
function offerCard(
  run: RunState,
  kind: 'upgrade' | 'perk' | 'supply',
  id: string,
  scrap = 0,
  exotic = 0,
) {
  run.offer = { cards: [{ kind, id, level: 1, cost: { scrap, exotic }, affordable: true }] };
}

const { bronze, silver, gold } = B.medals;
const RATIO = { none: 0, bronze, silver, gold };
type MedalName = keyof typeof RATIO;
const ALL_PERKS = Object.keys(api.PERKS);

/** A ship that has just flown an ordinary system for this medal. */
function atDraft(
  medal: MedalName,
  res: Partial<Resources> = {},
  perks: string[] = [],
  balance = B,
): RunState {
  const run = api.createRun(config(), balance);
  run.perks = perks;
  // A little above the threshold, to stay clear of rounding.
  const dwEarned = RATIO[medal] * 1.001 * (map.parW[1]! - map.parW[0]!);
  api.applyTransitResult(run, map, spec, transitResult(run, { dwEarned }), 0, balance);
  Object.assign(run.res, res);
  return run;
}
const draw = (run: RunState, seed: number, balance = B) =>
  api.makeOffer(run, spec, makeRng(seed), balance);
const ids = (offer: { cards: { id: string }[] } | null) => offer!.cards.map((c) => c.id);

describe('the free draft', () => {
  it.each([
    ['none', 1, undefined],
    ['bronze', 2, 10],
    ['silver', 3, 10],
    ['gold', 4, 10],
  ] as const)('after %s: %d cards, reroll for %s', (medal, count, scrap) => {
    for (let seed = 0; seed < 200; seed++) {
      const offer = draw(atDraft(medal), seed);
      expect(new Set(ids(offer)).size).toBe(count);
      for (const c of offer.cards)
        expect(c).toMatchObject({ cost: { scrap: 0, exotic: 0 }, affordable: true });
      expect(offer.reroll?.scrap).toBe(scrap);
      if (count === 1) expect(offer.cards[0]!.kind).toBe('supply');
      else expect(ids(offer).some((id) => PLAYSTYLE_IDS.includes(id))).toBe(true);
    }
  });

  it('gives only supplies of use, and a tip to a ship with no room', () => {
    for (let seed = 0; seed < 50; seed++) {
      const hurt = atDraft('none', { fuel: 100, snacks: 8, hull: 1 });
      expect(ids(draw(hurt, seed))).toEqual(['repair']);
      const full = atDraft('none', { fuel: 100, snacks: 8, hull: 4 });
      expect(ids(draw(full, seed))).toEqual(['tip']);
    }
  });

  it('fills up with upgrades, and with an ordinary perk about one time in five', () => {
    let perks = 0;
    for (let seed = 0; seed < 2000; seed++) {
      const { cards } = draw(atDraft('bronze'), seed);
      if (cards[1]!.kind === 'perk') {
        expect(PLAYSTYLE_IDS).not.toContain(cards[1]!.id);
        perks++;
      }
    }
    expect(perks / 2000).toBeGreaterThan(0.17);
    expect(perks / 2000).toBeLessThan(0.23);
  });

  it('shows other cards to a ship that owns every play-changing perk, or everything', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { cards } = draw(atDraft('silver', {}, PLAYSTYLE_IDS), seed);
      expect(cards).toHaveLength(3);
      for (const c of cards) expect(PLAYSTYLE_IDS).not.toContain(c.id);
    }
    const rich = atDraft('gold', {}, ALL_PERKS);
    for (const id of UPGRADE_IDS) rich.upgrades[id] = 3;
    const nothingLeft = draw(rich, 1);
    expect(nothingLeft.cards.map((c) => c.kind)).toEqual(['supply']);
    expect(nothingLeft.reroll).toBeNull();
  });

  it('is stable: the same seed gives the same offer, and asking again does not reroll', () => {
    const run = atDraft('silver');
    const first = draw(run, 3);
    expect(draw(run, 99)).toBe(first);
    expect(draw(atDraft('silver'), 3)).toEqual(first);
  });

  it('never holds goods that only serve hunger, unless hunger is on', () => {
    const goods = ['pantry', 'hydroponics', 'leftovers', 'secondBreakfast', 'rations'];
    const seen = (balance: typeof B) => {
      const found = new Set<string>();
      for (let seed = 0; seed < 600; seed++)
        for (const medal of ['none', 'gold'] as const) {
          const run = atDraft(medal, { snacks: 1 }, [], balance);
          for (const id of ids(draw(run, seed, balance))) found.add(id);
        }
      return goods.filter((id) => found.has(id));
    };
    expect(seen(FED)).toEqual([]);
    expect(seen(B)).toEqual(goods);
  });
});

describe('rerollOffer', () => {
  it('costs scrap every time and shows new cards', () => {
    for (let seed = 0; seed < 50; seed++) {
      const run = atDraft('silver', { scrap: 35 });
      let before = ids(draw(run, seed));
      for (const scrap of [25, 15, 5]) {
        expect(api.rerollOffer(run, spec, makeRng(1000 + seed + scrap), B)).toBe(true);
        expect(run.res.scrap).toBe(scrap);
        const after = ids(run.offer);
        expect(after).toHaveLength(3);
        for (const id of after) expect(before).not.toContain(id);
        expect(after.some((id) => PLAYSTYLE_IDS.includes(id))).toBe(true);
        before = after;
      }
      const poor = structuredClone(run);
      expect(api.rerollOffer(run, spec, makeRng(1), B)).toBe(false);
      expect(run).toEqual(poor);
    }
  });

  it('keeps the last play-changing perk on the table', () => {
    const last = PLAYSTYLE_IDS[0]!;
    const run = atDraft('gold', {}, PLAYSTYLE_IDS.slice(1));
    expect(ids(draw(run, 1))).toContain(last);
    api.rerollOffer(run, spec, makeRng(2), B);
    expect(ids(run.offer)).toContain(last);
  });

  it('is not for sale when it could only show the same goods', () => {
    const run = atDraft('gold', { scrap: 100 }, ALL_PERKS.slice(1));
    for (const id of UPGRADE_IDS) run.upgrades[id] = 3;
    const { cards, reroll } = draw(run, 1);
    expect(cards.map((c) => c.kind)).toEqual(['perk', 'supply']);
    expect(reroll).toBeNull();
    expect(api.rerollOffer(run, spec, makeRng(2), B)).toBe(false);
    // With four upgrades left there is one more than the draft can show.
    run.offer = null;
    for (const id of ['tank', 'coolant', 'scoop', 'anchor'] as const) run.upgrades[id] = 2;
    expect(draw(run, 1).reroll).toEqual({ scrap: 10, exotic: 0 });
  });

  it('always shows something new, even to a ship that owns nearly everything', () => {
    const ordinary = ALL_PERKS.filter((id) => !PLAYSTYLE_IDS.includes(id));
    for (let seed = 0; seed < 200; seed++) {
      // Two upgrades and one ordinary perk are left.
      const run = atDraft('bronze', { scrap: 100 }, [...PLAYSTYLE_IDS, ...ordinary.slice(1)]);
      for (const id of UPGRADE_IDS) run.upgrades[id] = id === 'tank' || id === 'scoop' ? 2 : 3;
      const before = ids(draw(run, seed));
      expect(api.rerollOffer(run, spec, makeRng(1000 + seed), B)).toBe(true);
      expect(ids(run.offer).some((id) => !before.includes(id))).toBe(true);
    }
  });

  it('does nothing for a lone supply or in a shop', () => {
    const lone = atDraft('none', { scrap: 100 });
    draw(lone, 1);
    expect(api.rerollOffer(lone, spec, makeRng(2), B)).toBe(false);
    expect(api.rerollOffer(atShop({ scrap: 100 }), makeSpec(0, 'outpost'), makeRng(2), B)).toBe(
      false,
    );
  });
});

describe('acceptCard', () => {
  it('hands over a drafted card for nothing and closes the draft', () => {
    const run = atDraft('bronze', { scrap: 7 });
    const [perk] = draw(run, 5).cards;
    expect(api.acceptCard(run, 0, B)).toBe(true);
    expect(run.res).toMatchObject({ scrap: 7, exotic: 0 });
    expect(run.perks).toEqual([perk!.id]);
    expect(run.stats).toEqual(api.shipStats(run.upgrades, run.perks, 'main', B));
    expect(run).toMatchObject({ phase: 'map', offer: null });
    expect(() => api.acceptCard(run, 0, B)).toThrow(/phase upgrade/);
  });

  it('then sells the other cards at the prices of the shop', () => {
    for (let seed = 0; seed < 100; seed++) {
      const run = atDraft('gold', { scrap: 1000, exotic: 9 });
      const dealt = ids(draw(run, seed));
      api.acceptCard(run, 0, B);
      expect(run.phase).toBe('upgrade');
      expect(run.res).toMatchObject({ scrap: 1000, exotic: 9 });
      expect(ids(run.offer)).toEqual(dealt.slice(1));
      for (const c of run.offer!.cards) {
        const upgrade = B.upgrades[c.id as (typeof UPGRADE_IDS)[number]];
        const cost = upgrade
          ? { scrap: upgrade.costScrap[0], exotic: upgrade.costExotic[0] }
          : api.PERKS[c.id]!.cost;
        // A freshly picked Haggler takes a fifth off.
        if (upgrade && run.perks.includes('haggler')) cost.scrap = Math.round(cost.scrap * 0.8);
        expect(c).toMatchObject({ cost, affordable: true });
      }
      const [next] = run.offer!.cards;
      api.acceptCard(run, 0, B);
      expect(run.res.scrap).toBe(1000 - next!.cost.scrap);
      expect(run.res.exotic).toBe(9 - next!.cost.exotic);
      expect(run.perks.includes(next!.id) || run.upgrades[next!.id as 'tank'] === 1).toBe(true);
      api.acceptCard(run, 0, B);
      expect(run.phase).toBe('upgrade');
      api.acceptCard(run, 0, B);
      expect(run).toMatchObject({ phase: 'map', offer: null });
    }
  });

  it('gives one free card a stop, however often the cards are dealt again', () => {
    for (let seed = 0; seed < 100; seed++) {
      const run = atDraft('gold', { scrap: 1000, exotic: 9 });
      draw(run, seed);
      api.acceptCard(run, 0, B);
      expect(api.rerollOffer(run, spec, makeRng(1000 + seed), B)).toBe(true);
      expect(run.res.scrap).toBe(990);
      expect(run.offer!.cards).toHaveLength(3);
      for (const { cost } of run.offer!.cards) expect(cost.scrap + cost.exotic).toBeGreaterThan(0);
    }
  });

  it('never sells the tip that filled an empty place', () => {
    const full = { fuel: 100, snacks: 8, hull: 4, scrap: 500 };
    const run = atDraft('bronze', full, ALL_PERKS.slice(1));
    for (const id of UPGRADE_IDS) run.upgrades[id] = 3;
    expect(ids(draw(run, 1))).toEqual([ALL_PERKS[0], 'tip']);
    api.acceptCard(run, 0, B);
    expect(run).toMatchObject({ phase: 'map', res: { scrap: 500 } });
  });

  it('refuses a card the player cannot pay for', () => {
    const run = atShop({ scrap: 5 });
    const before = structuredClone(run);
    expect(api.acceptCard(run, 0, B)).toBe(false);
    expect(run).toEqual(before);
    expect(() => api.acceptCard(run, 9, B)).toThrow(/no card 9/);
  });

  it('skips', () => {
    const run = atDraft('gold', { scrap: 100 });
    draw(run, 5);
    expect(api.acceptCard(run, null, B)).toBe(true);
    expect(run).toMatchObject({ phase: 'map', offer: null, perks: [] });
    expect(run.res.scrap).toBe(100);
  });

  it.each([
    ['upgrade', 'tank', { fuel: 85 }, { maxFuel: 125 }],
    ['upgrade', 'plating', { hull: 5 }, { maxHull: 5 }],
    ['upgrade', 'pantry', { snacks: 5 }, { maxSnacks: 9.5 }],
    ['perk', 'secondBreakfast', { snacks: 7 }, { maxSnacks: 9 }],
    ['perk', 'oneMoreLine', { boost: 2 }, { maxBoost: 4 }],
    ['supply', 'refuel', { fuel: 90 }, {}],
    ['supply', 'repair', { hull: 4 }, {}],
    ['supply', 'rations', { snacks: 6 }, {}],
    ['supply', 'tip', { scrap: 10 }, {}],
  ] as const)('%s %s hands over its goods', (kind, id, res, stats) => {
    const run = atOffer();
    // One pip short of full, so that the repair has something to mend.
    if (id === 'repair') run.res.hull = 3;
    offerCard(run, kind, id);
    api.acceptCard(run, 0, B);
    expect(run.res).toMatchObject(res);
    expect(run.stats).toMatchObject(stats);
  });

  it('charges exotic matter for a perk and never fills past capacity', () => {
    const run = atOffer({ exotic: 1, snacks: 8 });
    offerCard(run, 'perk', 'secondBreakfast', 0, 1);
    api.acceptCard(run, 0, B);
    expect(run.res).toMatchObject({ exotic: 0, snacks: 9 });
    expect(run.perks).toEqual(['secondBreakfast']);
  });
});

describe('the outpost shop', () => {
  it('stocks three upgrades, two play-changing perks and every supply', () => {
    const run = atShop({ scrap: 100 });
    const { cards } = api.makeOffer(run, makeSpec(0, 'outpost'), makeRng(1), B);
    expect(cards.map((c) => c.kind)).toEqual([
      ...Array(3).fill('upgrade'),
      ...Array(2).fill('perk'),
      ...Array(3).fill('supply'),
    ]);
    expect(new Set(cards.map((c) => c.id)).size).toBe(8);
  });

  it('takes a fifth off upgrades for hagglers', () => {
    const run = api.createRun(config(), B);
    run.perks = ['haggler'];
    const outpost = makeSpec(0, 'outpost');
    api.applyTransitResult(run, map, outpost, transitResult(run, { outcome: 'docked' }), 0, B);
    const upgrades = run.offer!.cards.filter((c) => c.kind === 'upgrade');
    expect(upgrades).toHaveLength(3);
    for (const c of upgrades) {
      const full = B.upgrades[c.id as (typeof UPGRADE_IDS)[number]].costScrap[0];
      expect(c.cost.scrap).toBe(Math.round(full * 0.8));
    }
  });

  it('sells several cards, each once, and re-prices what is left', () => {
    const run = atShop({ scrap: 45, hull: 2 });
    const index = () => run.offer!.cards.findIndex((c) => c.id === 'repair');
    expect(api.acceptCard(run, index(), B)).toBe(true);
    expect(run.res).toMatchObject({ hull: 3, scrap: 25 });
    expect(index()).toBe(-1);
    expect(run.phase).toBe('upgrade');
    for (const c of run.offer!.cards) {
      expect(c.affordable).toBe(c.cost.scrap <= 25 && c.cost.exotic === 0);
    }
    expect(
      api.acceptCard(
        run,
        run.offer!.cards.findIndex((c) => c.id === 'rations'),
        B,
      ),
    ).toBe(true);
    expect(run.res.scrap).toBe(0);
    api.acceptCard(run, null, B);
    expect(run).toMatchObject({ phase: 'map', offer: null });
  });

  it('does not sell supplies the ship has no room for', () => {
    const run = atShop({ scrap: 500, fuel: 100, snacks: 8, hull: 4 });
    const at = (id: string) => run.offer!.cards.findIndex((c) => c.id === id);
    for (const id of ['repair', 'refuel', 'rations']) {
      expect(run.offer!.cards[at(id)]!.affordable, id).toBe(false);
      expect(api.acceptCard(run, at(id), B), id).toBe(false);
    }
    expect(run.res.scrap).toBe(500);
    // A bigger pantry makes room for rations while the shop is open.
    run.offer!.cards.unshift({
      kind: 'upgrade',
      id: 'pantry',
      level: 1,
      cost: { scrap: 25, exotic: 0 },
      affordable: true,
    });
    api.acceptCard(run, 0, B);
    expect(run.offer!.cards[at('rations')]!.affordable).toBe(true);
    expect(run.offer!.cards[at('repair')]!.affordable).toBe(false);
  });
});
