import { Matrix3, Vector3, Vector4 } from 'three/webgpu';
import { EAST, SOUTH, SUN, UP } from './place';
import { uniform, wgsl } from './tsl';
import airText from './wgsl/air.wgsl?raw';

/** Numbers that every shader shares. The scene has the axes of the place, and the camera is its zero. */
export const shared = {
  /** The sun's light on white ground over the air. */
  light: uniform(3.1),
  sun: uniform(new Vector3(...SUN)),
  /** The camera from the planet's middle, km, in the axes of the place. */
  airEye: uniform(new Vector3()),
  /** The camera in the frame of the place, m. */
  eye: uniform(new Vector3()),
  /** The camera on the ground's pattern, which repeats: the frame of the place, m, without the whole repeats. */
  eyeOn: uniform(new Vector3()),
  /** The middle of the ball in which things throw shadows, from the eye, and its radius, m. */
  shade: uniform(new Vector4(0, 0, 0, 1)),
  /** Angle of a pixel. */
  pixel: uniform(0.001),
  time: uniform(0),
  /** Turns the planet's axes into those of the place. */
  turn: uniform(new Matrix3().set(...EAST, ...UP, ...SOUTH)),
  /** What light the sun and the sky send to the camera's place, for things without air of their own. */
  sunHere: uniform(new Vector3()),
  skyHere: uniform(new Vector3()),
  /** The ship: its place in the frame of the place, and how much of it there is to see. */
  ship: uniform(new Vector4()),
};
export const airChunk = wgsl(airText);
