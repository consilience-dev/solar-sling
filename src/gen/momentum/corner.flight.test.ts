import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeCorner } from './corner';

const SLOW = 120_000;
/** The ship as it is with its keel folded for good. The page offers both, and this course has to work for both. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0 };
const ENTRY_W = 0.8;
/** Every simulated pilot stays below this, cu/s: the engine's own limit is 600. */
const TOO_FAST = 600;

type Vec = [x: number, y: number, z: number];

const { carefulPilot, casualPilot, firstTimer, idle } = momentum;
const handsOff = (): momentum.Pilot => () => idle();
const leg = makeCorner();
const { landmark: star } = leg;

/** Where the ship is, seen from the star. */
const fromStar = (s: momentum.Flight): Vec => [s.x - star.x, s.y - star.y, s.z - star.z];
const size = ([x, y, z]: Vec): number => Math.sqrt(x * x + y * y + z * z);

interface Lane {
  /** How far from the star it goes round, cu, and how fast it would like to, cu/s. */
  out: number;
  speed: number;
  /** It goes round until the ship is this far behind the star's shoulder (z over x), then leaves for ring 4. */
  leave: number;
  /** How far toward the star it goes through ring 2, cu. */
  inside: number;
  /** When it fires its boosts, s. */
  boosts?: number[];
}

/**
 * Somebody who knows the track: holds a distance from the star with the engine, and lets the gas do the rest.
 * It knows the star's pull and works against it, and learns of the gas only by being off its speed.
 */
function lanePilot({ out, speed, leave, inside, boosts = [] }: Lane): momentum.Pilot {
  let fired = 0;
  return (s) => {
    const next = s.leg.gates.findIndex((_, i) => s.gateTaken[i] === 0);
    const ring = s.leg.gates[next] ?? s.leg.destination;
    const [x, y, z] = fromStar(s);
    const far = size([x, 0, z]);
    const isRound = next === 2 || (next === 3 && z > leave * x);
    let way: Vec = [ring.x - s.x + (next === 1 ? inside : 0), ring.y - s.y, ring.z - s.z];
    if (isRound) {
      const back = Math.max(-1, Math.min(1, (out - far) / 80));
      way = [(z + back * x) / far, -y / 90, (-x + back * z) / far];
    }
    const long = size(way);
    const pull = s.leg.pulls![0]!;
    const fall = pull.pull * Math.min(1, (pull.near / size([x, y, z])) ** 2);
    // What keeps it on the circle, less what the star does for it.
    const hold = (isRound ? (speed * speed) / far : 0) - fall;
    const want = [s.vx, s.vy, s.vz].map((v, i) => ((way[i]! / long) * speed - v) * 3) as Vec;
    const hands = steer(s, [want[0] - (hold * x) / far, want[1], want[2] - (hold * z) / far]);
    if (fired >= boosts.length || s.seconds < boosts[fired]!) return hands;
    fired += 1;
    return { ...hands, boost: true };
  };
}

/** Turns the nose along a push, and thrusts once it points there. */
function steer(s: momentum.Flight, way: Vec): momentum.FlightInput {
  const long = size(way);
  const along = (axis: readonly number[]) =>
    (way[0] * axis[0]! + way[1] * axis[1]! + way[2] * axis[2]!) / long;
  const ahead = along(s.nose);
  const above = along(s.up);
  const beside = along(s.right);
  const reach = ahead < 0 ? 1 / Math.max(0.05, size([above, beside, 0])) : 1;
  return {
    ...idle(),
    pitch: 5 * above * reach - 0.9 * s.pitchRate,
    yaw: 5 * beside * reach - 0.9 * s.yawRate,
    thrust: ahead > 0.9,
  };
}

const INNER: Lane = { out: 140, speed: 270, leave: 1, inside: 55 };
/** The kicks go into ring 1, down the river's end and out through ring 4. */
const BOOSTED: Lane = { ...INNER, speed: 340, boosts: [1, 7, 10.6] };
const SHELF: Lane = { out: 320, speed: 230, leave: 1, inside: 0 };

/** Flies the corner and keeps what the track is measured by. `aside` moves the start, cu. */
function fly(pilot: momentum.Pilot, aside: [number, number] = [0, 0], seconds = 200) {
  const s = momentum.createFlight(leg, ENTRY_W, { ...FREE, startFuel: 100 });
  s.x += aside[0];
  s.y += aside[1];
  let top = 0;
  const starHits: number[] = [];
  while (s.outcome === null && s.seconds < seconds) {
    momentum.stepFlight(s, pilot(s), DT);
    top = Math.max(top, size([s.vx, s.vy, s.vz]));
    for (const e of s.events)
      if (e.type === 'hit' && e.index === star.rock) starHits.push(s.seconds);
  }
  const soonest = Math.min(...starHits.slice(1).map((t, i) => t - starHits[i]!));
  return { s, top, starHits, soonest, isThere: s.outcome === 'arrived' };
}

/** The same pilot from 25 places round the start, as nobody holds the ship quite the same way twice. */
const flights = (make: () => momentum.Pilot, seconds?: number) =>
  [-40, -20, 0, 20, 40].flatMap((x) =>
    [-40, -20, 0, 20, 40].map((y) => fly(make(), [x, y], seconds)),
  );
const middle = (times: number[]) => times.sort((a, b) => a - b)[Math.floor(times.length / 2)]!;
const time = (all: ReturnType<typeof fly>[]) => middle(all.map(({ s }) => s.seconds));

describe('flying the corner', () => {
  it('carries somebody who has never flown to the gate', { timeout: SLOW }, () => {
    const all = flights(() => firstTimer());
    const good = all.filter(
      ({ s, isThere }) => isThere && s.gates >= 3 && s.seconds < 2 * leg.par,
    ).length;
    console.log(`first-timer: ${good} of 25 arrive, ${time(all).toFixed(1)} s`);
    expect(good).toBeGreaterThanOrEqual(20);
    // The star throws a ship clear: it is never hit again before it could do something about it.
    for (const { soonest } of all) expect(soonest).toBeGreaterThan(3);
  });

  it('keeps the first-timer slow enough in the river to turn', () => {
    const { top } = fly(firstTimer(), [0, 0], 5);
    expect(top).toBeLessThan(200);
  });

  it('takes a ship that nobody touches to the shelf, unhurt', { timeout: SLOW }, () => {
    for (const { s, starHits } of flights(handsOff, 40)) {
      expect(starHits).toEqual([]);
      expect(s.hits).toBe(0);
      const out = size(fromStar(s));
      expect(out).toBeGreaterThan(260);
      expect(out).toBeLessThan(340);
    }
  });

  it('carries somebody who coasts and corrects late to the gate', { timeout: SLOW }, () => {
    const all = flights(() => casualPilot());
    const good = all.filter(({ s, isThere }) => isThere && s.gates >= 3).length;
    console.log(`late pilot: ${good} of 25 arrive, ${time(all).toFixed(1)} s`);
    expect(good).toBeGreaterThanOrEqual(20);
  });

  it('carries a ship from near the star back to the shelf', () => {
    for (const out of [120, 150, 180, 210, 240]) {
      for (let i = 0; i < 8; i++) {
        const x = Math.cos((i * Math.PI) / 4);
        const z = Math.sin((i * Math.PI) / 4);
        const s = momentum.createFlight(leg, ENTRY_W, FREE);
        Object.assign(s, { x: star.x + out * x, y: star.y, z: star.z + out * z });
        // At the speed of the gas there, which is at least this.
        Object.assign(s, { vx: 190 * z, vy: 0, vz: -190 * x });
        while (s.seconds < 8 && size(fromStar(s)) < 265) momentum.stepFlight(s, idle(), DT);
        expect(s.seconds, `from ${out} cu, ${i} eighths round`).toBeLessThan(8);
        expect(s.hits).toBe(0);
      }
    }
  });

  it('has no trap: whoever lets go and then points and pushes still gets out', {
    timeout: SLOW,
  }, () => {
    for (let wait = 8; wait < 44; wait += 0.5) {
      const pilot = firstTimer();
      const { s, starHits, isThere } = fly((f) => (f.seconds < wait ? idle() : pilot(f)));
      expect(isThere, `after ${wait} s`).toBe(true);
      expect(s.gates).toBeGreaterThanOrEqual(3);
      expect(starHits.length).toBeLessThanOrEqual(1);
    }
  });

  it('pays for the lane near the star', { timeout: SLOW }, () => {
    const inner = fly(lanePilot(INNER));
    const shelf = fly(lanePilot(SHELF));
    console.log(
      `inner lane ${inner.s.seconds.toFixed(1)} s, shelf ${shelf.s.seconds.toFixed(1)} s`,
    );
    for (const { s, isThere } of [inner, shelf]) {
      expect(isThere).toBe(true);
      expect(s.gates).toBe(4);
      expect(s.hits).toBe(0);
    }
    expect(shelf.s.seconds - inner.s.seconds).toBeGreaterThan(1.5);
  });

  it('sets pilots of different skill well apart', { timeout: SLOW }, () => {
    const careful = flights(() => carefulPilot({ dodges: false }));
    const stall = flights(() => firstTimer('stall'));
    const inner = fly(lanePilot(INNER));
    const boosted = fly(lanePilot(BOOSTED));
    const times = [boosted.s.seconds, inner.s.seconds, time(stall), time(careful)];
    console.log(`boosted, inner, stall, careful: ${times.map((t) => t.toFixed(1)).join(', ')} s`);
    for (const { s, isThere, top } of [inner, boosted, ...stall, ...careful]) {
      expect(isThere).toBe(true);
      expect(s.gates).toBe(4);
      expect(s.hits).toBe(0);
      expect(top).toBeLessThan(TOO_FAST);
    }
    // Par is the careful pilot's time and a quarter more.
    expect(leg.par / time(careful)).toBeCloseTo(1.25, 1);
    for (let i = 1; i < times.length; i++) expect(times[i]! / times[i - 1]!).toBeGreaterThan(1.1);
  });
});
