import { describe, expect, it } from 'vitest';
import { type Resources, type RunState, UPGRADE_IDS } from '@/contracts/run';
import { makeRng } from '@/core/prng';
import * as api from './index';
import { PLAYSTYLE_PERKS } from './playstyle';
import { B, config, makeMap, makeSpec, transitResult } from './test-fixtures';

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

describe('makeOffer', () => {
  it('always shows an upgrade, a perk that changes how the ship plays, and a supply', () => {
    const cheapest = Math.min(...UPGRADE_IDS.map((id) => B.upgrades[id].costScrap[0]));
    for (let seed = 0; seed < 400; seed++) {
      const scrap = seed % 50;
      const run = atOffer({ scrap });
      const { cards } = api.makeOffer(run, spec, makeRng(seed), B);
      expect(cards).toHaveLength(3);
      expect(cards[0]!.kind).toBe('upgrade');
      expect(cards[0]!.affordable).toBe(scrap >= cheapest);
      expect(PLAYSTYLE_IDS).toContain(cards[1]!.id);
      expect(cards[2]!.kind).toBe('supply');
      expect(cards[2]!.affordable).toBe(true);
    }
  });

  it('shows a play-changing perk the player can pay for, if there is one', () => {
    const cheapest = Math.min(...PLAYSTYLE_PERKS.map((p) => p.cost.scrap || Infinity));
    const seen = new Set<string>();
    for (let seed = 0; seed < 300; seed++) {
      const run = atOffer({ scrap: seed % 60, exotic: seed % 2 });
      const second = api.makeOffer(run, spec, makeRng(seed), B).cards[1]!;
      expect(second.affordable).toBe(run.res.scrap >= cheapest || run.res.exotic > 0);
      seen.add(second.id);
    }
    expect([...seen].sort()).toEqual([...PLAYSTYLE_IDS].sort());
  });

  it('makes about one first card in five an ordinary perk, once there is exotic matter for it', () => {
    let perks = 0;
    for (let seed = 0; seed < 2000; seed++) {
      const first = api.makeOffer(atOffer({ exotic: 1 }), spec, makeRng(seed), B).cards[0]!;
      if (first.kind !== 'perk') continue;
      expect(PLAYSTYLE_IDS).not.toContain(first.id);
      perks++;
    }
    expect(perks / 2000).toBeGreaterThan(0.17);
    expect(perks / 2000).toBeLessThan(0.23);
  });

  it('falls back to a second upgrade when every play-changing perk is owned', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { cards } = api.makeOffer(atOffer({}, PLAYSTYLE_IDS), spec, makeRng(seed), B);
      expect(cards.map((c) => c.kind)).toEqual(['upgrade', 'upgrade', 'supply']);
      expect(cards[1]!.id).not.toBe(cards[0]!.id);
    }
  });

  it('is stable: the same seed gives the same offer, and asking again does not reroll', () => {
    const run = atOffer({ scrap: 60 });
    const first = api.makeOffer(run, spec, makeRng(3), B);
    expect(api.makeOffer(run, spec, makeRng(99), B)).toBe(first);
    expect(api.makeOffer(atOffer({ scrap: 60 }), spec, makeRng(3), B)).toEqual(first);
  });

  it('offers a tip when no supply is affordable or useful', () => {
    const poor = api.makeOffer(atOffer({ scrap: 14 }), spec, makeRng(1), B).cards[2]!;
    expect(poor).toMatchObject({ id: 'tip', cost: { scrap: 0, exotic: 0 } });
    const full = atOffer({ scrap: 500, fuel: 100, snacks: 8, hull: 4 });
    expect(api.makeOffer(full, spec, makeRng(1), B).cards[2]!.id).toBe('tip');
  });

  it('still shows three cards to a ship that owns everything', () => {
    const run = atOffer({ scrap: 500 }, Object.keys(api.PERKS));
    for (const id of UPGRADE_IDS) run.upgrades[id] = 3;
    expect(api.makeOffer(run, spec, makeRng(1), B).cards).toHaveLength(3);
  });

  it('takes a fifth off upgrades for hagglers', () => {
    for (let seed = 0; seed < 50; seed++) {
      const run = atOffer({ scrap: 500 }, ['haggler']);
      const first = api.makeOffer(run, spec, makeRng(seed), B).cards[0]!;
      const full = B.upgrades[first.id as (typeof UPGRADE_IDS)[number]].costScrap[0];
      expect(first.cost.scrap).toBe(Math.round(full * 0.8));
    }
  });
});

describe('acceptCard', () => {
  it('charges, applies the upgrade and closes the offer', () => {
    const run = atOffer({ scrap: 100 });
    const { cards } = api.makeOffer(run, spec, makeRng(5), B);
    const bought = cards[0]!;
    expect(api.acceptCard(run, 0, B)).toBe(true);
    expect(run.res.scrap).toBe(100 - bought.cost.scrap);
    expect(run.upgrades[bought.id as (typeof UPGRADE_IDS)[number]]).toBe(1);
    expect(run.stats).toEqual(api.shipStats(run.upgrades, run.perks, 'main', B));
    expect(run).toMatchObject({ phase: 'map', offer: null });
    expect(() => api.acceptCard(run, 0, B)).toThrow(/phase upgrade/);
  });

  it('refuses a card the player cannot pay for', () => {
    const run = atOffer({ scrap: 5 });
    api.makeOffer(run, spec, makeRng(5), B);
    const before = structuredClone(run);
    expect(api.acceptCard(run, 0, B)).toBe(false);
    expect(run).toEqual(before);
    expect(() => api.acceptCard(run, 7, B)).toThrow(/no card 7/);
  });

  it('skips', () => {
    const run = atOffer({ scrap: 100 });
    api.makeOffer(run, spec, makeRng(5), B);
    expect(api.acceptCard(run, null, B)).toBe(true);
    expect(run).toMatchObject({ phase: 'map', offer: null });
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
