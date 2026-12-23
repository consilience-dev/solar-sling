import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts';
import { ARCHETYPES } from '@/gen/systems';
import { generatedContent, standInFor } from './generated';
import { CONFIG, headlessGame, tickUntil } from './test-kit';

const content = generatedContent(DEFAULT_BALANCE);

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

  it('replaces placeholders by hand-made systems, and never a finished generator', () => {
    const map = content.map(CONFIG);
    const finale = content.system(map, map.nodes.at(-1)!.id);
    expect(finale.dock).not.toBeNull();
    const home = content.system(map, 0);
    expect(standInFor(home)).toBeNull();
    const { isPlaceholder } = ARCHETYPES.binaryBlackHole;
    expect(standInFor({ ...home, archetype: 'binaryBlackHole' }) !== null).toBe(!!isPlaceholder);
  });

  it('can be flown to an end on autoplay', () => {
    const game = headlessGame({ content });
    game.startRun(CONFIG);
    game.autoplay = true;
    expect(tickUntil(game, () => game.mode === 'ending')).toBe(true);
    expect(game.session.run.history.length).toBeGreaterThan(1);
  });
});
