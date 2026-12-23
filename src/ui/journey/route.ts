import type { GalaxyMap, HudModel, RunState } from '@/contracts';

export interface RouteProgress {
  /** Steps from home to the Diner. Stop 0 is home and stop `steps` is the Diner. */
  steps: number;
  /** Where the ship is, 0..steps. Between two stops it is a fraction. */
  at: number;
}

const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));

/** Where the ship is on its way to the Diner. */
export function routeProgress(
  map: GalaxyMap,
  run: RunState,
  hud: Pick<HudModel, 'mode' | 'distanceLy'>,
): RouteProgress {
  const steps = Math.max(1, map.layers.length - 1);
  if (hud.mode !== 'cruise') return { steps, at: clamp(run.layer, steps) };
  const radius = (layer: number) => map.nodes[map.layers[layer]?.[0] ?? -1]?.radiusLy ?? 0;
  const from = radius(run.layer);
  const leg = from - radius(run.layer + 1);
  const along = leg > 0 ? clamp((from - hud.distanceLy) / leg, 1) : 0;
  return { steps, at: clamp(run.layer + along, steps) };
}

/** "5 stops to the Diner", counted from the last stop the ship reached. */
export function stopsText(at: number, steps: number): string {
  const left = steps - Math.floor(at);
  if (left <= 0) return 'We are here';
  return left === 1 ? 'Next stop' : `${left} stops away`;
}

/** The same for a strip that has no Diner sign beside it. */
export function wayText(at: number, steps: number): string {
  const left = steps - Math.floor(at);
  if (left <= 0) return 'The Diner!';
  return left === 1 ? 'The Diner is next' : `${left} stops to the Diner`;
}
