import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { noHands } from '../controls/input';
import {
  bodyIn,
  type Choices,
  ENGINE,
  flightAt,
  heatAfter,
  isStarInReach,
  keepUp,
  MAP,
  pullShare,
  retune,
  roomOf,
  SEEN_MAP,
  SPOTS,
  STAR,
  speedOf,
  TOP_SPEED,
} from './rules';

const USUAL: Choices = { topSpeed: TOP_SPEED.usual, engine: ENGINE.usual, isLong: false };
const [SPACE, BESIDE, STATION, ROCKS, HULL] = SPOTS;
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

describe('the practice map', () => {
  it('has no gas, no wind and no goal in sight', () => {
    expect(SEEN_MAP.gates).toHaveLength(0);
    expect(SEEN_MAP.mist ?? []).toHaveLength(0);
    expect(flightAt(SPACE!, USUAL).leg.gates).toHaveLength(1);
  });

  it('never ends', () => {
    const s = flightAt(SPACE!, USUAL);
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

  it('flies past the star within its reach, and a held sling circles it for as long as it is held', () => {
    const s = flightAt(BESIDE!, USUAL);
    let waited = 0;
    while (!isStarInReach(s) && waited++ < 600) fly(s, 1 / 120);
    expect(waited).toBeLessThan(240);
    fly(s, 20, { sling: true });
    expect(s.hold).not.toBeNull();
    fly(s, 0.2);
    expect(s.hold).toBeNull();
    fly(s, 3);
    expect(Math.hypot(s.x - STAR.x, s.z - STAR.z)).toBeGreaterThan(700);
  });

  it('touches down on the hull and glides with no hands', () => {
    const told = fly(flightAt(HULL!, USUAL), 4).map(({ type }) => type);
    expect(told).toContain('glide');
    expect(told).not.toContain('hit');
  });
});

describe('the rules in the panel', () => {
  it('brings a ship down to a lower top speed and leaves its way', () => {
    const s = flightAt({ ...SPACE!, speed: 600 }, USUAL);
    const way = s.vx / s.vz;
    retune(s, { ...USUAL, topSpeed: 200 });
    expect(speedOf(s)).toBeCloseTo(200);
    expect(s.vx / s.vz).toBeCloseTo(way);
    // Longer, and the pull of the star would add its own, which no top speed holds back.
    fly(s, 1, { thrust: 1 });
    expect(speedOf(s)).toBeLessThan(210);
  });

  it('goes to the long sling and back', () => {
    const s = flightAt(SPACE!, USUAL);
    const quick = { ...s.tuning };
    retune(s, { ...USUAL, isLong: true });
    expect(s.tuning.slingLong).toBe(true);
    retune(s, USUAL);
    expect(s.tuning).toEqual(quick);
  });
});

describe('what the page says', () => {
  it('feels the star near it, and hardly at the start', () => {
    const near = flightAt(BESIDE!, USUAL);
    fly(near, 2.5);
    expect(pullShare(near)).toBeGreaterThan(0.1);
    expect(pullShare(flightAt(SPACE!, USUAL))).toBeLessThan(0.05);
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
    const s = flightAt({ ...SPACE!, way: [0, 0, 1], speed: 300 }, USUAL);
    expect(heatOf(s, 10)).toBe(1);
    expect(Math.hypot(s.x - STAR.x, s.y - STAR.y, s.z - STAR.z)).toBeLessThan(STAR.radius + 90);
  });

  it('glows on a ship that circles the star, without burning it', () => {
    const s = flightAt(BESIDE!, USUAL);
    fly(s, 1.3);
    const heat = heatOf(s, 25, { sling: true });
    expect(s.hold).not.toBeNull();
    expect(heat).toBeGreaterThan(0.3);
    expect(heat).toBeLessThan(0.85);
  });

  it('does not reach the other places', () => {
    for (const spot of [SPACE!, STATION!, ROCKS!, HULL!])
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

  it('can be held with the settings that the page suggests', () => {
    const [near, far] = circle({ ...USUAL, topSpeed: 200, engine: 300 }, 150, 30);
    expect(near).toBeGreaterThan(MAP.station.radius + 40);
    expect(far).toBeLessThan(700);
  });

  it('cannot be held at the top speed of today with the engine of today', () => {
    const [, far] = circle(USUAL, TOP_SPEED.usual, 6);
    expect(far).toBeGreaterThan(1500);
  });
});

describe('what the camera takes hold of', () => {
  it('is what stands in the middle of the picture', () => {
    const s = flightAt(SPACE!, USUAL);
    expect(bodyIn(s, [0, 0, 1])?.name).toBe('the star');
    expect(bodyIn(s, [0, 0, -1])?.name).toBe('the station');
    expect(bodyIn(s, [0, 1, 0])).toBeNull();
  });
});
