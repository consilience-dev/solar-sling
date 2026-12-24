import type { light } from '@/sim';

const oneDecimal = (x: number): string => (Math.round(x * 10) / 10).toFixed(1);

/** Percent of light speed at a level, with as many nines as it takes to tell it from all of it. */
export function shareText(level: number): string {
  const share = Math.tanh(level * Math.LN2);
  if (share < 0.99) return `${Math.round(share * 100)}%`;
  const digits = Math.ceil(-Math.log10(1 - share)) - 2;
  const scale = 10 ** digits;
  return `${(Math.floor(share * 100 * scale) / scale).toFixed(digits)}%`;
}

/** What the flight was, once it is over. */
export function endText({ end, turned, nearest, ship }: light.HolePass): string {
  if (end === 'caught') return 'Too close. Nothing comes back from there, not even light.';
  const clocks = `${oneDecimal(ship.seconds)} s for you, ${oneDecimal(ship.outside)} s outside`;
  const way =
    Math.abs(turned) >= 360 ? 'You went right round it' : `It turned you ${Math.round(turned)}°`;
  return `${way}, at ${oneDecimal(nearest)} times its radius. ${clocks}.`;
}
