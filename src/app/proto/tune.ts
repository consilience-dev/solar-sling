import type { momentum } from '@/sim';
import {
  cleanKeys,
  cleanPad,
  copyKeys,
  DEFAULT_KEYS,
  type KeyBindings,
  type PadBindings,
  type PadNames,
  padPreset,
} from './bindings';
import type { Device, Engine } from './input';

const TUNING = {
  /** Where one browser keeps the sliders between visits. */
  storageKey: 'solar-sling-proto-a-2',
  /**
   * Turning about pitch, yaw and roll: the force at full input, rad/s², and how fast a turn fades with the key
   * up, per second. `tidy` is for keys, which cannot feather as a stick can: it starts quicker and stops
   * within about 20 degrees from full rate. `classic` is Rocket League's own, which coasts on for a quarter turn.
   */
  turning: {
    tidy: { torque: [20, 14.7, 59.5], damping: [16, 16, 20] },
    classic: { torque: [12.15, 8.92, 36.08], damping: [2.8, 1.89, 4.47] },
  },
};

/** `auto`: quick to stop on keys, Rocket League's own on a controller. */
export type Turning = 'auto' | 'tidy' | 'classic';
export type CameraMode = 'target' | 'ship';
/** `medium` draws fewer pixels and a plainer sky, for a computer that runs slow. */
export type Picture = 'high' | 'medium';

/** What the player can change on the page. */
export interface Settings {
  thrust: number;
  turn: number;
  stabiliser: number;
  rocks: number;
  /** The controller's stick: travel that counts as none, and how keen it is. */
  deadzone: number;
  sensitivity: number;
  engine: Engine;
  camera: CameraMode;
  invertPitch: boolean;
  turning: Turning;
  /** The controller shakes on a hit, a boost and a gate. */
  rumble: boolean;
  picture: Picture;
  keys: KeyBindings;
  buttons: PadBindings;
  /** `auto` goes by the controller in use. */
  padNames: 'auto' | PadNames;
}

export type SliderKey = 'thrust' | 'turn' | 'stabiliser' | 'rocks' | 'deadzone' | 'sensitivity';

export interface Slider {
  key: SliderKey;
  label: string;
  hint: string;
  /** Only of use with a controller: kept in a fold of its own. */
  controller?: true;
  min: number;
  max: number;
  step: number;
}

export const SLIDERS: readonly Slider[] = [
  {
    key: 'thrust',
    label: 'Thrust',
    hint: 'how hard the engine pushes',
    min: 60,
    max: 360,
    step: 10,
  },
  {
    key: 'turn',
    label: 'Turn rate',
    hint: 'how fast the nose swings',
    min: 0.5,
    max: 1.5,
    step: 0.05,
  },
  {
    key: 'stabiliser',
    label: 'Stabiliser',
    hint: 'cancels sideways drift while you coast',
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: 'rocks',
    label: 'Rocks',
    hint: 'more or fewer, from the next flight',
    min: 0.5,
    max: 2,
    step: 0.25,
  },
  {
    key: 'deadzone',
    label: 'Stick dead zone',
    hint: 'stick travel that counts as none',
    controller: true,
    min: 0.05,
    max: 0.4,
    step: 0.05,
  },
  {
    key: 'sensitivity',
    label: 'Stick sensitivity',
    hint: 'higher reaches full turn sooner',
    controller: true,
    min: 0.5,
    max: 2,
    step: 0.1,
  },
];

export const DEFAULTS: Readonly<Settings> = {
  thrust: 120,
  turn: 1,
  stabiliser: 0,
  rocks: 1,
  deadzone: 0.15,
  sensitivity: 1,
  engine: 'rocket',
  camera: 'target',
  invertPitch: false,
  turning: 'auto',
  rumble: true,
  picture: 'high',
  keys: copyKeys(DEFAULT_KEYS),
  buttons: padPreset('bumpers'),
  padNames: 'auto',
};

/** Keeps what is of the right kind and in range, and fills the rest from the defaults. */
export function cleanSettings(saved: unknown): Settings {
  const out: Settings = { ...DEFAULTS };
  if (typeof saved !== 'object' || saved === null) return out;
  const from = saved as Record<string, unknown>;
  for (const { key, min, max } of SLIDERS) {
    const v = from[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.max(min, Math.min(max, v));
  }
  if (from.engine === 'rocket' || from.engine === 'drive') out.engine = from.engine;
  if (from.camera === 'target' || from.camera === 'ship') out.camera = from.camera;
  if (typeof from.invertPitch === 'boolean') out.invertPitch = from.invertPitch;
  if (from.turning === 'auto' || from.turning === 'tidy' || from.turning === 'classic') {
    out.turning = from.turning;
  }
  if (typeof from.rumble === 'boolean') out.rumble = from.rumble;
  if (from.picture === 'high' || from.picture === 'medium') out.picture = from.picture;
  if (from.padNames === 'xbox' || from.padNames === 'playstation') out.padNames = from.padNames;
  out.keys = cleanKeys(from.keys);
  out.buttons = cleanPad(from.buttons);
  return out;
}

/** The browser may refuse storage inside a frame; the page then starts from the defaults every time. */
export function loadSettings(): Settings {
  try {
    return cleanSettings(JSON.parse(localStorage.getItem(TUNING.storageKey) ?? 'null'));
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Readonly<Settings>): void {
  try {
    localStorage.setItem(TUNING.storageKey, JSON.stringify(settings));
  } catch {
    // Nothing to do: the sliders still work for this visit.
  }
}

/** How the ship turns right now. A stick can feather and players know its feel; a key can only stop. */
export const turningFor = (
  settings: Readonly<Settings>,
  device: Device,
): Exclude<Turning, 'auto'> => {
  if (settings.turning !== 'auto') return settings.turning;
  return device === 'pad' ? 'classic' : 'tidy';
};

/** Writes the sliders into the model's tuning, which it reads on every tick. */
export function applySettings(
  settings: Readonly<Settings>,
  tuning: momentum.FlightTuning,
  device: Device = 'keys',
): void {
  tuning.thrustSide = settings.thrust;
  tuning.turnScale = settings.turn;
  tuning.stabiliser = settings.stabiliser;
  const { torque, damping } = TUNING.turning[turningFor(settings, device)];
  tuning.pitchTorque = torque[0]!;
  tuning.yawTorque = torque[1]!;
  tuning.rollTorque = torque[2]!;
  tuning.pitchDamping = damping[0]!;
  tuning.yawDamping = damping[1]!;
  tuning.rollDamping = damping[2]!;
}

/** The values of the sliders that shape the flight, for the results line. */
export function sliderValues(
  settings: Readonly<Settings>,
): Record<'thrust' | 'turn' | 'stabiliser' | 'rocks', number> {
  return {
    thrust: settings.thrust,
    turn: settings.turn,
    stabiliser: settings.stabiliser,
    rocks: settings.rocks,
  };
}
