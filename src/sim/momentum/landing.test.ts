import { describe, expect, it } from 'vitest';
import { cos, PI, sin } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import {
  createFlight,
  FLIGHT_TUNING,
  type Flight,
  type FlightLeg,
  type FlightSurface,
  idle,
  landingAhead,
  stepFlight,
} from './index';

const DT = 1 / 120;
const WIDE: [number, number] = [-9000, 9000];
const FLOOR: FlightSurface = {
  ...{ x: 0, y: 0, z: 1000, length: 1800, width: 400 },
  ...{ normal: [0, 1, 0], along: [0, 0, 1] },
};
const LEG: FlightLeg = {
  ...{ seed: 0, length: 6000, rocks: [], wisps: [], orbs: [], gates: [], surfaces: [FLOOR] },
  destination: { x: 0, y: 0, z: 6000, radius: 130, name: 'Test' },
  bounds: { x: WIDE, y: WIDE, z: WIDE },
};

/** A ship over the floor that sinks this fast, rolled by so many degrees. */
function sinking(down: number, roll = 0, { from = 100, vz = 300, keelBite = 0 } = {}): Flight {
  const s = createFlight(LEG, 0.8, { ...FLIGHT_TUNING, keelBite });
  const a = (roll * PI) / 180;
  const pose = { up: [sin(a), cos(a), 0], right: [cos(a), -sin(a), 0], nose: [0, 0, 1] };
  return Object.assign(s, { y: from, z: 300, vx: 0, vy: -down, vz }, pose);
}

/** What becomes of it with hands off, by the events. */
function become(s: Flight): string {
  for (let i = 0; i < 3 / DT; i++) {
    stepFlight(s, idle(), DT);
    for (const { type } of s.events) {
      if (type === 'glide' || type === 'bounce') return type;
      if (type === 'hit') return type;
    }
  }
  return 'none';
}

describe('landingAhead', () => {
  it.each([
    [39, 0, 'glide'],
    [41, 0, 'bounce'],
    [89, 0, 'bounce'],
    [91, 0, 'hit'],
    [39, 29, 'glide'],
    [39, 31, 'aside'],
    [60, 180, 'aside'],
  ])('sees at %s cu/s and %s degrees off that it will be: %s', (down, roll, kind) => {
    const seen = landingAhead(sinking(down, roll))!;
    expect(seen).toMatchObject({ kind, surface: 0, normal: [0, 1, 0] });
    expect(seen.closing).toBeCloseTo(down, 6);
    expect(seen.off).toBeCloseTo(roll, 6);
    // The field meets the floor at 30 cu.
    expect(Math.abs(seen.seconds - 70 / down)).toBeLessThan(2 * DT);
  });

  it('is right about what then happens, whatever way the ship comes', () => {
    const rng = makeRng(11);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const s = sinking(rng.range(36, 140), rng.range(-40, 40), { vz: rng.range(0, 500) });
      const { kind } = landingAhead(s)!;
      seen.add(kind);
      expect(become(s)).toBe(kind === 'aside' ? 'hit' : kind);
    }
    expect([...seen].sort()).toEqual(['aside', 'bounce', 'glide', 'hit']);
  });

  it('says nothing when no surface is near enough, or the ship leaves it, or there is none', () => {
    expect(landingAhead(sinking(30))).toBeNull();
    expect(landingAhead(sinking(30), 3)?.kind).toBe('glide');
    expect(landingAhead(sinking(-50, 0, { from: 20 }))).toBeNull();
    const nowhere = createFlight({ ...LEG, surfaces: undefined }, 0.8);
    expect(landingAhead(nowhere)).toBeNull();
  });

  it.each([
    ['glide', 30],
    ['bounce', 70],
  ])('stays with it while the ship is on the field: %s', (kind, down) => {
    const s = sinking(down);
    while (s.y >= 30) stepFlight(s, idle(), DT);
    const { closing } = landingAhead(s)!;
    for (let i = 0; i < 20; i++) {
      stepFlight(s, idle(), DT);
      expect(landingAhead(s)).toMatchObject({ kind, seconds: 0, closing });
    }
    expect(closing).toBeCloseTo(down, 6);
  });

  it('leaves the ship as it is', () => {
    const s = sinking(60, 10);
    const before = structuredClone({ ...s, leg: null });
    landingAhead(s);
    expect(structuredClone({ ...s, leg: null })).toEqual(before);
  });
});
