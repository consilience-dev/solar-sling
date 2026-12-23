import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE as balance } from '@/contracts/balance';
import type { CruiseHazard, LegSpec } from '@/contracts/cruise';
import { fxCore, fxFork, fxHazards, fxStraight, validateLeg } from './index';
import type { Gap, Hazard, Leg } from './leg';

const side = balance.cruise.lateralSpreadCu;
const codes = (leg: LegSpec, tier = 0.5) => validateLeg(leg, balance, tier).map((p) => p.code);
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
    ['fxStraight', 0, fxStraight],
    ['fxFork', 0.5, fxFork],
    ['fxCore', 1, fxCore],
  ])('%s is valid at tier %f', (_, tier, leg) => {
    expect(validateLeg(leg, balance, tier)).toEqual([]);
  });

  it('have the promised contents', () => {
    expect(fxFork.destinations).toHaveLength(3);
    expect(fxFork.hazards).toHaveLength(10);
    const { padWispFuel, padBloomFuel } = balance.cruise;
    for (const leg of [fxFork, fxCore]) {
      const fuel = leg.pickups.filter((p) => p.kind === 'fuel');
      expect(fuel.filter((p) => p.amount === padBloomFuel).length).toBeGreaterThanOrEqual(2);
      expect(fuel.filter((p) => p.amount === padWispFuel)).toHaveLength(
        5 * (leg.destinations.length + 1),
      );
      const offered = fuel.reduce((sum, p) => sum + p.amount, 0);
      expect(offered).toBeGreaterThanOrEqual(60);
      expect(offered).toBeLessThanOrEqual(80);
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

  it('fxHazards is valid too: hazards may stand in the way', () => {
    expect(codes(fxHazards)).toEqual([]);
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
    expect(codes(edited(fxStraight, (l) => (l.destinations[0]!.x = side + 100)))).toEqual([
      'layout',
    ]);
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
    expect(codes(withHazards(rock(side + 600, 3000), rock(300, 6100)))).toEqual([
      'volume',
      'volume',
    ]);
  });

  it('destinations too high for the tier', () => {
    const leg = edited(fxStraight, (l) => (l.destinations[0]!.y = 100));
    expect(codes(leg, 0.5)).toEqual([]);
    expect(codes(leg, 0)).toEqual(['layout']);
  });

  it('rogue bodies that are too large or too deadly', () => {
    const rogue = (radius: number, damage: number): CruiseHazard => ({
      kind: 'rogue',
      body: 'planet',
      x: 600,
      y: 0,
      z: 3000,
      radius,
      damage,
      flybyRadius: radius + 60,
      flybyDw: 0.1,
    });
    expect(codes(withHazards(rogue(120, 2)))).toEqual([]);
    expect(codes(withHazards(rogue(121, 2)))).toEqual(['layout']);
    expect(codes(withHazards(rogue(120, 3)))).toEqual(['layout']);
  });

  it('gaps that are narrow, blocked or lead nowhere', () => {
    const gap: Gap = { ax: 0, ay: 0, az: 2500, bx: 50, by: 0, bz: 3500, radius: 90 };
    const place = { kind: 'asteroids', x: 0, y: 0, z: 3000, radius: 500 } as const;
    const withGap = (change: Partial<Gap>, ...hazards: Hazard[]): Leg => ({
      ...fxStraight,
      hazards,
      landmarks: [{ ...place, gap: { ...gap, ...change } }],
    });
    expect(codes(withGap({}))).toEqual([]);
    expect(codes(withGap({ radius: 80 }))).toEqual(['gap']);
    expect(codes(withGap({ bz: 2400 }))).toEqual(['gap']);
    expect(codes(withGap({ bz: 6100 }))).toEqual(['gap']);
    // At z 3000 the centre line is at x = 25.
    expect(codes(withGap({}, rock(126, 3000)))).toEqual([]);
    expect(codes(withGap({}, rock(124, 3000)))).toEqual(['gap']);
    // A drifting rock may cross the gap.
    expect(codes(withGap({}, { ...rock(25, 3000), vx: 10 }))).toEqual([]);
  });
});
