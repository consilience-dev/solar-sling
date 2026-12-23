import type { QualitySettings, QualityTier } from '@/contracts';
import { defaultQuality } from '@/render/core/quality';
import { type Bindings, DEFAULT_BINDINGS } from '../input/bindings';
import type { SlotDef } from '../persist';
import { boolOr, isRecord, numberIn, oneOf, recordOf } from '../persist/shape';

const TUNING = {
  defaultTier: 'high' as QualityTier,
  /** Most keys one action can have. */
  maxKeysPerAction: 4,
};

const TIER_IDS: readonly QualityTier[] = ['low', 'medium', 'high', 'ultra'];

/** Quality options the player can set apart from the tier. Dynamic resolution owns `resolutionScale`. */
export type QualityOverrides = Partial<Omit<QualitySettings, 'tier' | 'resolutionScale'>>;

export interface Volumes {
  master: number;
  music: number;
  sfx: number;
}

/** The player's choices. Quality is kept as tier plus overrides, so better tier defaults reach old saves. */
export interface Settings {
  tier: QualityTier;
  overrides: QualityOverrides;
  volumes: Volumes;
  bindings: Bindings;
  /** Hold the key to stay tethered, or press once to grab and once more to let go. */
  tetherMode: 'hold' | 'toggle';
  /** Up and down swapped in the 3D flight. */
  invertY: boolean;
  /** Calmer camera and transitions. Turns shake off unless the player set it. */
  reducedMotion: boolean;
  /** Danger and reward colours that stay apart for colour-blind players. */
  colorSafe: boolean;
}

/** `reducedMotion` is the wish set in the player's system. */
export function defaultSettings(reducedMotion = false, tier = TUNING.defaultTier): Settings {
  return {
    tier,
    overrides: {},
    volumes: { master: 0.8, music: 0.7, sfx: 0.9 },
    bindings: structuredClone(DEFAULT_BINDINGS),
    tetherMode: 'hold',
    invertY: false,
    reducedMotion,
    colorSafe: false,
  };
}

/** What the renderer gets. */
export function qualityOf(settings: Settings): QualitySettings {
  const base = defaultQuality(settings.tier);
  if (settings.reducedMotion) base.shake = 0;
  return { ...base, ...settings.overrides };
}

/** Settings after the player changed some quality options. */
export function withQuality(settings: Settings, patch: Partial<QualitySettings>): Settings {
  const { tier = settings.tier, resolutionScale: _, ...changed } = patch;
  return { ...settings, tier, overrides: { ...settings.overrides, ...changed } };
}

export const settingsSlot = (reducedMotion = false, tier?: QualityTier): SlotDef<Settings> => ({
  key: 'settings',
  version: 1,
  migrations: {},
  fallback: () => defaultSettings(reducedMotion, tier),
  parse: (data) =>
    isRecord(data) ? parseSettings(data, defaultSettings(reducedMotion, tier)) : undefined,
});

/** Field by field, so one bad value does not cost the player the rest. */
function parseSettings(data: Record<string, unknown>, base: Settings): Settings {
  const volumes = recordOf(data.volumes);
  const volume = (id: keyof Volumes) => numberIn(volumes[id], 0, 1, base.volumes[id]);
  return {
    tier: oneOf(data.tier, TIER_IDS, base.tier),
    overrides: parseOverrides(recordOf(data.overrides)),
    volumes: { master: volume('master'), music: volume('music'), sfx: volume('sfx') },
    bindings: parseBindings(recordOf(data.bindings)),
    tetherMode: oneOf(data.tetherMode, ['hold', 'toggle'], base.tetherMode),
    invertY: boolOr(data.invertY, base.invertY),
    reducedMotion: boolOr(data.reducedMotion, base.reducedMotion),
    colorSafe: boolOr(data.colorSafe, base.colorSafe),
  };
}

function parseOverrides(data: Record<string, unknown>): QualityOverrides {
  const overrides: QualityOverrides = {};
  for (const key of ['painterly', 'pixelMode', 'reducedFlashing', 'exactBeaming'] as const)
    if (typeof data[key] === 'boolean') overrides[key] = data[key];
  for (const key of ['bloom', 'shake'] as const)
    if (typeof data[key] === 'number') overrides[key] = numberIn(data[key], 0, 1, 1);
  return overrides;
}

function parseBindings(data: Record<string, unknown>): Bindings {
  return {
    transit: parseKeys(recordOf(data.transit), DEFAULT_BINDINGS.transit),
    cruise: parseKeys(recordOf(data.cruise), DEFAULT_BINDINGS.cruise),
  };
}

/** The keys of one mode. All defaults again if a key would do two things, or an action has none. */
function parseKeys<T extends { [K in keyof T]: string[] }>(
  data: Record<string, unknown>,
  defaults: T,
): T {
  const keys = structuredClone(defaults);
  const used = new Set<string>();
  for (const action of Object.keys(defaults) as (keyof T & string)[]) {
    const codes = data[action] ?? defaults[action];
    const isUsable =
      Array.isArray(codes) &&
      codes.length > 0 &&
      codes.length <= TUNING.maxKeysPerAction &&
      codes.every((code) => typeof code === 'string' && /^\w{1,32}$/.test(code) && !used.has(code));
    if (!isUsable) return structuredClone(defaults);
    for (const code of codes) used.add(code);
    keys[action] = [...codes] as T[typeof action];
  }
  return keys;
}
