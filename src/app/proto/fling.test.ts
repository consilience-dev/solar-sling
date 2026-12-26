import { describe, expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { momentum } from '@/sim';
import { fitTuning } from './adapter';
import { buildCourse, PAIR } from './courses';
import { FlingMeter, throwAhead, withTrueGas } from './fling';
import { loopOf } from './loop';

await fetchAllMaps();

const DT = 1 / 120;
const PAGE = loopOf(['long', 'pair', 'fling'])!;

/**
 * The courses' fast road as the flight lead flew it: 56 cu over the white star at 588 cu/s, a moment before the throw, as the
 * page printed it.
 */
function overTheStar(tuned: object = PAGE, course = withTrueGas(PAIR)) {
  const leg = buildCourse(course);
  const tuning = { ...momentum.FLIGHT_TUNING };
  fitTuning(tuning, leg);
  const s = momentum.createFlight(leg, 0.8, Object.assign(tuning, tuned));
  const nose = [0.602, 0.512, -0.612];
  Object.assign(s, { t: 8.6, seconds: 8.6, x: 287, y: -326, z: 4132, nose, fuel: 79 });
  return Object.assign(s, { vx: 80, vy: -61, vz: 584 });
}
const speedOf = (s: momentum.Flight) => Math.hypot(s.vx, s.vy, s.vz);

function fly(s: momentum.Flight, seconds: number, sling: boolean, meter = new FlingMeter()) {
  const speeds: number[] = [];
  for (let i = 0; i < seconds / DT; i++) {
    momentum.stepFlight(s, { ...momentum.idle(), thrust: true, sling }, DT);
    meter.step(s, DT);
    speeds.push(speedOf(s));
  }
  return speeds;
}

describe('the test page where the sling flings', () => {
  it('is only there by its own ending, and without it the long sling is as before', () => {
    expect(loopOf(['long', 'pair'])).toEqual({ slingGrip: 20, slingPull: 2100, slingLong: true });
    expect(PAGE).toMatchObject({ slingPull: 2100, slingLong: true, slingFling: true });
    expect(loopOf(['loop', 'pair', 'fling'])).not.toHaveProperty('slingFling');
    expect(PAIR.options).toEqual({});
    expect(withTrueGas(PAIR).options).toEqual({ hasTrueGas: true });
  });

  it('shows before the throw that the gas comes at the ship, and grips it where it said', () => {
    const s = overTheStar();
    fly(s, 0.3, false);
    const ahead = throwAhead(s, momentum.idle())!;
    expect(ahead.gives).toBeGreaterThan(0.5);
    fly(s, DT, true);
    expect(
      Math.hypot(s.sling!.x - ahead.x, s.sling!.y - ahead.y, s.sling!.z - ahead.z),
    ).toBeLessThan(25);
    // Nothing to tell while a line is out, or without the switch.
    expect(throwAhead(s, momentum.idle())).toBeNull();
    expect(throwAhead(overTheStar({ slingLong: true }), momentum.idle())).toBeNull();
  });

  it('takes the flight lead’s throw at 588 cu/s to about 640, off gas that truly comes at 113', () => {
    const s = overTheStar();
    fly(s, 0.075, false);
    fly(s, DT, true);
    expect(Math.hypot(...s.sling!.gas)).toBeGreaterThan(100);
    expect(Math.hypot(...s.sling!.gas)).toBeLessThan(126);
    const top = Math.max(...fly(s, 1, true));
    expect(top).toBeGreaterThan(620);
    // The most that gas could give is twice its speed, and that only head on.
    expect(top).toBeLessThan(660);
  });

  it('says how much the gas has given, while it does and after', () => {
    const s = overTheStar();
    const meter = new FlingMeter();
    fly(s, 0.35, false, meter);
    const before = speedOf(s);
    fly(s, 0.5, true, meter);
    expect(speedOf(s)).toBeGreaterThan(before + 50);
    expect(meter.given).toBeGreaterThan(15);
    expect(meter.given).toBeLessThanOrEqual(speedOf(s) - before + 1);
    expect(meter.holding()).toContain('flinging you: +');
    fly(s, DT, false, meter);
    expect(meter.words()).toContain('flung you: +');
    expect(meter.holding()).toBeNull();
  });

  it('has no words for a swing in gas that hardly moves', () => {
    const s = overTheStar();
    const meter = new FlingMeter();
    // To the other side there is no gas.
    s.nose = [1, 0, 0];
    fly(s, 0.1, true, meter);
    expect(meter.holding()).toBeNull();
    expect(new FlingMeter().words()).toBeNull();
  });
});
