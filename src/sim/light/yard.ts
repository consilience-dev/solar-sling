import type { Dir, Point, Tell } from '../flight/index';
import { createLightShip, LIGHT_TUNING, levelOf, setWay, stepLightShip } from './ship';
import type { LightInput, LightTuning, Yard, YardEvent, YardFlight } from './types';

const TUNING = {
  /** Room that the ship needs round itself, cu. */
  ship: 2,
};

const between = (a: Point, b: Point): Dir => {
  const [x, y, z] = [b.x - a.x, b.y - a.y, b.z - a.z];
  const length = Math.sqrt(x * x + y * y + z * z) || 1;
  return [x / length, y / length, z / length];
};

/** At the start, on the way to the first gate, at a level. */
export function createYardFlight(yard: Yard, level: number): YardFlight {
  const ship = createLightShip();
  Object.assign(ship, yard.start);
  setWay(ship, between(yard.start, yard.gates[0]!), level);
  return {
    ...{ yard, ship, next: 0, taken: [], touches: 0, topLevel: level, isDone: false },
  };
}

/** The share of the way from `a` to `b` at which it comes nearest to `to`, and how near, cu. */
function nearest(a: Point, b: Point, to: Point): number {
  const [x, y, z] = [b.x - a.x, b.y - a.y, b.z - a.z];
  const length = x * x + y * y + z * z;
  const along = (to.x - a.x) * x + (to.y - a.y) * y + (to.z - a.z) * z;
  const share = length > 0 ? Math.min(1, Math.max(0, along / length)) : 0;
  const [ox, oy, oz] = [a.x + share * x - to.x, a.y + share * y - to.y, a.z + share * z - to.z];
  return Math.sqrt(ox * ox + oy * oy + oz * oz);
}

/**
 * One step of a flight through the yard. A gate that is missed counts as missed and the next one is up: at these speeds
 * nobody turns back for a gate. A ship that touches a body is put back to the last gate at the level it had, and both
 * clocks go on. Nothing else ends a flight but the last gate.
 */
export function stepYard(
  f: YardFlight,
  input: LightInput,
  tell: Tell<YardEvent>,
  tuning: LightTuning = LIGHT_TUNING,
  dt?: number,
): void {
  if (f.isDone) return;
  const { ship, yard } = f;
  const from: Point = { x: ship.x, y: ship.y, z: ship.z };
  stepLightShip(ship, input, tuning, dt);
  const level = levelOf(ship);
  f.topLevel = Math.max(f.topLevel, level);

  const body = yard.bodies.findIndex((b) => nearest(from, ship, b) < b.radius + TUNING.ship);
  if (body >= 0) {
    const last = f.next > 0 ? yard.gates[f.next - 1]! : yard.start;
    Object.assign(ship, { x: last.x, y: last.y, z: last.z });
    const way = between(last, yard.gates[f.next]!);
    setWay(ship, way, level);
    f.touches++;
    tell({ type: 'touch', body });
    return;
  }

  const gate = yard.gates[f.next]!;
  if (from.z >= gate.z || ship.z < gate.z) return;
  const share = (gate.z - from.z) / (ship.z - from.z);
  const x = from.x + share * (ship.x - from.x) - gate.x;
  const y = from.y + share * (ship.y - from.y) - gate.y;
  const isTaken = x * x + y * y <= gate.radius * gate.radius;
  f.taken.push(isTaken);
  tell({ type: 'gate', gate: f.next, isTaken, level });
  f.next++;
  if (f.next < yard.gates.length) return;
  f.isDone = true;
  tell({ type: 'done' });
}
