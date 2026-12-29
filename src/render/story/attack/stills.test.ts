import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { camera, charge, type Look, PROPOSED, SHOT, STILLS, TAKES, WHEN } from './script';

const look = (): Look => ({ at: new Vector3(), to: new Vector3(), fov: 0 });
const way = (o: Look) => o.to.clone().sub(o.at).normalize();
const from = (shot: string) => TAKES.find((k) => k.shot === shot)!.from;

describe('still cameras', () => {
  beforeEach(() => {
    PROPOSED.still = true;
  });
  afterEach(() => {
    PROPOSED.still = false;
  });

  it('never zoom, and turn only in 56 and at the knock', () => {
    for (const shot of Object.keys(STILLS)) {
      const { long } = TAKES.find((k) => k.shot === shot)!;
      const first = STILLS[shot]!.held[0]!;
      const end = Math.min(first.until, long) - 0.01;
      const [a, b] = [look(), look()];
      camera(from(shot), a, shot);
      camera(from(shot) + end, b, shot);
      expect(b.fov).toBe(a.fov);
      if (shot !== '56' && shot !== '2b') expect(way(a).angleTo(way(b))).toBeLessThan(1e-3);
    }
  });
  it('follow his ship in 56 by 25 degrees at most, and rest before the cut', () => {
    const { until } = STILLS['56']!.held[0]!;
    const [a, b, c] = [look(), look(), look()];
    camera(from('56'), a, '56');
    camera(from('56') + until - 0.04, b, '56');
    camera(from('56') + until - 0.01, c, '56');
    const turned = way(a).angleTo(way(c));
    expect(turned).toBeGreaterThan(0.2);
    expect(turned).toBeLessThan((25 * Math.PI) / 180);
    expect(way(b).angleTo(way(c))).toBeLessThan(1e-3);
  });
  it('come back to exactly the same picture after the knock', () => {
    const [before, during, after] = [look(), look(), look()];
    camera(WHEN.warp - 0.02, before, '2b');
    camera(WHEN.warp + 0.06, during, '2b');
    camera(WHEN.warp + 0.6, after, '2b');
    expect(way(during).angleTo(way(before))).toBeGreaterThan(1e-3);
    expect(after.to.distanceTo(before.to)).toBe(0);
  });
  it('see a light in 8 that grows to the last picture', () => {
    const at = [0, 0.8, 1.6, 2.1, 2.45].map((s) => charge(SHOT.s8 + s));
    for (let i = 1; i < at.length; i++) expect(at[i]!).toBeGreaterThan(at[i - 1]!);
    expect(at[4]! - at[3]!).toBeGreaterThan(at[1]! - at[0]!);
  });
});
