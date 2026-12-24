import { Group, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import * as lorentz from '@/core/lorentz';
import { FlightCamera } from '../momentum/camera';
import type { CourseBody } from '../momentum/leaving';
import { attitudeOf, createFlightPose } from '../momentum/pose';
import glsl from '../shaders/relativity.glsl?raw';
import { boostOf, dopplerOf, seenDirection } from './boost';
import { magnification, seenLevel } from './canopy';
import { Join, TURN } from './depart';
import { holdAt } from './hold';
import { LeftBehind, wayGone } from './left-behind';
import { afterglowAt, glareOf, LightAhead, lightAhead, starKnot } from './light';
import { driveAt, flipAt } from './moment';
import { moveStars } from './moved-stars';
import { sampleCrossing } from './sample';
import { skyLight } from './sky';
import { Stream } from './stream';

const COURSE = new Vector3(0, 0, -1);
const MOONS = 1 / 400_000;
const off = (deg: number) => {
  const a = (deg * Math.PI) / 180;
  return new Vector3(Math.sin(a), 0, -Math.cos(a));
};
const seenDeg = (deg: number, level: number) => {
  const d = seenDirection(off(deg), COURSE, boostOf(level), new Vector3());
  return (Math.atan2(Math.hypot(d.x, d.y), -d.z) * 180) / Math.PI;
};

describe('where and how things are seen', () => {
  it('agrees with core/lorentz at speeds that it can hold', () => {
    for (const level of [0.5, 1, 3]) {
      const beta = Math.tanh(level * Math.LN2);
      const v = { x: 0, y: 0, z: -beta };
      for (const deg of [0, 10, 90, 150, 179]) {
        const d = off(deg);
        const core = lorentz.aberrate(d, v, { x: 0, y: 0, z: 0 });
        const mine = seenDirection(d, COURSE, boostOf(level), new Vector3());
        for (const k of ['x', 'y', 'z'] as const) expect(mine[k]).toBeCloseTo(core[k], 9);
        expect(dopplerOf(d, COURSE, boostOf(level))).toBeCloseTo(lorentz.doppler(d, v), 9);
      }
    }
  });
  it("puts the front half of the sky into the rulebook's patch", () => {
    for (const [level, deg] of [
      [1, 53],
      [2, 28],
      [3, 14],
      [6, 1.8],
      [8, 0.45],
    ] as const)
      expect(Math.abs(seenDeg(90, level) / deg - 1)).toBeLessThan(0.03);
  });
  it('still works at the top of the longest crossing', () => {
    expect(dopplerOf(COURSE, COURSE, boostOf(41))).toBeCloseTo(2 ** 41, -3);
    expect(seenDeg(90, 41)).toBeCloseTo((2 * 180) / Math.PI / 2 ** 41, 15);
  });
  it('is off in shaders that did not ask for it', () => {
    expect(glsl).not.toMatch(/^#define REL_BOOST/m);
    expect(glsl.match(/#ifdef REL_BOOST/g)).toHaveLength(6);
  });
});

describe('the canopy as a telescope', () => {
  /** Degrees from the course at which light of `tempK` at rest is seen as a dull red, in the magnified view. */
  const rimDeg = (tempK: number, level: number) => {
    const half = Math.sqrt((tempK * boostOf(level)) / 900 - 1) / boostOf(seenLevel(level));
    return (2 * Math.atan(half) * 180) / Math.PI;
  };
  it('changes nothing until the sky has folded up ahead', () => {
    for (const level of [0, 1, 3, 5]) {
      expect(seenLevel(level)).toBe(level);
      expect(magnification(level)).toBe(1);
    }
  });
  it('opens without a jump and never makes anything smaller than life', () => {
    for (let level = 0; level < 42; level += 0.01) {
      expect(Math.abs(seenLevel(level + 0.01) - seenLevel(level))).toBeLessThan(0.012);
      expect(magnification(level)).toBeGreaterThanOrEqual(1);
    }
  });
  it("lets the afterglow's rim grow to a third of a right angle or so and stay in view", () => {
    expect(rimDeg(2.7255, 10)).toBeLessThan(15);
    for (const level of [14, 20, 24, 30, 41]) {
      expect(rimDeg(2.7255, level)).toBeGreaterThan(25);
      expect(rimDeg(2.7255, level)).toBeLessThan(35);
    }
  });
  it('gives the light its true shift, whatever the size', () => {
    // The same sums as relDopplerApparent under REL_BOOST.
    const [boost, seen] = [boostOf(9), boostOf(seenLevel(9))];
    for (const deg of [0, 40, 90, 160]) {
      const rest = off(deg);
      const d = seenDirection(rest, COURSE, seen, new Vector3());
      const wide = ((1 + d.z) / (1 - d.z)) * seen * seen;
      const shift = (boost + wide / boost) / (1 + wide);
      expect(shift / dopplerOf(rest, COURSE, boost)).toBeCloseTo(1, 6);
    }
    expect(glsl).toContain('return (h.x * uRelBoost + wide / uRelBoost) / (h.x + wide);');
  });
  it('shows passing stars only where the ship covers light-years', () => {
    const stream = new Stream();
    const up = new Vector3(0, 1, 0);
    stream.update(COURSE, up, 8, 0, 10);
    expect(stream.object.visible).toBe(false);
    stream.update(COURSE, up, 22, 0.5, 10);
    expect(stream.object.visible).toBe(true);
    stream.dispose();
  });
});

describe('the light ahead', () => {
  it("has the afterglow's brightness from the rulebook", () => {
    expect(afterglowAt(10).suns / (70 * MOONS)).toBeCloseTo(1, 1);
    expect(afterglowAt(10.5).suns / (700 * MOONS)).toBeCloseTo(1, 1);
    expect(afterglowAt(14).suns).toBeCloseTo(0.09, 2);
    expect(afterglowAt(21).suns / afterglowAt(20).suns).toBeCloseTo(0.5, 1);
  });
  it('turns from red to white to blue', () => {
    const [r, , b] = lightAhead(10.5).color;
    expect(r).toBe(1);
    expect(b).toBeLessThan(0.45);
    expect(Math.min(...lightAhead(11.3).color)).toBeGreaterThan(0.6);
    expect(lightAhead(14).color[2]).toBe(1);
    expect(lightAhead(14).color[0]).toBeLessThan(0.5);
  });
  it('has its stars brightest at level 1.5 to 2, and halving after', () => {
    const at = (l: number) => starKnot(l).suns / starKnot(0).suns;
    expect(at(1.75)).toBeGreaterThan(at(0.75));
    expect(at(1.75)).toBeGreaterThan(at(3));
    expect(at(1.75)).toBeLessThan(5);
    expect(at(8) / at(7)).toBeCloseTo(0.5, 1);
  });
  it('is handed to the radio glow at the top of a short crossing', () => {
    expect(lightAhead(28.5).suns).toBeGreaterThan(9);
    expect(lightAhead(20).suns).toBeLessThan(0.02);
  });
  it('comes from a table without steps', () => {
    const table = new LightAhead();
    for (let l = 3; l < 44; l += 0.31) {
      expect(glareOf(table.at(l).suns)).toBeCloseTo(glareOf(lightAhead(l).suns), 1);
      expect(Math.abs(glareOf(table.at(l + 0.05).suns) - glareOf(table.at(l).suns))).toBeLessThan(
        0.04,
      );
    }
  });
  it('leaves the sky of a system as it is, and darkens the one of a crossing', () => {
    expect(skyLight(0)).toBe(1);
    expect(skyLight(6)).toBeLessThan(0.2);
  });
});

describe('the ship', () => {
  // Charge 1, 8 and the full burn: a long coast, one shorter than the flip, and none.
  it.each([4, 1, 0])('burns, turns and brakes %i levels short', (short) => {
    const c = sampleCrossing({ ly: 4, short });
    const flip = (s: number) => flipAt(c.at(s)).angle;
    expect(flip(c.total / 2 - 0.6)).toBe(0);
    expect(flip(c.total / 2)).toBeCloseTo(Math.PI / 2, 6);
    expect(flip(c.total / 2 + 0.6)).toBe(Math.PI);
    let before = 0;
    for (let s = -0.5; s < c.total + 1; s += 1 / 60) {
      const m = c.at(s);
      const { angle } = flipAt(m);
      expect(angle).toBeGreaterThanOrEqual(before);
      before = angle;
      // The fire never points to the side.
      if (angle > 0.5 && angle < Math.PI - 0.5) expect(driveAt(m)).toBe(0);
    }
    expect(driveAt(c.at(-0.1))).toBe(0);
    expect(driveAt(c.at(2))).toBe(1);
    expect(driveAt(c.at(c.total - 2))).toBe(1);
    expect(driveAt(c.at(c.total + 0.5))).toBe(0);
  });
  it('is dark for all of a coast but the first moment', () => {
    const c = sampleCrossing({ ly: 4, short: 4 });
    for (let s = c.burn + 0.3; s < c.burn + c.coast; s += 0.1) expect(driveAt(c.at(s))).toBe(0);
  });
  it("flies the plan's crossing in the shots", () => {
    const c = sampleCrossing({ ly: 4, short: 4 });
    expect(c.total).toBeCloseTo(21.3, 0);
    expect(c.coast).toBeCloseTo(10, 0);
    expect(c.at(c.total).leftLy).toBe(0);
    expect(c.at(0).leftLy).toBeCloseTo(4, 6);
  });
});

describe('the stars after a crossing', () => {
  const count = 2000;
  const star = new Float32Array(4 * count);
  const light = new Float32Array(3 * count).fill(1);
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * i + 1) / count;
    const r = Math.sqrt(1 - y * y);
    star.set([r * Math.cos(2.4 * i), y, r * Math.sin(2.4 * i), -1], 4 * i);
  }
  const turned = (ly: number) => {
    const { star: now } = moveStars({ star, light }, ly, COURSE, 1);
    return Array.from({ length: count }, (_, i) => {
      const [a, b] = [star.subarray(4 * i, 4 * i + 3), now.subarray(4 * i, 4 * i + 3)];
      const chord = Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
      return (2 * Math.asin(Math.min(1, chord / 2)) * 180) / Math.PI;
    }).sort((x, y) => x - y);
  };
  it('are nearly the same 4 light-years on, but for a handful', () => {
    const by = turned(4.2);
    expect(by[count / 2]).toBeLessThan(1);
    expect(by[count - 1]).toBeGreaterThan(3);
    expect(star[3]).toBe(-1);
  });
  it('move more over a longer way', () => {
    expect(turned(50)[count / 2]!).toBeGreaterThan(5 * turned(4.2)[count / 2]!);
  });
});

describe('the join of a flight to the crossing', () => {
  const SPEED = 160;
  const START = new Vector3(40, -20, -3000);
  const flown = new PerspectiveCamera(74, 16 / 9);
  const from = {
    position: new Vector3(52, -11, -3003),
    velocity: new Vector3(310, 60, -480),
    nose: new Vector3(0.6, 0, -0.8),
    up: new Vector3(0, 1, 0).applyAxisAngle(new Vector3(0.6, 0, -0.8), 1.1),
    camera: flown,
  };
  flown.position.copy(from.position).add(new Vector3(-8, 5, 11));
  flown.lookAt(from.position.clone().add(new Vector3(30, 0, -60)));

  /** The crossing's own line at a moment, and the join on top of it. */
  const at = (seconds: number, join = new Join(from)) => {
    const pose = createFlightPose();
    pose.position.copy(START).addScaledVector(COURSE, SPEED * seconds);
    pose.velocity.copy(COURSE).multiplyScalar(SPEED);
    attitudeOf(pose.nose, pose.up, pose.attitude);
    const camera = new PerspectiveCamera(80, 16 / 9);
    camera.position.copy(pose.position).add(new Vector3(0, 5, 13));
    join.apply(seconds, pose, camera);
    return { pose, camera };
  };

  it("starts with the flight's last picture", () => {
    const { pose, camera } = at(0);
    for (const key of ['position', 'velocity', 'nose', 'up'] as const)
      expect(pose[key].distanceTo(from[key])).toBeLessThan(1e-9);
    expect(pose.attitude.angleTo(attitudeOf(from.nose, from.up, new Quaternion()))).toBeLessThan(
      1e-6,
    );
    expect(camera.position.distanceTo(flown.position)).toBeLessThan(1e-9);
    expect(camera.quaternion.angleTo(flown.quaternion)).toBeLessThan(1e-6);
    expect(camera.fov).toBe(74);
    // The drawing uses the matrix.
    expect(camera.matrixWorld.elements[12]).toBeCloseTo(flown.position.x, 9);
  });
  it('is over after a second and a half, and nothing of it is left', () => {
    const { pose, camera } = at(1.5);
    expect(pose.position.distanceTo(new Vector3(40, -20, -3240))).toBeLessThan(1e-9);
    expect(pose.nose.angleTo(COURSE)).toBe(0);
    expect(camera.fov).toBe(80);
  });
  it('turns a ship that arrives tail first round its own roof', () => {
    const up = new Vector3(0, 1, 0);
    const join = new Join({ ...from, nose: COURSE.clone().negate(), up });
    for (let t = 0; t < 1; t += 0.05) {
      const { pose } = at(t, join);
      expect(pose.up.angleTo(up)).toBeLessThan(1e-3);
    }
    expect(at(1, join).pose.nose.angleTo(COURSE)).toBeLessThan(1e-6);
  });
  it('never jumps: the ship goes as fast as it says, and turns as fast as it says', () => {
    const dt = 1e-4;
    for (let t = 0.05; t < 1.6; t += 0.05) {
      const [a, now, b] = [at(t - dt), at(t), at(t + dt)];
      const speed = b.pose.position
        .clone()
        .sub(a.pose.position)
        .divideScalar(2 * dt);
      // The cubic's speed has a corner where it ends, and so has the test's slope there.
      expect(speed.distanceTo(now.pose.velocity)).toBeLessThan(0.5);
      const turn = a.pose.attitude.angleTo(b.pose.attitude) / (2 * dt);
      expect(turn).toBeCloseTo(now.pose.turn.length(), 1);
      expect(a.camera.quaternion.angleTo(b.camera.quaternion)).toBeLessThan(0.002);
    }
  });
  it("shows the gate's hold until the ship has come round, and nothing in the flight's last picture", () => {
    expect(holdAt(0, TURN).power).toBe(0);
    for (const t of [0.2, 0.5, TURN - 0.01])
      expect(holdAt(t, TURN)).toEqual({ radius: 1, power: 1, back: 0, isHolding: true });
    // The ship is on its course when it is let go.
    expect(at(TURN).pose.nose.angleTo(COURSE)).toBeLessThan(1e-6);
    const after = holdAt(TURN + 0.15, TURN);
    expect(after.isHolding).toBe(false);
    expect(after.back).toBeGreaterThan(5);
    expect(holdAt(TURN + 1, TURN).power).toBe(0);
  });
  it('goes on looking back when the pilot does', () => {
    const camera = new PerspectiveCamera();
    const chase = new FlightCamera(camera);
    chase.mode = 'free';
    chase.setLook(0, 1);
    chase.snapLook();
    chase.update(createFlightPose(), new Vector3(), 0, 0, 0);
    expect(camera.getWorldDirection(new Vector3()).dot(COURSE)).toBeLessThan(-0.95);
  });
  it('keeps what it was given when the flight goes on', () => {
    const camera = flown.clone();
    const given = { ...from, position: from.position.clone(), camera };
    const join = new Join(given);
    given.position.set(0, 0, 0);
    camera.position.set(0, 0, 0);
    expect(at(0, join).camera.position.distanceTo(flown.position)).toBeLessThan(1e-9);
  });
});

describe('what the ship leaves behind', () => {
  const frame = { alpha: 1, dt: 0.01, time: 1 };
  const setup = () => {
    const home = new Group();
    const object = new Group();
    home.add(object);
    const told: { back: Vector3 | null; beta: number }[] = [];
    const body: CourseBody = {
      object,
      leave: (back, beta = 0) => told.push({ back: back?.clone() ?? null, beta }),
      update: () => {},
    };
    const scene = new Scene();
    const left = new LeftBehind(scene);
    left.take([body]);
    return { home, object, told, scene, left };
  };

  it('falls back as far as an even push takes the ship', () => {
    const c = 299_792.458 / 25;
    const k = 1 / 3;
    // Slowly, it is half the push times the time squared. The push is c / k.
    expect(wayGone(0.003, 0.003 / k / Math.LN2) / (0.5 * (c / k) * 0.003 ** 2)).toBeCloseTo(1, 4);
    expect(wayGone(1, 1 / k / Math.LN2)).toBeCloseTo(c * k * (Math.cosh(3) - 1), 6);
    expect(wayGone(0, 0)).toBe(0);
    // The sums of a whole crossing agree.
    const crossing = sampleCrossing({ ly: 4.2, short: 4 });
    const at = crossing.at(3);
    const ly = 4.2 - at.leftLy;
    expect(wayGone(3, at.level) / ((ly * 9.4607e12) / 25)).toBeCloseTo(1, 2);
  });
  it('stands at the gate where the flight had it, and is given back when it is out of sight', () => {
    const { home, object, told, scene, left } = setup();
    const { at } = sampleCrossing({ ly: 4.2, short: 4 });
    const camera = new PerspectiveCamera();
    left.update(at(0), COURSE, 0, camera, frame);
    expect(object.parent).toBe(scene);
    expect(told.at(-1)!.back!.length()).toBe(0);
    expect(told.at(-1)!.beta).toBe(0);
    left.update(at(0.5), COURSE, 0.9, camera, frame);
    // Behind is against the course.
    expect(told.at(-1)!.back!.z).toBeGreaterThan(1000);
    left.update(at(1.5), COURSE, 0.999, camera, frame);
    expect(object.parent).toBe(home);
    expect(told.at(-1)!.back).toBeNull();
  });
  it('is given back at once on a restart', () => {
    const { home, object, told, left } = setup();
    left.giveBack();
    expect(object.parent).toBe(home);
    expect(told.at(-1)!.back).toBeNull();
  });
});
