import { type OrthographicCamera, type PerspectiveCamera, Quaternion, Vector3 } from 'three';

/**
 * Where the camera and the ship are at every moment of a swoop. Pure maths, no scene.
 *
 * Everything is in Transit world axes: the map lies in the x-y plane and +Z points at the map camera.
 * The flight's world turns into it by a quarter turn about X and a change of unit.
 */

const TUNING = {
  /** Half-angle tangent of the lens that stands in for the orthographic map camera. */
  flatLens: 0.002,
  /** Flight units per map unit, so that the saucer is the same model size in both worlds. */
  unitsPerSu: 1.9,
  nearShare: 0.02,
  minNear: 0.1,
  farExtra: 12_000,
  farShare: 1.5,
};

export const UNITS_PER_SU: number = TUNING.unitsPerSu;
const HALF_TURN = Math.SQRT1_2;
/** Rotation from flight axes to map axes: forward -Z becomes +Y, up +Y becomes +Z. */
const TO_MAP = new Quaternion(HALF_TURN, 0, 0, HALF_TURN);
const TO_FLIGHT = TO_MAP.clone().invert();

export const flightToMap = (v: Vector3): Vector3 => v.set(v.x, -v.z, v.y);

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Zero speed and zero acceleration at both ends, so nothing starts or stops with a jerk. */
export function ease(from: number, to: number, t: number): number {
  const x = clamp01((t - from) / (to - from));
  return x * x * x * (x * (6 * x - 15) + 10);
}

/** A camera described by what it shows of its subject, so that blending two of them keeps the subject framed. */
export interface CameraPose {
  /** Picture centre seen from the subject: right, up and depth in camera axes, in picture heights. */
  x: number;
  y: number;
  z: number;
  /** Direction of view: 0 yaw is up the map, 0 pitch straight down, a quarter turn is level. Radians. */
  yaw: number;
  pitch: number;
  roll: number;
  /** Logarithm of the picture height at the picture centre, su. */
  logHeight: number;
  /** Tangent of half the vertical field of view. */
  lens: number;
}

const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Z = new Vector3(0, 0, 1);
const turn = new Quaternion();
const view = new Quaternion();
const direction = new Vector3();
const offset = new Vector3();

export const createCameraPose = (): CameraPose => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  logHeight: 0,
  lens: 1,
});

function orientation(p: Pick<CameraPose, 'yaw' | 'pitch' | 'roll'>, out: Quaternion): Quaternion {
  return out
    .setFromAxisAngle(AXIS_Z, -p.yaw)
    .multiply(turn.setFromAxisAngle(AXIS_X, p.pitch))
    .multiply(turn.setFromAxisAngle(AXIS_Z, p.roll));
}

/** The map camera as a pose around `ship`, whose z is its depth slot. */
export function poseOfMap(camera: OrthographicCamera, ship: Vector3, out: CameraPose): CameraPose {
  const height = camera.top - camera.bottom;
  out.x = (camera.position.x - ship.x) / height;
  out.y = (camera.position.y - ship.y) / height;
  out.z = 0;
  out.yaw = 0;
  out.pitch = 0;
  out.roll = 0;
  out.logHeight = Math.log(height);
  out.lens = TUNING.flatLens;
  return out;
}

/** The chase camera as a pose around `ship`; both are given in the flight's own world. */
export function poseOfFlight(
  camera: PerspectiveCamera,
  ship: Vector3,
  out: CameraPose,
): CameraPose {
  view.copy(TO_MAP).multiply(camera.quaternion);
  direction.set(0, 0, -1).applyQuaternion(view);
  out.pitch = Math.acos(Math.min(1, Math.max(-1, -direction.z)));
  out.yaw = Math.atan2(direction.x, direction.y);
  out.roll = 0;
  const level = orientation(out, new Quaternion()).invert().multiply(view);
  out.roll = 2 * Math.atan2(level.z, level.w);
  if (out.roll > Math.PI) out.roll -= 2 * Math.PI;
  if (out.roll < -Math.PI) out.roll += 2 * Math.PI;

  // The picture centre lies on the view axis, as far away as the ship is.
  offset.copy(camera.position).sub(ship);
  const distance = offset.length() / UNITS_PER_SU;
  flightToMap(offset).divideScalar(UNITS_PER_SU).addScaledVector(direction, distance);
  out.lens = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
  const height = 2 * distance * out.lens;
  out.logHeight = Math.log(height);
  offset.applyQuaternion(view.invert()).divideScalar(height);
  out.x = offset.x;
  out.y = offset.y;
  out.z = offset.z;
  return out;
}

/** Points `camera` so that it shows `pose` around `subject`. */
export function aim(
  pose: CameraPose,
  subject: Vector3,
  aspect: number,
  camera: PerspectiveCamera,
): void {
  const height = Math.exp(pose.logHeight);
  const distance = height / (2 * pose.lens);
  orientation(pose, camera.quaternion);
  camera.position
    .set(pose.x * height, pose.y * height, pose.z * height + distance)
    .applyQuaternion(camera.quaternion)
    .add(subject);
  camera.fov = (Math.atan(pose.lens) * 360) / Math.PI;
  camera.aspect = aspect;
  camera.near = Math.max(TUNING.minNear, distance * TUNING.nearShare);
  camera.far = distance * TUNING.farShare + TUNING.farExtra;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** The same view for the flight's own world, with the ship at `ship` there. */
export function aimInFlight(
  source: PerspectiveCamera,
  subject: Vector3,
  ship: Vector3,
  camera: PerspectiveCamera,
): void {
  offset.copy(source.position).sub(subject).multiplyScalar(UNITS_PER_SU);
  camera.quaternion.copy(TO_FLIGHT).multiply(source.quaternion);
  camera.position.set(offset.x, offset.z, -offset.y).add(ship);
}

/** Shares of the way from the map to the flight, each on its own schedule. 0 = map, 1 = flight. */
export interface Blend {
  tilt: number;
  turn: number;
  lens: number;
  zoom: number;
  frame: number;
  /** The flight's sky in place of the painted one. */
  sky: number;
  relativity: number;
  /** Exposure, lift, lighting and attitude. */
  look: number;
  /** Opacity of the map's gameplay marks, 0..1. */
  marks: number;
  /** Height above the map plane given up, 0..1. */
  sink: number;
  /** Share of the view of the whole system, 0 at both ends. */
  vista: number;
  /** Picture centre above the ship in that view, picture heights. */
  glance: number;
}

const DEPART = {
  tilt: [0.2, 0.94],
  turn: [0.2, 0.86],
  lens: [0, 0.6],
  zoom: [0.36, 1],
  frame: [0.1, 0.95],
  sky: [0.5, 0.9],
  relativity: [0.45, 1],
  look: [0.2, 0.92],
  marks: [0.12, 0.42],
  sink: [0.05, 0.5],
  vista: [0, 0.44, 0.98],
  /** The ship moves up the picture, so that the system it leaves is in it. */
  glance: -0.36,
} as const;

const ARRIVE = {
  tilt: [0.26, 0.84],
  turn: [0.2, 0.84],
  lens: [0.3, 1],
  zoom: [0.1, 0.84],
  frame: [0.2, 0.94],
  sky: [0.2, 0.56],
  relativity: [0.02, 0.5],
  look: [0.12, 0.8],
  marks: [0.55, 0.9],
  sink: [0.4, 0.94],
  vista: [0.06, 0.55, 1],
  glance: 0.36,
} as const;

/** How much of the picture height at the peak of the way belongs to the view of the whole system. */
const VISTA_WEIGHT = 0.92;

/** `t` runs 0..1 over the whole transition. */
export function blendAt(kind: 'depart' | 'arrive', t: number): Blend {
  const leaving = kind === 'depart';
  const plan = leaving ? DEPART : ARRIVE;
  const share = ([from, to]: readonly [number, number]) => {
    const e = ease(from, to, t);
    return leaving ? e : 1 - e;
  };
  const [from, peak, to] = plan.vista;
  return {
    tilt: share(plan.tilt),
    turn: share(plan.turn),
    lens: share(plan.lens),
    zoom: share(plan.zoom),
    frame: share(plan.frame),
    sky: share(plan.sky),
    relativity: share(plan.relativity),
    look: share(plan.look),
    marks: 1 - share(plan.marks),
    sink: share(plan.sink),
    vista: VISTA_WEIGHT * ease(from, peak, t) * (1 - ease(peak, to, t)),
    glance: plan.glance,
  };
}

export function blendPoses(
  map: CameraPose,
  flight: CameraPose,
  b: Blend,
  /** Picture height of the view of the whole system, su. */
  vistaHeight: number,
  out: CameraPose,
): CameraPose {
  out.x = mix(map.x, flight.x, b.frame) * (1 - b.vista);
  out.y = mix(mix(map.y, flight.y, b.frame), b.glance, b.vista);
  out.z = mix(map.z, flight.z, b.frame);
  out.pitch = mix(map.pitch, flight.pitch, b.tilt);
  out.yaw = mix(map.yaw, flight.yaw, b.turn);
  out.roll = mix(map.roll, flight.roll, b.tilt);
  out.logHeight = mix(mix(map.logHeight, flight.logHeight, b.zoom), Math.log(vistaHeight), b.vista);
  out.lens = mix(map.lens, flight.lens, b.lens);
  return out;
}

/** Distance flown since the start of a departure, su. Leaves at `v0` and settles at `v1`, su/s. */
export function distanceOut(
  t: number,
  seconds: number,
  v0: number,
  v1: number,
  rush: number,
): number {
  const s = clamp01(t);
  const steady = seconds * (v0 * s + (v1 - v0) * (s ** 3 - s ** 4 / 2));
  return steady + rush * ease(0.4, 1, s);
}

/** Distance still to fly on an arrival, su. Falls by a constant factor per second and ends at speed `v1`. */
export function distanceLeft(t: number, seconds: number, v1: number, start: number): number {
  const target = start / Math.max(v1 * seconds, 1e-3);
  // Solve (e^k - 1) / k = target for k.
  let k = Math.log(target + 1) + 1;
  for (let i = 0; i < 24; i++) k = Math.log(1 + target * k);
  return ((v1 * seconds) / k) * (Math.exp(k * (1 - clamp01(t))) - 1);
}
