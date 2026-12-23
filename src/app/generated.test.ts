import { describe, expect, it } from 'vitest';
import { HOME_SYSTEM_NAME, reasonOf } from '@/content';
import type { GalaxyMap } from '@/contracts';
import { firstRunBalance, generateMap } from '@/gen/galaxy';
import { ARCHETYPES } from '@/gen/systems';
import { generatedContent } from './generated';
import { BALANCE, CONFIG, headlessGame, tickUntil } from './test-kit';

const content = generatedContent(BALANCE);

describe('generated runs', () => {
  it.each(['snack', 'full'] as const)(
    'has a system and a course for every stop of a %s map',
    (length) => {
      const map = content.map({ ...CONFIG, length });
      for (const node of map.nodes) {
        const spec = content.system(map, node.id);
        const routes = map.edges.filter((e) => e.from === node.id);
        expect(spec.nodeId).toBe(node.id);
        expect(spec.exitBearings).toEqual(routes.map((e) => e.bearing));
        if (routes.length === 0) continue;
        const { destinations } = content.leg(map, node.id);
        expect(destinations.map((d) => d.nodeId).sort()).toEqual(routes.map((e) => e.to).sort());
      }
    },
  );

  it('offers finished kinds only, each stop under a name of its own', () => {
    const { nodes } = content.map({ ...CONFIG, length: 'full' });
    for (const { archetype } of nodes) expect(ARCHETYPES[archetype].isPlaceholder).toBeFalsy();
    expect(nodes.some((n) => n.archetype === 'binaryBlackHole')).toBe(false);
    expect(nodes.filter((n) => n.archetype === 'sunlike').map((n) => n.layer)).toEqual([0]);
    expect(new Set(nodes.map((n) => n.name)).size).toBe(nodes.length);
    expect(nodes[0]!.name).toBe(HOME_SYSTEM_NAME);
  });

  it('never meets a kind of system again within three stops, nor twice in one choice', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { nodes, edges, layers } = content.map({ ...CONFIG, seed, length: 'full' });
      for (const { from, to } of edges) {
        const { archetype } = nodes[to]!;
        expect(archetype).not.toBe(nodes[from]!.archetype);
        // Outposts and the finale have fixed places.
        if (archetype === 'outpost' || archetype === 'sgrA') continue;
        for (const e of edges) {
          if (e.to === from) expect(archetype).not.toBe(nodes[e.from]!.archetype);
        }
      }
      for (const layer of layers)
        expect(new Set(layer.map((id) => nodes[id]!.archetype)).size).toBe(layer.length);
    }
  });

  it('has black holes and red giants on the map, but no black hole as the first stop after home', () => {
    const later = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) {
      for (const { layer, archetype } of content.map({ ...CONFIG, seed, length: 'snack' }).nodes) {
        if (layer === 1) expect(archetype).not.toBe('blackHole');
        else later.add(archetype);
      }
    }
    expect([...later]).toEqual(expect.arrayContaining(['blackHole', 'redGiant']));
  });

  it('offers a real choice, fast, safe or rich, at nearly every fork', () => {
    // Hiding kinds of systems takes choices away, and a repeat within two stops would be worse.
    let forks = 0;
    let flat = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { nodes, edges } = content.map({ ...CONFIG, seed, length: 'full' });
      for (const { id } of nodes) {
        const stops = edges.filter((e) => e.from === id).map((e) => nodes[e.to]!.archetype);
        if (stops.length < 2) continue;
        forks++;
        if (new Set(stops.map(reasonOf)).size < 2) flat++;
      }
    }
    expect(flat / forks).toBeLessThan(0.01);
  });

  it('hardly ever has two choices in a row without a safe stop', () => {
    let met = 0;
    let again = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { nodes, edges } = content.map({ ...CONFIG, seed, length: 'full' });
      const lacksSafe = nodes.map(({ id }) => {
        const kinds = edges.filter((e) => e.from === id).map((e) => nodes[e.to]!.archetype);
        return kinds.length > 1 && !kinds.some((kind) => reasonOf(kind) === 'safe');
      });
      for (const { from, to } of edges) {
        met++;
        if (lacksSafe[from] && lacksSafe[to]) again++;
      }
    }
    expect(again / met).toBeLessThan(0.02);
  });

  it('leaves the stops of a first run as the generator chose them', () => {
    const balance = firstRunBalance(BALANCE);
    for (let seed = 1; seed <= 100; seed++) {
      const config = { ...CONFIG, seed, length: 'snack' as const };
      const kinds = (map: GalaxyMap) => map.nodes.map((n) => n.archetype);
      expect(kinds(generatedContent(balance).map(config))).toEqual(
        kinds(generateMap(config, balance)),
      );
    }
  });

  it('hardly ever brings a kind back after three stops on a short run', () => {
    // A strict rule cannot hold: a stop can have more kinds behind it than there are kinds. The limit was 2%
    // before stars like ours were kept for home, which leaves one kind less to choose from.
    let met = 0;
    let again = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const { nodes, edges } = content.map({ ...CONFIG, seed, length: 'snack' });
      const next = (id: number) => edges.filter((e) => e.from === id).map((e) => e.to);
      for (const { id, archetype } of nodes) {
        for (const third of next(id).flatMap(next).flatMap(next)) {
          met++;
          if (nodes[third]!.archetype === archetype && archetype !== 'outpost') again++;
        }
      }
    }
    expect(again / met).toBeLessThan(0.03);
  });

  it('can be flown to an end on autoplay', { timeout: 60_000 }, () => {
    const game = headlessGame({ content });
    game.startRun(CONFIG);
    game.autoplay = true;
    expect(tickUntil(game, () => game.mode === 'ending')).toBe(true);
    expect(game.session.run.history.length).toBeGreaterThan(1);
  });
});
