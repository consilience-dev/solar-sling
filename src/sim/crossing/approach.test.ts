import { describe, expect, it } from 'vitest';
import {
  APPROACH_TUNING,
  type ArrivalShell,
  arrivalAt,
  crossingAt,
  hasSides,
  isChoosing,
  lockedMark,
  nearestSolid,
  newApproach,
  pickSide,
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
const NONE = { x: 0, y: 0, back: false };
const push = (x: number, y: number) => ({ x, y, back: false });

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
    pickSide(approach, at(3), NONE);
    expect(lockedMark(approach)).toEqual(SHELL.own);
    expect(approach.setAt).toBe(APPROACH_TUNING.lock);
  });

  it('sets the mark on a side of the star with one push, where it stays', () => {
    const approach = newApproach(SHELL);
    pickSide(approach, at(3), push(1, 0));
    expect(lockedMark(approach)).toEqual({ right: 1, up: 0 });
    expect(approach.setAt).toBeCloseTo(3, 9);
    // Neither holding it nor letting go moves it again.
    pickSide(approach, at(2.9), push(1, 0));
    pickSide(approach, at(2.8), NONE);
    expect(lockedMark(approach)).toEqual({ right: 1, up: 0 });
    expect(approach.setAt).toBeCloseTo(3, 9);
    // Too late.
    pickSide(approach, at(0.4), push(0, 1));
    expect(lockedMark(approach)).toEqual({ right: 1, up: 0 });
    // The map's own mark is another pilot's too.
    expect(SHELL.own).toEqual({ right: -0.5, up: -0.2 });
  });

  it('keeps a slanting side when its two keys are let go one after the other', () => {
    const approach = newApproach(SHELL);
    for (const hands of [push(0, 1), push(1, 1), push(1, 0), push(1, 0), NONE])
      pickSide(approach, at(3), hands);
    expect(approach.mark.right).toBeCloseTo(Math.SQRT1_2, 9);
    expect(approach.mark.up).toBeCloseTo(Math.SQRT1_2, 9);
  });

  it('follows a stick that goes round at its rim, and not one that is hardly pushed or comes back', () => {
    const approach = newApproach(SHELL);
    pickSide(approach, at(3), push(0.3, 0));
    expect(approach.mark).toEqual(SHELL.own);
    for (let way = 0; way <= 90; way += 3) {
      const angle = (way * Math.PI) / 180;
      pickSide(approach, at(3), push(0.98 * Math.cos(angle), 0.98 * Math.sin(angle)));
    }
    expect(approach.mark.up).toBeCloseTo(1, 9);
    pickSide(approach, at(3), push(0.3, 0.6));
    expect(approach.mark.up).toBeCloseTo(1, 9);
  });

  it('gives the mark back to the computer', () => {
    const approach = newApproach(SHELL);
    pickSide(approach, at(3), push(0, 1));
    pickSide(approach, at(2), { ...NONE, back: true });
    expect(lockedMark(approach)).toEqual(SHELL.own);
  });

  it('goes to the nearest side that the map allows', () => {
    const shell: ArrivalShell = { ...SHELL, sides: [[-30, 60] as const, [150, 200] as const] };
    const side = (x: number, y: number) => {
      const approach = newApproach(shell);
      pickSide(approach, at(3), push(x, y));
      const { right, up } = approach.mark;
      return Math.round((Math.atan2(up, right) * 180) / Math.PI);
    };
    expect(side(1, 0)).toBe(0);
    expect(side(-1, 0)).toBe(180);
    expect(side(0, 1)).toBe(60);
    expect(side(0, -1)).toBe(-30);
    expect(side(-1, -1)).toBe(-160);
  });

  it('stays with the computer where the map leaves no side to pick', () => {
    const approach = newApproach({ ...SHELL, sides: [] });
    pickSide(approach, at(3), push(1, 0));
    expect(approach.mark).toEqual(SHELL.own);
    expect([hasSides({ sides: [] }), hasSides(SHELL)]).toEqual([false, true]);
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
