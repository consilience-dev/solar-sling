import { describe, expect, it } from 'vitest';
import { HOME_SYSTEM_NAME, nameWords, runNamer } from '@/content/names';
import { reasonOf } from '@/content/reasons';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { ArchetypeId, GalaxyMap, MapNode, RegionId } from '@/contracts/galaxy';
import { atan2 } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import { BEFORE_PLAYTEST } from '@/sim/before-playtest';
import { runConfig } from './fixtures';
import {
  ARCHETYPE_TABLE,
  firstRunBalance,
  generateMap,
  mapToAscii,
  outEdges,
  REGION_WEIGHTS,
} from './index';
import { regionOfRadius } from './tables';

const SEEDS = Array.from({ length: 500 }, (_, i) => derive(2026, 'galaxy-test', i));
const FULL = SEEDS.map((seed) => generateMap(runConfig(seed), DEFAULT_BALANCE));
const SNACK = SEEDS.map((seed) => generateMap(runConfig(seed, 'snack'), DEFAULT_BALANCE));
const ALL = [...FULL, ...SNACK];

const rowsOf = (map: GalaxyMap): MapNode[][] =>
  map.layers.map((ids) => ids.map((id) => map.nodes[id]!));
const isOutpost = (node: MapNode): boolean => node.archetype === 'outpost';
const handOf = (row: MapNode[]): string =>
  row
    .filter((n) => !isOutpost(n))
    .map((n) => n.archetype)
    .sort()
    .join();

describe('a first run', () => {
  const FIRST = SEEDS.map((seed) =>
    generateMap(runConfig(seed, 'snack'), firstRunBalance(DEFAULT_BALANCE)),
  );

  it('is home, one stop with a signature, one fast stop against one safe one, and the Diner', () => {
    for (const map of FIRST) {
      const [home, second, third, last] = rowsOf(map);
      expect(map.layers).toHaveLength(4);
      expect(home!.map((n) => n.archetype)).toEqual(['sunlike']);
      expect(second).toHaveLength(1);
      expect(['binary', 'hotJupiter']).toContain(second![0]!.archetype);
      expect(third!.map((n) => reasonOf(n.archetype)).sort()).toEqual(['fast', 'safe']);
      expect(last!.map((n) => n.archetype)).toEqual(['sgrA']);
      expect(outEdges(map, second![0]!.id)).toHaveLength(2);
    }
  });

  it('draws every option, and puts the fast stop on either side', () => {
    const seen = new Set(FIRST.flatMap((map) => map.nodes.map((n) => n.archetype)));
    expect([...seen].sort()).toEqual([
      'binary',
      'hotJupiter',
      'outpost',
      'pulsar',
      'redGiant',
      'sgrA',
      'sunlike',
    ]);
    const west = FIRST.filter((map) => rowsOf(map)[2]![0]!.archetype === 'pulsar').length;
    expect(west / FIRST.length).toBeGreaterThan(0.4);
    expect(west / FIRST.length).toBeLessThan(0.6);
  });
});

describe('layers', () => {
  it('has 9 or 5 disk layers, then CMZ, nuclear cluster and one Sgr A*', () => {
    for (const [maps, disk] of [
      [FULL, 9],
      [SNACK, 5],
    ] as const) {
      for (const map of maps) {
        const rows = rowsOf(map);
        expect(rows).toHaveLength(disk + 3);
        expect(rows[0]!.map((n) => n.archetype)).toEqual(['sunlike']);
        expect(rows[disk]!.every((n) => n.region === 'cmz')).toBe(true);
        expect(rows[disk + 1]!.every((n) => n.region === 'nuclearCluster')).toBe(true);
        expect(rows.at(-1)!.map((n) => [n.archetype, n.region])).toEqual([['sgrA', 'sgrA']]);
      }
    }
  });

  it('places the full run at the plan radii', () => {
    // The plan's table was worked out for a start at 0.3.
    const map = generateMap(runConfig(SEEDS[0]!), BEFORE_PLAYTEST);
    const radii = map.layers.map((ids) => map.nodes[ids[0]!]!.radiusLy / 1000);
    const plan = [26.7, 26.1, 25.1, 23.8, 22.0, 19.6, 16.5, 12.4, 7.3, 0.6, 0.01, 0];
    radii.forEach((r, k) => {
      expect(Math.abs(r - plan[k]!)).toBeLessThan(0.06);
    });
    expect(Math.abs(map.tauStarYears - 1090)).toBeLessThan(1);
    expect(map.totalLy).toBe(26_700);
  });

  it('starts a snack run where the full run has five disk systems to go', () => {
    const fifthFromLast = FULL[0]!.nodes.find((n) => n.layer === 4)!;
    expect(SNACK[0]!.totalLy).toBeCloseTo(fifthFromLast.radiusLy, 6);
  });

  it('has strictly decreasing radii that the legs add up to', () => {
    for (const map of ALL) {
      for (const edge of map.edges) {
        const from = map.nodes[edge.from]!;
        const to = map.nodes[edge.to]!;
        expect(to.layer).toBe(from.layer + 1);
        expect(to.radiusLy).toBeLessThan(from.radiusLy);
        expect(from.radiusLy - to.radiusLy).toBeCloseTo(edge.legLy, 6);
      }
    }
  });

  it('assigns the region of the radius to every disk layer', () => {
    for (const map of ALL)
      for (const n of map.nodes) expect(n.region).toBe(regionOfRadius(n.radiusLy));
  });
});

describe('candidates', () => {
  it('offers distinct archetypes that belong to the region', () => {
    for (const map of ALL) {
      for (const row of rowsOf(map).slice(1, -1)) {
        const systems = row.filter((n) => !isOutpost(n));
        expect(systems).toHaveLength(DEFAULT_BALANCE.run.candidatesPerLayer);
        expect(new Set(row.map((n) => n.archetype)).size).toBe(row.length);
        for (const n of systems) expect(REGION_WEIGHTS[n.region][n.archetype]).toBeGreaterThan(0);
      }
    }
  });

  it('always has a gentle ordinary system in layers 1 to 4', () => {
    for (const map of ALL) {
      for (const row of rowsOf(map).slice(1, 5)) {
        expect(row.some((n) => !isOutpost(n) && n.preview.risk <= 2)).toBe(true);
      }
    }
  });

  it('never offers a black hole as the second stop, but still offers them later', () => {
    const holes = (row: MapNode[]): MapNode[] => row.filter((n) => n.archetype === 'blackHole');
    for (const maps of [FULL, SNACK]) {
      expect(maps.flatMap((map) => holes(rowsOf(map)[1]!))).toEqual([]);
      expect(
        maps.some((map) =>
          rowsOf(map)
            .slice(2)
            .some((row) => holes(row).length > 0),
        ),
      ).toBe(true);
    }
  });

  it('adds one outpost on each of two layers from 3 to the last disk layer', () => {
    const seen = new Set<number>();
    for (const map of ALL) {
      const at = map.nodes.filter(isOutpost).map((n) => n.layer);
      expect(new Set(at).size).toBe(2);
      for (const k of at) {
        expect(k).toBeGreaterThanOrEqual(3);
        expect(k).toBeLessThanOrEqual(map.layers.length - 4);
      }
    }
    for (const map of FULL) for (const n of map.nodes.filter(isOutpost)) seen.add(n.layer);
    expect([...seen].sort()).toEqual([3, 4, 5, 6, 7, 8]);
  });

  it('never repeats a trio on consecutive layers', () => {
    for (const map of ALL) {
      const hands = rowsOf(map).map(handOf);
      for (let k = 1; k < hands.length; k++) expect(hands[k]).not.toBe(hands[k - 1]);
    }
  });

  it('follows the region weights among kinds with the same reason', () => {
    // The rules on forks decide how many stops are fast, safe or rich, and favour safe ones. Given that mix,
    // the weights decide which kinds they are. So this compares with the chance of three draws without
    // replacement to include a kind, among the hands with the same mix.
    const mixOf = (hand: readonly ArchetypeId[]): string => hand.map(reasonOf).sort().join();
    const expectedShares = (
      region: RegionId,
      mixes: readonly string[],
    ): Map<ArchetypeId, number> => {
      const entries = Object.entries(REGION_WEIGHTS[region]) as Array<[ArchetypeId, number]>;
      const hands: Array<{ hand: ArchetypeId[]; p: number }> = [];
      const draw = (left: typeof entries, hand: ArchetypeId[], p: number): void => {
        if (hand.length === 3) {
          hands.push({ hand, p });
          return;
        }
        const total = left.reduce((sum, [, w]) => sum + w, 0);
        for (const [id, w] of left)
          draw(
            left.filter(([other]) => other !== id),
            [...hand, id],
            (p * w) / total,
          );
      };
      draw(entries, [], 1);
      const shares = new Map<ArchetypeId, number>();
      for (const mix of new Set(mixes)) {
        const same = hands.filter(({ hand }) => mixOf(hand) === mix);
        const total = same.reduce((sum, { p }) => sum + p, 0);
        const share = mixes.filter((m) => m === mix).length / mixes.length;
        for (const { hand, p } of same)
          for (const id of hand) shares.set(id, (shares.get(id) ?? 0) + (share * p) / total);
      }
      return shares;
    };
    // Layers past the gentle rule, one per region.
    for (const [layer, region] of [
      [5, 'scutumArm'],
      [7, 'normaArm'],
      [8, 'bulge'],
      [9, 'cmz'],
      [10, 'nuclearCluster'],
    ] as const) {
      const hands = FULL.map((map) =>
        rowsOf(map)
          [layer]!.filter((n) => !isOutpost(n))
          .map((n) => n.archetype),
      );
      const expected = expectedShares(region, hands.map(mixOf));
      for (const id of Object.keys(REGION_WEIGHTS[region]) as ArchetypeId[]) {
        const p = expected.get(id)!;
        const got = hands.filter((hand) => hand.includes(id)).length / hands.length;
        const sigma = Math.sqrt((p * (1 - p)) / hands.length);
        expect(Math.abs(got - p), `${region} ${id}`).toBeLessThan(4 * sigma);
      }
    }
  });

  it('spreads candidates from west to east without crowding', () => {
    for (const map of ALL) {
      for (const row of rowsOf(map)) {
        for (const n of row) expect(Math.abs(n.lateral)).toBeLessThanOrEqual(0.8);
        for (let i = 1; i < row.length; i++) {
          expect(row[i]!.lateral - row[i - 1]!.lateral).toBeGreaterThan(0.25);
        }
      }
    }
  });
});

describe('edges', () => {
  it('gives every node a way in and two or three ways on', () => {
    for (const map of ALL) {
      const entered = new Set(map.edges.map((e) => e.to));
      const finale = map.layers.length - 1;
      for (const n of map.nodes) {
        if (n.layer > 0) expect(entered.has(n.id)).toBe(true);
        const ways = outEdges(map, n.id).length;
        if (n.layer < finale - 1) expect([2, 3]).toContain(ways);
        else expect(ways).toBe(n.layer === finale ? 0 : 1);
      }
    }
  });

  it('never leads from a system to another of the same kind', () => {
    for (const map of ALL) {
      for (const e of map.edges) {
        expect(map.nodes[e.to]!.archetype).not.toBe(map.nodes[e.from]!.archetype);
      }
    }
  });

  it('gives every fork at least two reasons to choose, fast, safe or rich', () => {
    for (const map of ALL) {
      for (const node of map.nodes) {
        const reasons = outEdges(map, node.id).map((e) => reasonOf(map.nodes[e.to]!.archetype));
        if (reasons.length > 1)
          expect(new Set(reasons).size, map.seed + node.name).toBeGreaterThan(1);
      }
    }
  });

  it('never has two choices in a row without a safe stop', () => {
    for (const map of ALL) {
      const lacksSafe = map.nodes.map(({ id }) => {
        const kinds = outEdges(map, id).map((e) => map.nodes[e.to]!.archetype);
        return kinds.length > 1 && !kinds.some((kind) => reasonOf(kind) === 'safe');
      });
      for (const { from, to } of map.edges) {
        expect(lacksSafe[from] && lacksSafe[to], `seed ${map.seed}: ${from} to ${to}`).toBe(false);
      }
    }
  });

  it('leads to the nearest nodes of the next layer', () => {
    for (const map of ALL) {
      for (const n of map.nodes) {
        const gap = (id: number): number => Math.abs(map.nodes[id]!.lateral - n.lateral);
        const chosen = outEdges(map, n.id).map((e) => e.to);
        const skipped = (map.layers[n.layer + 1] ?? []).filter((id) => !chosen.includes(id));
        for (const id of skipped) {
          expect(gap(id)).toBeGreaterThanOrEqual(Math.max(...chosen.map(gap)));
        }
      }
    }
  });

  it('links the last disk layer to all of the CMZ that is of another kind, and on to the finale', () => {
    for (const map of ALL) {
      for (const k of [map.layers.length - 4, map.layers.length - 3, map.layers.length - 2]) {
        for (const id of map.layers[k]!) {
          const { archetype } = map.nodes[id]!;
          const others = map.layers[k + 1]!.filter((to) => map.nodes[to]!.archetype !== archetype);
          expect(outEdges(map, id).map((e) => e.to)).toEqual(others);
        }
      }
    }
  });

  it('derives bearings from the lateral difference, within 0.25 rad', () => {
    for (const map of ALL) {
      for (const e of map.edges) {
        const shift = map.nodes[e.to]!.lateral - map.nodes[e.from]!.lateral;
        const angle = atan2(shift * 0.25, 1);
        expect(e.bearing).toBeCloseTo(Math.max(-0.25, Math.min(0.25, angle)), 12);
      }
    }
  });
});

describe('node fields', () => {
  it('fills ids, seeds, tiers, boosts and previews', () => {
    for (const map of ALL) {
      map.nodes.forEach((n, i) => {
        expect(n.id).toBe(i);
        expect(n.seed).toBe(derive(map.seed, 'system', n.id));
        expect(n.tier).toBeGreaterThanOrEqual(0);
        expect(n.tier).toBeLessThanOrEqual(1);
        expect(Math.abs(n.tier - n.layer / (map.layers.length - 1))).toBeLessThanOrEqual(0.05);
        expect(n.boostFactor).toBe(ARCHETYPE_TABLE[n.archetype].boostFactor);
        expect(n.lifeline).toBe(false);
      });
      expect(new Set(map.nodes.map((n) => n.name)).size).toBe(map.nodes.length);
    }
  });

  it('turns boost factors into stars as the brief lists', () => {
    const stars = new Map(FULL.flatMap((m) => m.nodes.map((n) => [n.archetype, n.preview.boost])));
    expect(stars.get('brownDwarf')).toBe(1);
    expect(stars.get('redGiant')).toBe(2);
    expect(stars.get('cluster')).toBe(3);
    expect(stars.get('binary')).toBe(4);
    expect(stars.get('xrayBinary')).toBe(5);
  });

  it('names systems from the content tables, starting at the home the planets belong to', () => {
    for (const map of ALL) expect(map.nodes[0]!.name).toBe(HOME_SYSTEM_NAME);
    const node = FULL[0]!.nodes[1]!;
    const rng = makeRng(derive(FULL[0]!.seed, 'galaxy', 'name', node.id));
    expect(node.name).toBe(runNamer()(rng, node.archetype));
  });

  it('never uses a word of a name twice in a run', () => {
    let bare = 0;
    let total = 0;
    for (const map of ALL) {
      const words = map.nodes.flatMap((n) => nameWords(n.name));
      expect(words.filter((word, i) => words.indexOf(word) !== i)).toEqual([]);
      bare += map.nodes.filter((n) => /^[A-Z]+ \d+$/.test(n.name)).length;
      total += map.nodes.length;
    }
    // Avoiding repeats must not fill the map with plain numbers.
    expect(bare / total).toBeLessThan(0.2);
  });

  it('takes names from nameOf, home included', () => {
    const map = generateMap(runConfig(7), DEFAULT_BALANCE, {
      nameOf: (rng, archetype) => `${archetype}-${rng.u32()}`,
    });
    for (const n of map.nodes.slice(0, -1)) expect(n.name.startsWith(`${n.archetype}-`)).toBe(true);
    expect(map.nodes.at(-1)!.name).toBe('Sagittarius A*');
  });
});

describe('determinism and speed', () => {
  it('gives a deeply equal map for the same config, and another map for another seed', () => {
    for (const map of FULL.slice(0, 50)) {
      expect(generateMap(runConfig(map.seed), DEFAULT_BALANCE)).toEqual(map);
    }
    expect(mapToAscii(FULL[0]!)).not.toBe(mapToAscii(FULL[1]!));
  });

  it('generates 1,000 maps in under a second', () => {
    const start = performance.now();
    for (let seed = 0; seed < 1000; seed++) generateMap(runConfig(seed), DEFAULT_BALANCE);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('prints every system once', () => {
    const text = mapToAscii(FULL[0]!);
    for (const n of FULL[0]!.nodes) expect(text).toContain(n.name);
  });
});
