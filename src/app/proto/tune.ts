import type { momentum } from '@/sim';
import type { Engine } from './input';

const TUNING = {
  /** Where one browser keeps the sliders between visits. */
  storageKey: 'solar-sling-proto-a-2',
  /** Share of the side velocity shed per second with the stabiliser slider at full. */
  stabiliserFull: 1.5,
  /** Fading of a turn with the key up, per second: tidy for a keyboard, and Rocket League's own. */
  damping: { tidy: [8, 8, 12], classic: [2.8, 1.89, 4.47] },
};

export type CameraMode = 'target' | 'ship';

/** What the player can change on the page. */
export interface Settings {
  thrust: number;
  turn: number;
  stabiliser: number;
  rocks: number;
  engine: Engine;
  camera: CameraMode;
  invertPitch: boolean;
  /** Turning fades as slowly as in Rocket League. */
  classicTurning: boolean;
}

export type SliderKey = 'thrust' | 'turn' | 'stabiliser' | 'rocks';

export interface Slider {
  key: SliderKey;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
}

export const SLIDERS: readonly Slider[] = [
  { key: 'thrust', label: 'Thrust', hint: 'how hard the engine pushes', min: 60, max: 360, step: 10 },
  { key: 'turn', label: 'Turn rate', hint: 'how fast the nose swings', min: 0.5, max: 1.5, step: 0.05 },
  {
    key: 'stabiliser',
    label: 'Stabiliser',
    hint: 'cancels sideways drift while you coast',
    min: 0,
    max: 1,
    step: 0.05,
  },
  { key: 'rocks', label: 'Rocks', hint: 'more or fewer, from the next flight', min: 0.5, max: 2, step: 0.25 },
];

export const DEFAULTS: Readonly<Settings> = {
  thrust: 120,
  turn: 1,
  stabiliser: 0,
  rocks: 1,
  engine: 'rocket',
  camera: 'target',
  invertPitch: false,
  classicTurning: false,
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
  if (typeof from.classicTurning === 'boolean') out.classicTurning = from.classicTurning;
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

/** Writes the sliders into the model's tuning, which it reads on every tick. */
export function applySettings(settings: Readonly<Settings>, tuning: momentum.FlightTuning): void {
  tuning.thrustSide = settings.thrust;
  tuning.turnScale = settings.turn;
  tuning.stabiliser = settings.stabiliser * TUNING.stabiliserFull;
  const [pitch, yaw, roll] = settings.classicTurning ? TUNING.damping.classic : TUNING.damping.tidy;
  tuning.pitchDamping = pitch!;
  tuning.yawDamping = yaw!;
  tuning.rollDamping = roll!;
}

/** The slider values alone, for the results line. */
export function sliderValues(settings: Readonly<Settings>): Record<SliderKey, number> {
  return {
    thrust: settings.thrust,
    turn: settings.turn,
    stabiliser: settings.stabiliser,
    rocks: settings.rocks,
  };
}
