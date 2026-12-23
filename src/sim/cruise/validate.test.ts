import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE as balance } from '@/contracts/balance';
import type { CruiseHazard, LegSpec } from '@/contracts/cruise';
import { fxCore, fxFork, fxHazards, fxStraight, validateLeg } from './index';

const codes = (leg: LegSpec, tier = 0) => validateLeg(leg, balance, tier).map((p) => p.code);
const edited = (leg: LegSpec, edit: (copy: LegSpec) => void): LegSpec => {
  const copy = structuredClone(leg);
  edit(copy);
  return copy;
};
const rock = (x: number, z: number, radius = 10): CruiseHazard => ({
  kind: 'debris',
  x,
  y: 0,
  z,
  radius,
  damage: 1,
});
const withHazards = (...hazards: CruiseHazard[]): LegSpec => ({ ...fxStraight, hazards });

describe('fixtures', () => {
  it.each([
    ['fxStraight', fxStraight],
    ['fxFork', fxFork],
    ['fxCore', fxCore],
  ])('%s is valid', (_, leg) => {
    expect(validateLeg(leg, balance)).toEqual([]);
  });

  it('have the promised contents', () => {
    expect(fxFork.destinations).toHaveLength(3);
    expect(fxFork.hazards).toHaveLength(10);
    for (const leg of [fxFork, fxCore]) {
      const fuel = leg.pickups.filter((p) => p.kind === 'fuel');
      expect(fuel.filter((p) => p.amount === 25)).toHaveLength(2);
      expect(fuel.filter((p) => p.amount === 3)).toHaveLength(5 * leg.destinations.length);
    }
    expect(fxFork.hazards.filter((h) => h.kind === 'rogue')).toHaveLength(1);
    expect(fxHazards.hazards.map((h) => h.kind).sort()).toEqual([
      'darkCloud',
      'debris',
      'dust',
      'rogue',
    ]);
    expect(fxCore.hazards.length).toBeGreaterThan(40);
  });

  it('fxHazards breaks only the clean-line rule', () => {
    expect(new Set(codes(fxHazards))).toEqual(new Set(['cleanLine']));
  });
});

describe('validateLeg finds', () => {
  it('numbers that are not finite', () => {
    expect(codes(edited(fxFork, (l) => (l.hazards[2]!.x = Number.NaN)))).toEqual(['finite']);
    expect(codes(edited(fxFork, (l) => (l.destinations[1]!.rings[4] = Infinity)))).toEqual([
      'finite',
    ]);
  });

  it('bad layouts', () => {
    expect(codes({ ...fxStraight, destinations: [] })).toEqual(['layout']);
    expect(codes(edited(fxFork, (l) => (l.pickups[3]!.id = 7)))).toEqual(['layout']);
    expect(codes(edited(fxFork, (l) => (l.destinations[0]!.nodeId = 2)))).toEqual(['layout']);
    expect(codes(edited(fxStraight, (l) => (l.destinations[0]!.x = 1600)))).toEqual(['layout']);
  });

  it('rings out of order or off the line', () => {
    const swapped = edited(fxFork, (l) => {
      const { rings } = l.destinations[1]!;
      rings.push(...rings.splice(0, 3));
    });
    expect(codes(swapped)).toEqual(['rings']);
    expect(codes(edited(fxFork, (l) => (l.destinations[1]!.rings[0]! += 90)))).toEqual(['rings']);
  });

  it('things outside the leg', () => {
    expect(codes(withHazards(rock(2100, 3000), rock(300, 6100)))).toEqual(['volume', 'volume']);
  });

  it('hazards within 40 cu of the straight line on calm legs', () => {
    expect(codes(withHazards(rock(51, 3000)))).toEqual([]);
    expect(codes(withHazards(rock(49, 3000)))).toEqual(['cleanLine']);
  });

  it('hazards on the level course of a ship that never steers', () => {
    const leg = edited(withHazards(rock(0, 4000)), (l) => (l.destinations[0]!.y = 150));
    expect(codes(leg)).toEqual(['cleanLine']);
  });

  it('more than one dodge on hard legs', () => {
    expect(codes(withHazards(rock(0, 3000)), 0.8)).toEqual([]);
    expect(codes(withHazards(rock(0, 1500), rock(0, 3000)), 0.8)).toEqual(['cleanLine']);
    expect(codes(withHazards(rock(0, 3000, 80)), 0.8)).toEqual(['cleanLine']);
  });

  it('dust that costs hull, but not a light haze', () => {
    const dust = (heatRate: number): CruiseHazard => ({
      kind: 'dust',
      x: 0,
      y: 0,
      z: 2000,
      radius: 100,
      heatRate,
    });
    expect(codes(withHazards(dust(0.1)))).toEqual([]);
    expect(codes(withHazards(dust(1)))).toEqual(['cleanLine']);
    expect(codes(withHazards(dust(1)), 0.8)).toEqual(['cleanLine']);
  });
});
