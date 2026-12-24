import { Group, type PerspectiveCamera, Vector3 } from 'three';
import { bodies } from '@/sim';
import { pushOut } from '../core/push-out';
import type { LightInfo, RenderContext } from '../core/types';
import type { CruiseLayer } from '../cruise/layers';
import type { Look, Member, Part, Partners, SkyFrame } from './types';

/**
 * Every folder of `looks` is fetched by itself and only when a system has such a body, so that nobody downloads a black
 * hole for a map without one.
 */
const LOOKS = {
  star: () => import('./looks/star'),
  stream: () => import('./looks/stream'),
  planet: () => import('./looks/planet'),
  neutronStar: () => import('./looks/neutron-star'),
  blackHole: () => import('./looks/black-hole'),
  blackHolePair: () => import('./looks/black-hole-pair'),
} satisfies Record<string, () => Promise<{ default: Look }>>;
type LookId = keyof typeof LOOKS;

const LOOK_OF: Record<bodies.BodyKind, LookId> = {
  ...{ star: 'star', whiteDwarf: 'star', brownDwarf: 'star' },
  ...{ neutronStar: 'neutronStar', blackHole: 'blackHole', planet: 'planet', moon: 'planet' },
};

const TUNING = {
  /** A star fills its share of a pair to at least so much before its gas flows over to the other. */
  full: 0.97,
  /** Two holes farther apart than so many of their horizons are drawn each by itself. */
  holesTogether: 80,
  still: [0, 1, 0] as [number, number, number],
};

interface Plan {
  look: LookId;
  members: number[];
  couple: bodies.Couple | null;
}

/** Which looks a system needs, and which of its bodies each of them draws. */
export function planOf(system: bodies.BodySystem): { layout: bodies.Layout; plans: Plan[] } {
  const layout = bodies.layOut(system);
  const { bodies: all, couples } = layout;
  const done = new Set<number>();
  const plans: Plan[] = [];
  for (const couple of couples) {
    const both = [couple.first, couple.second];
    const [a, b] = both.map((i) => all[i]!) as [bodies.Placed, bodies.Placed];
    const isHoles = a.body.kind === 'blackHole' && b.body.kind === 'blackHole';
    if (isHoles && couple.apart < TUNING.holesTogether * (a.radius + b.radius)) {
      plans.push({ look: 'blackHolePair', members: both, couple });
      for (const i of both) done.add(i);
      continue;
    }
    for (const [i, k] of [both, [...both].reverse()] as [number, number][]) {
      const [own, other] = [all[i]!, all[k]!];
      if (LOOK_OF[own.body.kind] !== 'star') continue;
      plans.push({ look: 'star', members: [i, k], couple });
      done.add(i);
      const room = couple.apart * bodies.lobeOf(own.body.mass / other.body.mass);
      const isFull = couple.stretch === 0 && own.radius >= TUNING.full * room;
      const others = couple.apart * bodies.lobeOf(other.body.mass / own.body.mass);
      // Two that are both full share one skin, and nothing falls.
      if (isFull && other.radius < TUNING.full * others)
        plans.push({ look: 'stream', members: [i, k], couple });
    }
  }
  const lights = all.map((b, i) => [bodies.lightOf(b.body), i] as const);
  const sun = lights.reduce((most, one) => (one[0] > most[0] ? one : most), [0, -1] as const)[1];
  all.forEach(({ body }, i) => {
    if (done.has(i)) return;
    const look = LOOK_OF[body.kind];
    plans.push({ look, members: look === 'planet' && sun >= 0 ? [i, sun] : [i], couple: null });
  });
  return { layout, plans };
}

/** Sim axes to those of the picture: z runs the other way. */
const place = ([x, y, z]: Readonly<bodies.Pair['normal'] & object>, out: Vector3) =>
  out.set(x, y, -z);
/** An axis to turn about, by the right hand, comes out of that mirror the other way round. */
const turnAxis = ([x, y, z]: Readonly<bodies.Pair['normal'] & object>) =>
  new Vector3(-x, -y, z).normalize();

/** Draws all bodies of a system. `load` fetches what it needs, and nothing else. */
export class SystemView {
  readonly object = new Group();
  private readonly parts: Part[] = [];
  private readonly balls: { star: Member; part: Part }[] = [];
  /** What falls on a star, and the star. */
  private readonly strikes: [from: Part, to: Part][] = [];
  private readonly way = new Vector3();
  private constructor(
    private readonly layout: bodies.Layout,
    readonly members: readonly Member[],
    private readonly couples: Partners[],
    private readonly at: Vector3,
  ) {
    this.object.name = 'system';
  }

  static async load(
    ctx: RenderContext,
    system: bodies.BodySystem,
    /** Where its middle is, in the world of the picture. */
    at = new Vector3(),
  ): Promise<SystemView> {
    const { layout, plans } = planOf(system);
    const members = layout.bodies.map(({ body, radius }): Member => {
      const axis = turnAxis(body.spin?.axis ?? TUNING.still);
      const turn = bodies.spinRate(body, system.scale);
      return { body, radius, position: new Vector3(), axis, turn };
    });
    const partners = new Map<bodies.Couple, Partners>();
    for (const couple of layout.couples) {
      const { apart, stretch, seconds, first, second, normal } = couple;
      partners.set(couple, {
        ...{ first: members[first]!, second: members[second]!, middle: new Vector3() },
        ...{ normal: turnAxis(normal), apart, stretch, seconds },
      });
    }
    const looks = await Promise.all(plans.map(({ look }) => LOOKS[look]()));
    // They stand where they are hit and in their own colours, however fast the stream of a course is.
    const shared = { ...ctx.shared, uRelBeta: { value: 0 }, uRelGamma: { value: 1 } };
    const own = { ...ctx, shared };
    const view = new SystemView(layout, members, [...partners.values()], at.clone());
    view.move(0);
    plans.forEach(({ members: which, couple }, i) => {
      const some = which.map((k) => members[k]!);
      const part = looks[i]!.default.make(own, some, couple ? partners.get(couple)! : null);
      view.parts.push(part);
      if (plans[i]!.look === 'star') view.balls.push({ star: some[0]!, part });
      view.object.add(part.object);
    });
    plans.forEach(({ members: [, taker] }, i) => {
      const struck = plans.findIndex(
        ({ look, members: [own] }) => look === 'star' && own === taker,
      );
      if (view.parts[i]!.hits && struck >= 0)
        view.strikes.push([view.parts[i]!, view.parts[struck]!]);
    });
    return view;
  }

  private move(time: number): void {
    this.members.forEach((member, i) => {
      place(bodies.whereAt(this.layout.bodies[i]!, time), member.position).add(this.at);
    });
    for (const { first, second, middle } of this.couples) {
      const [a, b] = [first.body.mass, second.body.mass];
      middle.copy(first.position).multiplyScalar(a / (a + b));
      middle.addScaledVector(second.position, b / (a + b));
    }
  }

  /** After the camera has moved. */
  update(frame: SkyFrame): void {
    this.move(frame.time);
    for (const part of this.parts) part.update(frame);
    for (const [from, to] of this.strikes) to.strike?.(from.hits!(this.way));
  }

  /** Moves a place that is inside a star, as it is drawn at that time, out to so many cu over its skin. */
  keepOut(place: Vector3, time: number, clear: number): void {
    this.move(time);
    for (const { star, part } of this.balls) {
      const least = (part.surfaceTo?.(place) ?? star.radius) + clear;
      pushOut(place, star.position, least);
    }
  }

  prepare(layers: readonly CruiseLayer[], camera: PerspectiveCamera): void {
    for (const part of this.parts) part.prepare?.(layers, camera);
  }

  /** The light of every body on a ship, the strongest first. */
  lightsOn(ship: Vector3): LightInfo[] {
    return this.parts
      .flatMap((part) => part.lightOn(ship))
      .sort((a, b) => b.intensity - a.intensity);
  }

  dispose(): void {
    for (const part of this.parts) part.dispose();
    this.object.removeFromParent();
  }
}
