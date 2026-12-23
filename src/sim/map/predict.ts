import { type Point, type ShipInput, STEP_SECONDS } from '../flight/index';
import { flyMap, isThrough } from './step';
import type { Visitor } from './types';

const TUNING = {
  /** Steps between two places of the path. */
  every: 6,
};

/** A place on the way ahead, so many seconds from now. */
export interface PathPoint extends Point {
  seconds: number;
}

const HANDS_OFF: Omit<ShipInput, 'engine'> = {
  pitch: 0,
  yaw: 0,
  roll: 0,
  thrust: false,
  boost: false,
  dodge: false,
  dirX: 0,
  dirY: 0,
};

/**
 * Where the ship goes from here with hands off, by the rules it flies by. The path begins at the ship and ends
 * after `seconds`, or where the ship runs into something or reaches the destination. The ship is not touched.
 */
export function predictPath(s: Readonly<Visitor>, seconds: number): PathPoint[] {
  const ahead: Visitor = {
    ...s,
    nose: [...s.nose],
    up: [...s.up],
    right: [...s.right],
    push: [...s.push],
    hangV: [...s.hangV],
    gas: [...s.gas],
    wispTaken: s.wispTaken.slice(),
    orbTaken: s.orbTaken.slice(),
    gateTaken: s.gateTaken.slice(),
    rockHit: s.rockHit.slice(),
    skimmed: s.skimmed.slice(),
    glided: s.glided.slice(),
  };
  const place = (steps: number): PathPoint => {
    return { x: ahead.x, y: ahead.y, z: ahead.z, seconds: steps * STEP_SECONDS };
  };
  const path = [place(0)];
  const hands = { ...HANDS_OFF, engine: s.engine };
  const steps = Math.round(seconds / STEP_SECONDS);
  let isOver = false;
  for (let i = 1; i <= steps && !isOver; i++) {
    const from = flyMap(ahead, hands, ({ type }) => {
      if (type === 'crash') isOver = true;
    });
    if (isThrough(ahead, from, s.leg.destination)) isOver = true;
    if (isOver || i === steps || i % TUNING.every === 0) path.push(place(i));
  }
  return path;
}
