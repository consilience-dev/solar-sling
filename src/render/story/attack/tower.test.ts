import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { makeRng } from '@/core/prng';
import { roundTower } from './tower';

const spots = (g: BufferGeometry) => Array.from(g.getAttribute('position').array);

describe('the round tower with the bridge in it', () => {
  it('has a place for every corner, and glass round the room', () => {
    const { armour, panes, dark, lit } = roundTower(makeRng(5));
    for (const g of [...armour, ...panes, ...dark, ...lit]) {
      expect(spots(g).length).toBeGreaterThan(90);
      expect(spots(g).every(Number.isFinite)).toBe(true);
    }
    // The room is 14 m wide: the glass goes round outside of it, from the sill to the ceiling.
    const glass = spots(panes[0]!);
    for (let i = 0; i < glass.length; i += 3) {
      expect(Math.hypot(glass[i]!, glass[i + 2]! + 0.5)).toBeGreaterThan(9);
      expect(glass[i + 1]!).toBeGreaterThan(0.7);
      expect(glass[i + 1]!).toBeLessThan(3.2);
    }
  });

  it('is the same every time', () => {
    const once = () => spots(roundTower(makeRng(3)).armour[0]!);
    expect(once()).toEqual(once());
  });
});
