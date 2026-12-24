import { describe, expect, it } from 'vitest';
import { createHolePass, type LightInput, levelBeside, stepHolePass } from './index';

const HORIZON = 1000;
const off: LightInput = { pitch: 0, yaw: 0, roll: 0, thrust: 0, reverse: 0 };
const fly = (level: number, turn: number) => {
  const p = createHolePass(HORIZON, level, turn);
  while (!p.end) stepHolePass(p, off);
  return p;
};

describe('a pass of a black hole without spin', () => {
  it('turns a ship with hands off as far as was asked, a whole round too', () => {
    for (const level of [1, 2, 3, 4])
      for (const turn of [30, 90, 360]) {
        const p = fly(level, turn);
        expect(p.end).toBe('past');
        expect(Math.abs(p.turned - turn)).toBeLessThan(2);
      }
  });

  it('passes as near as light does, for a ship nearly as fast', () => {
    // Light that is turned once round comes to just above one and a half radii.
    const { nearest } = fly(4, 360);
    expect(nearest).toBeGreaterThan(1.5);
    expect(nearest).toBeLessThan(1.6);
  });

  it('keeps the energy and the spin of the way, so that the level comes back on the way out', () => {
    const p = createHolePass(HORIZON, 2, 90);
    const energy = () => {
      const { x, y, z, ux, uy, uz } = p.ship;
      const r = Math.hypot(x, y, z);
      const f = 1 - HORIZON / r;
      const radial = (x * ux + y * uy + z * uz) / r;
      const across2 = ux * ux + uy * uy + uz * uz - radial * radial;
      return Math.sqrt(radial * radial + f * (1 + across2));
    };
    const first = energy();
    while (!p.end) {
      stepHolePass(p, off);
      expect(energy() / first).toBeCloseTo(1, 3);
    }
    expect(levelBeside(p.ship, HORIZON)).toBeCloseTo(2, 1);
    expect(p.topLevel).toBeGreaterThan(2.2);
  });

  it('runs the clock outside faster than speed alone would', () => {
    const { ship } = fly(2, 90);
    expect(ship.outside / ship.seconds).toBeGreaterThan(2.125);
  });

  it('catches a ship that is aimed at it, and lets nothing move it after', () => {
    const p = createHolePass(HORIZON, 1, 90);
    p.ship.x = 0;
    while (!p.end) stepHolePass(p, off);
    expect(p.end).toBe('caught');
    const { x } = p.ship;
    stepHolePass(p, off);
    expect(p.ship.x).toBe(x);
  });
});
