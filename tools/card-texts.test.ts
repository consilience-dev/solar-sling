/**
 * The interface may not import the simulation, so the shop keeps its own copy of a few numbers. This
 * test, outside both, buys every card for real and compares the ship with what the card promised.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PERKS } from '@/content';
import { DEFAULT_BALANCE, type RunState, UPGRADE_IDS, type UpgradeCard } from '@/contracts';
import { run as runLogic } from '@/sim';
import { payMedal } from '@/sim/run/medals';
import { describeCard, PERK_GAINS, prizeOf } from '@/ui/screens/upgrade/effects';

const config = {
  seed: 1,
  difficulty: 'spicy',
  length: 'full',
  reason: 'hungry',
  daily: null,
} as const;

/** A ship with room for everything, offered one card. */
function shopping(card: UpgradeCard, perks: string[] = []): RunState {
  const run = runLogic.createRun(config, DEFAULT_BALANCE);
  for (const id of UPGRADE_IDS) run.upgrades[id] = card.id === id ? card.level - 1 : 0;
  run.perks = perks;
  run.stats = runLogic.shipStats(run.upgrades, run.perks, config.difficulty, DEFAULT_BALANCE);
  run.phase = 'upgrade';
  run.res = { fuel: 10, snacks: 2, scrap: 500, exotic: 9, boost: 0, hull: 1 };
  run.offer = { cards: [card] };
  return run;
}
const card = (kind: UpgradeCard['kind'], id: string, level = 0): UpgradeCard => ({
  kind,
  id,
  level,
  cost: { scrap: 0, exotic: 0 },
  affordable: true,
});
const buy = (run: RunState): RunState => {
  const after = structuredClone(run);
  runLogic.acceptCard(after, 0, DEFAULT_BALANCE);
  return after;
};

/** Hunger is off by default, and then nobody sells hydroponics. Its card must be right when hunger is on. */
const { spicy } = DEFAULT_BALANCE.difficulty;
const asShipped = { ...spicy };
beforeAll(() => void Object.assign(spicy, { hungerMul: 1.2, starve: 'hull' }));
afterAll(() => void Object.assign(spicy, asShipped));

describe('the shop keeps its promises', () => {
  it.each(UPGRADE_IDS.flatMap((id) => [1, 2, 3].map((level) => [id, level] as const)))(
    '%s level %i',
    (id, level) => {
      for (const perks of [[], ['magnetBoots', 'coldFusion', 'heatSink']]) {
        const before = shopping(card('upgrade', id, level), perks);
        const promised = describeCard(before.offer!.cards[0]!, before).change!;
        // A ship that owns the level already shows the same number as its starting point.
        const owned = buy(before);
        const next = describeCard(card('upgrade', id, Math.min(3, level + 1)), owned).change!;
        expect(promised.to).toBe(next.from);
        expect(promised.to).not.toBe(promised.from);
      }
    },
  );

  it.each([
    ['repair', 'hull'],
    ['refuel', 'fuel'],
    ['rations', 'snacks'],
    ['tip', 'scrap'],
  ] as const)('%s', (id, kind) => {
    const before = shopping(card('supply', id));
    const promised = describeCard(before.offer!.cards[0]!, before).change!;
    expect(Number(promised.to)).toBeCloseTo(buy(before).res[kind], 5);
    expect(Number(promised.from)).toBeCloseTo(before.res[kind], 5);
  });

  it('perks that change the ship', () => {
    const effect = (id: string) => {
      const before = shopping(card('perk', id));
      const after = buy(before);
      return { before, after };
    };
    const ratio = (id: string, key: 'pickupRadius' | 'fuelUseMul' | 'heatMul') => {
      const { before, after } = effect(id);
      return Math.round((after.stats[key] / before.stats[key] - 1) * 100);
    };
    expect(PERK_GAINS.magnetBoots).toContain(`+${ratio('magnetBoots', 'pickupRadius')}%`);
    expect(PERK_GAINS.coldFusion).toContain(`−${-ratio('coldFusion', 'fuelUseMul')}%`);
    expect(PERK_GAINS.heatSink).toContain(`−${-ratio('heatSink', 'heatMul')}%`);
    const breakfast = effect('secondBreakfast');
    const eaten = breakfast.after.res.snacks - breakfast.before.res.snacks;
    const room = breakfast.after.stats.maxSnacks - breakfast.before.stats.maxSnacks;
    expect(PERK_GAINS.secondBreakfast).toBe(`${eaten} hull repairs, and room for ${room} more`);
    const canister = effect('oneMoreLine');
    expect(canister.after.res.boost - canister.before.res.boost).toBe(1);
    expect(canister.after.stats.maxBoost - canister.before.stats.maxBoost).toBe(1);
    expect(PERKS.every(({ id }) => id in PERK_GAINS)).toBe(true);
  });
});

describe('the stage summary', () => {
  it('shows the prize that was paid', () => {
    for (const medal of [0, 1, 2, 3] as const)
      for (const boostFactor of [0.6, 1, 1.45, 2, 2.6]) {
        const run = shopping(card('supply', 'tip'));
        run.res.scrap = 0;
        run.res.exotic = 0;
        payMedal(run, medal, boostFactor, DEFAULT_BALANCE);
        expect(prizeOf(medal, boostFactor)).toEqual({
          scrap: run.res.scrap,
          exotic: run.res.exotic,
        });
      }
  });
});
