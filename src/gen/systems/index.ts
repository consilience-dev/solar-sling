/** Star system generators. Entry points: `generateSystem` for map nodes, `homeSystem` for layer 0. */
import type { ArchetypeId, MapNode } from '@/contracts/galaxy';
import type { SystemSpec } from '@/contracts/system';
import { derive, makeRng } from '@/core';
import { validateSpec } from '@/sim/transit';
import { binary } from './binary';
import { binaryBlackHole } from './binaryBlackHole';
import { blackHole } from './blackHole';
import { blueGiant } from './blueGiant';
import { brownDwarf } from './brownDwarf';
import { type CheckOptions, checkSystem, laneMisses } from './checks';
import { cluster } from './cluster';
import { hotJupiter } from './hotJupiter';
import { outpost } from './outpost';
import { protoDisk } from './protoDisk';
import { pulsar } from './pulsar';
import { redDwarf } from './redDwarf';
import { redGiant } from './redGiant';
import { sgrA } from './sgrA';
import { sunlike } from './sunlike';
import { supernovaRemnant } from './supernovaRemnant';
import { triple } from './triple';
import type { ArchetypeDef, GenContext, GenParams } from './types';
import { whiteDwarf } from './whiteDwarf';
import { xrayBinary } from './xrayBinary';

export { homeSystem } from './home';
export type { ArchetypeDef, GenContext, GenParams } from './types';

export const ARCHETYPES: Record<ArchetypeId, ArchetypeDef> = {
  sunlike,
  redDwarf,
  hotJupiter,
  brownDwarf,
  binary,
  triple,
  redGiant,
  blueGiant,
  whiteDwarf,
  protoDisk,
  supernovaRemnant,
  pulsar,
  blackHole,
  xrayBinary,
  binaryBlackHole,
  cluster,
  outpost,
  sgrA,
};

/** Layouts tried per attempt before falling back to the fixed one. */
const MAX_TRIES = 12;
/** Valid layouts compared, at most, when none has a default lane that is safe at every speed. */
const MAX_COMPARED = 4;

/** Every rule a finished stage breaks, or an empty list. */
export function systemProblems(spec: SystemSpec, p: GenParams, extra?: CheckOptions): string[] {
  const broken = validateSpec(spec);
  const opts = { ...ARCHETYPES[spec.archetype].checks, ...extra };
  return broken.length ? broken : checkSystem(spec, p, opts);
}

/**
 * The stage for a map node. The same node, context and attempt always give the same system, and the
 * result always passes `systemProblems`. Of the first few valid layouts it takes the one whose
 * default lane is safe at the most speeds. Raise `attempt` to get a different layout.
 */
export function generateSystem(node: MapNode, ctx: GenContext): SystemSpec {
  const p: GenParams = { ...ctx, node, attempt: ctx.attempt ?? 0 };
  const def = ARCHETYPES[node.archetype];
  const seed = derive(node.seed, 'attempt', p.attempt);
  let best: SystemSpec | undefined;
  let fewest = Number.POSITIVE_INFINITY;
  let compared = 0;
  for (let i = 0; i < MAX_TRIES; i++) {
    const spec = def.generate(makeRng(i === 0 ? seed : derive(seed, 'retry', i)), p);
    if (systemProblems(spec, p).length > 0) continue;
    if (def.checks?.noPassThrough) return spec;
    const misses = laneMisses(spec, p, fewest);
    if (misses < fewest) {
      best = spec;
      fewest = misses;
    }
    if (fewest === 0 || ++compared === MAX_COMPARED) break;
  }
  return best ?? def.fallback(p);
}
