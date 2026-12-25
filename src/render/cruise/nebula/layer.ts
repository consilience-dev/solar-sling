import type { Object3D } from 'three';
import { Vector3 } from 'three';
import type { CruiseState, FrameInfo, LegSpec, NebulaSpec } from '@/contracts';
import type { BodyViewFrame, RenderContext } from '../../core/types';
import { createNebulaField, type NebulaField, type SolidSphere } from './field';
import type { CloudHazard, NebulaItem } from './items';

/** Fits `CruiseLayer` of the flight view: `registerCruiseLayer(createNebulaLayer)`. */
export interface NebulaLayer {
  readonly object: Object3D;
  readonly field: NebulaField;
  readonly replaces: readonly ['nebulae', 'clouds'];
  update(prev: CruiseState, curr: CruiseState, frame: FrameInfo): void;
  prepare(): void;
  contextRestored(): void;
  dispose(): void;
}

const isCloud = (h: LegSpec['hazards'][number]): h is CloudHazard =>
  h.kind === 'dust' || h.kind === 'darkCloud';

/** Places whose own nebula fills the sky, see ../deep. */
const FILLS_THE_SKY: ReadonlySet<string> = new Set(['nebula', 'remnant']);

/**
 * The nebulae of a leg that are drawn. Under a sky that is a nebula itself, small ones in the distance look pasted on,
 * so only those stay that the ship flies through.
 */
export function shownNebulae({ backdrop, landmarks = [] }: LegSpec): NebulaSpec[] {
  if (!FILLS_THE_SKY.has(backdrop.placeFrom?.kind ?? '')) return backdrop.nebulae;
  return backdrop.nebulae.filter(({ x, y, z }) =>
    landmarks.some((l) => l.kind === 'nebula' && l.x === x && l.y === y && l.z === z),
  );
}

/** All clouds of a leg: its scenery nebulae, and its dust and dark hazards. Rogue planets hide what is behind them. */
export function createNebulaLayer(
  leg: LegSpec,
  ctx: RenderContext,
  camera: BodyViewFrame['camera'],
): NebulaLayer {
  const items: NebulaItem[] = [
    ...shownNebulae(leg),
    ...leg.hazards.filter(isCloud).map((hazard) => ({ hazard })),
  ];
  const solids: SolidSphere[] = [];
  for (const h of leg.hazards)
    if (h.kind === 'rogue')
      solids.push({ position: new Vector3(h.x, h.y, -h.z), radius: h.radius });
  const field = createNebulaField(ctx, items);
  field.setSolids(solids);
  const view: BodyViewFrame = { time: 0, dt: 0, lights: [], camera, modeBlend: 1 };
  return {
    object: field.object,
    field,
    replaces: ['nebulae', 'clouds'],
    update(_prev, _curr, frame) {
      view.time = frame.time;
      view.dt = frame.dt;
      field.update(view);
    },
    prepare: () => field.prepare(),
    contextRestored: () => field.contextRestored(),
    dispose: () => field.dispose(),
  };
}
