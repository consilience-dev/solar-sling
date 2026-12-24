import { describe, expect, it } from 'vitest';
import { SHIP_RADIUS_CU } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeStraight } from './straight';

type Vec = [x: number, y: number, z: number];

const leg = makeStraight();
const { destination, gates, giants, rocks } = leg;
/** The ship as everybody flies it: it has no keel. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0, startFuel: 100 };
const STARTS = [-40, -20, 0, 20, 40].flatMap((x) => [-40, 0, 40].map((y) => [x, y] as const));

const at = (p: { x: number; y: number; z: number }): Vec => [p.x, p.y, p.z];
const plus = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: Readonly<Vec>, b: Readonly<Vec>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: Vec): number => Math.hypot(...a);
const unit = (a: Vec): Vec => plus([0, 0, 0], a, 1 / (size(a) || 1));
const middle = (all: number[]): number => all.toSorted((a, b) => a - b)[all.length >> 1]!;

const stops = [[0, 0, 0] as Vec, ...[...gates, destination].map(at)];
/** The way: from each stop to the next, bent as the rings face. */
const line = stops.slice(1).flatMap((to, i) => {
  const from = stops[i]!;
  const [a, b] = [
    i ? gates[i - 1]!.normal : [0, 0, 1],
    [...gates, destination][i]!.normal,
  ] as Vec[];
  const far = size(plus(to, from, -1));
  return Array.from({ length: 50 }, (_, k): Vec => {
    const t = k / 50;
    const [h1, h2] = [t * (1 - t) * (1 - t) * far, -t * t * (1 - t) * far];
    const straight = plus(from, plus(to, from, -1), t * t * (3 - 2 * t));
    return plus(plus(straight, a!, h1), b!, h2);
  });
});

/** Never lets go of the engine. It looks at the ring or wisp nearest to `AHEAD` in front, as a new pilot is told to. */
const AHEAD = 450;
const marks = [...gates, destination, ...leg.wisps].map(at);
function heldDown(): momentum.Pilot {
  return (s) => {
    const way = unit([s.vx, s.vy, s.vz]);
    const ahead = marks
      .map((mark) => plus(mark, at(s), -1))
      .filter((to) => size(to) > AHEAD && dot(to, way) > 0)
      .toSorted((a, b) => size(a) - size(b));
    const want = unit(ahead[0] ?? plus(at(destination), at(s), -1));
    // Past the mark by twice as much as the ship is off its way to it.
    const to = unit(plus(want, plus(want, way, -1), 2));
    return {
      ...momentum.idle(),
      pitch: 5 * dot(to, s.up) - 0.9 * s.pitchRate,
      yaw: 5 * dot(to, s.right) - 0.9 * s.yawRate,
      thrust: true,
    };
  };
}

function flyAll(makePilot: () => momentum.Pilot) {
  const flights = STARTS.map(([x, y]) => {
    const s = momentum.createFlight(leg, 0.8, { ...FREE });
    Object.assign(s, { x, y });
    const pilot = makePilot();
    let top = 0;
    while (s.outcome === null && s.seconds < 100) {
      momentum.stepFlight(s, pilot(s), 1 / 120);
      top = Math.max(top, Math.hypot(s.vx, s.vy, s.vz));
    }
    return {
      arrived: s.outcome === 'arrived',
      rings: s.gates,
      hits: s.hits,
      seconds: s.seconds,
      top,
    };
  });
  return { flights, seconds: middle(flights.map((f) => f.seconds)) };
}

describe('makeStraight', () => {
  it('is the same every time, and plain data', () => {
    expect(makeStraight()).toEqual(leg);
    expect(JSON.parse(JSON.stringify(leg))).toEqual(leg);
    expect(leg).not.toHaveProperty('mist');
    expect(leg.isSafe).toBe(true);
  });

  it('has six rings on a bend no tighter than 3,000 cu', () => {
    expect(gates).toHaveLength(6);
    const all = [...gates, destination];
    for (let i = 1; i < all.length; i++) {
      const far = size(plus(at(all[i]!), at(all[i - 1]!), -1));
      const turn = Math.acos(Math.min(1, dot(all[i]!.normal, all[i - 1]!.normal)));
      expect(far / turn).toBeGreaterThan(3000);
      expect(turn).toBeGreaterThan(0.05);
    }
  });

  it.each([0.5, 1, 2])(
    'keeps rocks 60 cu off the way, and giants 300, at density %f',
    (density) => {
      const map = makeStraight(density);
      const own = new Set(map.giants.flatMap((g) => g.rocks));
      map.rocks.forEach((rock, i) => {
        const off = Math.min(...line.map((p) => size(plus(p, at(rock), -1)))) - rock.radius;
        expect(off).toBeGreaterThan(own.has(i) ? 300 : 60 + SHIP_RADIUS_CU);
      });
    },
  );

  it('has no giant straight behind a ring, as seen from the one before', () => {
    for (let i = 1; i < stops.length; i++) {
      const [from, ring] = [stops[i - 1]!, [...gates, destination][i - 1]!];
      const way = plus(at(ring), from, -1);
      for (const { rocks: balls } of giants)
        for (const ball of balls.map((b) => rocks[b]!)) {
          const to = plus(at(ball), from, -1);
          if (size(to) < size(way) || dot(to, way) < 0) continue;
          const angle = Math.acos(dot(unit(to), unit(way)));
          expect(angle).toBeGreaterThan((ball.radius + 20) / size(to) + ring.radius / size(way));
        }
    }
  });

  it('lets a ship that never lets go of the engine reach full speed and take every ring', () => {
    const { flights, seconds } = flyAll(heldDown);
    for (const f of flights) {
      expect(f).toMatchObject({ arrived: true, rings: 6, hits: 0 });
      expect(f.top).toBeGreaterThan(595);
    }
    expect(seconds).toBeLessThan(16);
  });

  it('lets a slow and late pilot arrive unhurt', () => {
    const { flights } = flyAll(() => momentum.casualPilot());
    for (const f of flights) expect(f).toMatchObject({ arrived: true, hits: 0 });
  });
});
