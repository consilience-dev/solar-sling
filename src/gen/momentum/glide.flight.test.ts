import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeGlideMap } from './glide';

const SLOW = 120_000;
/** The ship as it is with its keel folded for good. The page offers both, and this course has to work for both. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0 };
const ENTRY_W = 0.8;

type Vec = [x: number, y: number, z: number];
type Flight = momentum.Flight;

const { carefulPilot, casualPilot, idle } = momentum;
const leg = makeGlideMap();
const [SLAB, RUN_UP, HOLLOW, ROOF] = [0, 1, 2, 3];
const slab = leg.surfaces[SLAB]!;
const hollow = leg.surfaces[HOLLOW]!;
const roof = leg.surfaces[ROOF]!;
const third = leg.gates[2]!;
/** The upright axis that the hollow bends round, and the height of its middle. */
const bend = -hollow.bend!;
const axis = { x: hollow.x + hollow.normal[0] * bend, z: hollow.z + hollow.normal[2] * bend };
const mid = hollow.y;

const dot = (a: Readonly<Vec>, b: Readonly<Vec>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: Readonly<Vec>): number => Math.sqrt(dot(a, a));
const speedOf = (s: Flight): number => size([s.vx, s.vy, s.vz]);
const within = (x: number, most: number): number => Math.max(-most, Math.min(most, x));

const UP: Vec = [0, 1, 0];
const DOWN: Vec = [0, -1, 0];
const RIGHT: Vec = [1, 0, 0];
const AHEAD: Vec = [0, 0, 1];
/** From the hollow to its axis: where the roof of a ship points that glides in it. */
const inward = (s: Flight): Vec => {
  const [x, z] = [axis.x - s.x, axis.z - s.z];
  const far = size([x, 0, z]);
  return [x / far, 0, z / far];
};
const round = (s: Flight): Vec => {
  const [x, , z] = inward(s);
  return [-z, 0, x];
};

/** Turns nose and roof where they are wanted. */
function hold(s: Flight, nose: Vec, up: Vec, thrust = false): momentum.FlightInput {
  const long = size(nose);
  const n: Vec = [nose[0] / long, nose[1] / long, nose[2] / long];
  const ahead = dot(n, s.nose);
  const above = dot(n, s.up);
  const beside = dot(n, s.right);
  const reach = ahead < 0 ? 1 / Math.max(0.05, size([above, beside, 0])) : 1;
  return {
    ...idle(),
    pitch: 5 * above * reach - 0.9 * s.pitchRate,
    yaw: 5 * beside * reach - 0.9 * s.yawRate,
    roll: 4 * dot(up, s.right) - 0.5 * s.rollRate,
    thrust: thrust && ahead > 0.95,
  };
}

/** One piece of the way: what the pilot does until it is done. */
interface Piece {
  fly: (s: Flight) => momentum.FlightInput;
  until: (s: Flight) => boolean;
}

/**
 * Somebody who knows the map and flies it at one speed, belly to every surface: down to the slab, over to the
 * wall on the left, round the hollow, and up to the roof on its back. `isPushing` keeps the speed up in a glide.
 */
function glider(speed: number, isPushing: boolean): momentum.Pilot {
  const go = (s: Flight, want: Vec, up: Vec, slack = 3) => {
    const change: Vec = [want[0] - s.vx, want[1] - s.vy, want[2] - s.vz];
    return size(change) > slack ? hold(s, change, up, true) : hold(s, want, up);
  };
  const glide = (s: Flight, way: Vec, up: Vec) => hold(s, way, up, isPushing && speedOf(s) < speed);
  /** On a wall it steers along the wall, to stay at its middle. */
  const along = (s: Flight, way: Vec, up: Vec) => {
    const off = within((mid - s.y) * 0.8, 25) - s.vy;
    if (Math.abs(off) <= 4) return glide(s, way, up);
    return hold(s, [way[0], Math.sign(off) * 0.8, way[2]], up, true);
  };
  const slabEnd = slab.z + slab.length / 2;
  const roofEnd = roof.x + roof.length / 2;
  const pieces: Piece[] = [
    {
      fly: (s) => go(s, [-s.x, -10 - s.y, speed], UP, 6),
      until: (s) => s.z > leg.gates[0]!.z,
    },
    {
      // Down so gently that the field takes the landing.
      fly: (s) => go(s, [0, -28, speed], UP, 5),
      until: (s) => s.gliding === SLAB || s.z > slabEnd - 50,
    },
    { fly: (s) => glide(s, AHEAD, UP), until: (s) => s.z > slabEnd },
    {
      // Climbing back to the middle of the wall, it drifts over to it.
      fly: (s) => {
        const seconds = (axis.z - 150 - s.z) / speed;
        return go(s, [(-70 - s.x) / seconds, within((mid - s.y) * 1.2, 60), speed], RIGHT);
      },
      until: (s) => s.z > leg.gates[1]!.z - 10,
    },
    { fly: (s) => along(s, AHEAD, RIGHT), until: (s) => s.z > axis.z },
    { fly: (s) => along(s, round(s), inward(s)), until: (s) => s.x > axis.x - 5 },
    {
      fly: (s) => go(s, [speed, within(-12 - s.y, 60), within(third.z + 5 - s.z, 60)], DOWN),
      until: (s) => s.x > third.x,
    },
    {
      fly: (s) => go(s, [speed, 30, within((third.z - s.z) * 0.6, 60)], DOWN),
      until: (s) => s.y > -5 && s.vy > 26,
    },
    { fly: (s) => hold(s, RIGHT, DOWN), until: (s) => s.gliding === ROOF || s.x > roofEnd },
    { fly: (s) => glide(s, RIGHT, DOWN), until: (s) => s.x > roofEnd },
    { fly: (s) => go(s, [speed, -20 - s.y, third.z - s.z], UP, 6), until: () => false },
  ];
  let at = 0;
  return (s) => {
    while (pieces[at]!.until(s)) at += 1;
    return pieces[at]!.fly(s);
  };
}

const launch = () => momentum.createFlight(leg, ENTRY_W, { ...FREE, startFuel: 100 });

function fly(pilot: momentum.Pilot, aside: [number, number] = [0, 0], seconds = 200) {
  const s = launch();
  s.x += aside[0];
  s.y += aside[1];
  const glided = new Set<number>();
  let isNear = false;
  while (s.outcome === null && s.seconds < seconds) {
    momentum.stepFlight(s, pilot(s), DT);
    if (s.gliding >= 0) glided.add(s.gliding);
    if (s.fieldPress > 0 || s.bounces > 0) isNear = true;
  }
  return { s, glided, isNear, isThere: s.outcome === 'arrived' };
}

/** A ship already on its way over a surface, with nobody at the engine and the roof held toward `up`. */
function coast(state: Partial<Flight>, up: (s: Flight) => Vec, isOver: (s: Flight) => boolean) {
  const s = launch();
  Object.assign(s, state);
  const before = speedOf(s);
  while (isOver(s) && s.hits === 0 && s.seconds < 20) {
    momentum.stepFlight(s, hold(s, [s.vx, s.vy, s.vz], up(s)), DT);
  }
  return { s, before, after: speedOf(s) };
}

describe('flying the glide map', () => {
  it('lets a pilot who knows nothing of surfaces take every ring without touching one', {
    timeout: SLOW,
  }, () => {
    const times: number[] = [];
    for (const make of [() => carefulPilot({ dodges: false }), () => casualPilot()]) {
      for (const x of [-40, 0, 40]) {
        for (const y of [-40, 0, 40]) {
          const { s, isNear, isThere } = fly(make(), [x, y]);
          expect([isThere, s.gates, s.hits, isNear]).toEqual([true, 3, 0, false]);
          times.push(s.seconds);
        }
      }
    }
    // Par is the careful pilot's time and a quarter more.
    expect(leg.par / times[4]!).toBeCloseTo(1.25, 1);
  });

  it.each([160, 180, 200, 225, 250])('can be glided from end to end at %d cu/s', (speed) => {
    for (const isPushing of [false, true]) {
      const { s, glided, isThere } = fly(glider(speed, isPushing));
      console.log(`${speed} cu/s${isPushing ? ', pushing' : ''}: ${s.seconds.toFixed(1)} s`);
      expect([isThere, s.gates, s.hits]).toEqual([true, 3, 0]);
      expect([...glided]).toEqual(expect.arrayContaining([SLAB, RUN_UP, HOLLOW, ROOF]));
    }
  });

  /** Half a second's flight over the start of the slab, sinking. */
  const land = (vy: number, up: Vec, speed = 200) =>
    coast(
      {
        y: slab.y + 40,
        z: slab.z - slab.length / 2,
        vy,
        vz: speed,
        up: [...up],
        right: [up[1], 0, 0],
      },
      () => up,
      (s) => s.z < slab.z + slab.length / 2,
    );

  it('has a slab that takes a soft landing, bounces a firm one and hurts a hard one', () => {
    const soft = land(-30, UP);
    expect([soft.s.glides, soft.s.bounces, soft.s.hits]).toEqual([1, 0, 0]);
    expect(soft.after).toBeLessThan(soft.before);
    const firm = land(-60, UP);
    expect([firm.s.glides, firm.s.bounces, firm.s.hits]).toEqual([0, 1, 0]);
    expect(firm.after).toBeLessThanOrEqual(firm.before);
    expect(land(-100, UP).s.hits).toBe(1);
    expect(land(-30, DOWN).s.hits).toBe(1);
  });

  it('costs a glide down the slab a tenth of a fast ship and a sixth of a slow one', () => {
    const lost = (speed: number) => {
      const { before, after } = land(-30, UP, speed);
      return 1 - after / before;
    };
    console.log(
      `lost on the slab at 160, 200, 250: ${[160, 200, 250].map((v) => lost(v).toFixed(3))}`,
    );
    expect(lost(250)).toBeLessThan(0.12);
    expect(lost(160)).toBeLessThan(0.18);
  });

  /** Along the wall into the hollow and round it. */
  const carve = (speed: number, side: 1 | -1) =>
    coast(
      {
        x: axis.x - bend + 22,
        y: mid,
        z: axis.z - 60,
        vz: speed,
        up: [side, 0, 0],
        right: [0, -side, 0],
      },
      (s) => {
        const [x, , z] = s.z < axis.z ? RIGHT : inward(s);
        return [side * x, 0, side * z];
      },
      (s) => s.x < axis.x,
    );

  it('has a hollow that turns a ship by a quarter for nothing but a little speed', () => {
    const { s, before, after } = carve(250, 1);
    console.log(`round the hollow: ${before.toFixed(0)} in, ${after.toFixed(0)} out`);
    expect([s.hits, s.bounces]).toEqual([0, 0]);
    expect(s.vx / after).toBeGreaterThan(0.95);
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThan(0.85 * before);
    expect(carve(250, -1).s.hits).toBe(1);
  });

  it('gives the run-up only as a place to land', () => {
    const { x, z, length } = leg.surfaces[RUN_UP]!;
    expect(x).toBeCloseTo(axis.x - bend, 9);
    expect(z + length / 2).toBeCloseTo(axis.z, 9);
  });
});
