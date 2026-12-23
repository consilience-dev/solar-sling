import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { drawnRadius, halfAngle, type Reach, seenDistance } from './distance';
import { type FlybyPoint, makeFlyby } from './flyby';
import { floorShare, GravityUp } from './gravity-up';
import { orbitSeconds, shadowAngle } from './hole';
import { NOISE_CELLS, noiseField } from './noise';
import { TUNING } from './world';

const REACH: Reach = { exact: 2650, double: 750, power: 2 };
const R = 1500;

describe('how large a world looks', () => {
  it('is exactly true near it', () => {
    for (const height of [0, 1, 190, 1800, 2650]) {
      expect(seenDistance(R + height, R, REACH)).toBe(R + height);
      expect(drawnRadius(R + height, R, REACH)).toBe(R);
    }
  });

  it('grows the whole way in, without a jump or a kink', () => {
    let last = 0;
    let lastGrowth: number | null = null;
    for (let d = R + 12_000; d > R + 1; d -= 1) {
      const angle = halfAngle(d, R, REACH);
      expect(angle).toBeGreaterThan(last);
      const growth =
        Math.log(seenDistance(d + 1, R, REACH) - R) - Math.log(seenDistance(d, R, REACH) - R);
      if (lastGrowth !== null && d > R + 200)
        expect(Math.abs(growth - lastGrowth)).toBeLessThan(1e-4);
      last = angle;
      lastGrowth = growth;
    }
  });

  it('goes from a dot to more than half the sky in one approach', () => {
    const degrees = (d: number) => (360 / Math.PI) * halfAngle(d, R, REACH);
    expect(degrees(R + 7000)).toBeLessThan(2);
    expect(degrees(R + 190)).toBeGreaterThan(120);
  });

  it('is drawn inside its true surface, so it never covers a rock that is in front of it', () => {
    for (let d = R + 10; d < 20_000; d *= 1.1)
      expect(drawnRadius(d, R, REACH)).toBeLessThanOrEqual(R);
  });
});

describe('how large a black hole looks', () => {
  const radius = 675;
  const reach: Reach = { exact: 3.5 * radius, double: 750, power: 2 };
  const degrees = (d: number) => (360 / Math.PI) * shadowAngle(d, radius, reach);

  it('is the shadow of general relativity where the way is true', () => {
    // 27/4 (1 - 1/r) / r² is the square of its sine, r in horizon radii.
    const sine = Math.sin(shadowAngle(4 * radius, radius, reach));
    expect(sine ** 2).toBeCloseTo((27 / 4) * (3 / 4 / 16), 10);
  });

  it('has gas that never seems to outrun light, however large it is', () => {
    const cuOfLight = 299_792 / 25;
    for (const r of [100, 675, 40_000, 500_000]) {
      const inner = 3;
      const speed = (2 * Math.PI * inner * r) / (orbitSeconds(r) * inner ** 1.5);
      expect(speed / cuOfLight).toBeLessThan(0.41);
    }
  });

  it('grows the whole way in without a jump, from a dot to a third of the sky', () => {
    let last = degrees(20_000);
    expect(last).toBeLessThan(0.5);
    for (let d = 19_990; d > 3 * radius; d -= 10) {
      const now = degrees(d);
      expect(now).toBeGreaterThan(last);
      expect(now / last).toBeLessThan(1.02);
      last = now;
    }
    expect(last).toBeGreaterThan(80);
  });
});

describe('the flight past it', () => {
  const pass = { radius: R, height: 190, speed: 270, bend: 1.35, lean: 0.5 };
  const path = makeFlyby(pass);
  const at = (t: number): FlybyPoint =>
    path.at(t, { position: new Vector3(), velocity: new Vector3() });

  it('is lowest at 0, and as low as asked', () => {
    expect(at(0).position.length()).toBeCloseTo(R + 190, 6);
    for (const t of [-20, -3, -0.1, 0.1, 5])
      expect(at(t).position.length()).toBeGreaterThan(R + 190);
  });

  it('comes in level, passes under the world and is bent by the angle asked for', () => {
    const level = at(-4000).velocity.normalize();
    expect(level.dot(new Vector3(0, 0, -1))).toBeCloseTo(1, 2);
    expect(at(0).position.y).toBeLessThan(-1000);
    expect(level.angleTo(at(4000).velocity)).toBeCloseTo(1.35, 1);
  });

  it('gains speed only from the fall and gives it all back', () => {
    const e = 1 / Math.sin(pass.bend / 2);
    const mass = ((R + 190) / (e - 1)) * pass.speed ** 2;
    for (const t of [-20, -6, -1, 0, 2, 15]) {
      const { position, velocity } = at(t);
      expect(velocity.lengthSq() / 2 - mass / position.length()).toBeCloseTo(
        pass.speed ** 2 / 2,
        3,
      );
    }
  });

  it('moves as its velocity says', () => {
    for (const t of [-12, -2, 0.3, 7]) {
      const h = 1e-4;
      const v = at(t + h)
        .position.sub(at(t - h).position)
        .divideScalar(2 * h);
      expect(v.distanceTo(at(t).velocity)).toBeLessThan(0.01);
    }
  });
});

describe('the up of the view near a world', () => {
  const sight = new Vector3(0, 0, -1);
  const dt = 1 / 60;

  it('is left alone while the world looks small', () => {
    expect(floorShare((5 * Math.PI) / 180)).toBe(0);
    expect(floorShare((45 * Math.PI) / 180)).toBe(1);
    const g = new GravityUp();
    for (let i = 0; i < 600; i++) g.update(sight, new Vector3(0, -1, 0), 0.09, dt);
    expect(g.up.y).toBeCloseTo(1, 6);
  });

  it('turns a world overhead into the floor, never faster than 30 degrees a second', () => {
    const g = new GravityUp();
    const away = new Vector3(0.1, -1, 0).normalize();
    const last = g.up.clone();
    for (let i = 0; i < 1200; i++) {
      g.update(sight, away, 2, dt);
      expect(g.up.angleTo(last) / dt).toBeLessThanOrEqual(Math.PI / 6 + 1e-6);
      last.copy(g.up);
    }
    expect(g.up.angleTo(away)).toBeLessThan(0.02);
  });

  it('has the world of the demo as its floor 3 s before the lowest point', () => {
    for (const lean of [0.05, 0.5]) {
      const path = makeFlyby({ radius: R, height: 190, speed: 270, bend: 1.35, lean });
      const point = { position: new Vector3(), velocity: new Vector3() };
      const g = new GravityUp();
      const away = new Vector3();
      const way = new Vector3();
      const last = new Vector3(0, 0, -1);
      const turn = new Quaternion();
      for (let i = 0; i <= 17 / dt; i++) {
        path.at(-20 + i * dt, point);
        way.copy(point.velocity).normalize();
        if (i > 0) g.up.applyQuaternion(turn.setFromUnitVectors(last, way));
        last.copy(way);
        away.copy(point.position).normalize();
        g.update(way, away, 2 * halfAngle(point.position.length(), R, REACH), dt);
      }
      away.addScaledVector(way, -away.dot(way)).normalize();
      expect(g.up.angleTo(away)).toBeLessThan(0.05);
    }
  });

  it('keeps to the side it began to turn to', () => {
    const g = new GravityUp();
    let turned = 0;
    const last = g.up.clone();
    for (let i = 0; i < 900; i++) {
      // The world passes from a little left of overhead to a little right of it, and back.
      const away = new Vector3(0.1 * Math.sin(i / 20), -1, 0).normalize();
      g.update(sight, away, 2, dt);
      turned += new Vector3().crossVectors(last, g.up).dot(sight);
      last.copy(g.up);
    }
    expect(Math.abs(turned)).toBeGreaterThan(2.9);
  });

  it('holds still while the ship flies straight at the world', () => {
    const g = new GravityUp();
    for (let i = 0; i < 300; i++) g.update(sight, new Vector3(0.05, 0, 1).normalize(), 2, dt);
    expect(g.up.y).toBeCloseTo(1, 6);
  });
});

it('the noise repeats without a seam, and its slopes are its own', () => {
  const field = noiseField();
  const size = 64;
  const at = (x: number, y: number, z: number, k: number) =>
    field[4 * ((x % size) + size * ((y % size) + size * (z % size))) + k]!;
  const step = NOISE_CELLS / size;
  let worst = 0;
  for (let i = 0; i < size; i++) {
    const slope = (at(i + 2, 9, 31, 0) - at(i, 9, 31, 0)) / (2 * step);
    worst = Math.max(worst, Math.abs(slope - at(i + 1, 9, 31, 1)));
  }
  expect(worst).toBeLessThan(0.25);
});

describe('the edge of a world', () => {
  it('lies over its air, so that no dark sky shows through along the limb', () => {
    expect(TUNING.order.air).toBeLessThan(TUNING.order.ground);
  });
});
