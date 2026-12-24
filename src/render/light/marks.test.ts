import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { markOf } from './marks';

const camera = new PerspectiveCamera(90, 1, 0.1, 1e5);
camera.updateMatrixWorld();
const still = new Vector3();
/** Ahead, at a level. */
const at = (level: number) => new Vector3(0, 0, -Math.tanh(level * Math.LN2));

describe('where a thing is seen', () => {
  it('is where it stands, for a ship at rest', () => {
    const mark = markOf(new Vector3(100, 0, -100), 1, still, camera);
    expect(mark.x).toBeCloseTo(1, 6);
    expect(mark.y).toBeCloseTo(0.5, 6);
    expect(mark.isAhead).toBe(true);
    expect(mark.away).toBeCloseTo(141.42, 2);
  });

  it('moves towards the way: half the tangent of half the angle for each level', () => {
    // 90 degrees off the way, at level 1: tan(half the angle) is 1/2.
    const mark = markOf(new Vector3(100, 0, 0), 1, at(1), camera);
    const angle = Math.atan((mark.x - 0.5) * 2);
    expect(Math.tan(angle / 2)).toBeCloseTo(1 / 2, 6);
  });

  it('is seen smaller dead ahead by a factor of two for each level', () => {
    const size = (level: number) => markOf(new Vector3(0, 0, -1000), 10, at(level), camera).radius;
    expect(size(0) / size(3)).toBeCloseTo(8, 6);
  });

  it('says which way to turn to a thing behind', () => {
    const mark = markOf(new Vector3(50, 0, 100), 1, still, camera);
    expect(mark.isAhead).toBe(false);
    expect(mark.x).toBeGreaterThan(0.5);
  });
});
