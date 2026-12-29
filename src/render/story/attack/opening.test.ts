import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { eased } from './opening';
import { camera, type Look, momentOf, TAKES, WHEN } from './script';

const look = (shot: string, share: number, dur: number): Look => {
  const out = { at: new Vector3(), to: new Vector3(), fov: 0 };
  camera(momentOf(shot, share * dur, dur), out, shot);
  return out;
};
const far = (l: Look) => l.at.distanceTo(l.to);

describe('the quiet evening', () => {
  it('is over long before the claw comes', () => {
    for (const k of TAKES.filter((k) => k.from < 0))
      expect(k.from + k.long).toBeLessThan(WHEN.warp - 10);
  });

  it('moves away softly, by the same factor in every second between', () => {
    expect([eased(0, 0.18), eased(1, 0.18)]).toEqual([0, 1]);
    expect(eased(0.5, 0.18)).toBeCloseTo(0.5);
    const steps = [0.3, 0.4, 0.5, 0.6, 0.7].map(
      (u) => far(look('1g', u + 0.1, 6)) / far(look('1g', u, 6)),
    );
    for (const s of steps) expect(s).toBeCloseTo(steps[0]!, 1);
    expect(far(look('1g', 0.02, 6)) / far(look('1g', 0, 6))).toBeLessThan(1.01);
    expect(far(look('1g', 1, 6)) / far(look('1g', 0.98, 6))).toBeLessThan(1.01);
  });

  it('stretches with the voices: the same share of a picture is the same picture', () => {
    for (const shot of ['1g', '1h'])
      for (const share of [0, 0.4, 1])
        for (const dur of [0.8, 1.4].map((k) => k * 5))
          expect(look(shot, share, dur).at.distanceTo(look(shot, share, 5).at)).toBeLessThan(1e-6);
  });
});
