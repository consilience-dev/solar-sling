import { describe, expect, it } from 'vitest';
import type { Rng } from '@/contracts/core-api';
import type { Vec2, Vec3 } from '@/contracts/math';
import * as L from './lorentz';
import { makeRng } from './prng';
import { dot3, len2, len3, rot2, scale2, v2, v3 } from './vec';

const DEG = Math.PI / 180;

function randomVel(rng: Rng, max: number): Vec2 {
  const speed = rng.range(0, max);
  const angle = rng.range(-Math.PI, Math.PI);
  return v2(speed * Math.cos(angle), speed * Math.sin(angle));
}

function randomDir(rng: Rng): Vec3 {
  const z = rng.range(-1, 1);
  const a = rng.range(-Math.PI, Math.PI);
  const r = Math.sqrt(1 - z * z);
  return v3(r * Math.cos(a), r * Math.sin(a), z);
}

/** Tracks a maximum that a NaN always replaces, so a NaN fails the final assertion. */
function maxTracker() {
  let max = 0;
  return {
    add: (x: number) => {
      if (!(x <= max)) max = x;
    },
    get value() {
      return max;
    },
  };
}

describe('conversions', () => {
  it('agree with the hyperbolic definitions', () => {
    for (const w of [-3, -0.3, 0, 0.05, 1, 3.5]) {
      const beta = L.betaOfW(w);
      expect(beta).toBeCloseTo(Math.tanh(w), 14);
      expect(L.gamma(beta)).toBeCloseTo(Math.cosh(w), 11);
      expect(L.wOfBeta(beta)).toBeCloseTo(w, 12);
    }
    expect(L.wOfP(Math.sinh(2) * 0.6, -Math.sinh(2) * 0.8)).toBeCloseTo(2, 13);
  });

  it('proper velocity round-trips and may be converted in place', () => {
    const p = v2(3, -4);
    const beta = L.betaOfP(p, v2());
    expect(len2(beta)).toBeCloseTo(5 / Math.sqrt(26), 14);
    expect(L.pOfBeta(beta, beta)).toBe(beta);
    expect(beta.x).toBeCloseTo(3, 12);
    expect(beta.y).toBeCloseTo(-4, 12);
  });
});

describe('velocity addition', () => {
  it('matches the parallel/perpendicular form in the spec', () => {
    const rng = makeRng(21);
    const err = maxTracker();
    for (let i = 0; i < 1000; i++) {
      const u = randomVel(rng, 0.99);
      const v = randomVel(rng, 0.99);
      const speed = len2(u);
      const n = scale2(u, 1 / speed);
      const par = v.x * n.x + v.y * n.y;
      const g = 1 / Math.sqrt(1 - speed * speed);
      const got = L.addVel(u, v, v2());
      const want = (k: 'x' | 'y') =>
        (u[k] + par * n[k] + (v[k] - par * n[k]) / g) / (1 + speed * par);
      err.add(Math.abs(got.x - want('x')));
      err.add(Math.abs(got.y - want('y')));
    }
    expect(err.value).toBeLessThan(1e-12);
  });

  it('round-trips, stays below light speed and composes gamma for 10,000 random pairs', () => {
    const rng = makeRng(22);
    const roundTrip = maxTracker();
    const speed = maxTracker();
    const gammaError = maxTracker();
    const g = (v: Vec2) => 1 / Math.sqrt(1 - v.x * v.x - v.y * v.y);
    for (let i = 0; i < 10_000; i++) {
      const u = randomVel(rng, 0.999);
      const vPrime = randomVel(rng, 0.999);
      const v = L.addVel(u, vPrime, v2());
      speed.add(len2(v));
      const want = g(u) * g(vPrime) * (1 + u.x * vPrime.x + u.y * vPrime.y);
      gammaError.add(Math.abs(g(v) / want - 1));
      const back = L.subVel(u, v, v2());
      roundTrip.add(Math.abs(back.x - vPrime.x));
      roundTrip.add(Math.abs(back.y - vPrime.y));
    }
    expect(roundTrip.value).toBeLessThan(1e-10);
    expect(speed.value).toBeLessThan(1);
    expect(gammaError.value).toBeLessThan(1e-8);
  });

  it('round-trips at the collinear extreme, where the sum passes the frame clamp', () => {
    const u = v2(0.999, 0);
    const v = L.addVel(u, u, v2());
    expect(v.x).toBeGreaterThan(L.BETA_MAX);
    expect(L.subVel(u, v, v2()).x).toBeCloseTo(0.999, 10);
  });

  it('adds rapidities when collinear', () => {
    for (const [a, b] of [
      [0.3, 0.5],
      [2, 1.5],
      [-1, 2.5],
      [3, -3],
    ] as const) {
      const v = L.addVel(v2(0, Math.tanh(a)), v2(0, Math.tanh(b)), v2());
      expect(v.x).toBe(0);
      expect(v.y).toBeCloseTo(Math.tanh(a + b), 13);
    }
  });

  it('allows out to alias either input', () => {
    const want = L.addVel(v2(0.5, 0.2), v2(-0.1, 0.7), v2());
    const u = v2(0.5, 0.2);
    expect(L.addVel(u, v2(-0.1, 0.7), u)).toEqual(want);
    const v = v2(-0.1, 0.7);
    expect(L.addVel(v2(0.5, 0.2), v, v)).toEqual(want);
  });
});

describe('guard rails', () => {
  it('returns the input for a frame at rest', () => {
    expect(L.addVel(v2(), v2(0.3, 0.4), v2())).toEqual({ x: 0.3, y: 0.4 });
    expect(L.addVel(v2(1e-13, 0), v2(0.3, 0.4), v2())).toEqual({ x: 0.3, y: 0.4 });
    expect(L.aberrate(v3(0, 0, 1), v3(), v3())).toEqual({ x: 0, y: 0, z: 1 });
    expect(L.doppler(v3(0, 0, 1), v3())).toBe(1);
  });

  it('never gives NaN or a speed of 1, even for input at or above light speed', () => {
    const speeds = [0, 1e-13, 0.5, 0.999999, 1, 5, 1e9];
    const ok = (x: number) => expect(Number.isFinite(x)).toBe(true);
    for (const a of speeds) {
      ok(L.gamma(a));
      ok(L.wOfBeta(-a));
      expect(L.betaOfW(a)).toBeLessThan(1);
      expect(len2(L.betaOfP(v2(a, a), v2()))).toBeLessThan(1);
      ok(len2(L.pOfBeta(v2(a, a), v2())));
      for (const b of speeds) {
        for (const sign of [1, -1]) {
          for (const f of [L.addVel, L.subVel]) {
            const speed = len2(f(v2(a, 0), v2(sign * b, 0), v2()));
            ok(speed);
            expect(speed).toBeLessThan(1);
          }
        }
      }
      for (const dir of [v3(0, 0, 1), v3(0, 0, -1), v3(1, 0, 0)]) {
        expect(len3(L.aberrate(dir, v3(0, 0, a), v3()))).toBeCloseTo(1, 12);
        expect(len3(L.unaberrate(dir, v3(0, 0, a), v3()))).toBeCloseTo(1, 12);
        expect(L.doppler(dir, v3(0, 0, a))).toBeGreaterThan(0);
        ok(L.doppler(dir, v3(0, 0, a)));
      }
    }
  });
});

describe('slingGain', () => {
  const inputs = [0.3, 1, 2, 3, 3.5];
  const bodies = [0.05, 0.2, 0.3];

  it('leaves along the body at w_rel + phi, against it at |w_rel - phi|', () => {
    for (const w of inputs) {
      for (const phi of bodies) {
        for (const alphaIn of [0.4, 1.5, 2.8]) {
          const cosh =
            Math.cosh(phi) * Math.cosh(w) * (1 - Math.tanh(phi) * Math.tanh(w) * Math.cos(alphaIn));
          const wRel = Math.acosh(cosh);
          expect(L.slingGain(w, phi, alphaIn, 0)).toBeCloseTo(wRel + phi - w, 9);
          expect(L.slingGain(w, phi, alphaIn, Math.PI)).toBeCloseTo(Math.abs(wRel - phi) - w, 9);
        }
      }
    }
  });

  it('gives exactly 2 phi for a head-on pass turned along the body', () => {
    for (const w of inputs)
      for (const phi of bodies)
        expect(Math.abs(L.slingGain(w, phi, Math.PI, 0) - 2 * phi)).toBeLessThan(1e-9);
  });

  it('gives nothing along in and along out, down to a ship that matches the body', () => {
    for (const w of inputs)
      for (const phi of bodies) expect(Math.abs(L.slingGain(w, phi, 0, 0))).toBeLessThan(1e-9);
  });

  it('flings a ship that the body overtakes from behind by twice the difference', () => {
    expect(L.slingGain(0.1, 0.3, 0, 0)).toBeCloseTo(0.4, 12);
  });

  it('approaches the ultra-relativistic limit', () => {
    const phi = 0.4;
    for (const [a, b] of [
      [0.3, 1],
      [2, 0.5],
      [1.5, 3],
    ] as const) {
      const limit = Math.log(
        (Math.cosh(phi) - Math.sinh(phi) * Math.cos(a)) *
          (Math.cosh(phi) + Math.sinh(phi) * Math.cos(b)),
      );
      expect(Math.abs(L.slingGain(3, phi, a, b) - limit)).toBeLessThan(0.01);
      // The corrections fall as exp(-2w), so the limit itself is exact.
      expect(Math.abs(L.slingGain(14, phi, a, b) - limit)).toBeLessThan(1e-9);
    }
  });

  it('is phi times the turn toward the body for a slow body', () => {
    const phi = 1e-6;
    for (const w of [0.5, 1, 3])
      for (const [a, b] of [
        [0.3, 1],
        [2, 0.5],
        [1.5, 3],
      ] as const) {
        const linear = phi * (Math.cos(b) - Math.cos(a));
        expect(Math.abs(L.slingGain(w, phi, a, b) - linear)).toBeLessThan(1e-9);
      }
  });

  it('equals an explicit engage, rotate and release for 1,000 random cases', () => {
    const rng = makeRng(31);
    const err = maxTracker();
    for (let i = 0; i < 1000; i++) {
      const w = rng.range(0.05, 3.5);
      const phi = rng.range(0.01, 1);
      const alphaIn = rng.range(-Math.PI, Math.PI);
      const alphaOut = rng.range(-Math.PI, Math.PI);
      const bodyAngle = rng.range(-Math.PI, Math.PI);
      const along = (speed: number, angle: number) => rot2(v2(speed, 0), bodyAngle + angle);
      const u = along(Math.tanh(phi), 0);
      const engaged = L.subVel(u, along(Math.tanh(w), alphaIn), v2());
      const released = L.addVel(u, along(len2(engaged), alphaOut), v2());
      const gain = L.wOfBeta(len2(released)) - w;
      err.add(Math.abs(L.slingGain(w, phi, alphaIn, alphaOut) - gain));
    }
    expect(err.value).toBeLessThan(1e-9);
  });
});

describe('aberration and Doppler', () => {
  const beta = v3(0, 0, 0.995);
  const fromAxis = (deg: number) => v3(Math.sin(deg * DEG), 0, Math.cos(deg * DEG));
  const angle = (d: Vec3) => Math.atan2(Math.sqrt(d.x * d.x + d.y * d.y), d.z) / DEG;

  it('gives the reference numbers at beta = 0.995', () => {
    expect(angle(L.aberrate(fromAxis(90), beta, v3()))).toBeCloseTo(5.73, 2);
    // Spec section 5 prints 60.0 here. The spec's own formula gives 59.56, and so does the independent
    // half-angle form tan(a'/2) = tan(a/2) sqrt((1 - b) / (1 + b)), so the test uses the formula.
    const half = Math.atan(Math.tan(85 * DEG) * Math.sqrt(0.005 / 1.995));
    expect((2 * half) / DEG).toBeCloseTo(59.56, 2);
    expect(angle(L.aberrate(fromAxis(170), beta, v3()))).toBeCloseTo((2 * half) / DEG, 9);
    expect(Math.abs(L.doppler(v3(0, 0, 1), beta) - 19.97)).toBeLessThan(0.01);
  });

  it('inverts, stays unit length, and Doppler agrees between frames', () => {
    const rng = makeRng(41);
    const inverse = maxTracker();
    const length = maxTracker();
    const dopplerError = maxTracker();
    for (let i = 0; i < 10_000; i++) {
      const d = randomDir(rng);
      const speed = rng.range(0, 0.9995);
      const n = randomDir(rng);
      const b = v3(n.x * speed, n.y * speed, n.z * speed);
      const seen = L.aberrate(d, b, v3());
      length.add(Math.abs(len3(seen) - 1));
      const back = L.unaberrate(seen, b, v3());
      inverse.add(Math.abs(back.x - d.x) + Math.abs(back.y - d.y) + Math.abs(back.z - d.z));
      const apparent = 1 / (L.gamma(speed) * (1 - dot3(b, seen)));
      dopplerError.add(Math.abs(L.doppler(d, b) / apparent - 1));
    }
    expect(length.value).toBeLessThan(1e-14);
    expect(inverse.value).toBeLessThan(1e-10);
    expect(dopplerError.value).toBeLessThan(1e-10);
  });

  it('allows out to alias the direction', () => {
    const d = fromAxis(40);
    const want = L.aberrate(d, beta, v3());
    expect(L.aberrate(d, beta, d)).toEqual(want);
  });
});
