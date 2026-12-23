import { certifyNodeSteps, type SystemSource } from '@/bots';
import type { MapNode, SystemSpec } from '@/contracts';
import { generateLeg } from '@/gen/leg';
import { ARCHETYPES, type GenContext, generateSystem, homeSystem } from '@/gen/systems';
import type { GenKit } from './engine';

const isHome = (node: MapNode): boolean => node.layer === 0;

const fallback = (node: MapNode, ctx: GenContext): SystemSpec =>
  isHome(node)
    ? homeSystem(node, ctx)
    : ARCHETYPES[node.archetype].fallback({ ...ctx, node, attempt: ctx.attempt ?? 0 });

const SOURCE: SystemSource = {
  generate: (node, ctx) => (isHome(node) ? homeSystem(node, ctx) : generateSystem(node, ctx)),
  fallback,
};

/** The real generators and the real solver. */
export const gameKit: GenKit = {
  *system({ node, dwPar, exitBearings, wIn }, balance) {
    const { spec, certificate, attempts, usedFallback } = yield* certifyNodeSteps(
      node,
      {
        dwPar,
        exitBearings,
        balance,
        wIn,
        // The guarantee is given for a ship without upgrades (07-economy section 4).
        stats: balance.ship,
        // There is only one home system, so a second attempt would be the same.
        maxAttempts: isHome(node) ? 1 : undefined,
      },
      SOURCE,
    );
    return { spec, certificate, attempts, usedFallback };
  },
  leg: (map, fromNode, balance) => generateLeg(map, fromNode, { balance }),
  fallback: ({ node, dwPar, exitBearings }, balance) =>
    fallback(node, { dwPar, exitBearings, balance }),
};
