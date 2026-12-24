import { Color, type PerspectiveCamera, Vector3 } from 'three';
import type { bodies, momentum } from '@/sim';
import type { SystemView } from '../celestial/system-view';
import type { LightInfo, RenderContext } from '../core/types';
import type { CruiseLayer } from '../cruise/layers';

/**
 * A course round several bodies that move: two white dwarfs, a star and a black hole. How each of them looks is in
 * `../celestial`, which is fetched only for a course that has a system.
 */
const TUNING = {
  /** The gas of a course shines in the colour of the light that falls on it, but no deeper than this. */
  pale: 0.45,
};

/** What a course says of its system. `rocks` are its bodies in `leg.rocks`, one for each, in their order. */
export interface LegSystem {
  system: bodies.BodySystem;
  /** Where its middle is, in the axes of the leg. */
  at: momentum.FlightPickup;
  /** The first of its rocks. The others follow. */
  firstRock: number;
}

export const systemOf = (leg: momentum.FlightLeg): LegSystem | null =>
  (leg as { system?: LegSystem }).system ?? null;

const isPair = (node: bodies.Node): node is bodies.Pair => 'pair' in node;
const bodiesIn = (node: bodies.Node): bodies.Body[] =>
  isPair(node) ? node.pair.flatMap(bodiesIn) : [node];

/** What a pilot reads beside a body. */
const NAMES: Partial<Record<bodies.BodyKind, string>> = {
  ...{ blackHole: 'BLACK HOLE', planet: 'PLANET', moon: 'MOON' },
};

/** The name of a rock that is a body of the course's system, or a part of one. */
export function systemName(leg: momentum.FlightLeg, rock: number): string | null {
  const own = systemOf(leg);
  const body = own && bodiesIn(own.system.bodies)[(leg.rocks[rock]?.of ?? rock) - own.firstRock];
  return body ? (NAMES[body.kind] ?? 'STAR') : null;
}

/**
 * The rocks of a course that are the bodies of its system, which have pictures of their own, and the parts of those that are
 * drawn out.
 */
export function systemRocks(leg: momentum.FlightLeg): number[] {
  const own = systemOf(leg);
  if (!own) return [];
  const whole = bodiesIn(own.system.bodies).map((_, i) => own.firstRock + i);
  const parts = leg.rocks.flatMap(({ of }, i) =>
    of !== undefined && whole.includes(of) ? [i] : [],
  );
  return [...whole, ...parts];
}

export class LandmarkSystem {
  /** Of the brightest body, for the gas of the course. */
  readonly gas: Color;
  readonly middle: Vector3;

  private constructor(private readonly view: SystemView) {
    this.middle = new Vector3();
    for (const { position } of view.members)
      this.middle.addScaledVector(position, 1 / view.members.length);
    const [light] = view.lightsOn(this.middle);
    this.gas = new Color(1, 1, 1);
    if (light) {
      const { r, g, b } = light.color;
      const most = Math.max(r, g, b, 1e-3);
      this.gas.setRGB(r / most, g / most, b / most).lerp(new Color(1, 1, 1), TUNING.pale);
    }
  }

  static async load(ctx: RenderContext, { system, at }: LegSystem): Promise<LandmarkSystem> {
    const { SystemView } = await import('../celestial/system-view');
    return new LandmarkSystem(await SystemView.load(ctx, system, new Vector3(at.x, at.y, -at.z)));
  }

  get object() {
    return this.view.object;
  }

  /** `time` is the clock of the course, by which its rocks and pulls move too. */
  update(camera: PerspectiveCamera, time: number, dt: number): void {
    this.view.update({ camera, time, dt });
  }

  /** Moves a place that is inside one of its stars at that time out to so many cu over the skin that is drawn. */
  keepOut(place: Vector3, time: number, clear: number): void {
    this.view.keepOut(place, time, clear);
  }

  prepare(layers: readonly CruiseLayer[], camera: PerspectiveCamera): void {
    this.view.prepare(layers, camera);
  }

  /** The light of every body on the ship, the strongest first. */
  lightsOn(ship: Vector3): LightInfo[] {
    return this.view.lightsOn(ship);
  }

  /** How strongly the light of the bodies that shine falls on a place, 0 to 1. */
  lightAt(place: Vector3): number {
    let light = 0;
    for (const { body, radius, position } of this.view.members)
      if (body.kelvin) light += (radius * radius) / place.distanceToSquared(position);
    return Math.min(1, light);
  }

  dispose(): void {
    this.view.dispose();
  }
}
