import { describe, expect, it } from 'vitest';
import { ReadOut } from './read-out';

const shown = {
  ...{ size: [1920, 1080] as const, waiting: 3, late: 1 },
  ...{ height: '12 km', speed: '3.1 km/s' },
};

describe('the numbers in the corner', () => {
  it('counts pictures and finds the longest', () => {
    const r = new ReadOut('WebGL2');
    r.add(2000, null, 0, 0, 1);
    for (let i = 1; i <= 100; i++) r.add(2000 + 20 * i, i === 50 ? 90 : 20, 0, 0, 1);
    expect(r.numbers(4000).fps).toBeCloseTo(50, -1);
    expect(r.numbers(4000).longest).toBe(90);
    expect(r.words(4000, shown)).toContain('first picture after 2,000 ms');
    // Five seconds later it is forgotten there, but not at the start.
    for (let i = 1; i <= 400; i++) r.add(4000 + 20 * i, 20, 0, 0, 1);
    expect(r.numbers(12_000).longest).toBe(20);
    expect(r.numbers(12_000).startLongest).toBe(90);
  });
  it('does not lose a stutter because it is longer than the window', () => {
    const r = new ReadOut('WebGL2');
    r.add(1000, null, 0, 0, 1);
    r.add(13_000, 12_000, 0, 0, 1);
    expect(r.numbers(13_000).startLongest).toBe(12_000);
  });
  it('says once why the device is gone', () => {
    const r = new ReadOut('WebGL2');
    r.loseDevice(41_200, 'too hot');
    r.loseDevice(50_000, 'again');
    expect(r.isLost).toBe('graphics device lost at 41 s: too hot');
  });
});
