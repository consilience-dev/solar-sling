import { Vector3 } from 'three';
import type { FlightPose } from './pose';

/**
 * Named places on the ship, in cu from its middle: to the right, up, and ahead. Fire, field and lamps hang on these
 * names and never on numbers of the model, so that another ship only has to bring its own list.
 */
export const SHIP_POINTS = {
  nose: [0, 0, 4.4],
  /** The jets that push back sit beside the two white lights. */
  jet: [0.8, 0.1, 3.9],
  tail: [0, 0, -3.9],
  roof: [0, 1.9, 0],
  belly: [0, -0.9, 0],
  engine: [0, 0, -3.9],
  left: [-2.9, 0.1, 0],
  right: [2.9, 0.1, 0],
} as const satisfies Record<string, readonly [number, number, number]>;
export type ShipPoint = keyof typeof SHIP_POINTS;

const side = new Vector3();

/** Where a named place is now, in world axes. Fills and returns `out`. */
export function pointOn(
  { position, nose, up }: Pick<FlightPose, 'position' | 'nose' | 'up'>,
  name: ShipPoint,
  out: Vector3,
): Vector3 {
  const [right, high, ahead] = SHIP_POINTS[name];
  side.crossVectors(nose, up).normalize();
  return out
    .copy(position)
    .addScaledVector(side, right)
    .addScaledVector(up, high)
    .addScaledVector(nose, ahead);
}
