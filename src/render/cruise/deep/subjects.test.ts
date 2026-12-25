import { describe, expect, it } from 'vitest';
import type { PlaceKind, SkyPlace } from '@/contracts';
import { PIECE_KIND, skyPieces } from '../sky/galaxy';
import { placeLook } from '../sky/place';
import { subjectsOf } from './subjects';

const place = (kind: PlaceKind, seed: number): SkyPlace => ({
  ...{ kind, seed, palette: 'indigo', accent: 'teal' },
});
const at = (kind: PlaceKind, seed: number) => {
  const p = place(kind, seed);
  return subjectsOf(p, placeLook(p, skyPieces(seed)));
};

describe('what stands far away in the sky of a place', () => {
  it('shows the galaxy of the halo small enough to look far away', () => {
    const whole = at('halo', 5).galaxies.at(-1)!;
    // The disc is less than a third of the height of the view across.
    expect(2 / whole.away).toBeLessThan(0.45);
  });

  it('is a cloud in a nebula, a ring where a star blew up, and a whole galaxy in the halo', () => {
    expect(at('nebula', 5).nebula?.kind).toBe('cloud');
    expect(at('remnant', 5).nebula?.kind).toBe('ring');
    expect(at('halo', 5)).toMatchObject({ nebula: null, hasWhole: true });
    expect(at('cluster', 5)).toMatchObject({ nebula: null, hasWhole: false });
  });
  it('is the same for the same place', () => {
    expect(at('nebula', 9)).toEqual(at('nebula', 9));
  });
  it('draws each far spiral of the leg, and never from inside its disc', () => {
    for (let seed = 0; seed < 60; seed++) {
      const { galaxies } = at('open', seed);
      const spirals = skyPieces(seed).filter((p) => p.kind === PIECE_KIND.spiral);
      expect(galaxies).toHaveLength(spirals.length);
      for (const g of [...galaxies, ...at('halo', seed).galaxies]) {
        expect(g.pole.length()).toBeCloseTo(1, 6);
        expect(g.way.length()).toBeCloseTo(1, 6);
        expect(g.away).toBeGreaterThan(1);
        // Some of the face of the disc shows.
        expect(Math.abs(g.pole.dot(g.way))).toBeGreaterThan(0.15);
      }
    }
  });
});
