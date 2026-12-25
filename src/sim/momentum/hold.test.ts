import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';

import { type Hold, holdable, isStarAhead, STAR_HOLD } from '../map/index';

const DT = 1 / 120;
const star = { x: 0, y: 0, z: 2000, radius: 240 };
/** A star in a whirlpool that lies level, with nothing else about. */
const leg: momentum.FlightLeg = {
  ...momentum.makeLeg(3),
  ...{ wisps: [], orbs: [], rocks: [{ ...star, vx: 0, vy: 0, vz: 0 }] },
  gates: [{ ...star, light: { at: 600, rate: 0.03 } }],
  mist: [
    {
      ...{ drag: 0, pull: 0, fuel: 0, edge: 10 },
      disc: {
        ...{ x: star.x, y: star.y, z: star.z, normal: [0, 1, 0] },
        ...{ inner: 290, outer: 700, half: 60, rounds: [{ at: 300, round: 0, inward: 0 }] },
      },
    },
  ],
};

interface Beside {
  speed: number;
  /** From the middle of the star to the way, cu, and so far short of the star. */
  aside: number;
  short?: number;
  high?: number;
  field?: number;
  charge?: number;
}
function beside({ speed, aside, short = 0, high = 0, field, charge = 0.5 }: Beside) {
  const tuning: momentum.FlightTuning = { ...momentum.FLIGHT_TUNING, ...STAR_HOLD };
  if (field !== undefined) tuning.starField = field;
  const s = momentum.createFlight(leg, 0.8, tuning);
  Object.assign(s, { x: aside, y: high, z: star.z - short, vx: 0, vy: 0, vz: speed, charge });
  return s;
}
const farOf = (s: momentum.Flight) =>
  Math.hypot(s.x - star.x, s.y - star.y, s.z - star.z) - star.radius;
const speedOf = (s: momentum.Flight) => Math.hypot(s.vx, s.vy, s.vz);
/** Holds for so long, with a step before it for the press to be a fresh one, and gives every hold on the way. */
function held(
  s: momentum.Flight,
  seconds: number,
  more: Partial<momentum.FlightInput> = {},
): Hold[] {
  const holds: Hold[] = [];
  momentum.stepFlight(s, momentum.idle(), DT);
  for (let i = 0; i < seconds / DT && s.outcome === null; i++) {
    momentum.stepFlight(s, { ...momentum.idle(), sling: true, ...more }, DT);
    if (s.hold) holds.push({ ...s.hold });
  }
  return holds;
}

describe('the hold on a star', () => {
  it('is not there in the race', () => {
    // Not even as a setting at 0: the recorded flights name every setting that there is.
    expect(Object.keys(momentum.FLIGHT_TUNING)).not.toContain('starField');
    expect(Object.keys(momentum.FLIGHT_TUNING)).not.toContain('starPrice');
    const s = beside({ speed: 500, aside: 340, field: 0 });
    expect(holdable(s)).toBe(false);
    held(s, 0.2);
    expect(s.hold).toBeNull();
    expect(s.sling).not.toBeNull();
  });

  it('leads a ship round at 500 cu/s, and does not change its speed by itself', () => {
    const s = beside({ speed: 500, aside: 340 });
    const free = beside({ speed: 500, aside: 340, field: 0 });
    held(s, 1.5);
    expect(s.hold).not.toBeNull();
    expect(s.vz).toBeLessThan(0);
    expect(Math.abs(farOf(s) - 100)).toBeLessThan(6);
    // Without gas that drags, nothing else takes or gives speed on a circle.
    for (let i = 0; i < 1.5 / DT; i++) momentum.stepFlight(free, momentum.idle(), DT);
    expect(Math.abs(speedOf(s) - 500)).toBeLessThan(6);
    expect(s.fuel).toBeGreaterThanOrEqual(free.fuel - 1);
  });

  it('is held low down only as fast as the line allows: the depth rule', () => {
    const slides = (speed: number): number => {
      const s = beside({ speed, aside: 270 });
      held(s, 0.7);
      return farOf(s);
    };
    expect(slides(500)).toBeLessThan(33);
    expect(slides(600)).toBeGreaterThan(45);
  });

  it('takes a ship that flies at the star to its side, straight and early enough', () => {
    const s = beside({ speed: 500, aside: 120, short: 660 });
    held(s, 2);
    expect(s.hits).toBe(0);
    expect(s.hold).not.toBeNull();
    // One that would have passed goes straight on until it gets there.
    const past = beside({ speed: 500, aside: 340, short: 500 });
    const holds = held(past, 0.5);
    expect(holds.at(-1)!.isComing).toBe(true);
    expect(Math.abs(past.x - 340)).toBeLessThan(5);
  });

  it('moves its circle in and out with the stick', () => {
    const after = (pitch: number): number => {
      const s = beside({ speed: 400, aside: 340 });
      held(s, 0.8, { pitch });
      return farOf(s);
    };
    expect(after(1)).toBeGreaterThan(after(0) + 40);
    expect(after(-1)).toBeLessThan(after(0) - 40);
  });

  it('is not to be had over the poles, nor far out', () => {
    expect(holdable(beside({ speed: 500, aside: 340 }))).toBe(true);
    expect(holdable(beside({ speed: 500, aside: 280, high: 220 }))).toBe(false);
    expect(holdable(beside({ speed: 500, aside: 760 }))).toBe(false);
  });

  it('takes charge, more of it for more force in a weaker field, and lets go without any', () => {
    const cost = (speed: number, aside: number): number =>
      held(beside({ speed, aside }), 0.3).at(-1)!.cost;
    expect(cost(500, 340)).toBeGreaterThan(1.8 * cost(400, 340));
    // Farther out there is less to turn against, but the field is weaker by more.
    expect(cost(400, 500)).toBeGreaterThan(cost(400, 300));
    const dry = beside({ speed: 500, aside: 540, charge: 0.001 });
    Object.assign(dry.leg, { gates: [{ ...star, light: { at: 600, rate: 0 } }] });
    held(dry, 0.5);
    expect(dry.hold).toBeNull();
    expect(dry.charge).toBe(0);
  });

  it('takes more for the same push where the line has less room to hang, by the square of that', () => {
    const at = (high: number) => {
      const s = beside({ speed: 400, aside: star.radius + high });
      s.tuning.slingPull = 2100;
      return held(s, 2 * DT).at(-1)!;
    };
    const share = ({ cost, pull }: Hold, high: number) =>
      (cost / (pull * pull)) * 5 * (240 / (240 + high)) ** 3;
    const deep = share(at(13), 13);
    const full = share(at(45), 45);
    expect(Math.abs(deep / full / (38.2 / 13) ** 2 - 1)).toBeLessThan(0.12);
    // Higher up it is the same for every height.
    expect(Math.abs(share(at(45), 45) / share(at(48), 48) - 1)).toBeLessThan(0.02);
    const { amps, pull, bow } = at(13);
    expect(amps * 10 * 5 * (240 / 253) ** 3 * bow).toBeCloseTo(pull, -2);
  });

  it('is one throw for one press, and leaves the velocity as it is when it is let go', () => {
    const s = beside({ speed: 500, aside: 340 });
    held(s, 0.5);
    const before = speedOf(s);
    momentum.stepFlight(s, momentum.idle(), DT);
    expect(s.hold).toBeNull();
    expect(Math.abs(speedOf(s) - before)).toBeLessThan(3);
    // With the button still down after a dodge has ended it, nothing is thrown again.
    const kept = beside({ speed: 500, aside: 340 });
    held(kept, 0.3);
    held(kept, DT, { dodge: true });
    momentum.stepFlight(kept, { ...momentum.idle(), sling: true, dodge: true }, DT);
    for (let i = 0; i < 20; i++) momentum.stepFlight(kept, { ...momentum.idle(), sling: true }, DT);
    expect(kept.slings).toBeLessThanOrEqual(2);
  });

  it('waits for the star when the button is down a little early, and throws no sling', () => {
    // 450 cu from the face is the edge of its reach, and this is 0.6 s before it.
    const s = beside({ speed: 500, aside: 330, short: 906 });
    held(s, 0.5);
    expect(s.holdWaits).toBe(true);
    expect(s.sling).toBeNull();
    held(s, 0.4);
    expect(s.slings).toBe(1);
    expect(s.sling).toBeNull();
    expect(s.hold).not.toBeNull();
    // Far out, or on the way past, it is the sling as ever.
    for (const from of [
      { speed: 500, aside: 330, short: 1600 },
      { speed: 500, aside: 900, short: 800 },
    ]) {
      const far = beside(from);
      held(far, 0.2);
      expect(far.sling).not.toBeNull();
    }
  });

  it('bends a ship that aims at the middle off toward the goal, from either side of it', () => {
    for (const to of [1, -1])
      for (const aside of [-90, -30, 0.1, 30, 90]) {
        const s = beside({ speed: 500, aside, short: 685 });
        s.leg = { ...leg, destination: { ...leg.destination, x: 1500 * to, y: 0, z: star.z } };
        held(s, 1.9);
        expect(s.hits).toBe(0);
        expect(s.hold).not.toBeNull();
        // Round the other way it would be turning its back on the goal by now.
        expect(s.vx * to).toBeGreaterThan(0);
      }
  });

  it('does not bend a ship over to the goal where that would take it into the face', () => {
    for (const to of [1, -1]) {
      const s = beside({ speed: 583, aside: 90, short: 532 });
      s.leg = { ...leg, destination: { ...leg.destination, x: 1500 * to, y: 0, z: star.z } };
      held(s, 1.2);
      expect(s.hits).toBe(0);
    }
  });

  it('pushes with what the line stands, or with less where the current, the field or the room for the bow gives less', () => {
    const most = (high: number, slingPull: number, starAmps: number): Hold => {
      const s = beside({ speed: 400, aside: star.radius + high });
      Object.assign(s.tuning, { slingPull, starAmps });
      return held(s, 2 * DT)[0]!;
    };
    // It is one line, so a stronger one holds harder.
    expect(most(60, 1000, 3.8).most).toBe(1000);
    expect(most(60, 2100, 3.8).most).toBe(2100);
    // 10 x million amperes x tesla x cu, where the line hangs 38 cu and the field falls with the cube of the distance.
    const tesla = (high: number) => 5 * (240 / (240 + high)) ** 3;
    const near = (hold: Hold, wanted: number) =>
      expect(Math.abs(hold.most / wanted - 1)).toBeLessThan(0.03);
    near(most(200, 2100, 1.2), 10 * 1.2 * tesla(200) * 38.2);
    near(most(200, 2100, 2.4), 10 * 2.4 * tesla(200) * 38.2);
    // Close to the face it hangs no deeper than that.
    const low = most(20, 2100, 1.2);
    near(low, 10 * 1.2 * tesla(20) * 20);
    expect(Math.abs(low.bow - 20)).toBeLessThan(0.5);
    expect(most(60, 2100, 1.2).bow).toBeCloseTo(120 / Math.PI, 6);
  });

  it('hangs to the side that it pulls to, with all of its depth where a ship is bent off the face', () => {
    // On its way into the face from close by, where a line that hung toward the star would have no room.
    const s = beside({ speed: 400, aside: 60, short: star.radius + 60 });
    const hold = held(s, 6 * DT).at(-1)!;
    expect(hold.pull).toBeLessThan(0);
    expect(farOf(s)).toBeLessThan(50);
    expect(hold.bow).toBeCloseTo(120 / Math.PI, 6);
    // Beside the star it hangs toward it, and the room is the height.
    const low = held(beside({ speed: 400, aside: star.radius + 20 }), 2 * DT).at(-1)!;
    expect(low.pull).toBeGreaterThan(0);
    expect(Math.abs(low.bow - 20)).toBeLessThan(0.5);
  });

  it('slides out no farther than to the lowest circle that the line can carry, where that is switched on', () => {
    const rests = (starSlide: boolean, pitch = 0) => {
      const s = beside({ speed: 583, aside: star.radius + 20, charge: 0.9 });
      s.leg = { ...leg, gates: [{ ...star, light: { at: 600, rate: 0.2 } }] };
      if (starSlide) s.tuning.starSlide = true;
      const slid = held(s, 0.3).some(({ isSliding }) => isSliding);
      expect(slid).toBe(true);
      held(s, 4, { pitch });
      expect(s.hits).toBe(0);
      return { high: farOf(s), hold: s.hold! };
    };
    const [left, mended] = [rests(false), rests(true)];
    expect(mended.high).toBeLessThan(left.high - 15);
    // There the line gives nearly all that it can, and no more.
    expect(mended.hold.pull).toBeGreaterThan(0.93 * mended.hold.most);
    expect(mended.hold.pull).toBeLessThanOrEqual(mended.hold.most);
    expect(mended.hold.isSliding).toBe(false);
    // Whoever pushes on toward the star meanwhile is held there as well.
    expect(Math.abs(rests(true, -1).high - mended.high)).toBeLessThan(25);
  });

  it('waits at the very face until the line has room, and throws no sling into the star', () => {
    const s = beside({ speed: 580, aside: star.radius + 5 });
    s.tuning.starAmps = 2.4;
    s.tuning.slingPull = 2100;
    const early = held(s, 2 * DT);
    expect(early).toHaveLength(0);
    expect(s.holdWaits).toBe(true);
    const holds = held(s, 1);
    expect(s.hits).toBe(0);
    expect(s.slings).toBe(1);
    // It ends where the line hangs deep enough for this speed.
    expect(farOf(s)).toBeGreaterThan(8);
    expect(farOf(s)).toBeLessThan(40);
    expect(holds.at(-1)!.bow).toBeCloseTo(farOf(s), 0);
  });

  it('saves no ship that the line cannot bend clear of the face, and never pushes harder than it can', () => {
    const dead = (short: number, speed = 583) => {
      const s = beside({ speed, aside: 0.1, short: star.radius + short });
      const holds = held(s, 1.4);
      for (const { pull, most } of holds) {
        expect(Math.abs(pull)).toBeLessThanOrEqual(most + 1e-9);
        expect(most).toBeLessThanOrEqual(1000);
      }
      return s;
    };
    expect(dead(440).hits).toBe(0);
    expect(dead(200).hits).toBeGreaterThan(0);
    // The same place at a lower speed is time enough.
    expect(dead(200, 450).hits).toBe(0);
  });

  it('bends a ship clear that was aimed just inside the edge, and has it pass low', () => {
    for (const aside of [120, 180, 220, 236]) {
      const s = beside({ speed: 583, aside, short: 640 });
      let low = Infinity;
      for (let i = 0; i < 1.5 / DT; i++) {
        momentum.stepFlight(s, { ...momentum.idle(), sling: i > 0 }, DT);
        low = Math.min(low, farOf(s));
      }
      expect(s.hits).toBe(0);
      expect(low).toBeLessThan(90);
    }
  });

  it('is told while the star is ahead and the gate is still shut', () => {
    expect(isStarAhead(beside({ speed: 500, aside: 340, short: 300 }))).toBe(true);
    expect(isStarAhead(beside({ speed: 500, aside: 340, short: -300 }))).toBe(false);
    expect(isStarAhead(beside({ speed: 500, aside: 340, short: 300, charge: 1 }))).toBe(false);
  });
});
