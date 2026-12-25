/** What the speed test of the look found, in words and in one line to copy. */

export interface Found {
  name: string;
  /** Milliseconds for one picture: with nothing of the new look, as it was drawn in the pictures, and simplified. */
  bare: number;
  drawn: number;
  light: number;
  /** The share of the page itself in the drawn one: what the processor does. */
  page: number;
  /** One frame without one of its pieces. */
  pieces: Record<string, number>;
}

const TUNING = {
  /** A picture has to be done in so long for 60 in a second, ms, and with some room for the rest of the game. */
  smooth: 1000 / 60,
  room: 4,
};

const fits = (ms: number): boolean => ms <= TUNING.smooth - TUNING.room;

/** What it means for the game. */
export function verdict({ drawn, light }: Found): string {
  if (fits(drawn)) return 'Runs as drawn';
  if (fits(light)) return 'Runs when simplified';
  return drawn <= TUNING.smooth ? 'Just runs, no room left' : 'Too heavy yet';
}

/** `again` is the first place timed once more at the end: a computer that got hot is slower then. */
export const lineOf = (
  found: readonly Found[],
  again: number,
  size: string,
  card: string,
): string =>
  [
    `Look test 2, ${size}, ${card}`,
    ...found.map(({ name, bare, drawn, light, page, pieces }) => {
      const parts = Object.entries(pieces).map(([what, ms]) => `, no ${what} ${ms.toFixed(1)}`);
      return `${name}: ${drawn.toFixed(1)} ms as drawn (page ${page.toFixed(1)}), ${light.toFixed(1)} simplified, ${bare.toFixed(1)} without${parts.join('')}`;
    }),
    `${found[0]?.name ?? 'First'} again at the end: ${again.toFixed(1)} ms`,
  ].join('\n');
