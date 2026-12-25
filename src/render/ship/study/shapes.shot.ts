import { shipShot, type View } from './scene';
import { SHAPES } from './shapes';

/** Three-quarter from behind, and right behind as in play. */
const FROM: Record<string, View> = {
  side: { eye: [2.3, 1.55, 3.0], at: [-0.02, 0.1, 0.25], fov: 32, turn: [-0.2, -0.1] },
  front: { eye: [2.2, 1.35, -3.1], at: [0, 0.05, 0], fov: 34, turn: [-0.1, 0] },
  play: { eye: [0, 1.3, 3.9], at: [0, 0.1, 0], fov: 36, turn: [0, 0] },
};
export default Object.entries(SHAPES).flatMap(([name, build]) =>
  Object.entries(FROM).map(([view, v]) => shipShot(`shape-${name}-${view}`, build, v)),
);
