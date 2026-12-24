import {
  CAMERA_RANGES,
  CAMERA_VALUES,
  type CameraMode,
  type CameraValues,
  type FreeLooks,
  type UpRule,
} from '@/render/momentum/camera';
import { momentum } from '@/sim';
import {
  cleanKeys,
  cleanPad,
  copyKeys,
  DEFAULT_KEYS,
  type KeyBindings,
  type PadBindings,
  type PadNames,
  padPreset,
} from '../controls/bindings';
import type { Device, Engine } from '../controls/input';
import {
  AGAIN_BUTTON,
  COMMANDS,
  canBeAgain,
  commandsFor,
  hasKeel,
  hasSling,
  isShip,
  type Ship,
} from './commands';

/**
 * RocketSim's CAR_TORQUE_SCALE, which turns its CAR_AIR_CONTROL_TORQUE and CAR_AIR_CONTROL_DAMPING into
 * rad/s² and 1/s (src/RLConst.h in github.com/ZealanL/RocketSim).
 */
const ROCKET_LEAGUE = ((2 * Math.PI) / 65536) * 1000;

const TUNING = {
  /** Where one browser keeps the sliders between visits. */
  storageKey: 'solar-sling-proto-a-2',
  /**
   * Defaults that were changed after pages had saved them: a page saved before that revision takes the new one
   * where it still has the old.
   */
  revision: 4,
  replaced: {
    deadzone: { before: 2, was: 0.15 },
    dodgeDistance: { before: 3, was: 2000 },
    dodgeKick: { before: 4, was: 70 },
  },
  /**
   * Turning about pitch, yaw and roll: the force at full input, rad/s², and how fast a turn fades with the key
   * up, per second. `tidy` is for keys, which cannot feather as a stick can: it starts quicker and stops
   * within about 20 degrees from full rate. `classic` is Rocket League's own, which coasts on for a quarter turn. Its roll is
   * damped even while the stick is held (`rollHeld`), as pitch and yaw are not. `steady` starts a turn as `classic`
   * does, but the nose settles soon after the stick is let go, so that nobody has to steer against it.
   */
  turning: {
    tidy: { torque: [20, 14.7, 59.5], damping: [16, 16, 20], rollHeld: 0 },
    classic: {
      torque: [130 * ROCKET_LEAGUE, 95 * ROCKET_LEAGUE, 400 * ROCKET_LEAGUE],
      damping: [30 * ROCKET_LEAGUE, 20 * ROCKET_LEAGUE, 50 * ROCKET_LEAGUE],
      rollHeld: 1,
    },
    steady: {
      torque: [130 * ROCKET_LEAGUE, 95 * ROCKET_LEAGUE, 400 * ROCKET_LEAGUE],
      damping: [8, 8, 50 * ROCKET_LEAGUE],
      rollHeld: 1,
    },
  },
};

/** `auto`: quick to stop on keys, steady on a controller. */
export type Turning = 'auto' | 'tidy' | 'steady' | 'classic';
/** `medium` draws fewer pixels and a plainer sky, for a computer that runs slow. */
export type Picture = 'high' | 'medium';

/** What the player can change on the page. */
export interface Settings extends CameraValues {
  thrust: number;
  turn: number;
  ship: Ship;
  keelBite: number;
  keelGrip: number;
  /** How far a full stick holds the nose ahead of the travel with the keel out, degrees. */
  leadMost: number;
  /** How far off the sling throws its anchor, cu, and the most that its line pulls, cu/s². */
  slingReach: number;
  slingPull: number;
  /** The push of the jets at the nose, cu/s². */
  reverse: number;
  /** How much more a dodge does at 600 cu/s, as a share. */
  dodgeKickGrowth: number;
  /** The model's steady flight: while it thrusts the ship goes where its nose points. */
  stabiliser: boolean;
  rocks: number;
  /** The controller's stick: travel that counts as none, and how keen it is. */
  deadzone: number;
  sensitivity: number;
  boostKick: number;
  topSpeed: number;
  /** The dodge and the stall, by the model's own names. */
  dodgeKick: number;
  dodgeCut: number;
  moveSeconds: number;
  stallCut: number;
  dodgeDistance: number;
  skimMargin: number;
  skimCone: number;
  skimBoosts: number;
  glideDrag: number;
  gateReset: boolean;
  stallKeepsNose: boolean;
  /** Rings taken soon after each other are worth more and more. */
  ringChain: boolean;
  dodgeFrame: momentum.DodgeFrame;
  engine: Engine;
  camera: CameraMode;
  /** What the view's up follows, in each camera. */
  ringRoof: UpRule;
  freeRoof: UpRule;
  freeLooks: FreeLooks;
  /** The stream is seen rushing by, far out at its edge. */
  edgeRush: boolean;
  /** Near a big world the view's down turns toward it. */
  worldIsDown: boolean;
  /** The saucer shows the wheels that it turns against. */
  wheels: boolean;
  /** The next ring says whether the ship comes too fast for it. */
  approach: boolean;
  invertPitch: boolean;
  turning: Turning;
  /** The controller shakes on a hit, a boost and a gate. */
  rumble: boolean;
  picture: Picture;
  keys: KeyBindings;
  buttons: PadBindings;
  /** The controller's button for a new flight. */
  againButton: number;
  /** `auto` goes by the controller in use. */
  padNames: 'auto' | PadNames;
}

const MODEL_KEYS = [
  'keelGrip',
  'leadMost',
  'slingReach',
  'reverse',
  'dodgeKickGrowth',
  'boostKick',
  'topSpeed',
  'dodgeKick',
  'dodgeCut',
  'moveSeconds',
  'stallCut',
  'dodgeDistance',
  'skimMargin',
  'skimCone',
  'skimBoosts',
  'glideDrag',
] as const;

const CAMERA_KEYS = Object.keys(CAMERA_VALUES) as Array<keyof CameraValues>;

const SWITCHES = ['gateReset', 'stallKeepsNose', 'ringChain'] as const;

export type SliderKey =
  | keyof CameraValues
  | (typeof MODEL_KEYS)[number]
  | 'thrust'
  | 'turn'
  | 'keelBite'
  | 'slingPull'
  | 'rocks'
  | 'deadzone'
  | 'sensitivity';

export interface Slider {
  key: SliderKey;
  label: string;
  hint: string;
  /** Kept in a fold of its own. */
  fold?: 'controller' | 'dodge' | 'camera';
  min: number;
  max: number;
  step: number;
}

const cameraSlider = (key: keyof CameraValues, label: string, hint: string): Slider => {
  const [min, max, step] = CAMERA_RANGES[key];
  return { key, label, hint, fold: 'camera', min, max, step };
};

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
    key: 'keelBite',
    label: 'Keel bite',
    hint: 'how hard the ship can turn its path, cu/s². 0 is the ship without a keel',
    min: 0,
    max: 480,
    step: 20,
  },
  {
    key: 'keelGrip',
    label: 'Keel grip',
    hint: 'how soon the ship follows a small turn',
    min: 1,
    max: 8,
    step: 0.5,
  },
  {
    key: 'leadMost',
    label: 'Keel lead',
    hint: 'how far a full stick holds the nose ahead of the travel, degrees',
    min: 10,
    max: 40,
    step: 5,
  },
  {
    key: 'slingReach',
    label: 'Sling reach',
    hint: 'how far off the anchor is, so how wide the circle, cu',
    min: 60,
    max: 240,
    step: 20,
  },
  {
    key: 'slingPull',
    label: 'Sling strength',
    hint: 'the most that its line pulls before it pays out, cu/s²',
    min: 200,
    max: 1600,
    step: 100,
  },
  {
    key: 'reverse',
    label: 'Reverse thrust',
    hint: 'push of the jets at the nose, cu/s²',
    min: 0,
    max: 120,
    step: 10,
  },
  {
    key: 'boostKick',
    label: 'Boost',
    hint: 'speed that one kick adds, cu/s',
    min: 50,
    max: 300,
    step: 10,
  },
  {
    key: 'topSpeed',
    label: 'Top speed',
    hint: 'of the ship among the rocks, cu/s',
    min: 200,
    max: 1000,
    step: 50,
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
    key: 'rocks',
    label: 'Rocks',
    hint: 'more or fewer, from the next flight',
    min: 0.5,
    max: 2,
    step: 0.25,
  },
  {
    key: 'deadzone',
    label: 'Controller deadzone',
    hint: 'stick travel that counts as none',
    fold: 'controller',
    min: 0.05,
    max: 0.4,
    step: 0.05,
  },
  {
    key: 'sensitivity',
    label: 'Aerial sensitivity',
    hint: 'higher reaches full turn sooner',
    fold: 'controller',
    min: 0.5,
    max: 2,
    step: 0.1,
  },
  {
    key: 'dodgeKick',
    label: 'Dodge kick',
    hint: 'side speed that a dodge adds',
    fold: 'dodge',
    min: 0,
    max: 200,
    step: 10,
  },
  {
    key: 'dodgeKickGrowth',
    label: 'Dodge grows',
    hint: 'how much more side speed at 600 cu/s, as a share',
    fold: 'dodge',
    min: 0,
    max: 2,
    step: 0.1,
  },
  {
    key: 'dodgeCut',
    label: 'Dodge cut',
    hint: 'drift against it that a dodge cancels first',
    fold: 'dodge',
    min: 0,
    max: 300,
    step: 10,
  },
  {
    key: 'moveSeconds',
    label: 'Stall length',
    hint: 'seconds, with the first 0.15 before it bites',
    fold: 'dodge',
    min: 0.3,
    max: 1.5,
    step: 0.05,
  },
  {
    key: 'stallCut',
    label: 'Stall stops',
    hint: 'the most speed that a stall takes away, cu/s',
    fold: 'dodge',
    min: 50,
    max: 1000,
    step: 50,
  },
  {
    key: 'dodgeDistance',
    label: 'Comes back after',
    hint: 'distance flown, 0 is never',
    fold: 'dodge',
    min: 0,
    max: 6000,
    step: 250,
  },
  {
    key: 'skimMargin',
    label: 'Skim distance',
    hint: 'how close a rock must pass',
    fold: 'dodge',
    min: 5,
    max: 40,
    step: 5,
  },
  {
    key: 'skimCone',
    label: 'Skim angle',
    hint: 'degrees the belly may point off the rock',
    fold: 'dodge',
    min: 15,
    max: 90,
    step: 5,
  },
  {
    key: 'skimBoosts',
    label: 'Boost for a skim',
    hint: 'when the dodge was still there',
    fold: 'dodge',
    min: 0,
    max: 1,
    step: 0.25,
  },
  {
    key: 'glideDrag',
    label: 'Glide drag',
    hint: 'share of its speed that a glide costs, each second',
    fold: 'dodge',
    min: 0,
    max: 0.1,
    step: 0.01,
  },
  cameraSlider('swingSeconds', 'Swing follow', 'seconds, the same while you swing on the sling'),
  cameraSlider('noseSeconds', 'Free camera follows the nose in', 'seconds, lower is closer'),
  cameraSlider('swivelSpeed', 'Swivel speed', 'how fast the right stick looks around'),
  cameraSlider('fov', 'Field of view', 'degrees from side to side'),
  cameraSlider('distance', 'Distance', 'behind the ship'),
  cameraSlider('height', 'Height', 'above the ship'),
  cameraSlider('angle', 'Angle', 'degrees, below 0 looks down'),
  cameraSlider('stiffness', 'Stiffness', '1 keeps the camera tied to the ship'),
  cameraSlider('transitionSpeed', 'Transition speed', 'to another ring or the other camera'),
];

const { FLIGHT_TUNING: MODEL } = momentum;

export const DEFAULTS: Readonly<Settings> = {
  thrust: 120,
  turn: 1,
  ship: 'both',
  keelBite: MODEL.keelBite,
  keelGrip: MODEL.keelGrip,
  leadMost: MODEL.leadMost,
  slingReach: MODEL.slingReach,
  slingPull: MODEL.slingPull,
  reverse: MODEL.reverse,
  dodgeKickGrowth: MODEL.dodgeKickGrowth,
  stabiliser: false,
  rocks: 1,
  // Rocket League's own.
  deadzone: 0.2,
  sensitivity: 1,
  boostKick: MODEL.boostKick,
  topSpeed: MODEL.topSpeed,
  stallCut: MODEL.stallCut,
  dodgeKick: MODEL.dodgeKick,
  dodgeCut: MODEL.dodgeCut,
  moveSeconds: MODEL.moveSeconds,
  dodgeDistance: MODEL.dodgeDistance,
  skimMargin: MODEL.skimMargin,
  skimCone: MODEL.skimCone,
  skimBoosts: MODEL.skimBoosts,
  glideDrag: MODEL.glideDrag,
  gateReset: MODEL.gateReset,
  stallKeepsNose: MODEL.stallKeepsNose,
  ringChain: MODEL.ringChain,
  dodgeFrame: MODEL.dodgeFrame,
  engine: 'rocket',
  camera: 'ring',
  ringRoof: 'galaxy',
  freeRoof: 'galaxy',
  freeLooks: 'nose',
  edgeRush: true,
  worldIsDown: true,
  wheels: true,
  approach: true,
  ...CAMERA_VALUES,
  invertPitch: false,
  turning: 'auto',
  rumble: true,
  picture: 'high',
  keys: copyKeys(DEFAULT_KEYS),
  buttons: padPreset('bumpers'),
  againButton: AGAIN_BUTTON,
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
  const revision = typeof from.revision === 'number' ? from.revision : 1;
  for (const key of ['deadzone', 'dodgeDistance', 'dodgeKick'] as const) {
    const { before, was } = TUNING.replaced[key];
    if (revision < before && from[key] === was) out[key] = DEFAULTS[key];
  }
  if (from.engine === 'rocket' || from.engine === 'drive') out.engine = from.engine;
  // 'ship' is the free camera as an earlier version of the page saved it.
  if (from.camera === 'free' || from.camera === 'ship') out.camera = 'free';
  // An earlier version saved a number here, from a slider that is gone.
  if (typeof from.stabiliser === 'boolean') out.stabiliser = from.stabiliser;
  for (const key of ['ringRoof', 'freeRoof'] as const) {
    const rule = from[key];
    if (rule === 'gently' || rule === 'always' || rule === 'never') out[key] = rule;
  }
  if (from.freeLooks === 'travel') out.freeLooks = from.freeLooks;
  if (typeof from.edgeRush === 'boolean') out.edgeRush = from.edgeRush;
  if (typeof from.worldIsDown === 'boolean') out.worldIsDown = from.worldIsDown;
  if (typeof from.wheels === 'boolean') out.wheels = from.wheels;
  if (isShip(from.ship)) out.ship = from.ship;
  // Before the sling there was only the choice of a keel or none.
  else if (from.keel === false) out.ship = 'free';
  if (typeof from.approach === 'boolean') out.approach = from.approach;
  if (typeof from.invertPitch === 'boolean') out.invertPitch = from.invertPitch;
  for (const turning of ['auto', 'tidy', 'steady', 'classic'] as const)
    if (from.turning === turning) out.turning = turning;
  for (const key of SWITCHES) if (typeof from[key] === 'boolean') out[key] = from[key];
  if (from.dodgeFrame === 'ship' || from.dodgeFrame === 'screen') out.dodgeFrame = from.dodgeFrame;
  if (typeof from.rumble === 'boolean') out.rumble = from.rumble;
  if (from.picture === 'high' || from.picture === 'medium') out.picture = from.picture;
  if (from.padNames === 'xbox' || from.padNames === 'playstation') out.padNames = from.padNames;
  out.keys = cleanKeys(from.keys, COMMANDS);
  const { againButton } = from;
  if (typeof againButton === 'number') {
    const buttons = cleanPad(from.buttons, commandsFor(againButton));
    if (canBeAgain(againButton, buttons)) out.againButton = againButton;
  }
  out.buttons = cleanPad(from.buttons, commandsFor(out.againButton));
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
    localStorage.setItem(
      TUNING.storageKey,
      JSON.stringify({ ...settings, revision: TUNING.revision }),
    );
  } catch {
    // Nothing to do: the sliders still work for this visit.
  }
}

/** How the ship turns right now. A stick can feather; a key can only stop. */
export const turningFor = (
  settings: Readonly<Settings>,
  device: Device,
): Exclude<Turning, 'auto'> => {
  if (settings.turning !== 'auto') return settings.turning;
  return device === 'pad' ? 'steady' : 'tidy';
};

/** Writes the sliders into the model's tuning, which it reads on every tick. True if that changed any rule. */
export function applySettings(
  settings: Readonly<Settings>,
  tuning: momentum.FlightTuning,
  device: Device = 'keys',
): boolean {
  const before = { ...tuning };
  tuning.thrust = settings.thrust;
  tuning.turnScale = settings.turn;
  tuning.keelBite = hasKeel(settings.ship) ? settings.keelBite : 0;
  tuning.slingPull = hasSling(settings.ship) ? settings.slingPull : 0;
  const { torque, damping, rollHeld } = TUNING.turning[turningFor(settings, device)];
  tuning.pitchTorque = torque[0]!;
  tuning.yawTorque = torque[1]!;
  tuning.rollTorque = torque[2]!;
  tuning.pitchDamping = damping[0]!;
  tuning.yawDamping = damping[1]!;
  tuning.rollDamping = damping[2]!;
  tuning.rollDampingHeld = rollHeld;
  for (const key of MODEL_KEYS) tuning[key] = settings[key];
  for (const key of SWITCHES) tuning[key] = settings[key];
  tuning.dodgeFrame = settings.dodgeFrame;
  // The top speed is a slider's, set above. The rest go back to the model's own when it is switched off.
  const { slipAssist, slipForce, fuelBurn } = MODEL;
  Object.assign(tuning, { slipAssist, slipForce, fuelBurn });
  if (settings.stabiliser) Object.assign(tuning, momentum.STEADY_FLIGHT);
  const keys = Object.keys(before) as Array<keyof momentum.FlightTuning>;
  return keys.some((key) => tuning[key] !== before[key]);
}

export const cameraValues = (settings: Readonly<Settings>): CameraValues => {
  const out = { ...CAMERA_VALUES };
  for (const key of CAMERA_KEYS) out[key] = settings[key];
  return out;
};

/** The sliders that shape the flight, for the results line. The model's own only when they were moved. */
export function sliderValues(settings: Readonly<Settings>): Record<string, number> {
  const { thrust, turn, rocks } = settings;
  const out: Record<string, number> = { thrust, turn, rocks };
  for (const key of [...MODEL_KEYS, ...CAMERA_KEYS])
    if (settings[key] !== DEFAULTS[key]) out[key] = settings[key];
  return out;
}
