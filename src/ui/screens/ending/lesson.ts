/** One honest line about what would have helped, worked out from the run and never guessed. */
import { ARCHETYPE_NAMES, UPGRADES } from '@/content';
import type { GalaxyMap, RunState, StageResult } from '@/contracts';
import { sinh } from '@/core';
import { formatDw } from '../../format';

const TUNING = {
  /** Extra rapidity the starvation line talks about. */
  extraW: 0.1,
  /** How many of the last systems it looks at. */
  systems: 2,
  /** Savings below this many snacks would not have mattered. */
  worthSaying: 0.1,
};

/** Snacks eaten on a leg of `legLy` at rapidity `w` (07-economy §2). */
export const legCost = (run: RunState, map: GalaxyMap, legLy: number, w: number): number =>
  (run.stats.hungerMul * legLy) / (map.tauStarYears * sinh(w));

/** Length of the leg flown after stage `i`, or null when the ship never left on one. */
function legAfter(run: RunState, map: GalaxyMap, i: number): number | null {
  const from = run.history[i]!.nodeId;
  const next = run.history[i + 1]?.nodeId;
  const to = next ?? (run.targetNodeId >= 0 ? run.targetNodeId : run.nodeId);
  if (to === from) return null;
  return map.edges.find((e) => e.from === from && e.to === to)?.legLy ?? null;
}

const count = (n: number, one: string, many: string): string => (n === 1 ? one : `${n} ${many}`);

function starved(run: RunState, map: GalaxyMap): string | null {
  let spent = 0;
  let saved = 0;
  let legs = 0;
  for (let i = run.history.length - 1; i >= 0 && legs < TUNING.systems; i--) {
    const legLy = legAfter(run, map, i);
    if (legLy === null) continue;
    const { wOut } = run.history[i]!;
    const cost = legCost(run, map, legLy, wOut);
    spent += cost;
    saved += cost - legCost(run, map, legLy, wOut + TUNING.extraW);
    legs++;
  }
  if (saved < TUNING.worthSaying) return null;
  const which = legs === 1 ? 'the last system' : `the last ${legs} systems`;
  // A share, because snacks are only ever shown whole and the saving is often less than one.
  const share = Math.round((saved / spent) * 100);
  return `Leaving ${which} ${TUNING.extraW} faster would have used ${share}% fewer snacks on the way.`;
}

function destroyed(run: RunState): string {
  const last = run.history.at(-1);
  const worst = run.history.reduce<StageResult | null>(
    (max, stage) => (stage.damageTaken > (max?.damageTaken ?? 0) ? stage : max),
    null,
  );
  const plating =
    run.upgrades.plating === 0
      ? ` One level of ${UPGRADES.plating.name} would take one more hit.`
      : '';
  // The final system is always in the history, so a clean last entry means the ship was lost between stars.
  if (!worst || last?.damageTaken === 0)
    return `The last hit came on the way between systems.${plating}`;
  const hits = count(worst.damageTaken, 'one hit', 'hits');
  return `The worst stop was the ${ARCHETYPE_NAMES[worst.archetype]}: ${hits} there.${plating}`;
}

function swallowed(run: RunState): string | null {
  const last = run.history.at(-1);
  if (!last || last.bestSling <= 0) return null;
  return `Your best sling there was worth ${formatDw(last.bestSling)}. Leaving straight after it would have kept you outside.`;
}

function abandoned(run: RunState, map: GalaxyMap): string | null {
  // Nobody goes hungry, so snacks say nothing about the next leg.
  if (run.stats.hungerMul === 0) return null;
  const legs = map.edges.filter((e) => e.from === run.nodeId).map((e) => e.legLy);
  if (legs.length === 0) return null;
  const cost = legCost(run, map, Math.min(...legs), run.w);
  return run.res.snacks > cost
    ? 'The snacks on board would have covered the next leg. You could have made it.'
    : 'The next leg needed more snacks than you had. Turning back was the clever choice.';
}

/** Null when nothing certain can be said. The general hint for the ending stands in then. */
export function lessonOf(run: RunState, map: GalaxyMap | null): string | null {
  switch (run.status) {
    case 'starved':
      return map && starved(run, map);
    case 'destroyed':
      return destroyed(run);
    case 'swallowed':
      return swallowed(run);
    case 'abandoned':
      return map && abandoned(run, map);
    default:
      return null;
  }
}
