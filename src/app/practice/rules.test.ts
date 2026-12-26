import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { noHands } from '../controls/input';
import {
  bendSwing,
  bodyIn,
  type Choices,
  driveFar,
  ENGINE,
  flightAt,
  followWay,
  heatAfter,
  isStarInReach,
  keepUp,
  levelOut,
  MAP,
  pullShare,
  retune,
  roomOf,
  SEEN_MAP,
  SPOTS,
  type Spot,
  STAR,
  speedOf,
  TOP_SPEED,
} from './rules';

const USUAL: Choices = { topSpeed: TOP_SPEED.usual, engine: ENGINE.usual, isLong: false };
const [STATION, UP_TO, HULL, ROCKS, TO_STAR, OVER] = SPOTS;
const RACE: Choices = { ...USUAL, topSpeed: TOP_SPEED.race, engine: ENGINE.race };
type Hands = Partial<momentum.FlightInput>;

function fly(s: momentum.Flight, seconds: number, hands: Hands = {}) {
  const told: momentum.FlightEvent[] = [];
  const input = { ...noHands(), ...hands };
  for (let i = 0; i < seconds * 120; i++) {
    momentum.stepFlight(s, input, 1 / 120);
    keepUp(s);
    told.push(...s.events);
  }
  return told;
}

const gapOf = (s: momentum.Flight) =>
  Math.hypot(s.x - STAR.x, s.y - STAR.y, s.z - STAR.z) - STAR.radius;
const alongWay = (s: momentum.Flight) =>
  (s.nose[0] * s.vx + s.nose[1] * s.vy + s.nose[2] * s.vz) / speedOf(s);

describe('the practice map', () => {
  it('has no gas, no wind and no goal in sight', () => {
    expect(SEEN_MAP.gates).toHaveLength(0);
    expect(SEEN_MAP.mist ?? []).toHaveLength(0);
    expect(flightAt(STATION!, USUAL).leg.gates).toHaveLength(1);
  });

  it('never ends', () => {
    const s = flightAt(STATION!, USUAL);
    fly(s, 60, { thrust: 1 });
    expect(s.outcome).toBeNull();
  });
});

describe('the places', () => {
  it.each(SPOTS.map((spot) => [spot.name, spot] as const))('%s starts clear', (_, spot) => {
    const s = flightAt(spot, USUAL);
    expect(roomOf(s)).toBeGreaterThan(40);
    expect(speedOf(s)).toBeCloseTo(spot.speed);
    expect(fly(s, 1).filter(({ type }) => type === 'hit')).toEqual([]);
  });

  it('has the station ahead at the very start, large enough to see and with nothing before it', () => {
    const s = flightAt(STATION!, USUAL);
    const { x, y, z, radius } = MAP.station;
    const to = [x - s.x, y - s.y, z - s.z];
    const away = Math.hypot(...to);
    const off = Math.acos(to.reduce((sum, v, i) => sum + v * s.nose[i]!, 0) / away);
    expect(off).toBeLessThan(0.25);
    expect(radius / away).toBeGreaterThan(0.12);
  });

  it('is slow in the close-up place, where a ship crosses from thing to thing in seconds', () => {
    for (const spot of [STATION!, UP_TO!, HULL!, ROCKS!])
      expect(spot.speed).toBeLessThanOrEqual(TOP_SPEED.usual);
    expect(gapOf(flightAt(STATION!, USUAL))).toBeGreaterThan(50_000);
  });

  it('holds the star on the sling low over it for as long as it is held', () => {
    const s = flightAt(OVER!, USUAL);
    expect(isStarInReach(s)).toBe(true);
    fly(s, 20, { sling: true });
    expect(s.hold).not.toBeNull();
    fly(s, 0.2);
    expect(s.hold).toBeNull();
  });

  it('touches down on the hull and glides with no hands', () => {
    const told = fly(flightAt(HULL!, USUAL), 4).map(({ type }) => type);
    expect(told).toContain('glide');
    expect(told).not.toContain('hit');
  });
});

describe('the rules in the panel', () => {
  it('brings a ship down to a lower top speed and leaves its way', () => {
    const s = flightAt({ ...STATION!, speed: 600 }, RACE);
    const way = s.vx / s.vz;
    retune(s, { ...USUAL, topSpeed: 200 });
    expect(speedOf(s)).toBeCloseTo(200);
    expect(s.vx / s.vz).toBeCloseTo(way);
    fly(s, 1, { thrust: 1 });
    expect(speedOf(s)).toBeLessThan(210);
  });

  it('goes to the long sling and back', () => {
    const s = flightAt(STATION!, USUAL);
    const quick = { ...s.tuning };
    retune(s, { ...USUAL, isLong: true });
    expect(s.tuning.slingLong).toBe(true);
    retune(s, USUAL);
    expect(s.tuning).toEqual(quick);
  });
});

describe('what the page says', () => {
  it('feels the star near it, and not at the start', () => {
    expect(pullShare(flightAt(OVER!, USUAL))).toBeGreaterThan(0.1);
    expect(pullShare(flightAt(STATION!, USUAL))).toBe(0);
  });
});

describe('the drive to the star', () => {
  function drive(slowsDown: boolean, seconds: number) {
    const s = flightAt(TO_STAR!, USUAL);
    let [fastest, low, waited] = [0, 0, 0];
    while (gapOf(s) > 1000 && waited < seconds) {
      driveFar(s, slowsDown, 1 / 120);
      fly(s, 1 / 120, { thrust: 1 });
      fastest = Math.max(fastest, speedOf(s));
      low = speedOf(s);
      waited += 1 / 120;
    }
    return { fastest, low, waited };
  }

  it('is very fast far out, slow near the star, and there in well under a minute', () => {
    const { fastest, low, waited } = drive(true, 60);
    expect(fastest).toBeGreaterThan(8000);
    expect(low).toBeLessThan(1500);
    expect(waited).toBeGreaterThan(8);
    expect(waited).toBeLessThan(40);
  });

  it('keeps one speed when the slowing is off', () => {
    const { fastest, low } = drive(false, 60);
    expect(low).toBeGreaterThan(5000);
    expect(fastest).toBeLessThan(6600);
  });
});

describe('what the ship does by itself', () => {
  it('turns its nose to the way it flies', () => {
    const s = flightAt(STATION!, USUAL);
    [s.vx, s.vy, s.vz] = [-150, 0, -20];
    expect(alongWay(s)).toBeLessThan(0);
    for (let i = 0; i < 120; i++) {
      followWay(s, 1 / 120);
      fly(s, 1 / 120);
    }
    expect(alongWay(s)).toBeGreaterThan(0.98);
  });

  it('bends the swing where the stick points, up and down too, however the ship is rolled', () => {
    for (const roll of [0, 0.8, 2, Math.PI]) {
      const s = flightAt({ ...STATION!, speed: 200 }, USUAL);
      const [c, n] = [Math.cos(roll), Math.sin(roll)];
      s.up.splice(0, 3, -n, c, 0);
      s.right.splice(0, 3, c, n, 0);
      // The nose leans to the right, so there the hook goes.
      fly(s, 0.15, { yaw: 1 });
      fly(s, 1 / 120, { sling: true });
      expect(s.sling).not.toBeNull();
      const { x, y, z } = s.sling!;
      const up = [...s.up];
      const flat = structuredClone(s);
      fly(flat, 0.3, { sling: true });
      const speed = speedOf(flat);
      for (let i = 0; i < 36; i++) {
        bendSwing(s, { pitch: 1, yaw: 0 }, 1 / 120);
        followWay(s, 1 / 120);
        fly(s, 1 / 120, { sling: true });
      }
      const climbs = (s.vx * up[0]! + s.vy * up[1]! + s.vz * up[2]!) / speed;
      expect(climbs).toBeGreaterThan(0.5);
      expect(speedOf(s)).toBeCloseTo(speed, 0);
      expect(Math.hypot(s.x - x, s.y - y, s.z - z) - 120).toBeLessThan(2);
      expect(alongWay(s)).toBeGreaterThan(0.9);
    }
  });

  it('throws the line over the roof when it flies straight ahead, as there is no goal', () => {
    const s = flightAt(STATION!, USUAL);
    fly(s, 1 / 120, { sling: true });
    const to = [s.sling!.x - s.x, s.sling!.y - s.y, s.sling!.z - s.z];
    expect(to.reduce((sum, v, i) => sum + v * s.up[i]!, 0) / 120).toBeGreaterThan(0.95);
  });

  it('rolls its belly to the hull near it, from either side, and leaves the nose', () => {
    for (const side of [1, -1]) {
      const { x, y, z } = MAP.surfaces[0]!;
      const s = flightAt({ ...HULL!, at: [x, y + 200 * side, z], way: [0, 0, 1] }, USUAL);
      [s.vx, s.vy, s.vz] = [0, 0, 0];
      const c = Math.cos(2.5);
      const n = Math.sin(2.5);
      s.up.splice(0, 3, n, side * c, 0);
      s.right.splice(0, 3, side * c, -n, 0);
      for (let i = 0; i < 480; i++) levelOut(s, 1 / 120);
      expect(s.up[1] * side).toBeGreaterThan(0.99);
      expect(s.nose[2]).toBeCloseTo(1);
    }
  });

  it('leaves the ship alone far from the hull', () => {
    const s = flightAt(ROCKS!, USUAL);
    const up = [...s.up];
    levelOut(s, 1 / 120);
    expect(s.up).toEqual(up);
  });
});

describe('the heat of the star', () => {
  /** Flies on until the ship burns up or the time is over. */
  function heatOf(s: momentum.Flight, seconds: number, hands: Hands = {}): number {
    let heat = 0;
    for (let i = 0; i < seconds * 120 && heat < 1; i++) {
      fly(s, 1 / 120, hands);
      heat = heatAfter(heat, s, 1 / 120);
    }
    return heat;
  }

  it('burns up a ship that flies into it, and never throws it back', () => {
    const at: Spot['at'] = [STAR.x, STAR.y, STAR.z - STAR.radius - 2000];
    const s = flightAt({ ...OVER!, at, way: [0, 0, 1] }, USUAL);
    expect(heatOf(s, 10)).toBe(1);
    expect(gapOf(s)).toBeLessThan(110);
  });

  it('glows on a ship that circles the star, without burning it', () => {
    const s = flightAt(OVER!, USUAL);
    const heat = heatOf(s, 25, { sling: true });
    expect(s.hold).not.toBeNull();
    expect(heat).toBeGreaterThan(0.3);
    expect(heat).toBeLessThan(0.95);
  });

  it('does not reach the other places', () => {
    for (const spot of [STATION!, UP_TO!, ROCKS!, HULL!])
      expect(heatAfter(0, flightAt(spot, USUAL), 1)).toBe(0);
  });
});

describe('a circle round the station', () => {
  /** A pilot who keeps the nose on the station and pushes as hard as the curve asks. How near and how far it came. */
  function circle(choices: Choices, speed: number, seconds: number): [number, number] {
    const { x, y, z } = MAP.station;
    const at: [number, number, number] = [x - 330, y, z];
    const s = flightAt({ ...STATION!, at, way: [0, 0, 1], speed }, choices);
    let [near, far] = [Number.POSITIVE_INFINITY, 0];
    for (let i = 0; i < seconds * 120; i++) {
      const to = [x - s.x, y - s.y, z - s.z];
      const away = Math.hypot(...to);
      const along = (v: readonly number[]) => v.reduce((sum, a, k) => sum + a * to[k]!, 0) / away;
      const closing = along([s.vx, s.vy, s.vz]);
      const wants = (speedOf(s) ** 2 - closing ** 2) / away + 0.6 * (away - 330) - 1.2 * closing;
      const isBehind = along(s.nose) < 0;
      const yaw = isBehind ? 1 : Math.max(-1, Math.min(1, 4 * along(s.right)));
      const push = along(s.nose) > 0.7 ? wants / choices.engine : 0;
      fly(s, 1 / 120, { yaw, thrust: Math.max(0, Math.min(1, push)) });
      near = Math.min(near, away);
      far = Math.max(far, away);
    }
    return [near, far];
  }

  it('can be held with the settings that the page starts with', () => {
    const [near, far] = circle(USUAL, 150, 30);
    expect(near).toBeGreaterThan(MAP.station.radius + 40);
    expect(far).toBeLessThan(700);
  });

  it('cannot be held at the top speed of the race with its engine', () => {
    const [, far] = circle(RACE, RACE.topSpeed, 6);
    expect(far).toBeGreaterThan(1500);
  });
});

describe('what the camera takes hold of', () => {
  it('is what stands in the middle of the picture', () => {
    const s = flightAt(STATION!, USUAL);
    const toward = ({ x, y, z }: { x: number; y: number; z: number }): Spot['way'] => {
      const away = Math.hypot(x - s.x, y - s.y, z - s.z);
      return [(x - s.x) / away, (y - s.y) / away, (z - s.z) / away];
    };
    expect(bodyIn(s, toward(STAR))?.name).toBe('the star');
    expect(bodyIn(s, toward(MAP.station))?.name).toBe('the station');
    expect(bodyIn(s, [0, 1, 0])).toBeNull();
  });
});
