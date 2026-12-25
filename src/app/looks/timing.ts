/** What the speed test of the look found, in words and in one line to copy. */

export interface Found {
  name: string;
  /** Milliseconds for one picture: with nothing of the new look, as it was drawn in the pictures, and simplified. */
  bare: number;
  drawn: number;
  light: number;
}

const TUNING = {
  /** A picture has to be done in so long for 60 in a second, ms, and with some room for the rest of the game. */
  smooth: 1000 / 60,
  room: 4,
};

export const median = (all: readonly number[]): number => {
  const sorted = all.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

const fits = (ms: number): boolean => ms <= TUNING.smooth - TUNING.room;

/** What it means for the game. */
export function verdict({ drawn, light }: Found): string {
  if (fits(drawn)) return 'Runs as drawn';
  if (fits(light)) return 'Runs when simplified';
  return drawn <= TUNING.smooth ? 'Just runs, no room left' : 'Too heavy yet';
}

export const lineOf = (found: readonly Found[], size: string, card: string): string =>
  [
    `Look test, ${size}, ${card}`,
    ...found.map(
      ({ name, bare, drawn, light }) =>
        `${name}: ${drawn.toFixed(1)} ms as drawn, ${light.toFixed(1)} simplified, ${bare.toFixed(1)} without`,
    ),
  ].join('\n');
