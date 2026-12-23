import { type OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ChaseCamera } from '../cruise/camera';
import { createPose } from '../cruise/pose';
import { TransitCamera } from '../transit/camera';
import {
  aim,
  aimInFlight,
  blendAt,
  blendPoses,
  createCameraPose,
  distanceLeft,
  distanceOut,
  poseOfFlight,
  poseOfMap,
} from './path';

const ASPECT = 16 / 9;
const SHIP = new Vector3(150, 480, 100);

function mapCamera(): OrthographicCamera {
  const rig = new TransitCamera(60);
  rig.resize(ASPECT);
  rig.update({ x: SHIP.x, y: SHIP.y, vx: 0.2, vy: 0.7, next: null, tether: null }, 0, 0, 0);
  return rig.camera;
}

function chase(heading: Vector3, beta: number) {
  const pose = createPose();
  pose.position.set(12, -7, -900);
  pose.heading.copy(heading).normalize();
  pose.beta = beta;
  const camera = new PerspectiveCamera(70, ASPECT, 0.1, 30_000);
  const rig = new ChaseCamera(camera);
  rig.update(pose, null, 0, 0, 0);
  // Banks into a turn, so that the camera also rolls.
  pose.heading.applyAxisAngle(new Vector3(0, 1, 0), 0.03).normalize();
  rig.update(pose, null, 1 / 60, 0, 0);
  return { camera, pose };
}

const flat = poseOfMap(mapCamera(), SHIP, createCameraPose());
const flying = (h: Vector3, beta = 0.82) => {
  const c = chase(h, beta);
  return { ...c, end: poseOfFlight(c.camera, c.pose.position, createCameraPose()) };
};
const AHEAD = new Vector3(0.3, 0.05, -1);

describe('camera path', () => {
  it.each([
    [0.3, 0.05, -1],
    [-0.6, -0.2, -1],
    [0, 0, -1],
  ])('ends exactly on the chase camera, heading %d %d %d', (x, y, z) => {
    const { camera, pose, end } = flying(new Vector3(x, y, z));
    const at = blendPoses(flat, end, blendAt('depart', 1), 900, createCameraPose());
    const mine = new PerspectiveCamera();
    aim(at, SHIP, ASPECT, mine);
    const back = new PerspectiveCamera(mine.fov, ASPECT, camera.near, camera.far);
    aimInFlight(mine, SHIP, pose.position, back);
    back.updateMatrixWorld();
    back.updateProjectionMatrix();
    back.matrixWorld.elements.forEach((e, i) => {
      expect(e).toBeCloseTo(camera.matrixWorld.elements[i]!, 5);
    });
    back.projectionMatrix.elements.forEach((e, i) => {
      expect(e).toBeCloseTo(camera.projectionMatrix.elements[i]!, 5);
    });
  });

  it.each(['depart', 'arrive'] as const)(
    '%s meets the map camera with the same picture',
    (kind) => {
      const map = mapCamera();
      const { end } = flying(AHEAD);
      const start = blendPoses(
        flat,
        end,
        blendAt(kind, kind === 'depart' ? 0 : 1),
        900,
        createCameraPose(),
      );
      const mine = new PerspectiveCamera();
      aim(start, SHIP, ASPECT, mine);
      expect(mine.quaternion.angleTo(map.quaternion)).toBeLessThan(1e-5);
      expect(mine.position.x).toBeCloseTo(map.position.x, 5);
      expect(mine.position.y).toBeCloseTo(map.position.y, 5);
      for (const [dx, dy] of [
        [0, 0],
        [60, -30],
        [-80, 50],
      ] as const) {
        const p = new Vector3(SHIP.x + dx, SHIP.y + dy, SHIP.z);
        const a = p.clone().project(map);
        const b = p.clone().project(mine);
        expect(b.x).toBeCloseTo(a.x, 5);
        expect(b.y).toBeCloseTo(a.y, 5);
      }
      // Bodies lie 100 su below the ship: a hundredth of the picture at most, half a pixel on screen.
      const body = new Vector3(SHIP.x + 90, SHIP.y + 40, 0);
      expect(
        body
          .clone()
          .project(mine)
          .distanceTo(body.clone().project(map).setZ(body.clone().project(mine).z)),
      ).toBeLessThan(0.005);
    },
  );

  it.each(['depart', 'arrive'] as const)('%s never jerks, rolls or loses the ship', (kind) => {
    const { end } = flying(AHEAD);
    const steps = 240;
    const poses = Array.from({ length: steps + 1 }, (_, i) =>
      blendPoses(flat, end, blendAt(kind, i / steps), 900, createCameraPose()),
    );
    // Comfort limits per second squared. Turning is what makes people ill. The picture height may change
    // faster: the ship keeps its size on screen and the painted sky hardly follows, so only the bodies show it.
    const seconds = kind === 'depart' ? 2.2 : 2;
    const limits = { pitch: 8, yaw: 3, x: 5, y: 5, lens: 4, logHeight: 30 };
    const largest = Math.max(Math.abs(end.roll), 1e-6);
    let fastest = 0;
    for (let i = 1; i < steps; i++) {
      const [a, b, c] = [poses[i - 1]!, poses[i]!, poses[i + 1]!];
      for (const key of Object.keys(limits) as Array<keyof typeof limits>) {
        const acceleration = Math.abs(a[key] - 2 * b[key] + c[key]) * (steps / seconds) ** 2;
        expect(acceleration, `${key} at ${i / steps}`).toBeLessThan(limits[key]);
      }
      fastest = Math.max(fastest, Math.abs(c.pitch - b.pitch) * steps);
      expect(Math.abs(b.roll)).toBeLessThanOrEqual(largest);
      // The ship is at minus the picture centre: inside the middle 90 percent.
      expect(Math.abs(b.x)).toBeLessThan(0.8);
      expect(Math.abs(b.y)).toBeLessThan(0.45);
    }
    expect(fastest).toBeLessThan(5);
  });

  it('flies out from the ship speed and in to the ship speed', () => {
    const dt = 1e-4;
    expect(distanceOut(0, 2, 40, 70, 400)).toBe(0);
    expect(distanceOut(dt, 2, 40, 70, 400) / (2 * dt)).toBeCloseTo(40, 1);
    expect(
      (distanceOut(1, 2, 40, 70, 400) - distanceOut(1 - dt, 2, 40, 70, 400)) / (2 * dt),
    ).toBeCloseTo(70, 0);
    for (const v of [15, 36, 57]) {
      expect(distanceLeft(0, 2, v, 9000)).toBeCloseTo(9000, 0);
      expect(distanceLeft(1, 2, v, 9000)).toBe(0);
      expect(distanceLeft(1 - dt, 2, v, 9000) / (2 * dt)).toBeCloseTo(v, 0);
    }
  });
});
