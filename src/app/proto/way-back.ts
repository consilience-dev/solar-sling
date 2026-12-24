/** The way back to the last ring, as the page offers it to a pilot who is lost. */

import type { momentum } from '@/sim';
import type { Prompt } from '@/ui/race';

const WHY = { missed: 'Missed. ', away: 'Lost the ring? ', empty: 'Tank empty. ' } as const;

/** The line that offers it while it works, with the key as it is printed on what the player holds. */
export function backPrompt(
  { offer, mark }: Readonly<Pick<momentum.Flight, 'offer' | 'mark'>>,
  key: string,
): Prompt | null {
  if (!offer) return null;
  const ring = offer === 'away' ? 'the last one' : 'the last ring';
  return [
    `${WHY[offer]}Hold `,
    { key },
    ` to go back to ${mark && mark.ring >= 0 ? ring : 'the start'}.`,
  ];
}
