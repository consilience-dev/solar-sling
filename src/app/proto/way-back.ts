/** The way back to the last ring, as the page offers it to a pilot who is lost. */

import type { momentum } from '@/sim';
import type { Prompt } from '@/ui/race';

export interface BackOffer {
  why: 'lost' | 'empty';
  to: 'ring' | 'start';
}

/** For a ship that may go back now: why, and where that leads. */
export const backOffer = ({
  fuel,
  mark,
}: Readonly<Pick<momentum.Flight, 'fuel' | 'mark'>>): BackOffer => ({
  why: fuel > 0 ? 'lost' : 'empty',
  to: mark && mark.ring >= 0 ? 'ring' : 'start',
});

/** The line that offers it, with the key as it is printed on what the player holds. */
export function backPrompt({ why, to }: BackOffer, key: string): Prompt {
  const ring = why === 'lost' ? 'the last one' : 'the last ring';
  return [
    why === 'lost' ? 'Lost the ring? Hold ' : 'Tank empty. Hold ',
    { key },
    ` to go back to ${to === 'ring' ? ring : 'the start'}.`,
  ];
}
