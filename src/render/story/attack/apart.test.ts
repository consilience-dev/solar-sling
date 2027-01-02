import { Matrix4, Quaternion, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { apart, BROKE, lastBeam, PIECE_GO, STRUCK } from './apart';
import { bursts } from './bursts';
import { APART, piecePose, TANK, WHEN } from './script';
import { cellPose, cells } from './shatter';

const nearest = (p: Vector3) => {
  const far = cells.map((c) => c.at.distanceToSquared(p) - c.weight);
  return far.indexOf(Math.min(...far));
};
afterEach(() => {
  APART.since = null;
});

const older = bursts();
describe('the end of the Titan in the newer film', () => {
  it('turns every part as fast in the first second as in the last', () => {
    for (const c of cells) {
      const turn = (age: number) =>
        new Quaternion().setFromRotationMatrix(cellPose(c, age, new Matrix4()));
      const first = turn(0).angleTo(turn(1));
      expect(first).toBeGreaterThan(0.02);
      expect(turn(7).angleTo(turn(8))).toBeCloseTo(first, 4);
    }
  });
  // Few and large: many of one size look like bricks. What is smaller is dust, sheets and ribs.
  it('leaves few parts of very different sizes, and a few that are huge', () => {
    // Counts the places of a grid inside the hull that belong to each.
    const many = cells.map(() => 0);
    for (let z = -19; z < 18; z += 0.5)
      for (const [x, y] of [-5, -4, 0, 1, 3.5, 4.5].flatMap((x) => [-0.5, 0.5].map((y) => [x, y])))
        many[nearest(new Vector3(x, y, z))]!++;
    const all = many.reduce((a, b) => a + b);
    expect(many[0]! / all).toBeGreaterThan(0.08);
    expect(many[0]! / all).toBeLessThan(0.3);
    expect(many.filter((n) => n > 0).length).toBeLessThan(20);
    const huge = [...many].sort((a, b) => b - a).slice(0, 5);
    expect(huge.reduce((a, b) => a + b) / all).toBeGreaterThan(0.5);
    expect(many.filter((n) => n > 0 && n < all * 0.04).length).toBeGreaterThan(2);
  });
  it('leaves the older film as it was', () => {
    const at = (since: number | null) => {
      APART.since = since;
      return new Vector3().setFromMatrixPosition(piecePose(1, WHEN.blast - 2, new Matrix4()));
    };
    const before = at(null);
    expect(at(6).distanceTo(before)).toBeGreaterThan(1);
    expect(at(null).distanceTo(before)).toBe(0);
  });
  it('has the great fire of the older film, and nothing of it is left over for that one', () => {
    const { balls } = apart(older);
    const great = older.balls.filter(
      (b) => b.style !== 'real' && b.from >= WHEN.blast && b.from < WHEN.blast + 1,
    );
    expect(great.length).toBeGreaterThan(20);
    for (const b of great)
      expect(
        balls.some(
          (o) => o.size === b.size && Math.abs(o.from - b.from - BROKE + WHEN.blast) < 1e-6,
        ),
      ).toBe(true);
    for (const b of balls) expect(b.from + b.life).toBeLessThan(WHEN.blast);
  });
  it('has the beam on the wound until it breaks, never before or long after', () => {
    expect(lastBeam(-4)).toBeUndefined();
    expect(lastBeam(0.5)).toBeUndefined();
    const [early, late] = [lastBeam(-2.5)!, lastBeam(-0.2)!];
    expect(early.on).toBe(1);
    expect(late.end.z - early.end.z).toBeGreaterThan(6);
  });
  it('sends the piece that strikes his ship straight from the break', () => {
    const at = TANK.clone().addScaledVector(PIECE_GO, STRUCK.after);
    expect(at.distanceTo(STRUCK.at)).toBeCloseTo(0);
  });
});
