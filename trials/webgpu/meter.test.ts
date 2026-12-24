import { describe, expect, it } from 'vitest';
import { METER, Meter, rates } from './meter';

/** Runs a machine whose frames take `cost` ms at full sharpness, and never less than a screen's 16.67 ms. */
function run(meter: Meter, cost: number, seconds: number): void {
  const end = meter.seconds + seconds;
  while (meter.seconds < end) meter.frame(Math.max(1000 / 60, cost * meter.sharp ** 2));
}

describe('the meter', () => {
  it('counts frames a second, and the slowest hundredth by itself', () => {
    const { mean, slow } = rates([...Array.from({ length: 99 }, () => 10), 50]);
    expect(mean).toBeCloseTo(100_000 / 1040, 5);
    expect(slow).toBeCloseTo(20, 5);
  });
  it('gives up sharpness on a slow machine until it holds the rate', () => {
    const meter = new Meter(1);
    run(meter, 40, 121);
    // The second minute, for in the first it was still finding its way.
    expect(meter.minutes[1]!.mean).toBeGreaterThan(METER.rate * 0.96);
    expect(meter.sharp).toBeGreaterThan(0.5);
    expect(meter.sharp).toBeLessThan(0.72);
  });
  it('comes back to full sharpness on a fast one', () => {
    const meter = new Meter(0.5);
    run(meter, 8, 120);
    expect(meter.sharp).toBe(1);
  });
  it('is as sharp late as early on a machine that never tires', () => {
    // Rounds of 210 s, of which 60 are dear, as the flight has them.
    const meter = new Meter(1);
    const best: number[] = [];
    for (let round = 0; round < 4; round++) {
      run(meter, 45, 60);
      run(meter, 14, 150);
      best.push(meter.sharp);
    }
    for (const sharp of best) expect(sharp).toBeGreaterThan(0.95);
  });
  it('writes down the mean sharpness of a minute, not the last', () => {
    const meter = new Meter(1);
    meter.isAuto = false;
    run(meter, 10, 30);
    meter.sharp = 0.5;
    run(meter, 10, 31);
    expect(meter.minutes[0]!.sharp).toBeCloseTo(0.75, 1);
  });
  it('never goes below its least, and leaves a chosen sharpness alone', () => {
    const slow = new Meter(1);
    run(slow, 400, 60);
    expect(slow.sharp).toBe(METER.least);
    const fixed = new Meter(1);
    fixed.isAuto = false;
    run(fixed, 100, 30);
    expect(fixed.sharp).toBe(1);
  });
  it('never goes above the sharpness that was chosen for it', () => {
    const meter = new Meter(0.6, 0.6);
    run(meter, 5, 300);
    expect(meter.sharp).toBe(0.6);
    run(meter, 70, 20);
    expect(meter.sharp).toBeLessThan(0.6);
    run(meter, 5, 200);
    expect(meter.sharp).toBe(0.6);
  });
  it('is done after its minutes, and does not count a hidden page', () => {
    const meter = new Meter(1);
    meter.frame(90_000);
    expect(meter.seconds).toBe(0);
    run(meter, 10, METER.minutes * 60 + 1);
    expect(meter.isDone).toBe(true);
    expect(meter.minutes[0]!.mean).toBeCloseTo(60, 1);
  });
});
