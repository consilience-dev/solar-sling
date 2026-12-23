import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { PlaceKind, SkyPlace } from '@/contracts';
import { skySubject } from '../../transit/backdrop/compose';
import { skyPieces } from './galaxy';
import { placeLook } from './place';
import { makeStarField, placeHeroStars } from './stars';

const KINDS: PlaceKind[] = [
  'nebula',
  'open',
  'plane',
  'cluster',
  'halo',
  'bulge',
  'darkCloud',
  'remnant',
];
const place = (kind: PlaceKind, seed: number): SkyPlace => ({
  kind,
  seed,
  palette: 'indigo',
  accent: null,
});
const AHEAD = new Vector3(0, 0, -1);

describe('kinds of place in the flight sky', () => {
  it('gives the same place the same sky, whatever the leg', () => {
    for (const kind of KINDS) {
      const a = placeLook(place(kind, 77), skyPieces(1));
      const b = placeLook(place(kind, 77), skyPieces(2));
      expect(a.heroAt).toEqual(b.heroAt);
      expect(a.heroLook).toEqual(b.heroLook);
      expect(a.stars).toEqual(b.stars);
    }
  });

  it('leaves a leg without places as it was', () => {
    const pieces = skyPieces(5);
    const look = placeLook(undefined, pieces);
    expect(look.pieces).toEqual(pieces);
    expect(look.mood.toArray()).toEqual([1, 1, 1]);
    expect(look.heroLook.x).toBe(0);
  });

  it('puts the subject in view but off the target, clear of the set pieces', () => {
    for (const kind of ['cluster', 'halo', 'darkCloud', 'remnant'] as const) {
      for (let seed = 0; seed < 200; seed++) {
        const { heroAt, pieces } = placeLook(place(kind, seed), skyPieces(seed));
        const at = new Vector3(heroAt.x, heroAt.y, heroAt.z);
        expect(at.length()).toBeCloseTo(1, 6);
        expect(at.angleTo(AHEAD)).toBeGreaterThan(0.29);
        expect(at.angleTo(AHEAD)).toBeLessThan(0.75);
        for (const p of pieces) expect(p.direction.angleTo(at)).toBeGreaterThan(heroAt.w + p.size);
      }
    }
  });

  it('puts the subject on the same side as in the painting', () => {
    for (const kind of ['cluster', 'halo', 'bulge', 'darkCloud', 'remnant'] as const) {
      for (let seed = 0; seed < 100; seed++) {
        const { heroAt } = placeLook(place(kind, seed), []);
        const { x, y } = skySubject(kind, seed)!;
        expect(Math.sign(heroAt.x)).toBe(Math.sign(x));
        expect(Math.sign(heroAt.y)).toBe(Math.sign(y));
      }
    }
  });

  it('gathers the stars of a cluster around it, and only at its end of the leg', () => {
    const count = 20_000;
    const field = makeStarField(count, 3);
    const before = field.star.slice();
    const hero = placeLook(place('cluster', 9), []).stars!;
    placeHeroStars(field, count, hero, 1, 9);
    let own = 0;
    const at = new Vector3();
    for (let i = 0; i < count; i++) {
      if (field.star[i * 4 + 3] === -3) {
        own++;
        at.fromArray(field.star, i * 4);
        expect(at.angleTo(hero.direction)).toBeLessThan(6 * hero.size);
      } else expect(field.star[i * 4]).toBe(before[i * 4]);
    }
    expect(own).toBe(Math.round(count * 0.022));
  });
});
