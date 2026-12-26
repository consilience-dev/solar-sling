import { Color, type Object3D, type PerspectiveCamera, Vector3 } from 'three';
import { createHole, HOLE_LOOKS, lapOf } from '../celestial/hole';
import type { LightInfo, RenderContext } from '../core/types';
import type { CruiseLayer } from '../cruise/layers';
import {
  halfAngle,
  type Reach,
  shadowAngle,
  WORLD_LOOKS,
  World,
  type WorldLookId,
} from '../worlds';
import type { Landmark } from './landmark';
import { bodyContext, type CourseBody } from './leaving';

/**
 * The bodies that a map puts at its edge because they are huge: a planet, and a large black hole. Each is one thing at
 * every distance. How far away it looks and how it is drawn is in `../worlds`; what a ship hits is the rock of the course.
 */
const TUNING = {
  /** True below `exact` cu over the ground, or this many horizons over the horizon. Farther out the way is stretched. */
  reach: { exact: 2650, double: 750, power: 2 } satisfies Reach,
  holeExact: 3.5,
  /** The planet's sun, as a direction, and its light. It comes from where the ship's own lamp is. */
  sun: { way: [-0.45, 0.68, 0.57] as const, color: new Color(1.95, 1.78, 1.56) },
  /** The way the gas of a hole turns about when the course does not say. */
  axis: [0.25, 0.9, 0.35] as const,
  /** Light of the gas on the ship at its brightest, and the width of the dark disc at which it is that bright, rad. */
  glow: { color: new Color(1, 0.62, 0.32), most: 4, width: 0.8 },
};

/** What a course may say about its world. */
export interface WorldLandmark extends Omit<Landmark, 'look'> {
  look?: WorldLookId;
  /** The body becomes the floor of the view when it is near. For bodies large enough to be one. */
  isDown?: boolean;
  /** The way to a planet's sun, in the axes of the leg. It should light the side that the course runs along. */
  sun?: readonly [number, number, number];
  /** Which way the gas of a hole turns about, in the axes of the leg. */
  axis?: readonly [number, number, number];
}

/** A body that is so near that the view turns its feet toward it. */
export interface Floor {
  middle: Vector3;
  radius: number;
  /** How wide it looks, rad. */
  width: number;
  /** The view comes round to it so many times faster than usual. 1 without it. */
  haste?: number;
}

export class LandmarkWorld implements CourseBody {
  readonly object: Object3D;
  private readonly world: World | null = null;
  private readonly hole: ReturnType<typeof createHole> | null = null;
  private readonly reach: Reach;
  private readonly place: Floor;
  private readonly sun: Vector3;
  private readonly home: Vector3;
  private readonly move: ReturnType<typeof bodyContext>['move'];

  constructor(
    ctx: RenderContext,
    private readonly at: WorldLandmark,
    seed: number,
  ) {
    const { reach, holeExact } = TUNING;
    const { radius } = at;
    const position = new Vector3(at.x, at.y, -at.z);
    this.place = { middle: position, radius, width: 0 };
    this.home = position.clone();
    const own = bodyContext(ctx);
    this.move = own.move;
    const { sun } = at;
    this.sun = (
      sun ? new Vector3(sun[0], sun[1], -sun[2]) : new Vector3(...TUNING.sun.way)
    ).normalize();
    if (at.kind === 'hole') {
      const [x, y, z] = at.axis ?? TUNING.axis;
      const axis = new Vector3(x, y, -z).normalize();
      this.reach = { ...reach, exact: holeExact * radius };
      this.hole = createHole(ctx, {
        ...{ look: { ...HOLE_LOOKS.color, jets: 0 }, position, radius, axis, sky: 'game' },
        ...{ reach: this.reach, lap: lapOf(radius) },
        level: ctx.quality.tier === 'low' ? 'light' : 'drawn',
      });
      this.object = this.hole.object;
    } else {
      // It stands where it is hit, in its own colours, however fast the stream is.
      const look = WORLD_LOOKS[at.look ?? 'giant'];
      this.reach = reach;
      this.world = new World(own.ctx, { position, radius, look, seed, reach });
      this.object = this.world.object;
    }
  }

  get isHole(): boolean {
    return this.hole !== null;
  }

  /** What the view may stand on, seen from a place, if the course lets this body be a floor. */
  floorAt(place: Vector3): Floor | null {
    if (!this.at.isDown) return null;
    this.place.width = this.widthFrom(place);
    return this.place;
  }

  /** The place is one vector, which the body's picture reads too. */
  leave(back: Vector3 | null, beta = 0, beam = 1): void {
    this.place.middle.copy(this.home);
    if (back) this.place.middle.add(back);
    this.move(beta, beam);
  }

  update(camera: PerspectiveCamera, time: number, dt: number): void {
    this.world?.update({ camera, time, sun: this.sun, sunColor: TUNING.sun.color });
    this.hole?.update({ camera, time, dt });
  }

  /** Just before the main pass, after the same call of the layers. Only a hole has work here. */
  prepare(layers: readonly CruiseLayer[], camera: PerspectiveCamera): void {
    this.hole?.prepare(layers, camera);
  }

  /** The light of the gas on the ship. */
  lightOn(ship: Vector3): LightInfo | undefined {
    if (!this.hole) return undefined;
    const { color, most, width } = TUNING.glow;
    const share = Math.min(1, this.widthFrom(ship) / width);
    return {
      ...{ position: this.place.middle, color, radius: this.at.radius },
      intensity: most * share * share,
    };
  }

  dispose(): void {
    this.world?.dispose();
    this.hole?.dispose();
  }

  private widthFrom(place: Vector3): number {
    const { middle, radius } = this.place;
    const angle = this.hole ? shadowAngle : halfAngle;
    return 2 * angle(place.distanceTo(middle), radius, this.reach);
  }
}
