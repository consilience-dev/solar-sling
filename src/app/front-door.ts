const CLASSIC = 'classic';

/**
 * Whether an address asks for the earlier game, which is kept but linked from nowhere. A page published on
 * claude.ai passes only a plain #name on to the game, so #classic does the same as ?classic.
 */
export const isClassic = (search: string, hash: string): boolean =>
  new URLSearchParams(search).has(CLASSIC) || hash === `#${CLASSIC}`;
