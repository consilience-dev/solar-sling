import { describe, expect, it } from 'vitest';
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

  it('never meets the same kind of system twice in a row, nor twice in one choice', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { nodes, edges, layers } = content.map({ ...CONFIG, seed, length: 'full' });
      for (const { from, to } of edges) {
        const [a, b] = [nodes[from]!.archetype, nodes[to]!.archetype];
        if (b !== 'outpost') expect(b).not.toBe(a); // two rest stops in a row are fine
      }
      for (const layer of layers)
        expect(new Set(layer.map((id) => nodes[id]!.archetype)).size).toBe(layer.length);
    }
  });

  it('can be flown to an end on autoplay', () => {
    const game = headlessGame({ content });
    game.startRun(CONFIG);
    game.autoplay = true;
    expect(tickUntil(game, () => game.mode === 'ending')).toBe(true);
    expect(game.session.run.history.length).toBeGreaterThan(1);
  });
});
