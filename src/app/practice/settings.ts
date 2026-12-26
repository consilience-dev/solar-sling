import type { Picture } from '../proto/tune';
import { ENGINE, TOP_SPEED, tightest } from './rules';

/** What the player can change here. Kept in the browser between visits. */
export interface Settings {
  topSpeed: number;
  engine: number;
  isLong: boolean;
  lookStays: boolean;
  slowsDown: boolean;
  invertPitch: boolean;
  sensitivity: number;
  ship: number;
  isMuted: boolean;
  picture: Picture;
}

export const DEFAULTS: Readonly<Settings> = {
  topSpeed: TOP_SPEED.usual,
  engine: ENGINE.usual,
  isLong: false,
  lookStays: false,
  slowsDown: true,
  invertPitch: false,
  sensitivity: 1,
  ship: 1,
  isMuted: false,
  picture: 'high',
};

const KEY = 'solar-sling-practice-2';
export const SHIP_NAMES = ["Today's ship", 'Ship 1', 'Ship 2', 'Ship 3'];

export interface Row {
  name: string;
  about(s: Settings): string;
  value(s: Settings): string;
  /** One press to the left, -1, or to the right, 1. */
  turn(s: Settings, by: -1 | 1): Partial<Settings>;
  /** How far along its slider it is, 0 to 1. */
  share?(s: Settings): number;
}

const within = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
const yes = (on: boolean) => (on ? 'On' : 'Off');

export const ROWS: readonly Row[] = [
  {
    name: 'Top speed',
    about: () =>
      `For flying close to things. The race goes up to ${TOP_SPEED.race}. The far drive to the star has its own speeds`,
    value: ({ topSpeed }) => String(topSpeed),
    turn: ({ topSpeed }, by) => ({
      topSpeed: within(topSpeed + by * TOP_SPEED.step, TOP_SPEED.min, TOP_SPEED.max),
    }),
    share: ({ topSpeed }) => (topSpeed - TOP_SPEED.min) / (TOP_SPEED.max - TOP_SPEED.min),
  },
  {
    name: 'Engine strength',
    about: ({ topSpeed, engine }) =>
      `The race has ${ENGINE.race}. Now the tightest circle at top speed is ${Math.round(tightest(topSpeed, engine))} across, and the station is 260`,
    value: ({ engine }) => String(engine),
    turn: ({ engine }, by) => ({
      engine: within(engine + by * ENGINE.step, ENGINE.min, ENGINE.max),
    }),
    share: ({ engine }) => (engine - ENGINE.min) / (ENGINE.max - ENGINE.min),
  },
  {
    name: 'Right stick',
    about: () =>
      'Springs back: you look ahead again when you let go. Stays: the camera stays where you turned it',
    value: ({ lookStays }) => (lookStays ? 'Stays' : 'Springs back'),
    turn: ({ lookStays }) => ({ lookStays: !lookStays }),
  },
  {
    name: 'Slow down near the star',
    about: () =>
      'On the way to the star. Off: one steady speed of 6000, and you have to brake yourself',
    value: ({ slowsDown }) => yes(slowsDown),
    turn: ({ slowsDown }) => ({ slowsDown: !slowsDown }),
  },
  {
    name: 'Sling',
    about: () =>
      'Quick: a short line and a tight turn. Long: the faster you go, the longer the line',
    value: ({ isLong }) => (isLong ? 'Long' : 'Quick'),
    turn: ({ isLong }) => ({ isLong: !isLong }),
  },
  {
    name: 'Invert up and down',
    about: () => 'On: pushing the stick forward lifts the nose',
    value: ({ invertPitch }) => yes(invertPitch),
    turn: ({ invertPitch }) => ({ invertPitch: !invertPitch }),
  },
  {
    name: 'Stick sensitivity',
    about: () => 'Higher reaches the full turn sooner',
    value: ({ sensitivity }) => sensitivity.toFixed(1),
    turn: ({ sensitivity }, by) => ({
      sensitivity: within(Math.round(10 * sensitivity + by) / 10, 0.5, 2),
    }),
    share: ({ sensitivity }) => (sensitivity - 0.5) / 1.5,
  },
  {
    name: 'Ship',
    about: () => 'Only the looks change',
    value: ({ ship }) => SHIP_NAMES[ship]!,
    turn: ({ ship }, by) => ({ ship: (ship + by + SHIP_NAMES.length) % SHIP_NAMES.length }),
  },
  {
    name: 'Picture',
    about: () => 'Medium runs faster on a slow computer',
    value: ({ picture }) => (picture === 'high' ? 'High' : 'Medium'),
    turn: ({ picture }) => ({ picture: picture === 'high' ? 'medium' : 'high' }),
  },
  {
    name: 'Sound',
    about: () => '',
    value: ({ isMuted }) => yes(!isMuted),
    turn: ({ isMuted }) => ({ isMuted: !isMuted }),
  },
];

export function clean(saved: unknown): Settings {
  const out = { ...DEFAULTS };
  if (typeof saved !== 'object' || saved === null) return out;
  const from = saved as Partial<Settings>;
  for (const key of ['isLong', 'lookStays', 'slowsDown', 'invertPitch', 'isMuted'] as const)
    if (typeof from[key] === 'boolean') out[key] = from[key];
  const number = (x: unknown, min: number, max: number, usual: number) =>
    typeof x === 'number' && Number.isFinite(x) ? within(x, min, max) : usual;
  out.topSpeed = number(from.topSpeed, TOP_SPEED.min, TOP_SPEED.max, out.topSpeed);
  out.engine = number(from.engine, ENGINE.min, ENGINE.max, out.engine);
  out.sensitivity = number(from.sensitivity, 0.5, 2, out.sensitivity);
  out.ship = Math.round(number(from.ship, 0, SHIP_NAMES.length - 1, out.ship));
  if (from.picture === 'medium') out.picture = 'medium';
  return out;
}

/** The browser may refuse storage inside a frame. */
export function load(): Settings {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return { ...DEFAULTS };
  }
}

export function save(settings: Readonly<Settings>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // It still works for this visit.
  }
}
