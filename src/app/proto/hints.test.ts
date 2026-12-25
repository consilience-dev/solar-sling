import { describe, expect, it } from 'vitest';
import { fetchMap } from '@/pieces';
import { Hints } from './hints';

const leg = (await fetchMap('lighthouse')).build(1, {});
const { x, y, z, normal, radius } = leg.destination;
const [nx, ny, nz] = normal!;
const wide = Math.hypot(nx, ny);
/** So far past the plane of the gate, and so far to the side of its middle. */
const at = (past: number, side: number) => ({
  leg,
  x: x + nx * past + (ny / wide) * side,
  y: y + ny * past - (nx / wide) * side,
  z: z + nz * past,
});

describe('what a pilot is told near the gate', () => {
  it('says that the gate was missed until the ship has gone away to come round', () => {
    const hints = new Hints();
    expect(hints.see(at(-20, radius + 16), true, null, 0.1)).toBeNull();
    expect(hints.see(at(5, radius + 16), true, null, 0.1)).toContain('Missed the gate');
    // It rocks to and fro beside the ring, which is one miss and not many.
    const rock = (i: number) => hints.see(at(i % 2 ? 60 : -60, radius + 30), true, null, 0.1);
    for (let i = 0; i < 25; i++) expect(rock(i)).toContain('Missed the gate');
    for (let i = 0; i < 10; i++) rock(i);
    for (let i = 0; i < 100; i++) expect(rock(i)).toContain('through the middle');
    expect(hints.see(at(-5 * radius, 0), true, null, 0.1)).toBeNull();
  });

  it('says nothing to a ship that goes through, turns away in front or passes far off', () => {
    const passes: [number, number, boolean][] = [
      [5, radius - 5, true],
      [-10, radius + 16, true],
      [5, 6 * radius, true],
    ];
    for (const [past, side, isOpen] of passes) {
      const hints = new Hints();
      hints.see(at(-20, side), isOpen, null, 0.1);
      expect(hints.see(at(past, side), isOpen, null, 0.1)).toBeNull();
    }
  });

  it('tells a ship that comes through a shut gate why nothing happens, for a while', () => {
    for (const side of [0, radius + 16]) {
      const hints = new Hints();
      expect(hints.see(at(-20, side), false, null, 0.1)).toBeNull();
      expect(hints.see(at(5, side), false, null, 0.1)).toContain('The gate is shut');
      for (let i = 0; i < 25; i++)
        expect(hints.see(at(30 + 50 * i, side), false, null, 0.1)).toContain('shut');
      for (let i = 0; i < 10; i++) hints.see(at(2000, side), false, null, 0.1);
      expect(hints.see(at(2000, side), false, null, 0.1)).toBeNull();
    }
  });

  it('says nothing to a ship that goes by the gate the wrong way round', () => {
    const hints = new Hints();
    hints.see(at(20, radius + 16), true, null, 0.1);
    expect(hints.see(at(-5, radius + 16), true, null, 0.1)).toBeNull();
  });

  it('says nothing to a ship that was beyond the gate before it opened', () => {
    const hints = new Hints();
    hints.see(at(5, radius + 16), false, null, 0.1);
    expect(hints.see(at(30, radius + 16), true, null, 0.1)).toBeNull();
    expect(hints.see(at(60, radius + 16), true, null, 0.1)).toBeNull();
  });

  it('sends a ship to the gate once a second of light saves less than a tenth', () => {
    const hints = new Hints();
    const far = at(-2000, 0);
    expect(hints.see(far, true, 0.2, 0.1)).toBeNull();
    expect(hints.see(far, true, 0.05, 0.1)).toContain('all the charge that helps');
    expect(hints.see(far, true, null, 0.1)).toBeNull();
    expect(hints.see(far, false, 0.05, 0.1)).toBeNull();
  });
});
