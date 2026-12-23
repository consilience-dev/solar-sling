import type { SystemSpec, TransitSimApi } from '@/contracts';

/**
 * Parts of the game that other items deliver. A glob finds the file when it exists and gives an empty
 * record when it does not, so the app builds before and after each one lands.
 */
type Files = Record<string, Record<string, unknown>>;

const first = (files: Files): Record<string, unknown> | undefined => Object.values(files)[0];

const transitFiles: Files = import.meta.glob('../sim/transit/index.ts', { eager: true });
const transitFixtureFiles: Files = import.meta.glob('../sim/transit/fixtures.ts', { eager: true });

const TRANSIT_API = [
  'create',
  'step',
  'clone',
  'copyInto',
  'bodyState',
  'pickupPos',
  'predict',
  'releasePreview',
  'result',
  'hash',
] as const satisfies readonly (keyof TransitSimApi)[];

const isTransitSim = (value: unknown): value is TransitSimApi =>
  typeof value === 'object' &&
  value !== null &&
  TRANSIT_API.every((name) => typeof (value as Record<string, unknown>)[name] === 'function');

/** The slingshot simulation, whether it is exported as one object or as separate functions. */
export function findTransitSim(): TransitSimApi | null {
  const file = first(transitFiles);
  if (!file) return null;
  return [...Object.values(file), { ...file }].find(isTransitSim) ?? null;
}

/** Hand-made systems by export name, such as `fxBinary`. */
export function transitFixtures(): Record<string, SystemSpec> {
  const specs = Object.entries(first(transitFixtureFiles) ?? {}).filter(
    ([, value]) => typeof value === 'object' && value !== null && 'entryLanes' in value,
  );
  return Object.fromEntries(specs) as Record<string, SystemSpec>;
}
