import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts';
import { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import { FlightCamera } from './camera';
import { asideBy, closestPass, driftPoint, nextGate, onScreen, type ScreenPoint } from './hud';
import { createFlightPose, type FlightPose, interpolateFlight } from './pose';
import { BoostTrail } from './trail';

const IDLE: momentum.FlightInput = {
  ...{ engine: 'rocket', pitch: 0, yaw: 0, roll: 0, dirX: 0, dirY: 0 },
  ...{ thrust: false, boost: false, dodge: false },
};
const leg = momentum.makeLeg(3);
const start = (w = 0.8) => momentum.createFlight(leg, w);
const poseOf = (s: momentum.FlightState): FlightPose =>
  interpolateFlight(s, s, 1, createFlightPose());
const camera = () => new PerspectiveCamera(70, 16 / 9, 0.5, 60_000);
const point = (): ScreenPoint => ({ x: 0, y: 0, held: false });

describe('pose', () => {
  it('turns the model so that its front is the nose and its top is up, mirrored in z', () => {
    const s = start();
    s.nose = [1, 0, 0];
    s.up = [0, 0, 1];
    const pose = poseOf(s);
    const front = new Vector3(0, 0, -1).applyQuaternion(pose.attitude);
    const top = new Vector3(0, 1, 0).applyQuaternion(pose.attitude);
    expect(front.distanceTo(new Vector3(1, 0, 0))).toBeLessThan(1e-6);
    expect(top.distanceTo(new Vector3(0, 0, -1))).toBeLessThan(1e-6);
  });
});

describe('push', () => {
  it('is the nose with the rocket, and the held direction with the gravity drive', () => {
    const s = start();
    s.nose = [1, 0, 0];
    expect(poseOf(s).push.x).toBeCloseTo(1, 6);
    expect(poseOf(s).aiming).toBe(true);
    s.engine = 'drive';
    s.push = [0, 0.6, 0.8];
    const pose = poseOf(s);
    expect(pose.push.distanceTo(new Vector3(0, 0.6, -0.8))).toBeLessThan(1e-6);
    s.push = [0, 0, 0];
    expect(poseOf(s).aiming).toBe(false);
  });
});

describe('cameras', () => {
  const target = new Vector3(leg.destination.x, leg.destination.y, -leg.destination.z);
  const settle = (s: momentum.FlightState, mode: 'target' | 'ship') => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    chase.mode = mode;
    const pose = poseOf(s);
    for (let i = 0; i < 120; i++) chase.update(pose, target, false, 1 / 60, i / 60, 0);
    return { cam, chase, pose };
  };

  it('keeps the destination and the ship in view while the ship tumbles', () => {
    const s = start();
    for (const [nose, up] of [
      [
        [0, 0, 1],
        [0, 1, 0],
      ],
      [
        [0, 0, -1],
        [0, -1, 0],
      ],
      [
        [1, 0, 0],
        [0, 0, 1],
      ],
    ] as Array<[momentum.Dir, momentum.Dir]>) {
      s.nose = nose;
      s.up = up;
      const { cam, pose } = settle(s, 'target');
      expect(onScreen(target, cam, 0.8, point()).held).toBe(false);
      const ship = onScreen(pose.position, cam, 0.8, point());
      expect(ship.held).toBe(false);
      expect(ship.y).toBeLessThan(0);
      // The horizon stays level.
      expect(new Vector3(1, 0, 0).transformDirection(cam.matrixWorld).y).toBeCloseTo(0, 6);
    }
  });

  it('keeps the ship in the middle 60% of the frame on the way to the destination', () => {
    const cam = camera();
    const at = new Vector3();
    for (const [offX, offY] of [
      [0, 0],
      [150, 0],
      [0, 150],
      [0, -150],
      [250, -250],
    ] as const)
      for (const [vx, vy] of [
        [0, 220],
        [0, -220],
        [250, 0],
        [-160, -160],
      ] as const) {
        const chase = new FlightCamera(cam);
        const s = start();
        for (let i = 0; i < 300; i++) {
          s.z = leg.destination.z - 1000 + (i * s.vz) / 60;
          // Comes past its offset 700 cu before the gate, at full thrust and just after a boost.
          s.x = leg.destination.x + offX + (vx * (i - 100)) / 60;
          s.y = leg.destination.y + offY + (vy * (i - 100)) / 60;
          if (i === 100) chase.punch(9);
          const pose = poseOf(s);
          chase.update(pose, target, true, 1 / 60, i / 60, 0);
          at.copy(pose.position).project(cam);
          expect(Math.max(Math.abs(at.x), Math.abs(at.y))).toBeLessThan(0.45);
        }
      }
  });

  it('puts the ship camera behind the nose, with the top of the ship up', () => {
    const s = start();
    s.nose = [1, 0, 0];
    s.up = [0, 0, 1];
    const { chase, cam, pose } = settle(s, 'ship');
    expect(cam.position.x).toBeLessThan(pose.position.x - 10);
    const { right, up } = chase.axes();
    // Up on the screen is the way the top of the ship points, in the axes of the leg.
    expect(up[2]).toBeGreaterThan(0.9);
    expect(right[1]).toBeGreaterThan(0.9);
  });

  it('does not whip round at the gate', () => {
    const s = start();
    const cam = camera();
    const chase = new FlightCamera(cam);
    const last = new Vector3();
    const look = new Vector3();
    // Coasts past the gate's plane, well to its side.
    s.x = leg.destination.x + 100;
    s.y = leg.destination.y;
    for (let i = 0; i < 240; i++) {
      s.z = leg.destination.z - 400 + i * 2;
      chase.update(poseOf(s), target, false, 1 / 60, i / 60, 0);
      cam.getWorldDirection(look);
      if (i > 0) expect(look.angleTo(last)).toBeLessThan(0.02);
      last.copy(look);
    }
  });
});

describe('markers', () => {
  it('holds points at the edge on their own side, also when they are behind', () => {
    const cam = camera();
    cam.updateMatrixWorld();
    const ahead = onScreen(new Vector3(0, 0, -100), cam, 0.86, point());
    expect(ahead).toEqual({ x: 0, y: 0, held: false });
    const right = onScreen(new Vector3(500, 0, -100), cam, 0.86, point());
    expect(right.held).toBe(true);
    expect(right.x).toBeCloseTo(0.86 * 960, 5);
    const behind = onScreen(new Vector3(-30, 0, 100), cam, 0.86, point());
    expect(behind.held).toBe(true);
    expect(behind.x).toBeCloseTo(-0.86 * 960, 5);
  });

  it('puts the drift dot where a coasting ship really passes the next gate', () => {
    const s = start();
    s.vx = 22;
    s.vy = -9;
    const i = nextGate(leg, s);
    const dot = driftPoint(leg, s, poseOf(s), new Vector3());
    s.invuln = 1e9;
    while (s.z < leg.gates[i]!.z) momentum.stepFlight(s, IDLE, DT);
    expect(Math.hypot(s.x - dot.x, s.y - dot.y)).toBeLessThan(2);
  });

  it('foresees a hit on a drifting rock', () => {
    const s = start();
    // The rock moves by the course clock, which runs faster than the player's.
    const prev = { ...s, t: s.t, seconds: s.seconds };
    momentum.stepFlight(s, IDLE, DT);
    const pose = interpolateFlight(prev, s, 1, createFlightPose());
    expect(pose.pace).toBeGreaterThan(1);
    const meet = 1.5;
    const vx = 30;
    const rock = {
      ...{ radius: 10, vx, vy: 0, vz: 0, y: 0 },
      x: s.x + s.vx * meet - vx * (s.t + meet * pose.pace),
      z: s.z + s.vz * meet,
    };
    const pass = closestPass(rock, pose);
    expect(pass.distance).toBeLessThan(0.5);
    expect(pass.seconds).toBeCloseTo(meet, 1);
  });
});

describe('names', () => {
  it('move to the side that they are on until they are off the ship, and no further', () => {
    const half = 90;
    const free = 120;
    expect(asideBy(400, 0, half, free)).toBe(0);
    expect(asideBy(0, -300, half, free)).toBe(0);
    for (const [x, y] of [
      [0, 0],
      [-30, 40],
      [60, -80],
      [5, 130],
    ] as const) {
      const moved = x + asideBy(x, y, half, free);
      expect(Math.sign(moved)).toBe(x < 0 ? -1 : 1);
      // The nearest corner of the name is outside the disc.
      const near = Math.max(0, -y, y - 40);
      expect(Math.hypot(Math.abs(moved) - half, near)).toBeGreaterThanOrEqual(free);
    }
  });
});

describe('trail', () => {
  const eye = new Vector3(0, 7, 26);
  const ctx = { glsl: (source: string) => source } as RenderContext;
  const fly = (s: momentum.FlightState, turn?: (t: number) => momentum.Dir) => {
    const trail = new BoostTrail(ctx);
    let pose = poseOf(s);
    for (let i = 0; i < 60; i++) {
      if (turn) s.nose = turn(i / 60);
      s.x += s.vx / 60;
      s.y += s.vy / 60;
      s.z += s.vz / 60;
      pose = poseOf(s);
      trail.update(pose, s.thrusting, eye, 1 / 60);
    }
    return trail.points.map((q) => q.p.clone().sub(pose.position));
  };

  it('streams out opposite the nose, not along the flight', () => {
    const s = start();
    s.nose = [0.6, 0.8, 0];
    s.up = [0, 0, 1];
    s.thrusting = true;
    const last = fly(s).at(-1)!;
    expect(last.length()).toBeGreaterThan(20);
    expect(last.normalize().distanceTo(new Vector3(-0.6, -0.8, 0))).toBeLessThan(0.01);
  });

  it('bends when the ship turns, and is short while coasting', () => {
    const s = start();
    s.thrusting = true;
    const bent = fly(s, (t) => [Math.sin(t * 2), 0, Math.cos(t * 2)]);
    expect(bent[3]!.angleTo(bent.at(-1)!)).toBeGreaterThan(0.4);
    expect(fly(start()).at(-1)!.length()).toBeLessThan(12);
  });
});
