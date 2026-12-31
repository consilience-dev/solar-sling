/**
 * The new look of both ships and of the planet, which waits for PG's word. The film is built without it.
 * `VITE_PROPOSED=hulls npm run attack:build` builds a copy with it.
 */
export const HULLS = String(import.meta.env?.VITE_PROPOSED ?? '')
  .split(',')
  .includes('hulls');

/** What a surface is made of. The paint in skin.glsl knows them by these numbers. */
export const KIND = {
  /** Machinery that lies open: dark, half shiny, never the same twice. */
  works: 0,
  /** Ceramic shielding: pale, smooth, without a metal's mirror. */
  ceramic: 1,
  /** Bare titanium, brushed along the ship. */
  titanium: 2,
  /** A matte coating, in whatever colour it is given. */
  coat: 3,
  /** Graphite that swallows light. */
  graphite: 4,
  /** Titanium that an engine's heat has turned straw, violet and blue. */
  tempered: 5,
  /** The inside of an engine: it shines by itself. */
  fire: 6,
} as const;
