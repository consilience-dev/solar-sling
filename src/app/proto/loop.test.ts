import { describe, expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { momentum } from '@/sim';
import { fitTuning, roomOf } from './adapter';
import { BOWL_AT, courseFor, LIGHTHOUSE_AT } from './courses';
import { bowlLine, HeldAhead, holdOf, loopOf } from './loop';
import { uncounted } from './results';

await fetchAllMaps();

const DT = 1 / 120;
const LOOP = loopOf(['manual', 'loop'])!;

/** A ship at the star's side at full speed that has just thrown its sling away from the star. */
function slung(speed: number, aside: number) {
  const leg = courseFor(LIGHTHOUSE_AT, 1);
  const tuning = { ...momentum.FLIGHT_TUNING };
  fitTuning(tuning, leg);
  const s = momentum.createFlight(leg, 0.8, Object.assign(tuning, LOOP));
  const star = leg.gates.find((gate) => gate.light)!;
  Object.assign(s, { x: star.x + aside, y: star.y, z: star.z - 200, vx: 0, vy: 0, vz: speed });
  const hands = { ...momentum.idle(), sling: true };
  for (let i = 0; i < 6; i++) momentum.stepFlight(s, hands, DT);
  return { s, hands };
}

describe('the test page with a sling that holds at full speed', () => {
  it('is only there by its address, which can move both of its numbers', () => {
    expect(loopOf(['manual', 'pair'])).toBeNull();
    expect(LOOP).toEqual({ slingGrip: 20, slingPull: 2100 });
    expect(loopOf(['loop', 'grip10', 'pull1800'])).toEqual({ slingGrip: 10, slingPull: 1800 });
    // The longer line is as strong as that of the race.
    const { slingPull } = momentum.FLIGHT_TUNING;
    expect(loopOf(['long'])).toEqual({ slingGrip: 20, slingPull, slingLong: true });
  });

  it('gives no medals and no crew times', () => {
    const flown = { isPractice: false, stabiliser: false, seconds: 20 };
    expect(uncounted({ ...flown, isTest: true })).toContain('Test page');
    expect(uncounted(flown)).toBe('');
  });

  it('turns a ship round at 550 cu/s, where the sling of the race pays out and stops it', () => {
    const { s, hands } = slung(550, 700);
    for (let i = 0; i < 0.7 / DT; i++) momentum.stepFlight(s, hands, DT);
    expect(s.sling).not.toBeNull();
    expect(Math.hypot(s.vx, s.vy, s.vz)).toBeGreaterThan(400);
    expect(s.vz).toBeLessThan(0);
  });

  it('tells the way with the sling held on, and does not touch the flight', () => {
    const { s, hands } = slung(450, 460);
    expect(s.sling).not.toBeNull();
    const before = JSON.stringify([s.x, s.vx, s.fuel, s.sling]);
    const ahead = new HeldAhead();
    for (let i = 0; i < 10; i++) ahead.update(s, 0.01);
    expect(JSON.stringify([s.x, s.vx, s.fuel, s.sling])).toBe(before);
    const { places, pass } = ahead.way!;
    const at = places.find(({ seconds }) => seconds > 1.4)!;
    let nearest = Number.POSITIVE_INFINITY;
    for (let i = 0; i < Math.round(at.seconds / DT); i++) {
      momentum.stepFlight(s, hands, DT);
      nearest = Math.min(nearest, roomOf(s));
    }
    expect(Math.hypot(s.x - at.x, s.y - at.y, s.z - at.z)).toBeLessThan(0.5);
    if (pass && pass.seconds <= at.seconds)
      expect(Math.abs(pass.room + s.tuning.radius - nearest)).toBeLessThan(3);
  });

  it('says why the star will let go', () => {
    const why = (high: number, vy: number, charge: number, out: number) => {
      const leg = courseFor(LIGHTHOUSE_AT, 1);
      const star = leg.gates.find((gate) => gate.light)!;
      const tuning = { ...momentum.FLIGHT_TUNING };
      fitTuning(tuning, leg);
      const s = momentum.createFlight(leg, 0.8, Object.assign(tuning, holdOf(['hold'])));
      const { x, y, z } = star;
      Object.assign(s, { x: x + 240 + out, y: y + high, z, vx: 0, vy, vz: 500, charge });
      for (let i = 0; i < 2; i++) momentum.stepFlight(s, { ...momentum.idle(), sling: i > 0 }, DT);
      expect(s.hold).not.toBeNull();
      const ahead = new HeldAhead();
      for (let i = 0; i < 10; i++) ahead.update(s, 0.01);
      return ahead.ends;
    };
    expect(why(0, 0, 0.8, 80)).toBeUndefined();
    expect(why(0, 0, 0.002, 380)).toBe('dry');
    expect(why(0, 400, 0.8, 80)).toBe('pole');
    expect(why(0, 0, 0.8, 440)).toBe('far');
  });

  it('says what the held way runs into, and when', () => {
    // Thrown toward the star from close by.
    const leg = courseFor(LIGHTHOUSE_AT, 1);
    const tuning = { ...momentum.FLIGHT_TUNING };
    fitTuning(tuning, leg);
    const s = momentum.createFlight(leg, 0.8, Object.assign(tuning, LOOP));
    const star = leg.gates.find((gate) => gate.light)!;
    Object.assign(s, { x: star.x - 380, y: star.y, z: star.z - 100, vx: 0, vy: 0, vz: 500 });
    const hands = { ...momentum.idle(), sling: true };
    const ahead = new HeldAhead();
    let told: number | null = null;
    for (let i = 0; i < 2 / DT && s.hits === 0; i++) {
      momentum.stepFlight(s, hands, DT);
      ahead.update(s, DT);
      if (ahead.met) {
        expect(ahead.met.what).toBe('star');
        expect(ahead.way!.pass!.room).toBe(0);
        told ??= ahead.met.t;
      }
    }
    if (s.hits > 0) expect(Math.abs(told! - s.t)).toBeLessThan(0.15);
    expect(told).not.toBeNull();
  });

  it('says when the grip ends before it does, and is silent without a sling', () => {
    const { s, hands } = slung(450, 460);
    const ahead = new HeldAhead();
    let first = 0;
    let most = 0;
    let told: number | null = null;
    let real: number | null = null;
    for (let i = 0; i < 5 / DT && s.sling; i++) {
      momentum.stepFlight(s, hands, DT);
      ahead.update(s, DT);
      most = Math.max(most, s.sling?.pull ?? 0);
      const ends = ahead.way?.endsIn ?? null;
      if (told === null && ends !== null) {
        first = s.seconds;
        told = s.seconds + ends;
      }
      if (real === null && (s.sling?.pull ?? 0) < 0.4 * most) real = s.seconds;
    }
    expect(real).not.toBeNull();
    expect(real! - first).toBeGreaterThan(1);
    expect(Math.abs(told! - real!)).toBeLessThan(0.3);
    s.sling = null;
    ahead.update(s, DT);
    expect(ahead.way).toBeNull();
  });
});

describe('the test page with a star to hold', () => {
  const HOLD = holdOf(['hold'])!;
  const LIGHT = { speed: 500, aside: -400, back: 420 };

  function flown({ speed, aside, back }: typeof LIGHT) {
    const leg = courseFor(LIGHTHOUSE_AT, 1);
    const tuning = { ...momentum.FLIGHT_TUNING };
    fitTuning(tuning, leg);
    const s = momentum.createFlight(leg, 0.8, Object.assign(tuning, HOLD));
    const star = leg.gates.find((gate) => gate.light)!;
    // In the plane of its whirlpool, which leans.
    const place = { x: star.x + 0.94 * aside, y: star.y + 0.342 * aside, z: star.z - back };
    Object.assign(s, place, { vx: 0, vy: 0, vz: speed, charge: 0.2 });
    momentum.stepFlight(s, momentum.idle(), DT);
    return s;
  }

  it('is only there by its address, which can move what it takes', () => {
    expect(holdOf(['manual', 'loop'])).toBeNull();
    expect(loopOf(['hold'])).toBeNull();
    expect(HOLD).toEqual({ starField: 10, starPrice: 0.18, starAmps: 3.8 });
    expect(holdOf(['hold', 'cost200'])).toEqual({ ...HOLD, starPrice: 0.36 });
    expect(holdOf(['hold', 'amps24'])).toEqual({ ...HOLD, starAmps: 2.4 });
    expect(holdOf(['hold', 'slide'])).toEqual({ ...HOLD, starSlide: true });
  });

  it('leads a ship at 500 cu/s half round the Lighthouse, and tells the way', () => {
    const s = flown(LIGHT);
    const ahead = new HeldAhead();
    for (let i = 0; i < 2.4 / DT; i++) {
      momentum.stepFlight(s, { ...momentum.idle(), sling: true }, DT);
      ahead.update(s, DT);
    }
    expect(s.hold).not.toBeNull();
    expect(s.vz).toBeLessThan(-100);
    expect(Math.hypot(s.vx, s.vy, s.vz)).toBeGreaterThan(400);
    expect(ahead.isStar).toBe(true);
    expect(ahead.way!.places.length).toBeGreaterThan(10);
    expect(ahead.way!.places.at(-1)!.seconds).toBeLessThan(1.2);
  });

  it('tells a pilot in the bowl of a fed star what the hold still asks for', () => {
    const leg = courseFor(BOWL_AT, 1);
    const w = leg.whirlpool!;
    /** On the left of the star, so high over the plane, so far before it. */
    const words = (high: number, back: number, sling: boolean, aside = w.radius + 60, held = 0) => {
      const tuning = { ...momentum.FLIGHT_TUNING };
      fitTuning(tuning, leg);
      const s = momentum.createFlight(leg, 0.8, Object.assign(tuning, LOOP));
      const [, up, tilt] = w.normal;
      Object.assign(s, { x: w.x - aside, y: w.y + high * up + back * tilt });
      Object.assign(s, { z: w.z + high * tilt - back * up, vx: 0, vy: -600 * tilt, vz: 600 * up });
      s.slingSeconds = held;
      for (let i = 0; i < 2; i++)
        momentum.stepFlight(s, { ...momentum.idle(), sling: sling && i > 0 }, DT);
      return bowlLine(s);
    };
    expect(words(0, 0, false)).toBe('You are on the ring. Hold SLING');
    expect(words(0, 0, true)).toBeNull();
    // It has let go to leave.
    expect(words(0, 0, false, w.radius + 60, 1.2)).toBeNull();
    expect(words(35, 0, true)).toContain('level out on the blue ring');
    expect(words(0, 330, true, 60)).toContain('into the star');
    expect(words(400, 0, false)).toBeNull();
  });
});
