import { describe, expect, it } from 'vitest';
import type { BodyState } from '@/contracts';
import { C_SU } from '@/contracts';
import { TAU } from '@/core/dmath';
import {
  BODY_STRIDE,
  bodyState,
  pickupPos,
  RADIUS,
  surfaceBeta,
  VX,
  VY,
  writeBodies,
  X,
  Y,
} from './bodies';
import { fxEccentric, fxGiant, fxSunlike, TRANSIT_FIXTURES } from './fixtures';
import { arena } from './test-kit';

const fresh = (): BodyState => ({ x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
const fixtures = Object.entries(TRANSIT_FIXTURES);

const orbiting = (e: number, dir: 1 | -1, argPeri = 0.7) =>
  arena({ orbit: { a: 100, e, argPeri, meanAnomaly0: 0, period: 40, dir } });

describe('bodies on rails', () => {
  it.each(fixtures)('%s: velocity is the derivative of position', (_, { spec }) => {
    const h = 1e-4;
    for (const { id } of spec.bodies) {
      for (const t of [0, 3.7, 41.2]) {
        const now = bodyState(spec, id, t, fresh());
        const after = bodyState(spec, id, t + h, fresh());
        const before = bodyState(spec, id, t - h, fresh());
        expect(now.vx * C_SU).toBeCloseTo((after.x - before.x) / (2 * h), 4);
        expect(now.vy * C_SU).toBeCloseTo((after.y - before.y) / (2 * h), 4);
      }
    }
  });

  it.each(fixtures)('%s: the cache and bodyState agree bit for bit', (_, { spec }) => {
    const cache = new Float64Array(spec.bodies.length * BODY_STRIDE);
    writeBodies(spec, 12.34, cache);
    for (const { id } of spec.bodies) {
      const o = id * BODY_STRIDE;
      expect(bodyState(spec, id, 12.34, fresh())).toEqual({
        x: cache[o + X],
        y: cache[o + Y],
        vx: cache[o + VX],
        vy: cache[o + VY],
        radius: cache[o + RADIUS],
      });
    }
  });

  it.each([1, -1] as const)('eccentric orbit reaches both apsides (dir %i)', (dir) => {
    const spec = orbiting(0.6, dir);
    const peri = bodyState(spec, 0, 0, fresh());
    expect(peri.x).toBeCloseTo(40 * Math.cos(0.7), 9);
    expect(peri.y).toBeCloseTo(40 * Math.sin(0.7), 9);
    const apo = bodyState(spec, 0, 20, fresh());
    expect(apo.x).toBeCloseTo(-160 * Math.cos(0.7), 9);
    expect(apo.y).toBeCloseTo(-160 * Math.sin(0.7), 9);
    // Kepler's second law: r v is the same at both apsides.
    const peri_rv = 40 * Math.hypot(peri.vx, peri.vy);
    expect(160 * Math.hypot(apo.vx, apo.vy)).toBeCloseTo(peri_rv, 9);
    expect(Math.sign(peri.x * peri.vy - peri.y * peri.vx)).toBe(dir);
  });

  it('solves the Kepler equation in six steps for every orbit the contract allows', () => {
    for (const e of [0.1, 0.6, 0.9, 0.949]) {
      const spec = orbiting(e, 1, 0);
      for (let i = 0; i < 400; i++) {
        const t = (i / 400) * 40;
        const b = bodyState(spec, 0, t, fresh());
        // Recover E from the position and check M = E - e sin E.
        const ecc = Math.atan2(b.y / (100 * Math.sqrt(1 - e * e)), b.x / 100 + e);
        const mean = ecc - e * Math.sin(ecc);
        expect(Math.cos(mean - (TAU * t) / 40)).toBeCloseTo(1, 9);
      }
    }
  });

  it('a moon adds its planet’s motion to its own', () => {
    const moon = fxSunlike.bodies.find((b) => b.kind === 'moon')!;
    const m = bodyState(fxSunlike, moon.id, 9, fresh());
    const p = bodyState(fxSunlike, moon.parent, 9, fresh());
    expect(Math.hypot(m.x - p.x, m.y - p.y)).toBeCloseTo(moon.orbit!.a, 9);
  });

  it('pulsation swells and shrinks the radius', () => {
    const { period, amplitude } = fxGiant.bodies[0]!.pulsation!;
    const r = fxGiant.bodies[0]!.radius;
    expect(bodyState(fxGiant, 0, period / 4, fresh()).radius).toBeCloseTo(r * (1 + amplitude), 9);
    expect(bodyState(fxGiant, 0, (3 * period) / 4, fresh()).radius).toBeCloseTo(
      r * (1 - amplitude),
      9,
    );
  });

  it('surfaceBeta is the derivative of the radius', () => {
    const h = 1e-4;
    for (const t of [0, 1.3, 5.75]) {
      const [before, after] = [t - h, t + h].map((at) => bodyState(fxGiant, 0, at, fresh()).radius);
      expect(surfaceBeta(fxGiant, 0, t) * C_SU).toBeCloseTo((after! - before!) / (2 * h), 4);
    }
    expect(surfaceBeta(fxSunlike, 0, 3)).toBe(0);
  });

  it('pickups circle their body', () => {
    const p = fxEccentric.pickups[1]!;
    const at = pickupPos(fxEccentric, 1, 5, new Float64Array(2));
    const b = bodyState(fxEccentric, p.body, 5, fresh());
    expect(Math.hypot(at[0]! - b.x, at[1]! - b.y)).toBeCloseTo(p.r, 9);
    expect(Math.atan2(at[1]! - b.y, at[0]! - b.x)).toBeCloseTo(p.angle0 + p.angVel * 5 - TAU, 9);
  });
});
