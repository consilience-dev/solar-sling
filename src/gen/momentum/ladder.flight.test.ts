import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeFirstMap, makeLadderMap, makeRingMap } from './rings';

const SLOW = 120_000;
const ENTRY_W = 0.8;
const ASIDE = [-40, -20, 0, 20, 40];
/** What the keel of the ship can bend its way by, cu/s². */
const { keelBite } = momentum.FLIGHT_TUNING;

type Vec = [x: number, y: number, z: number];
const { carefulPilot, enginePilot, firstTimer, neverLiftsPilot } = momentum;

/** The same pilot from 25 places round the start. */
function fly(leg: momentum.FlightLeg, make: () => momentum.Pilot, hasKeel: boolean) {
  const tuning = {
    ...momentum.FLIGHT_TUNING,
    startFuel: 100,
    ...(!hasKeel && { keelBite: 0 }),
  };
  let top = 0;
  const all = ASIDE.flatMap((x) =>
    ASIDE.map((y) => {
      const s = momentum.createFlight(leg, ENTRY_W, tuning);
      s.x += x;
      s.y += y;
      const pilot = make();
      while (s.outcome === null && s.seconds < 2 * leg.par!) {
        momentum.stepFlight(s, pilot(s), DT);
        top = Math.max(top, Math.hypot(s.vx, s.vy, s.vz));
      }
      return s;
    }),
  );
  const good = all.filter((s) => s.outcome === 'arrived' && s.gates >= 3).length;
  const hits = all.reduce((sum, s) => sum + s.hits, 0) / all.length;
  const seconds = all.map((s) => s.seconds).sort((a, b) => a - b)[all.length >> 1]!;
  return { good, hits, seconds, top };
}

/** The least of the speeds at which the keel can go round the circle through three stops in a row. */
function slowestCorner({ gates, destination }: ReturnType<typeof makeLadderMap>): number {
  const rings = gates.filter((g) => !g.isBonus);
  const stops = [{ x: 0, y: 0, z: 0 }, ...rings, destination].map((p): Vec => [p.x, p.y, p.z]);
  const speeds = rings.map((_, i) => {
    const [a, b, c] = stops.slice(i, i + 3) as [Vec, Vec, Vec];
    const way = (from: Vec, to: Vec) => to.map((v, k) => v - from[k]!) as Vec;
    const [on, off] = [way(a, b), way(b, c)];
    const cosine = on.reduce((sum, v, k) => sum + v * off[k]!, 0);
    const sine = Math.sqrt(1 - (cosine / (Math.hypot(...on) * Math.hypot(...off))) ** 2);
    return Math.sqrt((keelBite * Math.hypot(...way(a, c))) / (2 * sine));
  });
  return Math.min(...speeds);
}

describe('the first three courses', () => {
  it('cannot wreck a ship, as a pilot is still learning on them', () => {
    for (const rung of [1, 2, 3] as const) expect(makeLadderMap(rung).isSafe).toBe(true);
    expect(makeRingMap(3).isSafe).toBeUndefined();
  });

  it('are the maps they were but for the mist and par', () => {
    // For a ship without a keel the other two have no mist, so that it flies what it always flew.
    expect(makeLadderMap(2)).toMatchObject(makeRingMap(1, { isGentle: true }));
    expect(makeLadderMap(3)).toMatchObject(makeRingMap(2, { hasHairpin: false }));
    const strip = ({ mist: _, par: __, isSafe: ___, ...rest }: ReturnType<typeof makeLadderMap>) =>
      rest;
    expect(makeLadderMap(1)).toEqual(makeFirstMap(1));
    expect(strip(makeLadderMap(2, { hasKeel: true }))).toEqual(
      strip(makeRingMap(1, { isGentle: true, hasKeel: true })),
    );
    // One rock of the third is moved with a keel. Another test looks at that, and that no other moves.
    const { rocks: _, ...third } = strip(makeLadderMap(3, { hasKeel: true }));
    expect(strip(makeRingMap(2, { hasHairpin: false, hasKeel: true }))).toMatchObject(third);
    expect(JSON.parse(JSON.stringify(makeLadderMap(3)))).toEqual(makeLadderMap(3));
  });

  it('have no rock on the third where a pilot who never lifts swings wide', {
    timeout: SLOW,
  }, () => {
    const leg = makeLadderMap(3, { hasKeel: true });
    const before = makeRingMap(2, { hasHairpin: false }).rocks;
    const moved = leg.rocks.filter((rock, i) => rock.x !== before[i]!.x);
    expect(moved).toHaveLength(1);
    const [rock] = moved;
    const gap = (p: { x: number; y: number; z: number }, radius: number) =>
      Math.hypot(p.x - rock!.x, p.y - rock!.y, p.z - rock!.z) - radius - rock!.radius;
    for (const other of leg.rocks) {
      if (other !== rock && !other.swing) expect(gap(other, other.radius)).toBeGreaterThan(0);
    }
    for (const ring of [...leg.gates, leg.destination]) {
      expect(gap(ring, ring.radius)).toBeGreaterThan(0);
    }
    for (const p of [...leg.wisps, ...leg.orbs]) expect(gap(p, 0)).toBeGreaterThan(0);
    // With the rock in the way there was a hit on every flight.
    expect(fly(leg, () => firstTimer(), true).hits).toBeLessThan(0.3);
  });

  it('have thinner mist from one to the next, for a ship with a keel', () => {
    const [a, b, c] = ([1, 2, 3] as const).map(
      (rung) => makeLadderMap(rung, { hasKeel: true }).mist![0]!.drag,
    );
    expect(a).toBeGreaterThan(b!);
    expect(b).toBeGreaterThan(c!);
  });

  const ships = ([1, 2, 3] as const).flatMap((rung) =>
    // Without a keel only the first is for a first-timer.
    (rung === 1 ? [true, false] : [true]).map((hasKeel) => ({ rung, hasKeel })),
  );
  it.each(ships)(
    'bring a first-timer to the gate: course $rung, keel $hasKeel',
    {
      timeout: SLOW,
    },
    ({ rung, hasKeel }) => {
      const leg = makeLadderMap(rung, { hasKeel });
      const { good, hits, seconds } = fly(leg, () => firstTimer(), hasKeel);
      console.log(
        `course ${rung}, keel ${hasKeel}: ${good} of 25, ${hits.toFixed(2)} hits, ${seconds.toFixed(1)} s`,
      );
      expect(good / 25).toBeGreaterThanOrEqual(8 / 9);
      expect(hits).toBeLessThanOrEqual(1.5);
    },
  );

  it.each([2, 3] as const)(
    'let the engine pay and hold it to the corners: course %d',
    {
      timeout: SLOW,
    },
    (rung) => {
      const leg = makeLadderMap(rung, { hasKeel: true });
      const engine = fly(leg, () => enginePilot(), true);
      const careful = fly(leg, () => carefulPilot({ dodges: false }), true);
      const never = fly(leg, () => neverLiftsPilot(), true);
      expect([engine.good, careful.good, never.good]).toEqual([25, 25, 25]);
      expect(1 - engine.seconds / careful.seconds).toBeGreaterThanOrEqual(0.15);
      expect(leg.par / engine.seconds).toBeCloseTo(1.25, 1);
      expect(never.top).toBeLessThanOrEqual(0.8 * slowestCorner(leg));
      expect(never.hits).toBeLessThanOrEqual(1);
    },
  );
});
