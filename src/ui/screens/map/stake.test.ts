import { describe, expect, it } from 'vitest';
import { ARCHETYPE_IDS, type ArchetypeId, type MapNode, type RunState } from '@/contracts';
import { createMockStore } from '../../mock';
import { MAP_PREVIEWS } from './previews';
import { redlineOf } from './route';
import { aboutSpeed, rungOf, stakeOf } from './stake';

const store = createMockStore();
MAP_PREVIEWS['map-choice']!(store);
const map = store.data.value.map!;
const run = store.data.value.run!;
const node = (archetype: ArchetypeId, more: Partial<MapNode> = {}): MapNode => ({
  ...map.nodes[map.layers[2]![0]!]!,
  archetype,
  ...more,
});
const stake = (n: MapNode, r: RunState = run) => stakeOf(n, map, r);

describe('stakes', () => {
  it('takes at most four words for any kind of stop', () => {
    for (const id of ARCHETYPE_IDS) {
      expect(stake(node(id)).text.split(' ').length, id).toBeLessThanOrEqual(4);
    }
  });
  it('promises more speed from a stronger kick, never less than now nor past the limit', () => {
    const to = (boostFactor: number, w = run.w) =>
      stake(node('pulsar', { boostFactor }), { ...run, w }).speed!.to;
    expect(to(0.5)).toBeGreaterThan(run.w);
    expect(to(0.8)).toBeGreaterThan(to(0.5));
    const { limit } = redlineOf(map, { ...run, layer: 2 });
    expect(to(50)).toBeLessThanOrEqual(Math.max(limit, run.w));
    expect(to(1, 9)).toBe(9);
  });
  it('speaks of mending only to a hurt crew that will find snacks', () => {
    const snacks = { preview: { boost: 1, risk: 1, loot: ['snacks'] } } as Partial<MapNode>;
    const whole = { ...run, res: { ...run.res, hull: run.stats.maxHull } };
    expect(stake(node('redGiant', snacks)).text).toBe('Snacks mend your hull');
    expect(stake(node('redGiant', snacks), whole).text).toBe('An easy ride');
    expect(stake(node('outpost'), whole).text).toBe('Repairs and a shop');
  });
  it('sets the prize against a card the crew cannot pay for yet', () => {
    const { prize } = stake(node('cluster', { preview: { boost: 1, risk: 1, loot: ['scrap'] } }), {
      ...run,
      res: { ...run.res, scrap: 0 },
    });
    const [, price] = prize!.text.match(/^You have 0\. .+ costs (\d+)\.$/)!;
    expect(prize!.kind).toBe('scrap');
    expect(Number(price)).toBeGreaterThan(0);
  });
});

it('promises speed in round numbers, unless that hides the gain', () => {
  expect(aboutSpeed(1.99, 1.4)).toBe('96%');
  expect(aboutSpeed(2.73, 1.3)).toBe('99.1%');
  expect(aboutSpeed(2.02, 1.99)).toBe('96.5%');
  expect(aboutSpeed(4, 3)).toBe('99.932%');
});

it('climbs the ladder to light speed one rung at a time', () => {
  expect([0, 1.4, 1.5, 3, 4, 6].map((w) => rungOf(w).next)).toEqual([
    '90%',
    '90%',
    '99%',
    '99.9%',
    '99.99%',
    null,
  ]);
  expect(rungOf(0).done).toBe(0);
  expect(rungOf(1.4722).done).toBe(0);
  expect(rungOf(9).done).toBe(1);
});
