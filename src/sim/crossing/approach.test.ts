import { describe, expect, it } from 'vitest';
import {
  APPROACH_TUNING,
  type ArrivalShell,
  arrivalAt,
  crossingAt,
  isChoosing,
  lockedMark,
  moveMark,
  nearestSolid,
  newApproach,
  planCrossing,
} from './index';

const SHELL: ArrivalShell = {
  middle: [720, 260, 2100],
  before: 1440,
  radius: 400,
  course: [0, 0, 1],
  up: [0, 1, 0],
  own: { right: -0.5, up: -0.2 },
};
const c = planCrossing(4.2, 1);
const at = (left: number) => crossingAt(c, c.aboard - left);
const DT = 1 / 60;

describe('the approach', () => {
  it('is open from the flip until half a second before the arrival', () => {
    expect(isChoosing(at(c.aboard / 2 + 0.6))).toBe(false);
    expect(isChoosing(at(c.aboard / 2))).toBe(true);
    expect(isChoosing(at(0.51))).toBe(true);
    expect(isChoosing(at(0.5))).toBe(false);
    expect(isChoosing(at(0))).toBe(false);
  });

  it("keeps the computer's own mark for hands that do nothing", () => {
    const approach = newApproach(SHELL);
    moveMark(approach, at(3), { x: 0, y: 0 }, DT);
    expect(lockedMark(approach)).toEqual(SHELL.own);
    expect(approach.setAt).toBe(APPROACH_TUNING.lock);
  });

  it('moves the mark while it is open, and remembers when', () => {
    const approach = newApproach(SHELL);
    moveMark(approach, at(3), { x: 1, y: -0.5 }, 0.1);
    expect(approach.mark.right).toBeCloseTo(-0.41, 9);
    expect(approach.mark.up).toBeCloseTo(-0.245, 9);
    expect(approach.setAt).toBeCloseTo(3, 9);
    const { mark } = structuredClone(approach);
    moveMark(approach, at(0.4), { x: 1, y: 1 }, 0.1);
    expect(approach.mark).toEqual(mark);
    // The map's own mark is another pilot's too.
    expect(SHELL.own).toEqual({ right: -0.5, up: -0.2 });
  });

  it('slides along the rim and never beyond it', () => {
    const approach = newApproach(SHELL);
    for (let i = 0; i < 300; i++) moveMark(approach, at(3), { x: 1, y: 0.6 }, DT);
    const { right, up } = lockedMark(approach);
    expect(Math.hypot(right, up)).toBeLessThanOrEqual(1);
    expect(Math.hypot(right, up)).toBeGreaterThan(0.99);
    expect(right).toBeGreaterThan(0.8);
  });

  it('puts the ship on the mark, before the star, flying along the line whatever the mark', () => {
    for (const [right, up] of [
      [0, 0],
      [0.6, -0.8],
      [-1, 0],
    ] as const) {
      const { x, y, z, ...velocity } = arrivalAt(SHELL, { right, up });
      expect(x).toBeCloseTo(720 + 400 * right, 9);
      expect(y).toBeCloseTo(260 + 400 * up, 9);
      expect(z).toBe(2100 - 1440);
      expect(velocity).toEqual({ vx: 0, vy: 0, vz: 160 });
    }
  });

  it('knows how near its disc comes to something solid', () => {
    const [x, y, z] = SHELL.middle;
    const body = (dx: number, dz: number, radius: number) => ({ x: x + dx, y, z: z + dz, radius });
    expect(nearestSolid(SHELL, [])).toBe(Number.POSITIVE_INFINITY);
    expect(nearestSolid(SHELL, [body(0, 0, 240)])).toBeCloseTo(1200, 9);
    expect(nearestSolid(SHELL, [body(300, -1640, 100)])).toBeCloseTo(100, 9);
    // Beside the disc its rim is nearest.
    expect(nearestSolid(SHELL, [body(1000, -1440, 100)])).toBeCloseTo(500, 9);
    expect(nearestSolid(SHELL, [body(700, -1040, 100)])).toBeCloseTo(400, 9);
  });
});
