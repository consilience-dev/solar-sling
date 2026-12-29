import { describe, expect, it } from 'vitest';
import { AWAKE, BEATS } from './acting.js';

type Beat = { at: number; blink?: boolean; face?: Record<string, number> };
const beats = BEATS as unknown as Beat[];
/** The beat that holds at a second of the scene. */
const beat = (t: number) => beats.findLast((b) => b.at <= t)?.face ?? {};

describe('his face at the window', () => {
  it('stays awake while he turns to her and while he waits for her answer', () => {
    for (const t of [18.8, 19, 35, 36])
      expect(AWAKE.some(([a, b]) => t > (a as number) && t < (b as number))).toBe(true);
    for (const b of beats.filter((q) => q.blink))
      expect(AWAKE.some(([a, z]) => b.at > (a as number) && b.at < (z as number))).toBe(false);
  });

  it('is warm for his "I love you", and her answer reaches his eyes before his mouth', () => {
    expect(beat(33.8).lipCornerPuller).toBeGreaterThan(0.3);
    expect(beat(33.8).lipCornerDepressor ?? 0).toBe(0);
    expect(beat(36.8).lidTightener).toBeGreaterThan(0.4);
    expect(beat(36.8).lipCornerDepressor ?? 0).toBe(0);
    expect(beat(37.5).lipCornerDepressor).toBeGreaterThan(0.1);
  });

  it('never pulls his mouth down for long while he looks at her through the glass', () => {
    for (let t = 18.8; t < 21.2; t += 0.1) {
      const pulled = (beat(t).lipCornerDepressor ?? 0) + (beat(t).chinRaiser ?? 0);
      expect(pulled).toBeLessThan(0.2);
    }
  });
});
