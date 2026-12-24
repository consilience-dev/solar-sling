import { Vector3 } from 'three';
import type { Rng } from '@/contracts';
import { makeRng } from '@/core/prng';
import { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import { Instances } from '../cruise/marks';
import type { LandmarkStar } from './landmark';
import { isFlowing, WISP_LAYOUT, type WispMesh, wispMesh } from './mist';

type FlightMist = momentum.FlightMist;

/**
 * Gas that goes somewhere. Its wisps and sparks are carried by the very flow that pulls at the ship, so they
 * show where a lane runs and how fast. Unlike still mist they fill the whole course and are seen from afar.
 */
const TUNING = {
  /** For each body of gas. */
  wisps: { count: 420, half: [32, 70], wide: 0.2, light: [0.2, 0.55], comet: 0.7, bend: 0.05 },
  /** A spark is as long as the way that the gas goes in so many seconds. */
  sparks: { count: 300, seconds: 0.09, wide: 0.05, light: [0.5, 1.5], comet: 1, bend: 0 },
  /** Seconds that one lives before it appears elsewhere, and its share of that to come and to go. */
  life: [4, 9],
  ease: 0.2,
  /** Wisps thin out round the ship, cu. */
  clear: { gone: 30, full: 110 },
  /** How much thinner than the gas itself the picture is at its skin. */
  skin: 0.9,
  /** Each wisp asks the other bodies of gas round it once in so many frames. All of them every frame was too dear. */
  asks: 6,
  /** How warm the star's light makes the gas: at 1 radius from its middle it would be this many times full. */
  warmth: 5,
} as const;

interface Drop {
  mist: FlightMist;
  /** The other bodies of gas that `mist` may overlap. */
  others: readonly FlightMist[];
  /** What those do where it is: their thicknesses together, and the sum of each one's flow times its thickness. */
  more: number;
  push: momentum.Dir;
  kind: typeof TUNING.wisps | typeof TUNING.sparks;
  at: momentum.FlightPickup;
  age: number;
  life: number;
  light: number;
  half: number;
  phase: number;
}

/** Any place in a body of gas, all equally likely. */
export function placeIn({ disc, tube }: FlightMist, rng: Rng): momentum.FlightPickup {
  const turn = rng.range(0, 2 * Math.PI);
  const way = new Vector3(0, 0, 1);
  const from = new Vector3();
  let out = 0;
  if (disc) {
    const { inner, outer, half, normal } = disc;
    way.set(normal[0], normal[1], normal[2]);
    const high = rng.range(-half, half) * TUNING.skin;
    from.copy(disc as unknown as Vector3).addScaledVector(way, high);
    out = Math.sqrt(rng.range(inner * inner, outer * outer));
  } else if (tube) {
    const points = tube.line.map(({ x, y, z }) => new Vector3(x, y, z));
    const long = points.slice(1).map((p, i) => p.distanceTo(points[i]!));
    let left = rng.range(
      0,
      long.reduce((a, b) => a + b, 0),
    );
    let i = 0;
    while (i < long.length - 1 && left > long[i]!) left -= long[i++]!;
    from.copy(points[i]!);
    if (long.length > 0) {
      way
        .copy(points[i + 1]!)
        .sub(from)
        .normalize();
      from.addScaledVector(way, left);
    }
    out = tube.radius * TUNING.skin * Math.sqrt(rng.range(0, 1));
  }
  const a = new Vector3(0, 1, 0);
  if (Math.abs(way.y) > 0.9) a.set(1, 0, 0);
  a.cross(way).normalize();
  const b = way.cross(a);
  from.addScaledVector(a, out * Math.cos(turn)).addScaledVector(b, out * Math.sin(turn));
  return { x: from.x, y: from.y, z: from.z };
}

/** A box round all of its gas: middle and half size on each axis. One without tube or disc has no end. */
function boxOf({ disc, tube, edge }: FlightMist): { middle: number[]; half: number[] } {
  const points = disc ? [disc] : (tube?.line ?? []);
  const out = disc ? disc.outer + disc.half : tube ? tube.radius : Number.POSITIVE_INFINITY;
  const sides = (['x', 'y', 'z'] as const).map((axis) => {
    const all = points.map((p) => p[axis]);
    return all.length > 0 ? [Math.min(...all), Math.max(...all)] : [0, 0];
  }) as [number, number][];
  return {
    middle: sides.map(([from, to]) => (from + to) / 2),
    half: sides.map(([from, to]) => (to - from) / 2 + out + edge),
  };
}

/** Those that may overlap one of them, so that a wisp need not ask every body of gas on the course. */
export function neighboursOf(mist: FlightMist, all: readonly FlightMist[]): FlightMist[] {
  const a = boxOf(mist);
  return all.filter((other) => {
    if (other === mist) return false;
    const b = boxOf(other);
    return a.middle.every((m, i) => Math.abs(m - b.middle[i]!) < a.half[i]! + b.half[i]!);
  });
}

export class FlowingGas {
  readonly object: WispMesh;
  private readonly drops: Drop[] = [];
  private readonly pool: Instances;
  private readonly rng: Rng;
  private frame = 0;
  private readonly place = new Vector3();
  private readonly flow: momentum.Dir = [0, 0, 0];
  private readonly other: momentum.Dir = [0, 0, 0];

  constructor(
    ctx: RenderContext,
    leg: momentum.FlightLeg,
    private readonly star: Pick<LandmarkStar, 'gas' | 'lightAt'> | null = null,
  ) {
    this.rng = makeRng(leg.seed).fork('flowing-gas');
    for (const mist of leg.mist?.filter(isFlowing) ?? []) {
      const others = neighboursOf(mist, leg.mist!);
      for (const kind of [TUNING.wisps, TUNING.sparks])
        for (let i = 0; i < kind.count; i++) {
          const at = { x: 0, y: 0, z: 0 };
          const push: momentum.Dir = [0, 0, 0];
          const drop = {
            mist,
            others,
            more: -1,
            push,
            kind,
            at,
            age: 0,
            life: 0,
            light: 0,
            half: 0,
            phase: 0,
          };
          this.begin(drop);
          drop.age = this.rng.range(0, drop.life);
          this.drops.push(drop);
        }
    }
    this.object = wispMesh(ctx, 'flowing-gas');
    if (star?.gas) this.object.material.uniforms.uWarm!.value = star.gas;
    this.pool = new Instances(this.object.geometry, Math.max(1, this.drops.length), WISP_LAYOUT);
  }

  private begin(drop: Drop): void {
    const { rng } = this;
    const { kind, mist } = drop;
    Object.assign(drop.at, placeIn(mist, rng));
    drop.age = 0;
    drop.more = -1;
    drop.life = rng.range(...TUNING.life);
    drop.light = rng.range(kind.light[0], kind.light[1]);
    drop.half = 'half' in kind ? rng.range(kind.half[0], kind.half[1]) : 0;
    drop.phase = rng.range(0, 2 * Math.PI);
  }

  /**
   * Where bodies of gas overlap a ship feels one flow, their mean by thickness as in `momentum.gasAt`, and so all wisps
   * there follow it. `thick` is that of the drop's own gas. Fills `flow` and returns the thickness of all together.
   */
  private mix(drop: Drop, thick: number, asks: boolean): number {
    const { flow, other } = this;
    const { mist, others, at, push } = drop;
    if (asks || drop.more < 0) {
      drop.more = 0;
      push.fill(0);
      for (const m of others) {
        const more = momentum.thicknessAt(m, at);
        if (more === 0) continue;
        drop.more += more;
        momentum.flowAt(m, at, other);
        for (let i = 0; i < 3; i++) push[i] = push[i]! + other[i]! * more;
      }
    }
    momentum.flowAt(mist, at, flow);
    const sum = thick + drop.more;
    if (drop.more > 0) for (let i = 0; i < 3; i++) flow[i] = (flow[i]! * thick + push[i]!) / sum;
    return sum;
  }

  update(ship: Vector3, dt: number): void {
    const { pool, place, flow, star } = this;
    const { ease, clear, warmth: warm } = TUNING;
    pool.count = 0;
    this.frame = (this.frame + 1) % TUNING.asks;
    for (const [k, drop] of this.drops.entries()) {
      const { mist, kind, at } = drop;
      drop.age += dt;
      let thick = momentum.thicknessAt(mist, at);
      if (drop.age > drop.life || thick === 0) {
        this.begin(drop);
        thick = momentum.thicknessAt(mist, at);
      }
      const sum = this.mix(drop, thick, k % TUNING.asks === this.frame);
      const speed = Math.hypot(flow[0], flow[1], flow[2]);
      if (speed === 0) continue;
      at.x += flow[0] * dt;
      at.y += flow[1] * dt;
      at.z += flow[2] * dt;
      place.set(at.x, at.y, -at.z);
      const { age, life, phase } = drop;
      let light =
        // Two bodies of gas in one place are not twice as bright.
        ((drop.light * thick * thick) / Math.max(sum, 1e-6)) *
        Math.min(1, age / (ease * life), (life - age) / (ease * life));
      if (kind === TUNING.wisps) {
        const away = place.distanceTo(ship);
        light *= Math.min(1, Math.max(0, (away - clear.gone) / (clear.full - clear.gone)));
      }
      if (light < 0.01) continue;
      const i = pool.next();
      const half = 'seconds' in kind ? speed * kind.seconds : drop.half;
      pool.array(0).set([place.x, place.y, place.z, half], i * 4);
      pool.array(1).set([flow[0] / speed, flow[1] / speed, -flow[2] / speed, light], i * 4);
      const warmth = Math.min(1, warm * (star?.lightAt(place) ?? 0));
      pool.array(2).set([phase, kind.bend, kind.comet, warmth], i * 4);
      pool.array(3)[i] = kind.wide;
    }
    pool.upload();
    this.object.visible = pool.count > 0;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
