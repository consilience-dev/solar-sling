import { describe, expect, it } from 'vitest';
import { map, momentum } from '@/sim';
import { makePair } from './pair';

const leg = makePair();
const { destination: gate, rocks, giants, arrival } = leg;
const [small, large] = rocks as [momentum.FlightRock, momentum.FlightRock];
type Place = momentum.FlightPickup;
const START: Place = { x: 0, y: 0, z: 0 };
const apart = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const where = (rock: momentum.FlightRock, t: number): Place => {
  const [x, y, z] = map.placeAt(rock, t, [0, 0, 0]);
  return { x, y, z };
};
/** A place to arrive: so far round the large star, degrees. */
const placeAt = (turn: number): Place => {
  const angle = (turn * Math.PI) / 180;
  const [x, y, z] = arrival.middle;
  return {
    x: x + arrival.radius * Math.cos(angle),
    y: y + arrival.radius * Math.sin(angle),
    z: z - arrival.before,
  };
};

describe('makePair', () => {
  it('is plain data, the same every time', () => {
    expect(makePair()).toEqual(leg);
    expect(JSON.parse(JSON.stringify(leg))).toEqual(leg);
  });

  it('has two stars that shine and go round each other, the small one by far the brighter close by', () => {
    expect(leg.lamps).toHaveLength(2);
    expect(leg.system.firstRock).toBe(0);
    expect(large.radius).toBeGreaterThan(2 * small.radius);
    const skim = [small, large].map((rock, i) => {
      const { x, y, z } = where(rock, 5);
      return map.lampAt(leg.lamps![i]!, { x, y: y + rock.radius + 60, z }, rocks, 5);
    });
    expect(skim[0]!).toBeGreaterThan(5 * skim[1]!);
    expect(apart(where(small, 0), where(small, 10))).toBeGreaterThan(100);
    expect(apart(where(small, 0), where(large, 0))).toBeCloseTo(
      apart(where(small, 20), where(large, 20)),
      3,
    );
  });

  it('marks the small star where it stands as the first ships pass, and names its lamp', () => {
    const [only] = leg.gates as [momentum.FlightGate & { lamp: number }];
    expect(leg.gates).toHaveLength(1);
    expect(only.lamp).toBe(0);
    expect(leg.lamps![only.lamp]!.rock).toBe(0);
    expect(apart(only, where(small, 5))).toBeLessThan(1);
    expect(gate.isShut).toBe(true);
  });

  it('lets a ship arrive on every side of the large star, far from everything solid', () => {
    // The computer's own place is among those that a pilot can choose, well inside the ends.
    const [[from, to]] = arrival.sides as [[number, number]];
    const { right, up } = arrival.own!;
    const own = (Math.atan2(up, right) * 180) / Math.PI;
    expect(own).toBeGreaterThan(from + 15);
    expect(own).toBeLessThan(to - 15);
    expect(apart(placeAt(own), START)).toBeLessThan(60);
    // A second of flight at 600 cu/s, and more than six at the speed of arrival. The large star is wider than a ball.
    for (let turn = 0; turn < 360; turn += 5)
      for (const rock of rocks)
        expect(apart(placeAt(turn), where(rock, 0)) - rock.radius).toBeGreaterThanOrEqual(1000);
    // And the ship flies past the star, not at it.
    expect(arrival.radius).toBeGreaterThan(large.radius + 80);
  });

  it('has the small star far behind the large one, and its gate on the near side of the small one', () => {
    const [near, far] = [where(large, 5), where(small, 5)];
    expect(far.z - near.z).toBeGreaterThan(2000);
    // Whoever comes along the large star has the gate before the small one, and has to turn back to it.
    expect(gate.z).toBeGreaterThan(near.z + large.radius);
    expect(gate.z).toBeLessThan(far.z - small.radius);
    expect(gate.normal![2]).toBeLessThan(-0.8);
    expect(apart(gate, far)).toBeGreaterThan(small.radius + gate.radius + 400);
    for (const t of [0, 10, 20, 30])
      expect(apart(gate, where(large, t))).toBeGreaterThan(large.radius + gate.radius + 100);
  });

  it('pulls truly, both stars, and nowhere fades while the pull is a tenth of a cu/s² or more', () => {
    const pulls = leg.pulls!;
    expect(pulls).toHaveLength(2);
    for (const { pull, near, fade } of pulls) expect(pull * (near / fade) ** 2).toBeCloseTo(0.1, 3);
  });

  it('has buoys along a road of gas, clear of everything solid while anybody is there', () => {
    const { guide } = leg;
    expect(guide.at(-1)).toEqual({ x: gate.x, y: gate.y, z: gate.z });
    guide.forEach((buoy, i) => {
      expect(apart(buoy, guide[i - 1] ?? START)).toBeLessThan(560);
      if (i < guide.length - 1)
        expect(momentum.gasAt(leg.mist!, buoy)?.thick ?? 0).toBeGreaterThan(0.4);
      // The stars go round. The first half of the road is flown early, and the second late.
      for (const t of i < guide.length / 2 ? [0, 5, 10] : [10, 20, 30])
        for (const rock of rocks)
          expect(apart(buoy, where(rock, t))).toBeGreaterThan(rock.radius + 80);
    });
  });

  it('has no gas faster than it could truly be there, if asked, and changes nothing else', () => {
    const real = makePair({ hasTrueGas: true });
    expect({ ...real, mist: null }).toEqual({ ...leg, mist: null });
    const still = ({ flow, disc, ...gas }: momentum.FlightMist) => ({
      ...gas,
      ...(disc && { disc: { ...disc, rounds: null } }),
    });
    expect(real.mist!.map(still)).toEqual(leg.mist!.map(still));
    // 1.41 times an orbit's speed, and what the star itself does.
    const own = [17, 35];
    const limit = (at: Place, t: number): number =>
      Math.max(
        ...leg.pulls!.map((star, i) => {
          const middle = map.placeAt(star, t, [0, 0, 0]);
          const far = Math.hypot(at.x - middle[0], at.y - middle[1], at.z - middle[2]);
          return Math.sqrt((2 * star.pull * star.near ** 2) / Math.max(far, star.near)) + own[i]!;
        }),
      );
    for (const gas of real.mist!) {
      const speedAt = (at: Place): number => Math.hypot(...momentum.gasAt([gas], at)!.flow);
      const spots: Place[] = [];
      gas.tube?.line.slice(1).forEach((to, i) => {
        const from = gas.tube!.line[i]!;
        for (let share = 0; share <= 1; share += 0.1)
          spots.push({
            x: from.x + (to.x - from.x) * share,
            y: from.y + (to.y - from.y) * share,
            z: from.z + (to.z - from.z) * share,
          });
      });
      if (gas.disc)
        for (const share of [0, 0.1, 0.3, 0.6, 0.9])
          for (const side of [1, -1]) {
            const { x, y, z, outer } = gas.disc;
            spots.push({ x, y: y + side * share * outer, z });
          }
      // A few hundredths for the places between those that are given.
      // What falls stands where the stars are early in the flight.
      for (const spot of spots)
        for (const t of gas.flow?.[0] === 0 ? [5] : [0, 10, 20, 30])
          expect(speedAt(spot)).toBeLessThan(1.05 * limit(spot, t));
    }
  });

  it('lets that gas fall onto the small star at 140 to 160 cu/s', () => {
    const star = where(small, 5);
    const ends = makePair({ hasTrueGas: true }).mist!.flatMap(({ tube, flow }) => {
      const end = tube?.line.at(-1);
      return end && apart(end, star) < small.radius + 50 ? [flow!.at(-1)!] : [];
    });
    expect(ends).toHaveLength(1);
    expect(ends[0]).toBeGreaterThan(140);
    expect(ends[0]).toBeLessThan(160);
  });

  it('has a few big rocks to find the way by, off the road and clear of each other', () => {
    expect(new Set(giants.map((g) => g.kind)).size).toBe(3);
    expect(giants.flatMap((g) => g.rocks)).toEqual(
      rocks.flatMap((rock, i) => (i < 2 || rock.of !== undefined ? [] : [i])),
    );
    for (const { rocks: own } of giants)
      for (const i of own) {
        const rock = rocks[i]!;
        expect(momentum.gasAt(leg.mist!, rock)).toBeNull();
        expect(apart(rock, gate)).toBeGreaterThan(rock.radius + gate.radius + 100);
        rocks.forEach((other, k) => {
          for (const t of [0, 30, 60])
            if (!own.includes(k))
              expect(apart(rock, where(other, t))).toBeGreaterThan(rock.radius + other.radius + 50);
        });
      }
  });
});
