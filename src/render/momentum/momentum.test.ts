import {
  Box3,
  type BufferAttribute,
  type BufferGeometry,
  Color,
  type Mesh,
  PerspectiveCamera,
  Quaternion,
  type ShaderMaterial,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts';
import { makeRng } from '@/core/prng';
import { momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import type { RenderContext } from '../core/types';
import { Glyph, type Marks } from '../cruise/marks';
import { hazardAt } from '../cruise/pose';
import { Spark, type Sparks } from '../cruise/sparks';
import { halfAngle } from '../worlds';
import { AheadRims } from './ahead';
import { ApproachRim } from './approach';
import { bankLight, StreamBanks } from './banks';
import { CAMERA_VALUES, FlightCamera, followSeconds } from './camera';
import { BellyField, StallDish } from './field';
import { FlowingGas, neighboursOf, placeIn } from './flowing';
import { FlightFx } from './fx';
import { Haze, hazeIsOn } from './haze';
import {
  asideBy,
  bellyTurn,
  closestPass,
  FlightHud,
  hiddenShare,
  inCorner,
  LANDING,
  type Landing,
  onScreen,
  type ScreenPoint,
  secondsTo,
} from './hud';
import { Hulls, placeOn } from './hulls';
import { Keel, keelGeometry, keelOut } from './keel';
import type { Labels } from './labels';
import { hoopsOf, landmarkOf } from './landmark';
import { LandmarkBody } from './landmark-body';
import { isFlowing, MistThreads, mistThere } from './mist';
import { pointOn, SHIP_POINTS, type ShipPoint } from './points';
import { createFlightPose, type FlightPose, interpolateFlight } from './pose';
import { RingDust } from './ring-dust';
import { crossing, DESTINATION, firstRing } from './rings';
import { GasScoop } from './scoop';
import { Shards } from './shards';
import { DodgeShell } from './shell';
import { barrelRoll, rollSide } from './ship';
import { Sling, turnRound } from './sling';
import { SolidRings } from './solid-rings';
import { bandGeometry, SpinHoops } from './spin-hoops';
import { legFor, StandIn } from './stand-in';
import { BoostTrail } from './trail';
import { Lamp, trimGeometry } from './trim';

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

describe('the barrel roll of a dodge', () => {
  const { attitude, nose, up } = poseOf(start());
  const right = new Vector3().crossVectors(nose, up);
  const roofAt = (way: number, done: number) =>
    new Vector3(0, 1, 0).applyQuaternion(barrelRoll(attitude, way, done, new Quaternion()));

  it('tips the roof toward the side of the kick, goes once round and leaves the nose alone', () => {
    expect(roofAt(1, 0.1).dot(right)).toBeGreaterThan(0.5);
    expect(roofAt(-1, 0.1).dot(right)).toBeLessThan(-0.5);
    expect(roofAt(1, 1).distanceTo(up)).toBeLessThan(1e-6);
    const front = new Vector3(0, 0, -1).applyQuaternion(
      barrelRoll(attitude, 1, 0.3, new Quaternion()),
    );
    expect(front.distanceTo(nose)).toBeLessThan(1e-6);
  });

  it('comes with a kick toward a wing, and none toward the roof or the belly', () => {
    expect([1, 0.7, 0.1, 0, -0.1, -0.7].map(rollSide)).toEqual([1, 1, 0, 0, 0, -1]);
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
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const LEVEL = 1e-6;
  const flying = (velocity: Vector3): FlightPose => {
    const pose = createFlightPose();
    pose.velocity.copy(velocity);
    pose.w = 0.8;
    return pose;
  };
  const look = (cam: PerspectiveCamera) => cam.getWorldDirection(new Vector3());
  const run = (chase: FlightCamera, pose: FlightPose, target: Vector3, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      pose.position.addScaledVector(pose.velocity, 1 / 60);
      chase.update(pose, target, 1 / 60, i / 60, 0);
    }
  };
  const rolled = (cam: PerspectiveCamera) =>
    Math.abs(new Vector3().setFromMatrixColumn(cam.matrixWorld, 0).y);

  it('keep the ring and the ship in view, level, whichever way the ring is', () => {
    for (const target of [at(0, 0, -900), at(0, 0, 900), at(600, 300, 0), at(-200, -500, 300)]) {
      const cam = camera();
      const chase = new FlightCamera(cam);
      const pose = flying(at(0, 0, 0));
      pose.attitude.setFromAxisAngle(at(0, 0, 1), 2);
      run(chase, pose, target, 1);
      expect(onScreen(target, cam, 0.8, point()).held).toBe(false);
      expect(onScreen(pose.position, cam, 0.5, point()).held).toBe(false);
      expect(rolled(cam)).toBeLessThan(LEVEL);
    }
  });

  it('keep the ship in the middle of the frame through any push', () => {
    const cam = camera();
    for (const kick of [at(0, 220, 0), at(0, -220, 0), at(250, 0, 0), at(-160, -160, 300)]) {
      const chase = new FlightCamera(cam);
      const pose = flying(at(0, 0, -160));
      const target = at(100, 0, -1200);
      run(chase, pose, target, 1);
      pose.velocity.add(kick);
      chase.punch(9);
      for (let i = 0; i < 60; i++) {
        run(chase, pose, target, 1 / 60);
        const p = pose.position.clone().project(cam);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(0.45);
      }
    }
  });

  it('stay bolted to the ship when it thrusts', () => {
    const screen = { x: 1280 / 2, y: 720 / 2 };
    for (const push of [at(0, 0, -120), at(120, 0, 0), at(0, 120, 0)]) {
      for (const mode of ['free', 'ring'] as const) {
        const cam = camera();
        const chase = new FlightCamera(cam);
        chase.mode = mode;
        const pose = flying(at(0, 0, -160));
        const ring = at(0, 0, -9000);
        const seen = () => {
          const middle = pose.position.clone().project(cam);
          const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
          const side = pose.position.clone().addScaledVector(right, 2.9).project(cam);
          return { x: middle.x * screen.x, y: middle.y * screen.y, half: side.x - middle.x };
        };
        run(chase, pose, ring, 1);
        const before = seen();
        for (let i = 0; i < 60; i++) {
          // 0.2 s of full thrust, then none.
          if (i < 12) pose.velocity.addScaledVector(push, 1 / 60);
          run(chase, pose, ring, 1 / 60);
          const now = seen();
          expect(Math.abs(now.half / before.half - 1)).toBeLessThan(0.02);
          expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(4);
        }
      }
    }
  });

  /** How fast the view turns at most while the ship flies past a ring from `ahead` cu before it, degrees/s. */
  const fastest = (aside: number, ahead: number, beyond: number): number => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    const pose = flying(at(0, 0, -160));
    pose.position.set(aside, 0, 700);
    const ring = at(0, 0, 0);
    let last: Vector3 | null = null;
    let most = 0;
    while (pose.position.z > -beyond) {
      run(chase, pose, ring, 1 / 60);
      const now = look(cam);
      if (last && pose.position.z < ahead) most = Math.max(most, now.angleTo(last) * 60);
      last = now;
    }
    return (most * 180) / Math.PI;
  };

  it('looks through a ring as the ship flies through it', () => {
    expect(fastest(0, 100, 0)).toBeLessThan(10);
    expect(fastest(5, 100, 0)).toBeLessThan(10);
    expect(fastest(40, 700, 50)).toBeLessThan(60);
  });

  it('comes back to a ring that was missed, no faster than its limit', () => {
    expect(fastest(120, 700, 900)).toBeLessThan(125);
    const cam = camera();
    const chase = new FlightCamera(cam);
    const pose = flying(at(0, 0, -160));
    pose.position.set(120, 0, 300);
    run(chase, pose, at(0, 0, 0), 6);
    expect(look(cam).z).toBeGreaterThan(0.9);
  });

  const top = (cam: PerspectiveCamera) => new Vector3().setFromMatrixColumn(cam.matrixWorld, 1);

  it('climbs straight up like any other way, without a twist', () => {
    for (const mode of ['free', 'ring'] as const) {
      const cam = camera();
      const chase = new FlightCamera(cam);
      chase.mode = mode;
      chase.roof[mode] = 'never';
      const pose = flying(at(0, 0, -200));
      run(chase, pose, at(0, 0, -900), 0.5);
      let last = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      for (let i = 0; i < 180; i++) {
        // The ship pitches up through the old vertical and on.
        const a = (i / 180) * 2.4;
        pose.nose.set(0, Math.sin(a), -Math.cos(a));
        pose.up.set(0, Math.cos(a), Math.sin(a));
        pose.velocity.copy(pose.nose).multiplyScalar(200);
        run(chase, pose, pose.position.clone().addScaledVector(pose.nose, 900), 1 / 60);
        const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
        expect(right.angleTo(last)).toBeLessThan(0.002);
        last = right;
      }
      // The free camera comes after a nose that turns all the time by its own delay, on purpose.
      const behind = mode === 'free' ? 0.8 * followSeconds(chase.values) : 0;
      expect(look(cam).angleTo(pose.nose)).toBeLessThan(0.3 + behind);
    }
  });

  it('is behind the ship again within a second of a half turn, and sooner when it is stiffer', () => {
    const behind = (stiffness: number, after: number): number => {
      const cam = camera();
      const chase = new FlightCamera(cam);
      chase.mode = 'free';
      chase.values.stiffness = stiffness;
      const pose = flying(at(0, 0, -300));
      for (let i = 0; i < 36; i++) {
        pose.nose.applyAxisAngle(at(0, 1, 0), Math.PI / 36);
        run(chase, pose, at(0, 0, -900), 1 / 60);
      }
      run(chase, pose, at(0, 0, -900), after);
      return (look(cam).angleTo(pose.nose) * 180) / Math.PI;
    };
    expect([0, 0.45, 0.65, 1].map((s) => +followSeconds({ stiffness: s }).toFixed(4))).toEqual([
      0.7, 0.4525, 0.3425, 0.15,
    ]);
    expect(CAMERA_VALUES.stiffness).toBe(0.65);
    expect(behind(0.65, 1)).toBeLessThan(20);
    expect(behind(1, 0.6)).toBeLessThan(behind(0.65, 0.6));
    expect(behind(0.65, 0.6)).toBeLessThan(behind(0, 0.6));
  });

  it('keeps up with a nose that goes round on the sling, and calms down half a second after', () => {
    const behind = (isSwinging: boolean, after = 0): number => {
      const cam = camera();
      const chase = new FlightCamera(cam);
      chase.mode = 'free';
      chase.isSwinging = isSwinging;
      chase.values.stiffness = 0;
      const pose = flying(at(0, 0, -305));
      const goRound = (frames: number) => {
        for (let i = 0; i < frames; i++) {
          // 145 degrees a second, which is a swing at 305 cu/s.
          pose.nose.applyAxisAngle(at(0, 1, 0), (145 * Math.PI) / 180 / 60);
          pose.velocity.copy(pose.nose).multiplyScalar(305);
          run(chase, pose, at(0, 0, -900), 1 / 60);
        }
      };
      goRound(90);
      chase.isSwinging = false;
      goRound(after);
      return (look(cam).angleTo(pose.nose) * 180) / Math.PI;
    };
    const usual = behind(false);
    expect(behind(true)).toBeLessThan(0.6 * usual);
    expect(behind(true, 20)).toBeLessThan(0.6 * usual);
    expect(behind(true, 90)).toBeGreaterThan(0.9 * usual);
  });

  it('has the roof at the top of the screen once the ship is steady, whichever way it turned round', () => {
    for (const turned of ['pitch', 'yaw', 'roll'] as const) {
      const cam = camera();
      const chase = new FlightCamera(cam);
      chase.mode = 'free';
      chase.roof.free = 'gently';
      chase.freeLooks = 'travel';
      const pose = flying(at(0, 0, -200));
      run(chase, pose, at(0, 0, -900), 0.5);
      if (turned !== 'roll') {
        pose.nose.set(0, 0, 1);
        pose.velocity.set(0, 0, 200);
      }
      if (turned !== 'yaw') pose.up.set(0, -1, 0);
      run(chase, pose, at(0, 0, -900), 4);
      expect(look(cam).angleTo(pose.nose)).toBeLessThan(0.1);
      expect(top(cam).dot(pose.up)).toBeGreaterThan(0.95);
    }
  });

  it('leaves the sky still while the ship rolls, unless it is bolted to the roof', () => {
    const turnedSky = (rule: 'gently' | 'always' | 'never', after: number) => {
      const cam = camera();
      const chase = new FlightCamera(cam);
      chase.mode = 'free';
      chase.roof.free = rule;
      const pose = flying(at(0, 0, -200));
      run(chase, pose, at(0, 0, -900), 0.5);
      const before = top(cam);
      let a = 0;
      for (let i = 0; i < 30; i++) {
        // Rocket League's roll: full speed after about a quarter of a second.
        a += Math.min(5.5, i * 0.4) / 60;
        pose.up.set(Math.sin(a), Math.cos(a), 0);
        run(chase, pose, at(0, 0, -900), 1 / 60);
      }
      if (after > 0) run(chase, pose, at(0, 0, -900), after);
      return { sky: (top(cam).angleTo(before) * 180) / Math.PI, roof: top(cam).angleTo(pose.up) };
    };
    expect(turnedSky('gently', 0).sky).toBeLessThan(10);
    expect(turnedSky('gently', 2).roof).toBeLessThan(0.1);
    expect(turnedSky('always', 0).roof).toBeLessThan(0.12);
    expect(turnedSky('never', 2).sky).toBeLessThan(0.1);
  });

  it('looks along the course of a ship that flies exactly tail first', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    chase.mode = 'free';
    chase.freeLooks = 'travel';
    const pose = flying(at(0, 141, -141));
    run(chase, pose, at(0, 0, -90000), 1);
    pose.velocity.set(0, 0, 200);
    run(chase, pose, at(0, 0, -90000), 3);
    expect(look(cam).z).toBeGreaterThan(0.99);
  });

  it('follows the nose calmly in the free camera, and never the travel', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    chase.mode = 'free';
    const pose = flying(at(200, 0, 0));
    run(chase, pose, at(0, 0, -900), 1);
    expect(look(cam).angleTo(pose.nose)).toBeLessThan(0.1);
    let last = look(cam);
    for (let i = 1; i <= 210; i++) {
      // Half a turn in 0.7 s, faster than the view may go.
      const a = Math.PI * Math.min(1, i / 42);
      pose.nose.set(Math.sin(a), 0, -Math.cos(a));
      run(chase, pose, at(0, 0, -900), 1 / 60);
      const now = look(cam);
      expect(now.angleTo(last) * 60).toBeLessThan(((150 * Math.PI) / 180) * 1.001);
      last = now;
    }
    expect((look(cam).angleTo(pose.nose) * 180) / Math.PI).toBeLessThan(10);
  });

  it('is not turned at all by a roll or by a change of camera, with the galaxy as its up', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    chase.mode = 'free';
    const pose = flying(at(0, 0, -200));
    run(chase, pose, at(0, 0, -90000), 1);
    const [sight, up] = [look(cam), top(cam)];
    for (let i = 0; i < 180; i++) {
      if (i === 90) chase.mode = 'ring';
      pose.up.set(Math.sin(i * 0.09), Math.cos(i * 0.09), 0);
      run(chase, pose, at(0, 0, -90000), 1 / 60);
      expect(look(cam).angleTo(sight)).toBeLessThan(0.01);
      expect(top(cam).angleTo(up)).toBeLessThan(0.01);
    }
  });

  it('keeps the band of the galaxy level through a roll, and past straight up without a jump', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    chase.mode = 'free';
    chase.roof.free = 'galaxy';
    chase.freeLooks = 'travel';
    const pose = flying(at(0, 0, -200));
    pose.up.set(1, 0, 0);
    run(chase, pose, at(0, 0, -90000), 1);
    expect(top(cam).y).toBeGreaterThan(0.99);
    let last = top(cam);
    const seconds = 3;
    // Half a loop, at whose end the ship flies back the way it came.
    for (let i = 1; i <= seconds * 60; i++) {
      const a = (Math.PI * i) / (seconds * 60);
      pose.velocity.set(0, 200 * Math.sin(a), -200 * Math.cos(a));
      run(chase, pose, at(0, 0, -90000), 1 / 60);
      expect(top(cam).angleTo(last)).toBeLessThan(0.1);
      last = top(cam);
    }
    run(chase, pose, at(0, 0, -90000), 3);
    // Level again, on the disc's other face.
    expect(top(cam).y).toBeLessThan(-0.99);
  });

  it('goes over the top in a loop without a roll of its own, in both cameras', () => {
    for (const mode of ['free', 'ring'] as const) {
      const cam = camera();
      const chase = new FlightCamera(cam);
      chase.mode = mode;
      const pose = flying(at(0, 0, -200));
      const turn = new Quaternion();
      let rolledBy = 0;
      let last = { sight: look(cam), up: top(cam) };
      const step = (a: number, counts: boolean) => {
        pose.nose.set(0, Math.sin(a), -Math.cos(a));
        pose.up.set(0, Math.cos(a), Math.sin(a));
        pose.velocity.copy(pose.nose).multiplyScalar(200);
        run(chase, pose, pose.position.clone().addScaledVector(pose.nose, 900), 1 / 60);
        const now = { sight: look(cam), up: top(cam) };
        // What is left of the change of the up when the turn of the sight is taken out.
        last.up.applyQuaternion(turn.setFromUnitVectors(last.sight, now.sight));
        if (counts) rolledBy += (last.up.angleTo(now.up) * 180) / Math.PI;
        last = now;
      };
      for (let i = 0; i < 30; i++) step(0, false);
      // A whole loop in 3 s, stopped just past the top, where the view used to roll half round, and at its end.
      const past = Math.PI * 0.6;
      for (let i = 0; i <= 60; i++) step((past * i) / 60, true);
      for (let i = 0; i < 180; i++) step(past, true);
      expect(top(cam).dot(pose.up)).toBeGreaterThan(0.9);
      for (let i = 0; i <= 120; i++) step(past + ((2 * Math.PI - past) * i) / 120, true);
      for (let i = 0; i < 180; i++) step(0, true);
      expect(top(cam).y).toBeGreaterThan(0.99);
      expect(rolledBy).toBeLessThan(5);
    }
  });

  it('rolls a quarter turn at most to come level, when the pole is left by another way', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    chase.mode = 'free';
    const pose = flying(at(0, 0, -200));
    const nose = (x: number, y: number, z: number, seconds: number) => {
      pose.nose.set(x, y, z).normalize();
      run(chase, pose, at(0, 0, -90000), seconds);
    };
    nose(0, 0, -1, 0.5);
    nose(0, 1, -0.01, 2);
    nose(1, 0, 0, 3);
    expect(Math.abs(top(cam).y)).toBeGreaterThan(0.99);
  });

  it('twists to the roof on a change of camera without a jump, where only the new camera follows it', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    Object.assign(chase.roof, { ring: 'never', free: 'always' });
    const pose = flying(at(0, 0, -200));
    const ring = at(0, 0, -90000);
    run(chase, pose, ring, 0.5);
    pose.up
      .set(0, -0.8, 0.6)
      .cross(at(0, 0, 1))
      .normalize();
    run(chase, pose, ring, 2);
    expect(top(cam).y).toBeGreaterThan(0.99);
    chase.mode = 'free';
    let last = top(cam);
    for (let i = 0; i < 40; i++) {
      run(chase, pose, ring, 1 / 60);
      expect(top(cam).angleTo(last)).toBeLessThan(0.35);
      last = top(cam);
    }
    expect(top(cam).dot(pose.up)).toBeGreaterThan(0.95);
    chase.mode = 'ring';
    run(chase, pose, ring, 1);
    expect(top(cam).dot(pose.up)).toBeGreaterThan(0.95);
  });

  it('turn to another ring in the time of a transition, without a jump', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    const pose = flying(at(0, 0, 0));
    run(chase, pose, at(0, 0, -900), 0.5);
    chase.swing();
    const behind = at(100, 50, 900);
    let last = look(cam);
    // 0.6 s: PG found quicker swings disorienting.
    for (let i = 0; i < 36; i++) {
      run(chase, pose, behind, 1 / 60);
      const now = look(cam);
      expect(now.angleTo(last)).toBeLessThan(0.3);
      last = now;
    }
    expect(onScreen(behind, cam, 0.3, point()).held).toBe(false);
  });

  it('free: looks along the velocity, and with the nose when the ship almost stops', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    chase.mode = 'free';
    chase.freeLooks = 'travel';
    const pose = flying(at(200, 0, 0));
    const ring = at(0, 0, -900);
    run(chase, pose, ring, 2);
    expect(look(cam).x).toBeGreaterThan(0.98);
    // Stalled, and turned round.
    pose.velocity.set(-5, 0, 0);
    pose.nose.set(-1, 0, 0);
    run(chase, pose, ring, 2);
    expect(look(cam).x).toBeLessThan(-0.98);
  });

  it('does not spin when a ring passes overhead', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    const pose = flying(at(0, 0, -300));
    const ring = at(4, 60, -300);
    let last: Vector3 | null = null;
    for (let i = 0; i < 180; i++) {
      run(chase, pose, ring, 1 / 60);
      const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      expect(right.angleTo(last ?? right)).toBeLessThan(0.08);
      last = right;
    }
    expect(look(cam).z).toBeGreaterThan(0.8);
  });

  it('the right stick looks aside, behind and up, and the view springs back', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    const pose = flying(at(0, 0, 0));
    const ring = at(0, 0, -900);
    const after = (x: number, y: number) => {
      chase.setLook(x, y);
      run(chase, pose, ring, 2);
      expect(rolled(cam)).toBeLessThan(LEVEL);
      return look(cam);
    };
    expect(after(1, 0).x).toBeGreaterThan(0.99);
    expect(after(-1, 0).x).toBeLessThan(-0.99);
    expect(after(0, 1).z).toBeGreaterThan(0.98);
    expect(after(0, -1).y).toBeGreaterThan(0.4);
    expect(after(0, 0).z).toBeLessThan(-0.99);
  });

  it('looks a quarter turn round in about 0.9 s at the swivel speed it starts with', () => {
    const cam = camera();
    const chase = new FlightCamera(cam);
    const pose = flying(at(0, 0, 0));
    run(chase, pose, at(0, 0, -900), 0.1);
    chase.setLook(1, 0);
    run(chase, pose, at(0, 0, -900), 0.7);
    expect(look(cam).x).toBeLessThan(0.97);
    run(chase, pose, at(0, 0, -900), 0.35);
    expect(look(cam).x).toBeGreaterThan(0.99);
  });

  it('a higher swivel speed turns the view faster', () => {
    const turned = (swivelSpeed: number) => {
      const cam = camera();
      const chase = new FlightCamera(cam);
      chase.values.swivelSpeed = swivelSpeed;
      const pose = flying(at(0, 0, 0));
      run(chase, pose, at(0, 0, -900), 0.1);
      chase.setLook(1, 0);
      run(chase, pose, at(0, 0, -900), 0.15);
      return look(cam).x;
    };
    expect(turned(6)).toBeGreaterThan(turned(2.5) + 0.1);
    expect(turned(2.5)).toBeGreaterThan(turned(1) + 0.1);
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

  it('puts the velocity marker where a coasting ship really crosses the ring', () => {
    // A keel would bend the way toward the nose.
    const s = start();
    s.tuning.keelBite = 0;
    s.vx = 22;
    s.vy = -9;
    const { position, velocity } = poseOf(s);
    const ring = leg.gates[0]!;
    const dot = new Vector3();
    expect(crossing(ring, position, velocity, 60, dot)).toBe(true);
    s.invuln = 1e9;
    while (s.z < ring.z) momentum.stepFlight(s, IDLE, DT);
    expect(Math.hypot(s.x - dot.x, s.y - dot.y)).toBeLessThan(2);
  });

  it('knows a path that never crosses a ring, and rings that face any way', () => {
    const ring = { x: 100, y: 0, z: 0, radius: 40, normal: [1, 0, 0] as momentum.Dir };
    const here = new Vector3();
    const out = new Vector3();
    expect(crossing(ring, here, new Vector3(50, 5, 0), 60, out)).toBe(true);
    expect(out.distanceTo(new Vector3(100, 10, 0))).toBeLessThan(1e-9);
    expect(crossing(ring, here, new Vector3(-50, 0, 0), 60, out)).toBe(false);
    // The marker then lies far ahead on the course.
    expect(out.x).toBeLessThan(-1000);
    expect(crossing(ring, here, new Vector3(0, 0, -50), 60, out)).toBe(false);
  });

  it('foresees a hit on a drifting rock', () => {
    const s = start();
    const prev = { ...s, t: s.t, seconds: s.seconds };
    momentum.stepFlight(s, IDLE, DT);
    const pose = interpolateFlight(prev, s, 1, createFlightPose());
    // Rocks and ship share one clock since the flight is free in 3D.
    expect(pose.pace).toBeCloseTo(1, 9);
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

describe('the warning of a thing ahead', () => {
  const wide = { ...{ x: 0, y: 0, z: 2000, radius: 800 }, ...{ vx: 0, vy: 0, vz: 0 } };
  const pose = createFlightPose();
  pose.velocity.set(0, 0, -500);

  it('counts the seconds to the skin, which for a star is long before its middle', () => {
    const { seconds, touch } = closestPass(wide, pose);
    expect(seconds).toBeCloseTo(4, 6);
    expect(touch).toBeCloseTo(2.4, 6);
    expect(closestPass({ ...wide, x: 480 }, pose).touch).toBeCloseTo(4 - 640 / 500, 6);
    expect(closestPass(wide, pose, 5).touch).toBeCloseTo(2.39, 6);
  });

  it('puts one ring round the whole of a star that is made of several balls', () => {
    const rings = (...rocks: momentum.FlightRock[]) => {
      const seen: number[][] = [];
      const quiet = new Proxy({}, { get: () => () => {} });
      const hoop = (...at: number[]) => seen.push(at.slice(0, 4));
      const marks = new Proxy({ hoop }, { get: (o, k) => (k === 'hoop' ? o.hoop : () => {}) });
      const course = { ...leg, rocks, wisps: [], orbs: [] };
      const s = momentum.createFlight(course, 0.8);
      Object.assign(s, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 500 });
      const hud = new FlightHud(marks as unknown as Marks, quiet as Marks, quiet as Labels);
      hud.draw(course, s, poseOf(s), camera(), 0, 0, new AheadRims());
      return { name: hud.threatName, round: seen.filter(([, , , size]) => size === 1.25 * 400) };
    };
    // The drift goes by the main ball, and into the tip.
    const whole = { ...wide, x: 900, z: 800, radius: 400 };
    const tip = { ...whole, x: 300, radius: 320, of: 0 };
    expect(rings(whole)).toEqual({ name: null, round: [] });
    expect(rings(whole, tip)).toEqual({ name: 'ROCK', round: [[900, 0, -800, 500]] });
    const near = { ...whole, x: 300 };
    expect(rings(near, tip).round).toEqual([[300, 0, -800, 500]]);
  });

  it('is none for a thing that the ship goes by, however close, or has behind it', () => {
    expect(closestPass({ ...wide, x: 806 }, pose, 5).touch).toBe(Infinity);
    expect(closestPass({ ...wide, z: -2000 }, pose).touch).toBe(Infinity);
  });
});

describe('swinging rocks', () => {
  const swing = { ...{ ax: 40, ay: 0, az: 0, bx: 0, by: 25, bz: 10 }, seconds: 3 };
  const rock = { ...{ x: 5, y: -8, z: 400, radius: 12 }, ...{ vx: 6, vy: 0, vz: -4 }, swing };

  it('are drawn where the model has them', () => {
    const leg = { ...momentum.makeLeg(3), rocks: [rock] };
    const s = momentum.createFlight(leg, 0.8);
    const standIn = new StandIn(legFor(leg));
    for (const t of [0.4, 1.7, 2.9]) {
      const pose = Object.assign(createFlightPose(), { t });
      const state = standIn.follow(leg, pose, s);
      const drawn = hazardAt(state.leg.hazards[0]!, t, new Vector3());
      const real = momentum.rockAt(rock, t, [0, 0, 0]);
      expect(drawn.distanceTo(new Vector3(...real))).toBeLessThan(1e-9);
    }
  });

  it('count as moving when the closest pass is foreseen', () => {
    const pose = createFlightPose();
    const [x, y, z] = momentum.rockAt(rock, 0, [0, 0, 0]);
    // At t = 0 the swing moves it at 2 pi / 3 * 40 to the right, on top of its drift.
    const vx = 6 + ((2 * Math.PI) / 3) * 40;
    pose.velocity.set(vx + 10, 0, 4);
    pose.position.set(x - 10, y, -z);
    const pass = closestPass(rock, pose);
    expect(pass.seconds).toBeCloseTo(1, 1);
    expect(pass.distance).toBeLessThan(1);
  });
});

describe('the outline of a hidden ring', () => {
  const ring = { x: 0, y: 0, z: 800, radius: 60 };
  const rock = (x: number, z: number, radius: number) => ({
    ...{ x, y: 0, z, radius },
    ...{ vx: 0, vy: 0, vz: 0 },
  });
  const share = (...rocks: momentum.FlightRock[]) =>
    hiddenShare(
      { ...momentum.makeLeg(3), rocks },
      { rockHit: new Uint8Array(rocks.length) },
      0,
      ring,
      new Vector3(),
    );

  it('grows with what rocks cover, and ignores rocks beside, behind and beyond', () => {
    expect(share()).toBe(0);
    expect(share(rock(0, 400, 60))).toBe(1);
    expect(share(rock(30, 400, 12))).toBeCloseTo(0.2, 9);
    expect(share(rock(300, 400, 60), rock(0, -300, 60), rock(0, 1000, 60))).toBe(0);
  });
});

describe('the buoys of a ring', () => {
  const ring = { x: 0, y: 0, z: 1000, radius: 60 };
  const leg = { ...momentum.makeLeg(3), gates: [ring] };
  const s = momentum.createFlight(leg, 0.8);
  const passed = (path: (t: number) => Vector3) => {
    const ctx = { shared: { uTime: { value: 0 } }, glsl: (x: string) => x };
    const rings = new SolidRings(ctx as unknown as RenderContext, leg);
    for (let i = 0; i <= 400; i++)
      rings.update(leg, s, { ship: path(i / 400), eye: new Vector3() }, 0, -1);
    return rings.passed;
  };

  it('count six on the way in, none on the way out and none far to the side', () => {
    const line = (from: number, to: number, x: number) => (t: number) =>
      new Vector3(x, 0, -(from + (to - from) * t));
    expect(passed(line(500, 998, 20))).toBe(6);
    expect(passed(line(1002, 1500, 20))).toBe(0);
    expect(passed(line(500, 998, 400))).toBe(0);
    expect(passed(line(1500, 1002, 0))).toBe(6);
  });

  it('are heard from the side of the picture that their ring is on', () => {
    const ctx = { shared: { uTime: { value: 0 } }, glsl: (x: string) => x };
    const rings = new SolidRings(ctx as unknown as RenderContext, leg);
    const camera = new PerspectiveCamera();
    const side = (x: number, turn = 0) => {
      const ship = new Vector3(x, 0, -950);
      rings.update(leg, s, { ship, eye: ship }, 0, -1);
      camera.position.copy(ship);
      camera.rotation.y = turn;
      camera.updateMatrixWorld();
      return rings.side(camera);
    };
    expect(side(0)).toBeCloseTo(0, 9);
    expect(side(50)).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(side(-50)).toBeCloseTo(Math.SQRT1_2, 6);
    // Turned a quarter to the left, a ring straight ahead is on the right.
    expect(side(0, Math.PI / 2)).toBeCloseTo(1, 6);
    expect(side(2000)).toBe(0);
  });
});

describe('mist', () => {
  const mist = { ...{ drag: 1, pull: 100, fuel: 2, edge: 50 } };
  const leg = (more: Partial<momentum.FlightMist>) => ({
    ...momentum.makeLeg(3),
    mist: [{ ...mist, ...more }],
  });

  it('is as thick as the model has it, and a course without any draws none', () => {
    const tube = { line: [{ x: 0, y: 0, z: 0 }], radius: 300 };
    expect(mistThere(leg({ tube }).mist, 0, 0, 0)).toBe(1);
    expect(mistThere(leg({ tube }).mist, 0, 275, 0)).toBeCloseTo(0.5, 6);
    expect(mistThere(leg({ tube }).mist, 0, 0, 400)).toBe(0);
    expect(mistThere([], 0, 0, 0)).toBe(0);
  });

  it('leaves its threads where they are while the ship flies through', () => {
    const ctx = { shared: { uTime: { value: 0 } }, glsl: (x: string) => x };
    const threads = new MistThreads(ctx as unknown as RenderContext, leg({}));
    const places = (x: number) => {
      threads.update(new Vector3(x, 0, 0));
      const at = threads.object.geometry.getAttribute('iPlace');
      const n = threads.object.geometry.instanceCount;
      return new Set(Array.from({ length: n }, (_, i) => at.getX(i).toFixed(2)));
    };
    const before = places(0);
    const same = [...places(20)].filter((p) => before.has(p)).length;
    expect(before.size).toBeGreaterThan(100);
    expect(same / before.size).toBeGreaterThan(0.85);
  });
});

describe('flowing gas', () => {
  const gas = { ...{ drag: 1.6, pull: 200, fuel: 2, edge: 20 } };
  const at = (x: number, y: number, z: number) => ({ x, y, z });
  const river = {
    ...gas,
    tube: { line: [at(0, 0, 0), at(0, 0, 600), at(200, 40, 900)], radius: 130 },
    flow: [110, 110, 120],
  };
  const pool = {
    ...gas,
    disc: {
      ...at(500, 0, 1500),
      ...{ normal: [0, 1, 0] as momentum.Dir, inner: 110, outer: 480, half: 45 },
      rounds: [
        { at: 150, round: 250, inward: -30 },
        { at: 450, round: 110, inward: 25 },
      ],
    },
  };
  const still = { ...gas, tube: { line: [at(0, 0, 0)], radius: 200 } };
  const [star, stone] = [70, 25].map((radius, i) => ({
    ...at(500, i * 90, 1500),
    ...{ radius, vx: 0, vy: 0, vz: 0 },
  }));
  const landmark = { ...at(500, 0, 1500), radius: 70, kind: 'star', rock: 0 };
  const leg = {
    ...momentum.makeLeg(3),
    ...{ mist: [river, pool], rocks: [star!, stone!], landmark },
  };
  const ctx = {
    shared: { uTime: { value: 0 } },
    glsl: (x: string) => x,
  } as unknown as RenderContext;

  it('appears all through each body of gas, and nowhere else', () => {
    const rng = makeRng(1);
    for (const mist of [river, pool]) {
      const places = Array.from({ length: 300 }, () => placeIn(mist, rng));
      expect(Math.min(...places.map((p) => momentum.thicknessAt(mist, p)))).toBeGreaterThan(0);
    }
    const { x, z } = landmark;
    const round = Array.from({ length: 300 }, () => placeIn(pool, rng));
    for (const [a, b] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const)
      expect(round.some((p) => (p.x - x) * a > 0 && (p.z - z) * b > 0)).toBe(true);
  });

  it('is carried by the flow that pulls at the ship, and points along it', () => {
    const drawn = new FlowingGas(ctx, leg);
    const read = () => {
      const place = drawn.object.geometry.getAttribute('iPlace');
      const way = drawn.object.geometry.getAttribute('iWay');
      return Array.from({ length: drawn.object.geometry.instanceCount }, (_, i) => ({
        at: new Vector3().fromBufferAttribute(place, i),
        way: new Vector3().fromBufferAttribute(way, i),
      }));
    };
    const away = new Vector3(9e4, 0, 0);
    drawn.update(away, 0);
    const before = read();
    drawn.update(away, 0.001);
    const after = read();
    expect(before.length).toBeGreaterThan(1000);
    let followed = 0;
    for (const { at, way } of before) {
      const { x, y, z } = at;
      const flow = momentum.gasAt(leg.mist, { x, y, z: -z })!.flow;
      const next = at.clone().add(new Vector3(flow[0], flow[1], -flow[2]).multiplyScalar(0.001));
      const angle = new Vector3(flow[0], flow[1], -flow[2]).normalize().dot(way);
      if (angle > 0.95 && after.some((d) => d.at.distanceTo(next) < 0.05)) followed++;
    }
    expect(followed / before.length).toBeGreaterThan(0.9);
  });

  it('follows the one flow that the ship feels where three streams cross', () => {
    const stream = (x: number, y: number) => ({
      ...gas,
      tube: { line: [at(-x, -y, 0), at(x, y, 600)], radius: 200 },
      flow: [300, 300],
    });
    const far = {
      ...stream(0, 0),
      tube: { line: [at(9000, 0, 0), at(9000, 0, 600)], radius: 200 },
    };
    const mist = [stream(300, 0), stream(-300, 0), stream(0, 300), far];
    expect(neighboursOf(mist[0]!, mist)).toEqual([mist[1], mist[2]]);
    const drawn = new FlowingGas(ctx, { ...leg, mist });
    drawn.update(new Vector3(9e4, 0, 0), 0);
    const place = drawn.object.geometry.getAttribute('iPlace');
    const way = drawn.object.geometry.getAttribute('iWay');
    let crossed = 0;
    for (let i = 0; i < drawn.object.geometry.instanceCount; i++) {
      const [x, y, z] = [place.getX(i), place.getY(i), -place.getZ(i)];
      if (mist.filter((m) => momentum.thicknessAt(m, { x, y, z }) > 0).length < 2) continue;
      crossed++;
      const flow = new Vector3(...momentum.gasAt(mist, { x, y, z })!.flow).normalize();
      expect(flow.x * way.getX(i) + flow.y * way.getY(i) - flow.z * way.getZ(i)).toBeGreaterThan(
        0.999,
      );
    }
    expect(crossed).toBeGreaterThan(200);
  });

  it('leaves still mist to the threads, and a star is not drawn as a rock', () => {
    expect([river, pool, still].map(isFlowing)).toEqual([true, true, false]);
    expect(legFor(leg).hazards.map((h) => h.radius)).toEqual([0, 25]);
    expect(landmarkOf(momentum.makeLeg(3))).toBeNull();
  });
});

describe('named places on the ship', () => {
  it('turn with it, and stand on the saucer as it is drawn', () => {
    const s = start();
    Object.assign(s, { x: 5, y: 6, z: 7, nose: [1, 0, 0], up: [0, 0, 1], right: [0, 1, 0] });
    const pose = poseOf(s);
    const at = (name: ShipPoint) => pointOn(pose, name, new Vector3()).sub(pose.position);
    expect(at('nose').x).toBeCloseTo(SHIP_POINTS.nose[2], 9);
    expect(at('belly').z).toBeCloseTo(-SHIP_POINTS.belly[1], 9);
    for (const name of ['left', 'right', 'nose', 'engine', 'belly'] as const) {
      const local = new Vector3(...SHIP_POINTS[name]);
      local.z *= -1;
      expect(at(name).distanceTo(local.applyQuaternion(pose.attitude))).toBeCloseTo(0, 6);
    }
    const box = new Box3().setFromBufferAttribute(
      trimGeometry().getAttribute('position') as BufferAttribute,
    );
    const { nose, tail, belly } = SHIP_POINTS;
    expect(Math.abs(-box.min.z * 2.9 - nose[2])).toBeLessThan(0.5);
    expect(Math.abs(-box.max.z * 2.9 - tail[2])).toBeLessThan(0.5);
    expect(Math.abs(box.min.y * 2.9 - belly[1])).toBeLessThan(0.5);
  });
});

describe('the haze', () => {
  it('bends the picture only for a moment after a dodge or a stall, and not at all without shake', () => {
    const view = camera();
    view.position.set(0, 4, 20);
    view.updateMatrixWorld();
    const pose = createFlightPose();
    const haze = new Haze();
    const after = (seconds: number, strength = 1) => {
      for (let t = 0; t < seconds; t += 1 / 60) haze.update(pose, view, t, 1 / 60, strength);
      return hazeIsOn();
    };
    expect(after(0.1)).toBe(false);
    haze.dodge(new Vector3(100, 0, 0));
    expect(after(0.1)).toBe(true);
    expect(after(0.5)).toBe(false);
    haze.stall();
    expect(after(0.1)).toBe(true);
    haze.clear();
    expect(hazeIsOn()).toBe(false);
    haze.stall();
    expect(after(0.1, 0)).toBe(false);
  });
});

describe('a landmark', () => {
  it('that has a picture takes the place of its rock, at the size that a ship hits', () => {
    const ctx = {
      shared: { uTime: { value: 0 } },
      glsl: (x: string) => x,
    } as unknown as RenderContext;
    const base = momentum.makeLeg(3);
    const { x, y, z, radius } = base.rocks[2]!;
    for (const kind of ['station', 'wreck', 'moon', 'planet', 'hole', 'riddle']) {
      const landmark = { x, y, z, radius, kind, rock: 2 };
      const drawn = kind !== 'riddle';
      const course = { ...base, landmark };
      expect(legFor(course).hazards[2]!.radius).toBe(drawn ? 0 : radius);
      expect(landmarkOf(course)).toBe(drawn ? landmark : null);
      if (kind !== 'station' && kind !== 'wreck') continue;
      const { object } = new LandmarkBody(ctx, landmark, 3);
      const box = new Box3().setFromObject(object);
      expect(box.getCenter(new Vector3()).distanceTo(new Vector3(x, y, -z))).toBeLessThan(0.01);
      expect(box.getSize(new Vector3()).x / 2 / radius).toBeCloseTo(1, 1);
    }
  });
});

describe('the camera near a world that is down', () => {
  const radius = 1500;
  const middle = new Vector3(0, radius + 60, 0);
  const reach = { exact: 2650, double: 750, power: 2 };
  /** Flies level under the world, nose along the way, and calls back after every frame. */
  const pass = (
    hasFloor: boolean,
    speed: number,
    each: (cam: PerspectiveCamera, z: number) => void,
  ) => {
    const cam = new PerspectiveCamera(70, 16 / 9, 0.5, 60_000);
    const chase = new FlightCamera(cam);
    chase.mode = 'free';
    const pose = createFlightPose();
    pose.position.set(0, 0, 14 * speed);
    pose.velocity.set(0, 0, -speed);
    while (pose.position.z > -34 * speed) {
      pose.position.addScaledVector(pose.velocity, 1 / 60);
      const width = 2 * halfAngle(pose.position.distanceTo(middle), radius, reach);
      chase.floor = hasFloor ? { middle, radius, width } : null;
      chase.update(pose, middle, 1 / 60, 0, 0);
      each(cam, pose.position.z);
    }
  };
  const up = (cam: PerspectiveCamera) => new Vector3().setFromMatrixColumn(cam.matrixWorld, 1);

  it('turns over before the lowest point, slowly, keeps off the ground, and turns back to the galaxy', () => {
    let last: Vector3 | null = null;
    let fastest = 0;
    let nearest = Number.POSITIVE_INFINITY;
    let atLowest = 0;
    let end = 0;
    pass(true, 330, (cam, z) => {
      const now = up(cam);
      if (last) fastest = Math.max(fastest, now.angleTo(last) * 60);
      last = now;
      nearest = Math.min(nearest, cam.position.distanceTo(middle));
      if (z > 0) atLowest = now.y;
      end = now.y;
    });
    expect(atLowest).toBeLessThan(-0.95);
    // 30 degrees a second, and the tilt of the view toward the ground on top.
    expect((fastest * 180) / Math.PI).toBeLessThan(36);
    expect(nearest).toBeGreaterThan(radius);
    expect(Math.abs(end)).toBeGreaterThan(0.95);
  });

  it('does nothing where the course has no such world', () => {
    pass(false, 330, (cam) => expect(up(cam).y).toBeGreaterThan(0.99));
  });

  it('shortens its arm rather than enter the ground', () => {
    const cam = new PerspectiveCamera(70, 16 / 9, 0.5, 60_000);
    const chase = new FlightCamera(cam);
    chase.mode = 'free';
    const pose = createFlightPose();
    // Nose straight away from a world whose ground is right behind the ship.
    pose.position.set(0, 0, 0);
    const behind = new Vector3(0, 0, radius + 5);
    chase.floor = { middle: behind, radius, width: 3 };
    chase.update(pose, behind, 1 / 60, 0, 0);
    expect(cam.position.distanceTo(behind)).toBeCloseTo(radius + 2, 3);
  });
});

describe('the scoop', () => {
  it('opens in gas and draws back in outside it', () => {
    const ctx = { glsl: (x: string) => x } as unknown as RenderContext;
    const scoop = new GasScoop(ctx);
    const run = (gas: number, seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) scoop.update(gas, t, 1 / 60);
    };
    run(0, 0.5);
    expect(scoop.object.visible).toBe(false);
    run(0.3, 0.5);
    expect(scoop.open).toBe(1);
    // Both intakes are one draw call: a view over a star has none to spare.
    expect(scoop.object.children).toHaveLength(1);
    run(0, 0.2);
    expect(scoop.object.visible).toBe(true);
    run(0, 0.6);
    expect(scoop.object.visible).toBe(false);
  });
});

describe('the dust of a ring', () => {
  const line = [
    { x: 0, y: 0, z: 0 },
    { x: 60, y: 90, z: 1000 },
    { x: 0, y: 0, z: 2000 },
  ];
  const dust: momentum.FlightMist = { ...momentum.MIST, tube: { line, radius: 200 }, look: 'dust' };
  const ctx = {
    glsl: (x: string) => x,
    shared: { uTime: { value: 0 } },
    quality: { tier: 'high' },
  } as unknown as RenderContext;
  const course = (mist: momentum.FlightMist) => ({ ...leg, mist: [mist] });

  it('has a sheet within the tube, flat over the ground of its world', () => {
    const landmark = { x: 0, y: -2500, z: 1000, radius: 2400, kind: 'planet' };
    const { object } = new RingDust(ctx, { ...course(dust), landmark } as momentum.FlightLeg);
    const sheet = object.getObjectByName('dust-sheet') as Mesh<BufferGeometry>;
    const at = sheet.geometry.getAttribute('position');
    const far = (i: number) => Math.hypot(at.getX(i), at.getY(i) - landmark.y, at.getZ(i) + 1000);
    for (let i = 0; i < at.count; i += 2) {
      // Both its edges are as high over the ground, and a ship feels dust at them.
      expect(Math.abs(far(i) - far(i + 1))).toBeLessThan(1);
      for (const k of [i, i + 1])
        expect(mistThere([dust], at.getX(k), at.getY(k), -at.getZ(k))).toBeGreaterThan(0);
    }
  });

  it('is drawn in place of the threads of mist', () => {
    const threads = (mist: momentum.FlightMist) => {
      const it = new MistThreads(ctx, course(mist));
      it.update(new Vector3(0, 0, -500));
      return it.object.geometry.instanceCount;
    };
    expect(threads(dust)).toBe(0);
    expect(threads({ ...dust, look: undefined })).toBeGreaterThan(20);
    const parts = (mist: momentum.FlightMist) => new RingDust(ctx, course(mist)).object.children;
    expect(parts(dust)).toHaveLength(2);
    expect(parts({ ...dust, look: undefined })).toHaveLength(0);
  });
});

describe('the hoops that the ship turns against', () => {
  const ctx = (calm = false) =>
    ({ glsl: (x: string) => x, quality: { reducedFlashing: calm } }) as unknown as RenderContext;
  const HELD = 0.4;
  /** Holds one stick for a while and lets go. The hoops afterwards, and the most that each of them flared. */
  const fly = (hands: Partial<momentum.FlightInput>, seconds: number, calm = false) => {
    const s = momentum.createFlight({ ...leg, rocks: [], gates: [], wisps: [], orbs: [] }, 0.8);
    const hoops = new SpinHoops(ctx(calm));
    const pose = createFlightPose();
    const most: [number, number, number] = [0, 0, 0];
    const turned = new Vector3();
    while (s.seconds < seconds) {
      const prev = { ...s, nose: [...s.nose], up: [...s.up] } as momentum.FlightState;
      // The keel holds the nose near the way. Folded, it lets the ship turn as fast as it can.
      momentum.stepFlight(s, { ...IDLE, drift: true, ...(s.seconds < HELD ? hands : {}) }, DT);
      interpolateFlight(prev, s, 1, pose);
      hoops.update(pose.turn, DT);
      turned.addScaledVector(pose.turn, DT);
      hoops.flare.forEach((f, i) => {
        most[i] = Math.max(most[i]!, f);
      });
    }
    return { hoops, most, pose, turned };
  };
  const [PITCH, YAW, ROLL] = [0, 1, 2] as const;

  it.each([
    ['pitch', PITCH, { pitch: 1 }],
    ['yaw', YAW, { yaw: 1 }],
    ['roll', ROLL, { roll: 1 }],
  ] as const)('run against the turn: %s', (_name, axis, hands) => {
    const { hoops, turned } = fly(hands, HELD);
    // Nose up is right-handed about the right wing. Nose right and right wing down are left-handed.
    expect(Math.sign(turned.getComponent(axis))).toBe(axis === PITCH ? 1 : -1);
    expect(Math.sign(hoops.turned[axis])).toBe(-Math.sign(turned.getComponent(axis)));
    hoops.lit.forEach((light, i) => {
      if (i === axis) expect(light).toBeGreaterThan(0.2);
      else expect(light).toBeLessThan(0.02);
    });
  });

  it('glow once a real turn is stopped, and go dark with it', () => {
    expect(fly({ yaw: 1 }, HELD).most[YAW]).toBe(0);
    const { most, hoops, pose } = fly({ yaw: 1 }, 6);
    expect(most[YAW]).toBeGreaterThan(0.3);
    expect(pose.turn.length()).toBeLessThan(0.01);
    expect(hoops.lit[YAW] + hoops.flare[YAW]).toBeLessThan(0.01);
    expect(fly({ yaw: 1 }, 6, true).most[YAW]).toBeLessThan(0.3 * most[YAW]);
  });

  it('show nothing of small corrections, and more of a faster turn that is stopped', () => {
    const hoops = new SpinHoops(ctx());
    /** Turns about the up axis at a rate, stops within a tenth of a second, and rests. */
    const stop = (rate: number) => {
      let glow = 0;
      let lit = 0;
      for (let t = 0; t < 1; t += DT) {
        const share = Math.min(1, Math.max(0, (0.4 - t) / 0.1));
        hoops.update(new Vector3(0, rate * share, 0), DT);
        glow = Math.max(glow, hoops.flare[YAW]);
        lit = Math.max(lit, hoops.lit[YAW]);
      }
      hoops.settle();
      return { glow, lit };
    };
    expect(stop(0.45)).toEqual({ glow: 0, lit: 0 });
    expect(stop(1.9).glow).toBe(0);
    expect(stop(1.9).lit).toBeGreaterThan(0.1);
    expect(stop(3).glow).toBeGreaterThan(0.05);
    expect(stop(5.5).glow).toBeGreaterThan(2 * stop(3).glow);
  });

  it('stay on the hull: no wider than the rim, and never as high as the dome', () => {
    const { min, max } = new Box3().setFromBufferAttribute(
      bandGeometry().getAttribute('position') as BufferAttribute,
    );
    const RIM = 1.03;
    expect(Math.max(max.x, max.z, -min.x, -min.z)).toBeLessThan(RIM);
    // The glass begins at 0.25 and is 0.52 high.
    expect(max.y).toBeLessThan(0.33);
  });

  it('do not flare when the flight jumps to another moment', () => {
    const { hoops } = fly({ yaw: 1 }, HELD);
    hoops.settle();
    hoops.update(new Vector3(), DT);
    expect(Math.max(...hoops.flare, ...hoops.lit)).toBe(0);
  });
});

describe('the hoops of a star', () => {
  it('stand where its pull is one engine, half an engine and nothing', () => {
    const star = { x: 0, y: 0, z: 900, pull: 280, near: 150, fade: 700, reach: 800 };
    const [one, half, none] = hoopsOf(star, 120);
    const empty = { rocks: [], wisps: [], orbs: [], gates: [], pulls: [star] };
    /** What a ship at rest gains in one tick, cu/s². */
    const pull = (away: number) => {
      const s = momentum.createFlight({ ...momentum.makeLeg(3), ...empty }, 0.8);
      Object.assign(s, { x: 0, y: 0, z: 900 - away, vx: 0, vy: 0, vz: 0 });
      momentum.stepFlight(s, IDLE, DT);
      return s.vz / DT;
    };
    expect(pull(one)).toBeCloseTo(120, 1);
    expect(pull(half)).toBeCloseTo(60, 1);
    expect(pull(none)).toBeCloseTo(0, 6);
    expect(pull(none - 20)).toBeGreaterThan(0);
  });
});

describe('hulls', () => {
  const flat: momentum.FlightSurface = {
    ...{ x: 40, y: -30, z: 500, normal: [0, 0.6, -0.8], along: [0, 0.8, 0.6] },
    ...{ length: 600, width: 200 },
  };
  const all = [flat, { ...flat, bend: -300 }, { ...flat, bend: 400 }];

  it('stand where the model stops a ship, flat, hollow and round', () => {
    for (const hull of all)
      for (const [far, beside, high] of [
        [-250, 90, 12],
        [0, 0, 0],
        [180, -60, -8],
      ] as const) {
        const { at, out } = placeOn(hull, far, beside, high);
        const spot = momentum.spotOn(hull, at);
        expect(spot.height).toBeCloseTo(high, 6);
        expect(spot.isOver).toBe(true);
        for (const i of [0, 1, 2] as const) expect(spot.normal[i]).toBeCloseTo(out[i], 6);
      }
  });

  it('are solid on both sides, thinner than the gap that the model keeps, with a frame past the edges', () => {
    const ctx = {
      shared: { uTime: { value: 0 } },
      glsl: (x: string) => x,
    } as unknown as RenderContext;
    for (const hull of all) {
      const { geometry } = new Hulls(ctx, { ...momentum.makeLeg(3), surfaces: [hull] }).object;
      const place = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      const frame = geometry.getAttribute('aFrame');
      const sides = new Set<number>();
      for (let i = 0; i < place.count; i++) {
        const [x, y, z] = [place.getX(i), place.getY(i), -place.getZ(i)];
        const spot = momentum.spotOn(hull, { x, y, z });
        if (frame.getX(i) === 1) {
          expect(Math.abs(spot.height)).toBeLessThan(3.01);
          continue;
        }
        expect(Math.abs(spot.height)).toBeLessThan(1);
        const n = [normal.getX(i), normal.getY(i), -normal.getZ(i)];
        const facing = n.reduce((sum, v, k) => sum + v * spot.normal[k]!, 0);
        expect(facing * Math.sign(spot.height)).toBeCloseTo(1, 5);
        sides.add(Math.sign(spot.height));
      }
      expect(sides.size).toBe(2);
    }
  });

  it('open a dish against the travel in a stall, wherever the nose points, and keep its side', () => {
    const ctx = { shared: { uTime: { value: 0 } } } as unknown as RenderContext;
    const dish = new StallDish(ctx);
    const pose = createFlightPose();
    dish.update(pose, 0, [0, 0, 0]);
    expect(dish.object.visible).toBe(false);
    pose.velocity.set(200, 0, 0);
    pose.course.set(1, 0, 0);
    dish.update(pose, 0.65, [0, 0, 0]);
    // Stopped, and pushed a little the other way.
    pose.velocity.set(-3, 0, 0);
    pose.course.set(-1, 0, 0);
    dish.update(pose, 0.3, [0, 0, 0]);
    expect(dish.object.visible).toBe(true);
    expect(dish.object.position.x).toBeGreaterThan(0);
    const bottom = new Vector3(0, -1, 0).applyQuaternion(dish.object.quaternion);
    expect(bottom.x).toBeCloseTo(1, 5);
    // Carried along by gas that is faster than the ship, it stands on the side that the gas comes from.
    dish.update(pose, 0, [0, 0, 0]);
    pose.velocity.set(20, 0, 0);
    dish.update(pose, 0.65, [110, 0, 0]);
    dish.update(pose, 0.3, [110, 0, 0]);
    expect(dish.object.position.x).toBeLessThan(0);
  });

  it('show the field under the belly only while something presses it', () => {
    const ctx = { shared: { uTime: { value: 0 } } } as unknown as RenderContext;
    const field = new BellyField(ctx);
    const pose = createFlightPose();
    field.update(pose, 0, 0.1);
    expect(field.object.visible).toBe(false);
    for (let i = 0; i < 20; i++) field.update(pose, 0.5, 0.1);
    expect(field.object.visible).toBe(true);
    const free = field.object.scale.y;
    for (let i = 0; i < 20; i++) field.update(pose, 1, 0.1);
    expect(field.object.scale.y).toBeLessThan(free);
  });
});

describe('the banks of the stream', () => {
  const light = (x: number, y: number, z: number) => {
    const long = Math.hypot(x, y, z);
    return bankLight([x / long, y / long, z / long], 3);
  };

  it('are hidden by anything solid', () => {
    const { material } = new StreamBanks(
      { shared: { uRelEye: { value: 1 } }, glsl: (x: string) => x } as unknown as RenderContext,
      3,
    ).object;
    expect(material.depthTest).toBe(true);
    expect(material.vertexShader).toContain('.xyww');
  });

  it('leave the sky ahead alone, and are red all round behind', () => {
    expect(Math.max(...light(0, 0, -1), ...light(0.5, 0.3, -1))).toBe(0);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI;
      const [r, g, b] = light(Math.cos(a), Math.sin(a), 1);
      expect(r).toBeGreaterThan(0.01);
      expect(r).toBeGreaterThan(2 * Math.max(g!, b!));
    }
  });
});

describe('bonus rings', () => {
  it('are never the next ring by themselves', () => {
    const at = { x: 0, y: 0, radius: 50 };
    const gates = [
      { ...at, z: 300, isBonus: true },
      { ...at, z: 600 },
    ];
    const leg = { ...momentum.makeLeg(3), gates };
    const s = momentum.createFlight(leg, 0.8);
    expect(firstRing(leg, s)).toBe(1);
    s.gateTaken[1] = 1;
    expect(firstRing(leg, s)).toBe(DESTINATION);
  });
});

describe('the saucer', () => {
  /** Whether a paint is red, green, blue or none of them. */
  const parts = () => {
    const g = trimGeometry();
    const [at, paint, glow] = ['position', 'aPaint', 'aGlow'].map((n) => g.getAttribute(n));
    return Array.from({ length: at!.count }, (_, i) => ({
      ...{ x: at!.getX(i), y: at!.getY(i), z: at!.getZ(i) },
      ...{ r: paint!.getX(i), g: paint!.getY(i), b: paint!.getZ(i) },
      glows: glow!.getX(i) > 0,
    }));
  };
  const middle = (of: ReturnType<typeof parts>, axis: 'x' | 'y' | 'z') =>
    of.reduce((sum, p) => sum + p[axis], 0) / of.length;

  it('has an arrow on its belly that is always lit, with its broad head at the front', () => {
    const g = trimGeometry();
    const [at, glow] = [g.getAttribute('position'), g.getAttribute('aGlow')];
    const lit = Array.from({ length: at.count }, (_, i) => i)
      .filter((i) => glow.getX(i) > 0 && glow.getY(i) === Lamp.Always && at.getY(i) < -0.25)
      .map((i) => ({ x: Math.abs(at.getX(i)), z: at.getZ(i) }));
    const wide = (here: (z: number) => boolean) =>
      Math.max(...lit.filter((p) => here(p.z)).map((p) => p.x));
    expect(wide((z) => z < 0)).toBeGreaterThan(4 * wide((z) => z > 0.1));
    // The tip is on the middle line, ahead of everything else.
    const tip = lit.reduce((a, b) => (b.z < a.z ? b : a));
    expect(tip.x).toBeLessThan(1e-6);
  });

  it('has red light on the left, green on the right, cool light below and behind, warm above', () => {
    const lit = parts().filter((p) => p.glows);
    expect(
      middle(
        lit.filter((p) => p.r > 0.9 && p.g < 0.2),
        'x',
      ),
    ).toBeLessThan(-0.7);
    expect(
      middle(
        lit.filter((p) => p.g > 0.9 && p.r < 0.2),
        'x',
      ),
    ).toBeGreaterThan(0.7);
    const cool = lit.filter((p) => p.b > 0.9 && p.r < 0.5);
    expect(cool.every((p) => p.y < -0.25 || p.z > 1.2)).toBe(true);
    const warm = lit.filter((p) => p.r > 0.9 && p.g > 0.4 && p.b < 0.3 && p.z > -0.7);
    expect(warm.length).toBeGreaterThan(0);
    expect(warm.every((p) => p.y > 0.2)).toBe(true);
  });

  it('is longer than wide, with the fin as its highest point and a flat belly', () => {
    const all = parts();
    const reach = (axis: 'x' | 'y' | 'z') => {
      const v = all.map((p) => p[axis]);
      return [Math.min(...v), Math.max(...v)] as const;
    };
    const [left, right] = reach('x');
    const [nose, tail] = reach('z');
    expect(tail - nose).toBeGreaterThan(1.25 * (right - left));
    const [low, high] = reach('y');
    expect(all.filter((p) => p.y === high).every((p) => p.z > 0.9)).toBe(true);
    // The dome ends at 0.77.
    expect(high).toBeGreaterThan(0.9);
    // The arrow is painted on the plate, and lies this little under it.
    const paint = 0.013;
    expect(Math.max(...all.filter((p) => p.y < low + paint).map((p) => p.x))).toBeGreaterThan(0.5);
  });
});

describe('the rims of what the drift will take', () => {
  it('come and go softly, each by itself', () => {
    const rims = new AheadRims();
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) rims.update(1 / 60);
    };
    rims.set({ wisps: [2, 3], orbs: [], gates: [1] });
    rims.update(1 / 60);
    expect(rims.of('wisps', 2)).toBeGreaterThan(0.05);
    expect(rims.of('wisps', 2)).toBeLessThan(0.4);
    run(0.4);
    expect(rims.of('wisps', 2)).toBeGreaterThan(0.95);
    // One list without it, a seventh of a second long, is no flicker.
    rims.set({ wisps: [3], orbs: [], gates: [1] });
    run(1 / 7);
    expect(rims.of('wisps', 2)).toBeGreaterThan(0.35);
    expect(rims.of('wisps', 3)).toBeGreaterThan(0.95);
    run(1);
    expect(rims.of('wisps', 2)).toBe(0);
    expect([rims.of('orbs', 2), rims.of('gates', 1) > 0.9]).toEqual([0, true]);
    rims.clear();
    rims.update(1);
    expect(rims.of('gates', 1)).toBe(0);
  });
});

describe('what the flight says of the way to the next ring', () => {
  const green = new Color(0, 1, 0);
  const after = (state: 'line' | 'steer' | 'fast' | null, rim = new ApproachRim()) => {
    rim.set(state);
    for (let i = 0; i < 60; i++) rim.update(2, 1 / 60);
    return rim;
  };

  it('lights the rim in the green of an open gate while all is well, and the whole ring changes when it is not', () => {
    const line = after('line');
    expect(line.level).toBeGreaterThan(0.99);
    expect(line.color.getHex()).toBe(GAME_COLORS.gain.getHex());
    expect(line.tint(green, new Color()).getHex()).toBe(green.getHex());
    const steer = after('steer').tint(green, new Color());
    expect(steer.r).toBeGreaterThan(steer.g);
    expect(steer.g).toBeGreaterThan(2 * steer.b);
  });

  it('breaks the rim only when the ship is too fast, so that it does not hang on colour alone', () => {
    expect([after('line').dashes, after('steer').dashes]).toEqual([0, 0]);
    const rim = after('fast');
    expect(rim.dashes).toBeGreaterThan(0.99);
    expect(after('line', rim).dashes).toBeLessThan(0.01);
  });

  it('goes dark when nothing is said, and does not travel with the light to the next ring', () => {
    expect(after(null, after('fast')).level).toBe(0);
    const rim = after('fast');
    rim.update(3, 0);
    expect(rim.level).toBe(0);
    rim.set('line');
    rim.update(3, 1 / 60);
    // It begins in its own colour, without a trace of the red of the ring before.
    expect(rim.color.getHex()).toBe(GAME_COLORS.gain.getHex());
    expect(rim.dashes).toBe(0);
  });

  it('reaches the locked ring alone, and one that was taken shows none', () => {
    const at = (x: number) => ({ x, y: 0, z: 1000, radius: 60 });
    const course = { ...momentum.makeLeg(3), gates: [at(0), at(300)] };
    const s = momentum.createFlight(course, 0.8);
    const ctx = { shared: { uTime: { value: 0 } }, glsl: (x: string) => x };
    const rings = new SolidRings(ctx as unknown as RenderContext, course);
    const mesh = rings.object.getObjectByName('solid-rings') as Mesh<BufferGeometry>;
    const eyes = { ship: new Vector3(), eye: new Vector3() };
    const rims = () => {
      rings.update(course, s, eyes, 1, -1, new AheadRims(), after('fast'));
      const all = mesh.geometry.getAttribute('iRim').array;
      return [0, 1].map((i) => [...all.slice(i * 4, i * 4 + 4)]);
    };
    const [other, locked] = rims();
    expect(other).toEqual([0, 0, 0, 0]);
    expect(locked![0]).toBeGreaterThan(2 * locked![1]!);
    expect(locked![3]).toBeGreaterThan(0.99);
    s.gateTaken[1] = 1;
    expect(rims()[1]).toEqual([0, 0, 0, 0]);
  });
});

describe('the beat of "steer"', () => {
  const beats = (state: 'line' | 'steer' | 'fast') => {
    const rim = new ApproachRim();
    rim.set(state);
    const seen: number[] = [];
    for (let i = 0; i < 180; i++) {
      rim.update(2, 1 / 60);
      if (i >= 60) seen.push(rim.beat);
    }
    return seen;
  };

  it('comes about once a second, and the other two are steady', () => {
    const seen = beats('steer');
    expect(Math.max(...seen)).toBeGreaterThan(0.99);
    expect(Math.min(...seen)).toBeLessThan(0.5);
    const lows = seen.filter((v, i) => i > 0 && v < seen[i - 1]! && v <= (seen[i + 1] ?? -1));
    expect(lows).toHaveLength(2);
    expect(beats('line').every((v) => v === 1)).toBe(true);
    expect(beats('fast').every((v) => v === 1)).toBe(true);
  });
});

describe('the sling', () => {
  const ctx = {
    shared: { uTime: { value: 0 } },
    glsl: (x: string) => x,
  } as unknown as RenderContext;
  const pose = createFlightPose();
  pose.velocity.set(0, 0, -200);
  const anchor = {
    x: 120,
    y: 0,
    z: 0,
    pull: 333,
    length: 120,
    gas: [0, 0, 0] as momentum.Dir,
    slip: [0, 0, 0] as momentum.Dir,
  };
  const STILL: momentum.Dir = [0, 0, 0];
  const run = (sling: Sling, at: typeof anchor | null, seconds: number, gas = STILL) => {
    for (let i = 0; i < Math.round(seconds * 60); i++)
      sling.update(pose, { sling: at, gas }, camera(), 1 / 60);
  };
  const shown = (sling: Sling, name: string) =>
    sling.object.children.filter((c) => c.name === name && c.visible);

  it('shows knot and line while it holds, and only the knot for four seconds after', () => {
    const sling = new Sling(ctx);
    run(sling, null, 0.1);
    expect(sling.object.children.some((c) => c.visible)).toBe(false);
    run(sling, anchor, 0.5);
    for (const name of ['sling-knot', 'sling-line']) expect(shown(sling, name)).toHaveLength(1);
    run(sling, null, 3.8);
    expect(shown(sling, 'sling-line')).toHaveLength(0);
    expect(shown(sling, 'sling-knot')).toHaveLength(1);
    run(sling, null, 0.4);
    expect(shown(sling, 'sling-knot')).toHaveLength(0);
  });

  it('frays by the reach that the ship flies with, not by the usual one', () => {
    const sling = new Sling(ctx);
    const paid = (slingReach: number): number => {
      const tuning = { ...momentum.FLIGHT_TUNING, slingReach };
      const far = { ...anchor, length: 200 };
      sling.update(pose, { sling: far, gas: STILL, tuning }, camera(), 1 / 60);
      const line = shown(sling, 'sling-line')[0] as Mesh<BufferGeometry, ShaderMaterial>;
      return line.material.uniforms.uPaid!.value;
    };
    expect(paid(200)).toBe(0);
    expect(paid(120)).toBeGreaterThan(0.5);
  });

  it('turns amber and thicker for as long as the line pays out, however little', () => {
    const sling = new Sling(ctx);
    const line = sling.object.getObjectByName('sling-line') as Mesh<BufferGeometry, ShaderMaterial>;
    const seen = () => [line.material.uniforms.uSlips!.value, line.material.uniforms.uPx!.value];
    run(sling, anchor, 0.2);
    expect(sling.isPaying).toBe(false);
    const [, thin] = seen();
    run(sling, { ...anchor, length: 120.5 }, 1 / 60);
    expect(sling.isPaying).toBe(true);
    expect(seen()[0]).toBe(1);
    expect(seen()[1]).toBeCloseTo(1.5 * thin!, 6);
    // It holds again, at its new length.
    run(sling, { ...anchor, length: 120.5 }, 0.3);
    expect(sling.isPaying).toBe(false);
    expect(seen()).toEqual([0, thin]);
  });

  it('writes the speed in the blue of the mist while that holds it against the engine', () => {
    const color = (thrusting: boolean, grows: number, mist = [momentum.MIST]) => {
      const seen: string[] = [];
      const marks = new Proxy(
        {},
        {
          get: (_, key) => (text: string, _x: number, _y: number, _px: number, c: Color) => {
            if (key === 'screenText' && text === '150') seen.push(c.getHexString());
          },
        },
      ) as Marks;
      const quiet = new Proxy({}, { get: () => () => {} });
      const course = { ...leg, mist };
      const s = Object.assign(momentum.createFlight(course, 0.8), { thrusting });
      const hud = new FlightHud(marks, quiet as Marks, quiet as Labels);
      for (let i = 60; i >= 0; i--) {
        s.vz = 150 - (grows * i) / 60;
        hud.handle([], s, 1 / 60, course);
      }
      const now = interpolateFlight(s, s, 1, createFlightPose());
      hud.draw(course, s, now, camera(), 0, 0, new AheadRims());
      expect(seen).toHaveLength(1);
      return seen[0];
    };
    const blue = color(true, 0);
    const white = color(false, 0);
    expect(blue).not.toBe(white);
    expect(color(true, 60)).toBe(white);
    expect(color(true, 0, [])).toBe(white);
  });

  it('writes the speed in amber while the line pays out', () => {
    const colors = (isPaying: boolean) => {
      const seen: string[] = [];
      const marks = new Proxy(
        {},
        {
          get: (_, key) => (text: string, _x: number, _y: number, _px: number, color: Color) => {
            if (key === 'screenText' && text === '300') seen.push(color.getHexString());
          },
        },
      ) as Marks;
      const quiet = new Proxy({}, { get: () => () => {} }) as Marks;
      const s = momentum.createFlight(leg, 0.8);
      s.vz = 300;
      const hud = new FlightHud(marks, quiet, quiet as unknown as Labels);
      hud.isPaying = isPaying;
      const at = interpolateFlight(s, s, 1, createFlightPose());
      const eye = camera();
      hud.draw(leg, s, at, eye, 0, 0, new AheadRims());
      return seen;
    };
    expect(colors(false)).toHaveLength(1);
    expect(colors(true)).toHaveLength(1);
    expect(colors(true)).not.toEqual(colors(false));
  });

  it('lets both ends fall away for half a second after the line has parted, bright and wide at first', () => {
    const sling = new Sling(ctx);
    run(sling, { ...anchor, length: 239 }, 0.2);
    sling.parted();
    run(sling, null, 0.1);
    for (const name of ['sling-line', 'sling-flash']) expect(shown(sling, name)).toHaveLength(1);
    const { uPx, uFresh } = (shown(sling, 'sling-line')[0] as Mesh<BufferGeometry, ShaderMaterial>)
      .material.uniforms;
    expect(uFresh!.value).toBe(1);
    const wide = uPx!.value;
    run(sling, null, 0.3);
    expect(uFresh!.value).toBe(0);
    expect(uPx!.value).toBeCloseTo(wide / 2, 6);
    expect(shown(sling, 'sling-line')).toHaveLength(1);
    expect(shown(sling, 'sling-flash')).toHaveLength(0);
    run(sling, null, 0.25);
    expect(shown(sling, 'sling-line')).toHaveLength(0);
    // A new one is whole, and so is the next flight.
    run(sling, anchor, 0.1);
    const line = shown(sling, 'sling-line')[0] as Mesh<BufferGeometry, ShaderMaterial>;
    expect(line.material.uniforms.uFallen!.value).toBe(0);
    sling.parted();
    sling.clear();
    expect(sling.object.children.some((c) => c.visible)).toBe(false);
  });

  it('leaves the knot in the gas, which takes it along, while the next one is thrown', () => {
    const sling = new Sling(ctx);
    run(sling, anchor, 0.2);
    run(sling, null, 1, [0, 0, 50]);
    const [left] = shown(sling, 'sling-knot');
    expect(left!.position.z).toBeCloseTo(-50, 6);
    run(sling, { ...anchor, x: -120 }, 0.2);
    expect(shown(sling, 'sling-knot').map((k) => k.position.x)).toEqual([120, -120]);
    sling.clear();
    expect(shown(sling, 'sling-knot')).toHaveLength(0);
  });

  it('shows the circle ahead in place of the straight way, and its knot at the edge of the picture', () => {
    const drawnWith = (sling: momentum.FlightState['sling']) => {
      const dots: Vector3[] = [];
      const swirls: { x: number; y: number }[] = [];
      const marks = new Proxy(
        {},
        {
          get: (_, key) => (id: number, x: number, y: number, z: number) => {
            if (key === 'glyph' && id === Glyph.Dot) dots.push(new Vector3(x, y, z));
            if (key === 'screenGlyph' && id === Glyph.Swirl) swirls.push({ x, y });
          },
        },
      ) as Marks;
      const own = new Proxy(
        {},
        {
          get: (_, key) => (id: number, x: number, y: number) => {
            if (key === 'screenGlyph' && id === Glyph.Swirl) swirls.push({ x, y });
          },
        },
      ) as Marks;
      const labels = new Proxy({}, { get: () => () => 50 }) as Labels;
      const bare = { ...momentum.makeLeg(3), rocks: [], wisps: [], orbs: [] };
      const s = Object.assign(momentum.createFlight(bare, 0.8), { vx: 0, vy: 0, vz: 200, sling });
      const now = interpolateFlight(s, s, 1, createFlightPose());
      const cam = camera();
      new FlightCamera(cam).update(now, new Vector3(0, 0, -900), DT, 0, 0);
      new FlightHud(marks, own, labels).draw(bare, s, now, cam, 0, 0, new AheadRims());
      return { dots: dots.map((d) => d.sub(now.position)), swirls };
    };
    const free = drawnWith(null);
    expect(free.swirls).toHaveLength(0);
    expect(Math.max(...free.dots.map((d) => Math.abs(d.x)))).toBeLessThan(1e-6);
    const { x, y, z } = momentum.createFlight(momentum.makeLeg(3), 0.8);
    const held = drawnWith({
      x: x + 120,
      y,
      z,
      length: 120,
      pull: 333,
      gas: [0, 0, 0],
      slip: [0, 0, 0] as momentum.Dir,
    });
    const middle = new Vector3(120, 0, 0);
    for (const dot of held.dots) expect(dot.distanceTo(middle)).toBeCloseTo(120, 6);
    // A quarter turn: from beside the anchor to straight ahead of it.
    expect(held.dots.at(-1)!.distanceTo(new Vector3(120, 0, -120))).toBeLessThan(1e-6);
    expect(held.swirls).toHaveLength(1);
    expect(held.swirls[0]!.x).toBeGreaterThan(540);
  });

  it('foretells a turn round the anchor that begins along the travel', () => {
    const [out, along] = [new Vector3(), new Vector3()];
    expect(turnRound(new Vector3(120, 0, 0), pose, out, along)).toBe(true);
    expect(out.toArray()).toEqual([-120, 0, 0]);
    expect(along.distanceTo(new Vector3(0, 0, -120))).toBeLessThan(1e-9);
    const still = { ...pose, velocity: new Vector3() };
    expect(turnRound(new Vector3(120, 0, 0), still, out, along)).toBe(false);
  });
});

describe('the seconds to a ring', () => {
  const ring = new Vector3(0, 0, -600);
  const flying = (x: number, y: number, z: number) => {
    const pose = createFlightPose();
    pose.velocity.set(x, y, z);
    return pose;
  };

  it('are the way over the speed at which it comes nearer, and never end when it does not', () => {
    expect(secondsTo(ring, flying(0, 0, -300))).toBeCloseTo(2, 9);
    expect(secondsTo(ring, flying(300, 0, -300))).toBeCloseTo(2, 9);
    expect(secondsTo(ring, flying(0, 0, 300))).toBe(Infinity);
    expect(secondsTo(ring, flying(300, 0, 0))).toBe(Infinity);
    expect(secondsTo(ring, flying(0, 0, 0))).toBe(Infinity);
  });

  it('stand in place of the cu when there are fewer than five', () => {
    const said = (away: number) => {
      const texts: string[] = [];
      const marks = new Proxy(
        {},
        { get: (_, key) => (text: string) => key === 'screenText' && texts.push(text) },
      );
      const labels = new Proxy({}, { get: () => () => 50 });
      const course = { ...momentum.makeLeg(3), rocks: [], wisps: [], orbs: [] };
      const gates = [{ x: 0, y: 0, z: away, radius: 60 }];
      const s = momentum.createFlight({ ...course, gates }, 0.8);
      Object.assign(s, { vx: 0, vy: 0, vz: 200 });
      const pose = interpolateFlight(s, s, 1, createFlightPose());
      const cam = camera();
      new FlightCamera(cam).update(pose, new Vector3(0, 0, -away), DT, 0, 0);
      const hud = new FlightHud(marks as Marks, marks as Marks, labels as unknown as Labels);
      hud.draw({ ...course, gates }, s, pose, cam, 0, 0, new AheadRims());
      return texts;
    };
    expect(said(1200)).toEqual(['1200', '200']);
    expect(said(700)).toEqual(['3.5', 'S', '200']);
    // The marker has gone by now, and the number has not.
    expect(said(300)).toEqual(['1.5', 'S', '200']);
    expect(said(60)).toEqual(['200']);
  });
});

describe('the sight', () => {
  const RING = 21;
  const SIGHT = 31;
  /** The marks of a flight, by their size: where it goes and where it points. In px of a picture 720 high. */
  const marksOf = (mode: 'ring' | 'free', speed: number, nose: momentum.Dir, way: momentum.Dir) => {
    const seen = new Map<number, Vector3>();
    const marks = new Proxy(
      {},
      {
        get: (_, key) => (id: number, x: number, y: number, px: number) => {
          if (key === 'screenGlyph' && id === Glyph.Circle)
            seen.set(px, new Vector3(x, y, 0).multiplyScalar(720 / 1080));
        },
      },
    ) as Marks;
    const labels = new Proxy({}, { get: () => () => 50 }) as Labels;
    const course = { ...momentum.makeLeg(3), rocks: [], wisps: [], orbs: [] };
    const ring = { x: 60, y: 25, z: 558, radius: 60 };
    const s = momentum.createFlight({ ...course, gates: [ring] }, 0.8);
    Object.assign(s, { vx: way[0] * speed, vy: way[1] * speed, vz: way[2] * speed, nose });
    const pose = interpolateFlight(s, s, 1, createFlightPose());
    const cam = camera();
    const chase = new FlightCamera(cam);
    chase.mode = mode;
    chase.update(pose, new Vector3(ring.x, ring.y, -ring.z), DT, 0, 0);
    new FlightHud(marks, marks, labels).draw(s.leg, s, pose, cam, 0, 0, new AheadRims());
    return { goes: seen.get(RING), points: seen.get(SIGHT) };
  };
  const ahead: momentum.Dir = [0, 0, 1];

  it.each(['ring', 'free'] as const)(
    'is round the drift when the ship flies along its nose: %s',
    (mode) => {
      for (const speed of [160, 300, 600]) {
        const { goes, points } = marksOf(mode, speed, ahead, ahead);
        expect(points!.distanceTo(goes!)).toBeLessThan(6);
      }
    },
  );

  it('leaves the drift when the nose does, and stands far ahead of a ship at rest', () => {
    const aside: momentum.Dir = [Math.sin(0.2), 0, Math.cos(0.2)];
    const { goes, points } = marksOf('ring', 300, aside, ahead);
    expect(points!.x - goes!.x).toBeGreaterThan(60);
    const still = marksOf('free', 0, ahead, ahead);
    expect(still.goes).toBeUndefined();
    expect(still.points!.distanceTo(marksOf('free', 160, ahead, ahead).points!)).toBeLessThan(1);
  });
});

describe('the jets of a dodge and of the reverse thruster', () => {
  /** Streaks drawn in the last of so many frames at 60 a second, after a kick to the right in the first. */
  const flown = (frames: number, reverse = 0, kick = 112) => {
    const streaks: { at: Vector3; half: Vector3 }[] = [];
    const add: Sparks['add'] = (kind, x, y, z, _size, _color, _gain, _age, _seed, sx, sy, sz) => {
      if (kind === Spark.Streak)
        streaks.push({ at: new Vector3(x, y, z), half: new Vector3(sx, sy, sz) });
    };
    const fx = new FlightFx({ add } as Sparks, 1);
    const bare = { ...momentum.makeLeg(3), rocks: [], wisps: [], orbs: [] };
    const s = Object.assign(momentum.createFlight(bare, 0.8), { reverse });
    const pose = interpolateFlight(s, s, 1, createFlightPose());
    pose.velocity.set(0, 0, -160);
    fx.draw(bare, s, pose, 0, 1 / 60, false);
    if (kick > 0) {
      pose.velocity.x = kick;
      fx.handle([{ type: 'dodge', x: kick, y: 0, z: 0 } as momentum.FlightEvent], pose);
    }
    for (let i = 0; i < frames; i++) {
      streaks.length = 0;
      pose.position.addScaledVector(pose.velocity, 1 / 60);
      fx.draw(bare, s, pose, i / 60, 1 / 60, false);
    }
    return { streaks, ship: pose.position };
  };

  it('burst for a fifth of a second on the side that the ship leaves', () => {
    const { streaks, ship } = flown(3);
    const jets = streaks.filter((k) => k.at.x < ship.x - 2.5);
    expect(jets.length).toBeGreaterThanOrEqual(10);
    expect(flown(15).streaks).toHaveLength(2);
  });

  it('leave a line as long as the step for half a second', () => {
    const { streaks, ship } = flown(24);
    const [line] = streaks;
    expect(2 * line!.half.length()).toBeCloseTo((112 * 24) / 60, 3);
    expect(line!.at.clone().add(line!.half).distanceTo(ship)).toBeCloseTo(0, 6);
    expect(Math.abs(line!.half.z)).toBeCloseTo(0, 6);
    expect(flown(33).streaks).toHaveLength(0);
  });

  it('push back from the nose only while the thruster is held', () => {
    expect(flown(20, 0, 0).streaks).toHaveLength(0);
    const { streaks, ship } = flown(20, 1, 0);
    expect(streaks).toHaveLength(4);
    for (const { at, half } of streaks) {
      expect(at.z).toBeLessThan(ship.z - 3);
      expect(half.z).toBeLessThan(0);
    }
    expect(streaks[0]!.at.x).toBeCloseTo(-streaks[2]!.at.x, 6);
  });
});

describe('a dodge into a small rock', () => {
  const ctx = {
    shared: { uTime: { value: 0 } },
    glsl: (x: string) => x,
  } as unknown as RenderContext;

  it('has a shell as large as the model breaks rocks with, for as long', () => {
    const shell = new DodgeShell(ctx);
    const pose = createFlightPose();
    shell.update(pose, 1 / 60);
    expect(shell.object.visible).toBe(false);
    shell.wrap();
    const { radius, dodgeShell, dodgeSafeSeconds } = momentum.FLIGHT_TUNING;
    let seconds = 0;
    for (shell.update(pose, 1 / 60); shell.object.visible; shell.update(pose, 1 / 60)) {
      expect(shell.object.scale.x).toBe(radius + dodgeShell);
      seconds += 1 / 60;
    }
    expect(Math.abs(seconds - dodgeSafeSeconds)).toBeLessThan(1.5 / 60);
  });

  it('blinks once in amber as the line of the sling parts, and a dodge goes before that', () => {
    const shell = new DodgeShell(ctx);
    const pose = createFlightPose();
    const [light, color] = [
      () => shell.object.material.uniforms.uLight!.value as number,
      () => (shell.object.material.uniforms.uColor!.value as Vector3).toArray(),
    ];
    shell.parted();
    shell.update(pose, 1 / 60);
    const amber = color();
    expect(light()).toBe(1);
    expect(amber[2]).toBeLessThan(0.1);
    for (let i = 0; i < 9; i++) shell.update(pose, 1 / 60);
    expect(light()).toBeLessThan(0.6);
    shell.wrap();
    shell.update(pose, 1 / 60);
    expect(light()).toBe(1);
    expect(color()).not.toEqual(amber);
    shell.settle();
    shell.parted();
    for (let i = 0; i < 20; i++) shell.update(pose, 1 / 60);
    expect(shell.object.visible).toBe(false);
  });

  it('flies apart from where the rock was, and nothing is left after two seconds', () => {
    const shards = new Shards(1);
    const rock = { ...{ x: 50, y: 10, z: 300, radius: 20 }, ...{ vx: 0, vy: 0, vz: 0 } };
    const pose = createFlightPose();
    shards.burst(rock, pose);
    const spread = () => {
      const { geometry } = shards.object;
      const at = geometry.getAttribute('iPlace');
      const middle = new Vector3(50, 10, -300);
      return Array.from({ length: geometry.instanceCount }, (_, i) =>
        new Vector3(at.getX(i), at.getY(i), at.getZ(i)).distanceTo(middle),
      );
    };
    shards.update(0);
    expect(spread().length).toBeGreaterThan(20);
    expect(Math.max(...spread())).toBeLessThan(20);
    for (let i = 0; i < 30; i++) shards.update(1 / 60);
    expect(Math.min(...spread())).toBeGreaterThan(14);
    for (let i = 0; i < 90; i++) shards.update(1 / 60);
    expect(shards.object.visible).toBe(false);
  });
});

describe('the keel in a circle', () => {
  it('holds its light and its wake steady while the stick is held over', () => {
    const ctx = {
      shared: { uTime: { value: 0 } },
      glsl: (x: string) => x,
    } as unknown as RenderContext;
    const keel = new Keel(ctx);
    const s = momentum.createFlight({ ...leg, rocks: [], wisps: [], orbs: [] }, 0.8);
    s.vz = 300;
    const wake = keel.object.getObjectByName('keel-wake') as Mesh<BufferGeometry, ShaderMaterial>;
    const [lights, wakes, shares]: [number[], number[], number[]] = [[], [], []];
    for (let i = 0; i < 180; i++) {
      const prev = { ...s, nose: [...s.nose], up: [...s.up] } as momentum.FlightState;
      for (let k = 0; k < 2; k++) momentum.stepFlight(s, { ...IDLE, yaw: 1, thrust: true }, DT);
      const pose = interpolateFlight(prev, s, 1, createFlightPose());
      keel.update(pose, s.keel, s.keelOpen, s.gas, 1 / 60);
      if (i < 60) continue;
      lights.push(keel.load.length());
      shares.push(keel.shows);
      wakes.push(wake.material.uniforms.uStrength!.value as number);
    }
    expect(Math.min(...lights)).toBeGreaterThan(0.8);
    // The model's own push does not count as a new turn again and again.
    expect(Math.max(...shares.slice(30))).toBeLessThan(0.55);
    for (const seen of [lights, wakes])
      for (let i = 1; i < seen.length; i++)
        expect(Math.abs(seen[i]! - seen[i - 1]!)).toBeLessThan(0.02);
  });
});

describe('the arc of the landing', () => {
  /** What is drawn under the ship, in the order of drawing. */
  const drawn = (landing: Landing | null, up: momentum.Dir = [0, 1, 0]) => {
    const seen: { id: number; x: number; y: number; color: string; param: number; turn: number }[] =
      [];
    const words: string[] = [];
    const own = new Proxy(
      {},
      {
        get: (_, key) =>
          key === 'screenText'
            ? (text: string) => words.push(text)
            : (id: number, x: number, y: number, ...rest: unknown[]) => {
                if (key !== 'screenGlyph') return;
                const color = (rest[1] as Color).getHexString();
                seen.push({
                  ...{ id, x, y, color },
                  ...{ param: Number(rest[4] ?? 0), turn: Number(rest[5] ?? 0) },
                });
              },
      },
    ) as Marks;
    const quiet = new Proxy({}, { get: () => () => 50 });
    const bare = { ...momentum.makeLeg(3), rocks: [], wisps: [], orbs: [] };
    const s = Object.assign(momentum.createFlight(bare, 0.8), { vz: 300, up });
    const now = interpolateFlight(s, s, 1, createFlightPose());
    const cam = camera();
    new FlightCamera(cam).update(now, new Vector3(0, 0, -900), DT, 0, 0);
    const hud = new FlightHud(quiet as Marks, own, quiet as Labels);
    hud.landing = landing;
    hud.draw(bare, s, now, cam, 0, 0, new AheadRims());
    return { seen, words };
  };
  const to = (kind: Landing['kind'], seconds = 1): Landing => ({
    ...{ kind, seconds, closing: 37.6, normal: [0, 1, 0] },
  });
  const arc = (landing: Landing) =>
    drawn(landing).seen.filter(
      (g) => g.id === Glyph.Arc && g.color === LANDING[landing.kind].getHexString(),
    );

  it('has a color for each end, the speed onto the surface, and closes as it comes near', () => {
    expect(drawn(null).words).toEqual([]);
    const kinds = ['glide', 'bounce', 'hit', 'aside'] as const;
    expect(new Set(kinds.map((k) => LANDING[k].getHexString())).size).toBe(4);
    for (const kind of kinds) {
      expect(arc(to(kind))).toHaveLength(1);
      expect(drawn(to(kind)).words).toEqual(['38']);
    }
    const shares = [2, 1, 0].map((t) => arc(to('glide', t))[0]!.param);
    expect(shares[0]).toBeLessThan(shares[1]!);
    expect(shares[1]).toBeLessThan(shares[2]!);
    expect(shares[2]).toBe(1);
  });

  it('bends an arrow round the side of the wing that has to go down', () => {
    const arrow = (up: momentum.Dir, kind: Landing['kind'] = 'aside') => {
      const { seen } = drawn(to(kind), up);
      const grey = LANDING.aside.getHexString();
      return seen.find((g) => g.id === Glyph.Bend && g.color === grey);
    };
    // The roof leans to the left, so the right wing is up and has to go down.
    expect(arrow([-1, 0, 0])!.param).toBe(1);
    expect(arrow([1, 0, 0])!.param).toBe(-1);
    expect(arrow([1, 0, 0], 'glide')).toBeUndefined();
  });

  it('has the arrow for the nose beside the arc, where no words of the page are', () => {
    const { seen } = drawn({ ...to('aside'), normal: [0, 0, -1] });
    const grey = LANDING.aside.getHexString();
    const arrow = seen.find((g) => g.id === Glyph.Arrow && g.color === grey)!;
    const [middle] = arc(to('aside'));
    // The words are in the middle, under the three charges.
    expect(arrow.x - middle!.x).toBeGreaterThan(100);
  });

  it('asks for the nose where a roll does not help', () => {
    const [nose, up] = [new Vector3(0, 0, -1), new Vector3(0, 1, 0)];
    // Head on, and with the surface behind the ship.
    expect(bellyTurn({ nose, up }, [0, 0, -1])).toEqual({ side: 0, turn: 0 });
    expect(bellyTurn({ nose, up }, [0, 0, 1])).toEqual({ side: 0, turn: Math.PI });
  });
});

describe('the light of the keel in a turn that is held', () => {
  const ctx = {
    shared: { uTime: { value: 0 } },
    glsl: (x: string) => x,
  } as unknown as RenderContext;
  const pose = createFlightPose();
  const turn = (keel: Keel, push: momentum.Dir, seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++)
      keel.update(pose, push, 1, [0, 0, 0], 1 / 60);
    return keel.shows;
  };

  it('is full for the first third of a second and then eases to half', () => {
    const keel = new Keel(ctx);
    expect(turn(keel, [0, 0, 0], 1)).toBe(1);
    expect(turn(keel, [300, 0, 0], 0.33)).toBe(1);
    expect(turn(keel, [300, 0, 0], 1.2)).toBeCloseTo(0.5, 2);
    expect(turn(keel, [300, 0, 0], 5)).toBeCloseTo(0.5, 2);
  });

  it('is full again as the ship is turned the other way, or anew', () => {
    const keel = new Keel(ctx);
    turn(keel, [300, 0, 0], 2);
    expect(turn(keel, [-300, 0, 0], 0.3)).toBeGreaterThan(0.95);
    turn(keel, [-300, 0, 0], 2);
    turn(keel, [0, 0, 0], 0.5);
    expect(turn(keel, [-300, 0, 0], 0.3)).toBeGreaterThan(0.95);
  });

  it('does not light up as the turn is let go', () => {
    const keel = new Keel(ctx);
    turn(keel, [300, 0, 0], 2);
    let before = keel.shows * keel.load.length();
    for (let i = 0; i < 30; i++) {
      const now = turn(keel, [0, 0, 0], 1 / 60) * keel.load.length();
      expect(now).toBeLessThanOrEqual(before);
      before = now;
    }
  });
});

describe('the keel', () => {
  it('is not drawn on a ship that has none', () => {
    const of = (keelBite: number, keelOpen: number) =>
      keelOut({ keelOpen, tuning: { ...momentum.FLIGHT_TUNING, keelBite } });
    expect(of(300, 0.6)).toBe(0.6);
    expect(of(0, 1)).toBe(0);
  });

  const STILL: momentum.Dir = [0, 0, 0];
  const ctx = { shared: { uTime: { value: 0 } }, glsl: (x: string) => x };
  const drawn = (push: momentum.Dir, open = 1, velocity = new Vector3(0, 0, -300)) => {
    const keel = new Keel(ctx as unknown as RenderContext);
    const pose = createFlightPose();
    pose.velocity.copy(velocity);
    for (let i = 0; i < 60; i++) keel.update(pose, push, open, STILL, 1 / 60);
    const wake = keel.object.getObjectByName('keel-wake') as Mesh<BufferGeometry, ShaderMaterial>;
    return { keel, wake, out: wake.material.uniforms.uOut!.value as Vector3 };
  };

  it('is a cross no larger than one and a half times the ship', () => {
    const box = new Box3().setFromBufferAttribute(
      keelGeometry().getAttribute('position') as BufferAttribute,
    );
    const size = box.getSize(new Vector3());
    // The saucer's rim is 1.03 wide in a model that is drawn 2.9 times as large; engine and nose stick out of it.
    const ship = 2 * 1.03 * 2.9;
    expect(size.x).toBeLessThan(1.5 * ship);
    expect(size.y).toBeLessThan(1.5 * ship);
    expect(size.z).toBeLessThan(1.6 * ship);
    expect(Math.min(size.x, size.y)).toBeGreaterThan(ship);
  });

  it('shows the push in the axes of the hull: a slide to a wing loads the upright blade', () => {
    expect(drawn([300, 0, 0]).keel.load.x).toBeCloseTo(1, 3);
    expect(drawn([300, 0, 0]).keel.load.y).toBeCloseTo(0, 6);
    expect(drawn([0, -150, 0]).keel.load.y).toBeCloseTo(-0.5, 3);
  });

  it('sheds a wake at full bite only, to the side away from the push', () => {
    expect(drawn([0, 0, 0]).wake.visible).toBe(false);
    expect(drawn([120, 0, 0]).wake.visible).toBe(false);
    const { wake, out } = drawn([300, 0, 0]);
    expect(wake.visible).toBe(true);
    expect(out.x).toBeLessThan(0);
    expect(drawn([0, 300, 0]).out.y).toBeLessThan(0);
  });

  it('drops its wake within a quarter of a second once the slip is gone', () => {
    const { keel, wake } = drawn([300, 0, 0]);
    const pose = createFlightPose();
    pose.velocity.set(0, 0, -300);
    for (let i = 0; i < 15; i++) keel.update(pose, STILL, 1, STILL, 1 / 60);
    expect(wake.visible).toBe(false);
  });

  it('is gone when it is folded, and before the model has one', () => {
    expect(drawn([0, 0, 0]).keel.object.visible).toBe(true);
    const { keel } = drawn([300, 0, 0], 0);
    expect(keel.object.visible).toBe(false);
    expect(keel.load.length()).toBe(0);
  });
});

describe('a free flight', () => {
  const drawn = (gates: momentum.FlightGate[], rocks: momentum.FlightRock[] = [], look = -900) => {
    const calls: string[] = [];
    const recorder = (name: string) =>
      new Proxy({}, { get: (_, key) => () => (calls.push(`${name}.${String(key)}`) > 0 ? 50 : 0) });
    const leg = { ...momentum.makeLeg(3), gates, rocks, wisps: [], orbs: [] };
    const s = momentum.createFlight(leg, 0.8);
    const hud = new FlightHud(
      recorder('marks') as unknown as Marks,
      recorder('own') as unknown as Marks,
      recorder('labels') as unknown as Labels,
    );
    const pose = interpolateFlight(s, s, 1, createFlightPose());
    const cam = camera();
    new FlightCamera(cam).update(pose, new Vector3(0, 0, look), DT, 0, 0);
    hud.draw(leg, s, pose, cam, 0, firstRing(leg, s), new AheadRims());
    return calls;
  };

  it('names no ring and no destination, and shows none', () => {
    const calls = drawn([]);
    expect(calls).not.toContain('labels.add');
    expect(calls).not.toContain('marks.hoop');
    expect(drawn([{ x: 0, y: 0, z: 700, radius: 60 }])).toContain('marks.hoop');
  });

  it('warns at the edge of the screen of a rock in the way that is out of view', () => {
    const rock = { ...{ x: 0, y: 0, z: 200, radius: 40 }, ...{ vx: 0, vy: 0, vz: 0 } };
    const arrows = (calls: string[]) => calls.filter((c) => c === 'marks.screenGlyph').length;
    const plain = arrows(drawn([], [], 900));
    expect(arrows(drawn([], [rock], 900))).toBe(plain + 2);
    // In view it has the red ring and the sign above it instead.
    expect(arrows(drawn([], [rock], -900))).toBe(arrows(drawn([], [], -900)));
  });
});

describe('names', () => {
  it('stay out of the top corners, where the page writes', () => {
    const wide = 16 / 9;
    expect(inCorner(-900, 500, 60, wide)).toBe(true);
    expect(inCorner(900, 500, 60, wide)).toBe(true);
    expect(inCorner(560, 500, 60, wide)).toBe(true);
    expect(inCorner(0, 500, 60, wide)).toBe(false);
    expect(inCorner(900, 200, 60, wide)).toBe(false);
  });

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
  const fly = (trail: BoostTrail, pose: FlightPose, seconds: number, thrusting = false) => {
    for (let i = 0; i < seconds * 60; i++) {
      pose.position.addScaledVector(pose.velocity, 1 / 60);
      trail.update(pose, thrusting, eye, 1 / 60);
    }
  };

  it('lies along the last 2.5 seconds of the way, also round a corner', () => {
    const trail = new BoostTrail(ctx);
    const pose = createFlightPose();
    pose.velocity.set(0, 0, -100);
    fly(trail, pose, 4);
    pose.velocity.set(100, 0, 0);
    fly(trail, pose, 1);
    const { points } = trail;
    const oldest = points[points.length - 1]!.p;
    expect(points[0]!.p.distanceTo(pose.position)).toBeLessThan(4);
    // One second to the right, and one and a half before the corner.
    expect(oldest.x).toBeCloseTo(0, 6);
    expect(oldest.z - pose.position.z).toBeGreaterThan(140);
    expect(oldest.z - pose.position.z).toBeLessThan(160);
  });

  it('is brighter under thrust, brightest after a boost, and gone after a long stop', () => {
    const trail = new BoostTrail(ctx);
    const pose = createFlightPose();
    pose.velocity.set(0, 0, -100);
    fly(trail, pose, 0.2);
    const coasting = trail.points[0]!.gain;
    fly(trail, pose, 0.2, true);
    const pushing = trail.points[0]!.gain;
    trail.boost();
    fly(trail, pose, 0.1, true);
    expect(pushing).toBeGreaterThan(2 * coasting);
    expect(trail.points[0]!.gain).toBeGreaterThan(pushing);
    pose.velocity.set(0, 0, 0);
    fly(trail, pose, 3);
    expect(trail.points.length).toBeLessThanOrEqual(1);
  });
});
