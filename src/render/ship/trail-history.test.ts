import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TrailHistory } from './trail-history';

const COUNT = 32;
const points = (h: TrailHistory, end: number) => {
  const out = new Float32Array(COUNT * 3);
  h.resample(out, COUNT, 0, end);
  return Array.from({ length: COUNT }, (_, i) => new Vector3().fromArray(out, i * 3));
};

describe('TrailHistory', () => {
  it('starts straight behind the heading and evenly spaced', () => {
    const h = new TrailHistory();
    h.reset(new Vector3(0, 1, 0));
    const p = points(h, 6.2);
    p.forEach((v, i) => {
      expect(v.x).toBeCloseTo(0, 5);
      expect(v.y).toBeCloseTo(-0.2 * i, 4);
    });
  });

  it('follows a circular path', () => {
    const h = new TrailHistory();
    const radius = 10;
    const at = (a: number) => new Vector3(radius * Math.cos(a), radius * Math.sin(a), 0);
    h.reset(new Vector3(0, 1, 0));
    let angle = 0;
    for (let i = 0; i < 200; i++) {
      const before = at(angle);
      angle += 0.02;
      h.advance(at(angle).sub(before), new Vector3(-Math.sin(angle), Math.cos(angle), 0), 0.2);
    }
    for (const p of points(h, 12)) expect(p.add(at(angle)).length()).toBeCloseTo(radius, 1);
  });

  it('streams backwards when the ship is held in place', () => {
    const h = new TrailHistory();
    h.reset(new Vector3(0, 1, 0));
    for (let i = 0; i < 100; i++) h.advance(new Vector3(), new Vector3(1, 0, 0), 0.5);
    const tail = points(h, 8).at(-1)!;
    expect(tail.x).toBeCloseTo(-8, 3);
    expect(tail.y).toBeCloseTo(0, 5);
  });

  it('copes with slow creeping and with jumps longer than the whole trail', () => {
    const h = new TrailHistory();
    const up = new Vector3(0, 1, 0);
    h.reset(up);
    for (let i = 0; i < 500; i++) h.advance(new Vector3(0, 0.01, 0), up, 0.01);
    h.advance(new Vector3(500, 0, 0), up, 1);
    const p = points(h, TrailHistory.maxLength);
    expect(p.every((v) => v.toArray().every(Number.isFinite))).toBe(true);
    expect(p.at(-1)!.length()).toBeLessThanOrEqual(TrailHistory.maxLength + 0.01);
  });
});
