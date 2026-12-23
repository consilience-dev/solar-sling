import { describe, expect, it } from 'vitest';
import { measure } from './metrics';

const RATE = 48000;
const sine = (amp: number, hz: number, seconds = 2, offset = 0) =>
  Float32Array.from(
    { length: RATE * seconds },
    (_, i) => offset + amp * Math.sin((2 * Math.PI * hz * i) / RATE),
  );

describe('audio metrics', () => {
  it('matches the loudness standard: a 0 dBFS 997 Hz sine in one channel is -3.01 LUFS', () => {
    const m = measure([sine(1, 997), new Float32Array(RATE * 2)], RATE);
    expect(m.lufs).toBeCloseTo(-3.01, 1);
    expect(m.clipped).toBeGreaterThan(0);
  });

  it('measures peak, RMS and offset', () => {
    const m = measure([sine(0.5, 1000), sine(0.5, 1000)], RATE);
    expect(m.peakDb).toBeCloseTo(-6.02, 1);
    expect(m.rmsDb).toBeCloseTo(-9.03, 1);
    expect(m.clipped).toBe(0);
    expect(m.dc).toBeLessThan(1e-4);
    expect(measure([sine(0.1, 1000, 2, 0.02)], RATE).dc).toBeCloseTo(0.02, 4);
  });

  it('ignores silence around a sound, and rejects NaN', () => {
    const tone = sine(0.25, 997, 2);
    const padded = new Float32Array(RATE * 8);
    padded.set(tone, RATE * 3);
    // Ungated, the six silent seconds would cost 6 dB. Blocks straddling the edges cost under 1.
    const loss = measure([tone], RATE).lufs - measure([padded], RATE).lufs;
    expect(loss).toBeGreaterThanOrEqual(0);
    expect(loss).toBeLessThan(1);
    expect(() => measure([Float32Array.of(0, Number.NaN)], RATE)).toThrow();
  });
});
