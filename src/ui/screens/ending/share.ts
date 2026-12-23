import { DIFFICULTIES, ENDINGS, fill, RUN_LENGTHS } from '@/content';
import type { RunState } from '@/contracts';
import { tanh } from '@/core';
import { formatBeta, formatInt, formatLy } from '../../format';
import type { TripLength } from '../../store';
import { isTowed, seat } from './state';
import { TABLES, TEXT } from './text';

/** A few lines to paste somewhere. It holds the run and nothing about the player. */
export function shareText(run: RunState, trip: TripLength = run.config.length): string {
  const { config } = run;
  const status = run.status === 'active' ? 'abandoned' : run.status;
  const title = config.daily ? `daily run ${config.daily}` : RUN_LENGTHS[trip].name;
  const { table, stars, onOffer } = seat.value ?? {};
  const place = table
    ? ` ${TABLES[table].name}, ${fill(TEXT.stars, { n: stars!, total: onOffer! })}.`
    : '';
  const result =
    status === 'won'
      ? `${isTowed(run) ? 'Towed to' : 'Reached'} the A★ Diner.${place}`
      : `${ENDINGS[status].heading}, ${formatLy(run.distanceLy)} ${TEXT.toGo}.`;
  return [
    `Solar Sling, ${title} (${DIFFICULTIES[config.difficulty].name})`,
    `${result} Top speed ${formatBeta(tanh(run.maxW))} c.`,
    fill(TEXT.dilation, { ship: formatInt(run.shipYears), galaxy: formatInt(run.galaxyYears) }),
    `Score ${formatInt(run.score)}. ${fill(TEXT.seed, { seed: config.seed })}`,
  ].join('\n');
}
