/** The places that the test copy opens, the most worth seeing first. */
export interface Door {
  /** What the address may end in to come straight here. */
  id: string;
  name: string;
  line: string;
  page: 'flight' | 'race' | 'bodies';
  /** The elements that the page looks for. */
  parts: readonly string[];
  /** What the page itself reads from the end of the address. */
  ending: string;
}

const FLIGHT = { page: 'flight', parts: ['view', 'hud'] } as const;

export const DOORS: readonly Door[] = [
  {
    ...FLIGHT,
    id: 'star',
    name: 'The burning star',
    line: 'The rings lead you round a red star. Keys 1, 2 and 3 change the ship, and B its engines.',
    ending: 'corner',
  },
  {
    id: 'race',
    name: 'The whole race',
    line: 'Two star systems, with a crossing near light speed after each. It still has the old ship.',
    page: 'race',
    parts: ['view', 'display', 'page'],
    ending: '',
  },
  {
    id: 'holes',
    name: 'The black holes',
    line: 'Fly past one, or drag to look round it. Pick others under Show.',
    page: 'bodies',
    parts: ['view', 'panel'],
    ending: '',
  },
  {
    ...FLIGHT,
    id: 'pair',
    name: 'Two white stars',
    line: 'The Pair, with the new ships: a hard turn on the sling, and out through a gate of blades.',
    ending: 'pair-bladegate',
  },
  {
    ...FLIGHT,
    id: 'rings',
    name: 'The other new gate',
    line: 'The Pair again, but its gate is rings round a caught sun.',
    ending: 'pair-ringgate',
  },
];

/** The place that an address asks for, as in `#race`. */
export const doorOf = (hash: string): Door | undefined =>
  DOORS.find((door) => `#${door.id}` === hash);
