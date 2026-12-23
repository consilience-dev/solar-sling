import { Color, type Vector3 } from 'three';
import { type BodySpec, DT, type StarVisual } from '@/contracts';
import type { momentum } from '@/sim';
import { createStarView } from '../bodies/star';
import type { BodyView, LightInfo, RenderContext } from '../core/types';

/** A small orange star, hot enough to light the gas round it and dim enough to be flown past closely. */
const TUNING = {
  star: {
    ...{ type: 'star', tempK: 4300, lumClass: 'giant', activity: 0.9, coronaScale: 1.7, seed: 11 },
  } satisfies StarVisual,
  /** Its light on the ship: a colour, and how strong it is beside the ship's own lamp at the star's skin. */
  light: { color: new Color(1, 0.4, 0.12), most: 6 },
};

/** The one big thing of a map to find the way by. It is also the rock at `rock`, which is what a ship hits. */
export interface Landmark {
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: string;
  rock: number;
}

/** The star of a course, if it has one. Other landmarks are still drawn as the rocks that they are. */
export function starOf(leg: momentum.FlightLeg): Landmark | null {
  const { landmark } = leg as { landmark?: Landmark };
  return landmark?.kind === 'star' ? landmark : null;
}

export class LandmarkStar {
  private readonly view: BodyView;
  readonly object: BodyView['object'];

  constructor(
    ctx: RenderContext,
    private readonly at: Landmark,
  ) {
    // It belongs to the course: it stands where it is hit, in its own colour, however fast the stream is.
    const shared = { ...ctx.shared, uRelBeta: { value: 0 }, uRelGamma: { value: 1 } };
    const body = { id: at.rock, radius: at.radius } as BodySpec;
    this.view = createStarView(body, TUNING.star, { ...ctx, shared });
    this.object = this.view.object;
    this.object.position.set(at.x, at.y, -at.z);
  }

  update(camera: Parameters<BodyView['update']>[0]['camera'], time: number, dt = DT): void {
    this.view.update({ time, dt, lights: [], camera, modeBlend: 1 }, this.at.radius);
  }

  /** The star as a light on the ship. */
  lightOn(ship: Vector3): LightInfo {
    const { color, most } = TUNING.light;
    const { position } = this.object;
    return { position, color, intensity: most * this.lightAt(ship), radius: this.at.radius };
  }

  /** How strongly its light falls on a place, 0 to 1. */
  lightAt(place: Vector3): number {
    const away = place.distanceTo(this.object.position) / this.at.radius;
    return Math.min(1, 1 / (away * away));
  }

  dispose(): void {
    this.view.dispose();
  }
}
