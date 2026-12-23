import { DT } from '@/contracts/units';
import { idle } from './pilots';
import { type Flight, stepFlight } from './step';

const TUNING = {
  /** Steps between two places of the path. */
  every: 6,
};

/** A place on the way ahead, so many seconds from now. */
export interface PathPoint {
  x: number;
  y: number;
  z: number;
  seconds: number;
}

/**
 * Where the ship goes from here with hands off, by the rules it flies by. The path begins at the ship and ends
 * after `seconds`, or where the ship hits something or the flight ends. The flight itself is not touched.
 */
export function predictPath(s: Readonly<Flight>, seconds: number): PathPoint[] {
  const ahead: Flight = {
    ...s,
    events: [],
    nose: [...s.nose],
    up: [...s.up],
    right: [...s.right],
    push: [...s.push],
    hangV: [...s.hangV],
    wispTaken: s.wispTaken.slice(),
    orbTaken: s.orbTaken.slice(),
    gateTaken: s.gateTaken.slice(),
    rockHit: s.rockHit.slice(),
    skimmed: s.skimmed.slice(),
    plateSkimmed: s.plateSkimmed.slice(),
  };
  const place = (steps: number): PathPoint => {
    return { x: ahead.x, y: ahead.y, z: ahead.z, seconds: steps * DT };
  };
  const path = [place(0)];
  const hands = { ...idle(), engine: s.engine };
  const steps = Math.round(seconds / DT);
  for (let i = 1; i <= steps; i++) {
    stepFlight(ahead, hands, DT);
    const isOver = ahead.outcome !== null || ahead.hits > s.hits;
    if (isOver || i === steps || i % TUNING.every === 0) path.push(place(i));
    if (isOver) break;
  }
  return path;
}
