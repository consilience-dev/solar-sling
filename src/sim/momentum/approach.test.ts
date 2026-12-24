import { describe, expect, it } from 'vitest';
import { makeRng } from '@/core/prng';
import {
  type Approach,
  approachTo,
  createFlight,
  FLIGHT_TUNING,
  type Flight,
  idle,
  stepFlight,
} from './index';

const STEP_SECONDS = 1 / 120;

type Gate = Flight['leg']['gates'][number];
type Three = [number, number, number];

const WIDE: [number, number] = [-1e5, 1e5];
const dot = (a: Readonly<Three>, b: Readonly<Three>): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scaled = (a: Readonly<Three>, f: number): Three => [a[0] * f, a[1] * f, a[2] * f];
const length = (a: Readonly<Three>): number => Math.sqrt(dot(a, a));
const unit = (a: Readonly<Three>): Three => scaled(a, 1 / length(a));

/** A ship flying along its nose in empty space, so that hands off it crosses z = 0 in `seconds`, `miss` cu off. */
function coming(
  keelBite: number,
  speed: number,
  seconds: number,
  miss: number,
  round = 0,
  side = 0,
) {
  const bounds = { x: WIDE, y: WIDE, z: WIDE };
  const destination = { x: 0, y: 0, z: 9e4, radius: 1, name: '' };
  const leg = {
    seed: 0,
    length: 100,
    rocks: [],
    wisps: [],
    orbs: [],
    gates: [],
    destination,
    bounds,
  };
  const s = createFlight(leg, 0.8, { ...FLIGHT_TUNING, keelBite });
  const [vx, vz] = [speed * Math.sin(side), speed * Math.cos(side)];
  return Object.assign(s, {
    x: miss * Math.cos(round) - vx * seconds,
    y: miss * Math.sin(round),
    z: -vz * seconds,
    vx,
    vz,
    nose: [Math.sin(side), 0, Math.cos(side)],
    right: [Math.cos(side), 0, -Math.sin(side)],
  });
}

const ringOf = (radius: number): Gate => ({ x: 0, y: 0, z: 0, radius });

/** Turns at once for the ring and flies on: on the keel by its nose alone, without one by its engine. */
function makesIt(s: Flight, { x, y, z, radius }: Gate): boolean {
  const hasKeel = s.tuning.keelBite > 0;
  const AIMED = 0.9;
  for (let i = 0; i < 6 / STEP_SECONDS; i++) {
    const to = unit([x - s.x, y - s.y, z - s.z]);
    const v: Three = [s.vx, s.vy, s.vz];
    const going = unit(v);
    const [a, b, c] = scaled(to, dot(v, to));
    const want = unit([a - v[0], b - v[1], c - v[2]]);
    const [ahead, above, beside] = [dot(want, s.nose), dot(want, s.up), dot(want, s.right)];
    // With a keel the stick says how far the nose leads the way.
    const lead: Three = [to[0] - going[0], to[1] - going[1], to[2] - going[2]];
    // Behind the ship the stick goes right over.
    const more = ahead < 0 ? 1 / Math.max(0.05, Math.hypot(above, beside)) : 1;
    const before = s.z;
    const hands = {
      pitch: hasKeel ? 8 * dot(lead, s.up) : 5 * above * more - 0.9 * s.pitchRate,
      yaw: hasKeel ? 8 * dot(lead, s.right) : 5 * beside * more - 0.9 * s.yawRate,
      thrust: !hasKeel && ahead > AIMED,
    };
    stepFlight(s, { ...idle(), ...hands }, STEP_SECONDS);
    if ((before - z) * (s.z - z) <= 0) return Math.hypot(s.x - x, s.y - y) < radius;
  }
  return false;
}

describe('the approach to a ring', () => {
  it('is on line when hands off lead through it, too fast when nothing does, and else a matter of steering', () => {
    const said = (seconds: number, miss: number): Approach | null =>
      approachTo(coming(300, 300, seconds, miss), ringOf(50));
    expect(said(2, 40)).toBe('line');
    expect(said(2, 200)).toBe('steer');
    expect(said(0.5, 200)).toBe('fast');
  });

  it('says nothing of a ring that the ship leaves behind', () => {
    expect(approachTo(coming(300, 300, -1, 0), ringOf(50))).toBeNull();
  });

  it('does not warn of a ring dead ahead that is still too far off to say', () => {
    expect(approachTo(coming(0, 160, 14, 0), ringOf(45))).toBe('line');
    expect(approachTo(coming(0, 160, 40, 0), ringOf(45))).toBeNull();
    expect(approachTo(coming(0, 160, 5000, 0), ringOf(45))).toBeNull();
  });

  it('sees farther than the way that it is given', () => {
    expect(approachTo(coming(300, 160, 6, 0), ringOf(50))).toBe('line');
    expect(approachTo(coming(300, 160, 6, 90), ringOf(50))).toBe('steer');
  });

  it.each([300, 0])('is right nine times in ten about whoever turns at once, keel %s', (keel) => {
    const rng = makeRng(3);
    let [right, asked] = [0, 0];
    while (asked < 400) {
      const s = coming(
        keel,
        rng.range(120, 600),
        rng.range(0.3, 3.5),
        rng.range(0, 500),
        rng.range(0, 2 * Math.PI),
        rng.range(-0.4, 0.4),
      );
      const ring = ringOf(rng.range(40, 70));
      const says = approachTo(s, ring);
      // The ones on line would only make it look better.
      if (says === 'line') continue;
      asked += 1;
      if ((says === 'steer') === makesIt(s, ring)) right += 1;
    }
    expect(right / asked).toBeGreaterThanOrEqual(0.9);
  });
});
