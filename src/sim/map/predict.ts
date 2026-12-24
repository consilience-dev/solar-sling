import { type Point, type ShipInput, STEP_SECONDS } from '../flight/index';
import { flyMap, isThrough } from './step';
import type { Visitor } from './types';

const TUNING = {
  /** Steps between two places of the path. */
  every: 6,
};

/** A place on the way ahead, so many seconds from now, and the pull on the line of the sling there, cu/s². */
export interface PathPoint extends Point {
  seconds: number;
  pull?: number;
  /** The last place, where it runs into something. */
  isHit?: boolean;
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

/** The pilot who does nothing but hold on to what is held: the engine's kind and the drift. */
export const handsOff = ({ engine, drifting }: Readonly<Visitor>): ShipInput => {
  return { ...HANDS_OFF, engine, drift: drifting };
};

/** A copy of the ship on its map, to fly ahead with. */
export function copyOf(s: Readonly<Visitor>): Visitor {
  return {
    ...s,
    nose: [...s.nose],
    up: [...s.up],
    right: [...s.right],
    push: [...s.push],
    keel: [...s.keel],
    hangV: [...s.hangV],
    gas: [...s.gas],
    travel: [...s.travel],
    sling: s.sling && { ...s.sling, gas: [...s.sling.gas], slip: [...s.sling.slip] },
    hold: s.hold && { ...s.hold },
    wispTaken: s.wispTaken.slice(),
    orbTaken: s.orbTaken.slice(),
    gateTaken: s.gateTaken.slice(),
    rockHit: s.rockHit.slice(),
    skimmed: s.skimmed.slice(),
    glided: s.glided.slice(),
  };
}

/**
 * Where the ship goes from here with hands off but for a held drift, and so with the sling let go, by the rules it flies by, one place after the other, so that the work
 * can be spread over several frames. With `held` the pilot goes on holding that, such as the sling. It begins at the ship as it is at the first `next` and ends after `seconds`, or
 * where the ship runs into something or reaches the destination. The ship is not touched.
 */
export function* flyAhead(
  s: Readonly<Visitor>,
  seconds: number,
  held: Partial<ShipInput> = {},
): Generator<PathPoint> {
  const ahead = copyOf(s);
  const place = (steps: number): PathPoint => {
    const { x, y, z } = ahead;
    const line = ahead.sling ?? ahead.hold;
    return { x, y, z, seconds: steps * STEP_SECONDS, ...(line && { pull: line.pull }) };
  };
  yield place(0);
  const hands = { ...handsOff(s), ...held };
  const steps = Math.round(seconds / STEP_SECONDS);
  let isOver = false;
  let isHit = false;
  for (let i = 1; i <= steps && !isOver; i++) {
    const from = flyMap(ahead, hands, ({ type }) => {
      if (type === 'crash') isOver = isHit = true;
    });
    if (isThrough(ahead, from, s.leg.destination)) isOver = true;
    if (isOver || i === steps || i % TUNING.every === 0)
      yield isHit ? { ...place(i), isHit } : place(i);
  }
}

/** The whole of `flyAhead` at once. */
export const predictPath = (s: Readonly<Visitor>, seconds: number): PathPoint[] => [
  ...flyAhead(s, seconds),
];
