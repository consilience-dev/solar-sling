import { describe, expect, it } from 'vitest';
import { HOME_SYSTEM_NAME } from '@/content';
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

  it('keeps a kind away for three stops on a short run', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { nodes, edges } = content.map({ ...CONFIG, seed, length: 'snack' });
      const before = (ids: number[]) => edges.filter((e) => ids.includes(e.to)).map((e) => e.from);
      for (const { id, archetype } of nodes) {
        if (archetype === 'outpost' || archetype === 'sgrA') continue;
        const [one, two] = [before([id]), before(before([id]))];
        const met = [...one, ...two, ...before(two)].map((stop) => nodes[stop]!.archetype);
        expect(met, `seed ${seed}, stop ${id}`).not.toContain(archetype);
      }
    }
  });

  it('can be flown to an end on autoplay', { timeout: 60_000 }, () => {
    const game = headlessGame({ content });
    game.startRun(CONFIG);
    game.autoplay = true;
    expect(tickUntil(game, () => game.mode === 'ending')).toBe(true);
    expect(game.session.run.history.length).toBeGreaterThan(1);
  });
});
