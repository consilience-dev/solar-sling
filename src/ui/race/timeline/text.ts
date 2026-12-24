import { countText, oneDecimal } from '../crossing/text';
import type { Difference, FinishTime, RunPart, RunTimeline, Stretch } from './model';

const MINUS = '−';
/** Less than this reads as no difference at all, s. */
const SAME = 0.05;

export const secondsOf = (stretches: readonly Stretch[]): number =>
  stretches.reduce((sum, { seconds }) => sum + seconds, 0);

export function wholeRun(parts: readonly RunPart[]) {
  const finish = { years: 0, seconds: 0 };
  const difference = { ship: 0, finish: 0 };
  for (const part of parts) {
    finish.years += part.finish.years;
    finish.seconds += part.finish.seconds;
    difference.ship += part.difference?.ship ?? 0;
    difference.finish += part.difference?.finish ?? 0;
  }
  return { seconds: secondsOf(parts.flatMap(({ stretches }) => stretches)), finish, difference };
}

export const finishText = ({ years, seconds }: FinishTime): string =>
  years > 0 ? `${countText(years)} years + ${oneDecimal(seconds)} s` : `${oneDecimal(seconds)} s`;

/** With a space that no line breaks at. */
const size = (seconds: number): string => `${Math.abs(seconds).toFixed(1)}\u00a0s`;

export function differenceText(seconds: number): string {
  if (Math.abs(seconds) < SAME) return 'the same';
  return `${seconds < 0 ? MINUS : '+'}${size(seconds)}`;
}
export const toneOf = (seconds: number): string => {
  if (Math.abs(seconds) < SAME) return 'race-same';
  return seconds < 0 ? 'race-ahead' : 'race-behind';
};

/** In the middle of a sentence: "last time", "the Pilot's ghost". */
export const calledName = ({ name, isOwn }: NonNullable<RunTimeline['against']>): string =>
  isOwn ? name.toLowerCase() : `the ${name}'s ghost`;

/** The two clocks against the other run, in one sentence. Lower on the ship's is younger, on the finish's earlier. */
export function verdict({ ship, finish }: Difference, than: string): string {
  const young = `${size(ship)} ${ship < 0 ? 'younger' : 'older'}`;
  const early = `${size(finish)} ${finish < 0 ? 'earlier' : 'later'}`;
  const isSameShip = Math.abs(ship) < SAME;
  const isSameFinish = Math.abs(finish) < SAME;
  if (isSameShip && isSameFinish) return `The same as ${than} on both clocks.`;
  if (isSameShip) return `You arrive ${early} than ${than}, and no older or younger.`;
  if (isSameFinish) return `You arrive ${young} than ${than}, at the same moment.`;
  const joint = ship < 0 === finish < 0 ? 'and' : 'but';
  return `You arrive ${early} than ${than}, ${joint} ${young}.`;
}

/** Where the ship's clock was won and lost: the part that did most for it, and the one that did most against. */
export function whereText(parts: readonly RunPart[]): string {
  const sorted = parts
    .flatMap(({ where, difference }) => (difference ? [{ where, ship: difference.ship }] : []))
    .sort((a, b) => a.ship - b.ship);
  const [best] = sorted;
  const worst = sorted.at(-1);
  const won = best && best.ship <= -SAME ? `won ${size(best.ship)} ${best.where}` : '';
  const lost = worst && worst.ship >= SAME ? `lost ${size(worst.ship)} ${worst.where}` : '';
  const both = [won, lost].filter(Boolean).join(' and ');
  return both && `Aboard, you ${both}.`;
}
