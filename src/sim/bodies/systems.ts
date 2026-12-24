import { TAU } from '@/core/dmath';
import type { Dir } from '../flight/index';
import { addMoves, type Orbit } from '../map/index';
import { bodyOf } from './catalogue';
import { degrees, dwarfRadius, lobeOf, orbitApart, orbitSeconds, surfacePull } from './laws';
import type { Body, BodySystem, Node, Pair, Scale } from './types';

/** A body of a system with the way it goes, in cu and seconds of the flight. */
export interface Placed {
  body: Body;
  /** cu. */
  radius: number;
  /** They add up, from the widest to its own. */
  orbits: Orbit[];
}

/** The two of a pair, for what they do to each other: only bodies, not pairs of pairs. */
export interface Couple {
  /** Indexes among the placed bodies. */
  first: number;
  second: number;
  /** cu. */
  apart: number;
  stretch: number;
  normal: Dir;
  /** s. */
  seconds: number;
}

export interface Layout {
  bodies: Placed[];
  couples: Couple[];
}

const isPair = (node: Node): node is Pair => 'pair' in node;
export const massOf = (node: Node): number =>
  isPair(node) ? massOf(node.pair[0]) + massOf(node.pair[1]) : node.mass;

const dot = (a: Readonly<Dir>, b: Readonly<Dir>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Readonly<Dir>, b: Readonly<Dir>): Dir => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** Adding 0 turns -0 into 0, which text cannot hold. */
const times = (a: Readonly<Dir>, by: number): Dir => [a[0] * by + 0, a[1] * by + 0, a[2] * by + 0];
const unit = (a: Readonly<Dir>): Dir => times(a, 1 / Math.sqrt(dot(a, a)));

/** Any direction square to a unit vector, the nearer to `toward` the better. */
function squareTo(n: Dir, toward: Readonly<Dir>): Dir {
  const along = dot(toward, n);
  const v: Dir = [toward[0] - n[0] * along, toward[1] - n[1] * along, toward[2] - n[2] * along];
  if (dot(v, v) > 1e-6) return unit(v);
  return unit(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
}

/** Where everything of a system goes. Each pair moves as if whatever it goes round were one thing, as moons do. */
export function layOut({ bodies: root, scale }: BodySystem): Layout {
  const { km, pace } = scale;
  const bodies: Placed[] = [];
  const couples: Couple[] = [];
  const add = (node: Node, orbits: Orbit[]): number | null => {
    if (!isPair(node)) {
      bodies.push({ body: node, radius: node.radius / km, orbits });
      return bodies.length - 1;
    }
    const { pair, stretch = 0, start = 0 } = node;
    const masses = pair.map(massOf) as [number, number];
    const all = masses[0] + masses[1];
    const seconds = orbitSeconds(all, node.apart) / pace;
    const normal = unit(node.normal ?? [0, 1, 0]);
    const toward = squareTo(normal, node.toward ?? [1, 0, 0]);
    const aside = cross(normal, toward);
    const half = node.apart / km;
    const wide = half * Math.sqrt(1 - stretch * stretch);
    const way = (share: number): Orbit => ({
      long: times(toward, half * share),
      wide: times(aside, wide * share),
      ...{ stretch, seconds, start },
    });
    const first = add(pair[0], [...orbits, way(-masses[1] / all)]);
    const second = add(pair[1], [...orbits, way(masses[0] / all)]);
    if (first !== null && second !== null) {
      couples.push({ first, second, apart: half, stretch, normal, seconds });
    }
    return null;
  };
  add(root, []);
  return { bodies, couples };
}

/** Where a body is, seen from the middle of its system, cu. */
export const whereAt = (placed: Pick<Placed, 'orbits'>, t: number): Dir =>
  addMoves(placed, t, [0, 0, 0]);

/**
 * The scale at which a body is so large, cu, and pulls so hard at its surface, cu/s². This is how anything from a pulsar
 * to a supergiant is brought to the size of a ship's flight: only the clock and the ruler change, for the whole system.
 */
export function scaleFor(body: Pick<Body, 'mass' | 'radius'>, radius: number, pull: number): Scale {
  const km = body.radius / radius;
  return { km, pace: Math.sqrt((pull * km) / surfacePull(body)) };
}

/** A star and what goes round it, from the inside out, each `[what, how far, km]` and more of its orbit if need be. */
export function around(middle: Node, ...rest: [node: Node, apart: number, more?: Partial<Pair>][]) {
  return rest.reduce<Node>((inner, [node, apart, more]) => {
    return { ...more, pair: [inner, node], apart };
  }, middle);
}

const TRUE: Scale = { km: 25, pace: 1 };
const DAY = 86_400;

/**
 * Two white dwarfs that go round each other every 321.5 s, the quickest pair known: HM Cancri. The light one is swollen
 * and full to the brim, and its gas falls straight on the heavy one.
 */
export function whiteDwarfPair(): BodySystem {
  const heavy = { mass: 0.55, radius: dwarfRadius(0.55), kelvin: 32_000 };
  const apart = orbitApart(heavy.mass + 0.27, 321.5);
  const light = { mass: 0.27, radius: apart * lobeOf(0.27 / heavy.mass), kelvin: 18_000 };
  return {
    ...{ id: 'white-dwarf-pair', version: 1, scale: TRUE, charge: 2.7 },
    bodies: {
      pair: [
        bodyOf('white-dwarf', 'heavy', { ...heavy, seed: 7 }),
        bodyOf('white-dwarf', 'light', { ...light, seed: 21 }),
      ],
      apart,
    },
  };
}

/** A blue star that a second one, so close that both are egg-shaped, pulls gas from: Beta Lyrae. */
export function touchingStars(): BodySystem {
  const [mass, other] = [2.97, 13.16];
  const giver: Body = {
    ...bodyOf('white-star', 'giver'),
    ...{ mass, radius: 15.2 * 695_700, kelvin: 13_300, seed: 3 },
  };
  const taker: Body = {
    ...bodyOf('white-star', 'taker'),
    ...{ mass: other, radius: 6 * 695_700, kelvin: 30_000, seed: 9 },
  };
  return {
    ...{ id: 'touching-stars', version: 1, charge: 0.00002 },
    scale: scaleFor(giver, 600, 60),
    bodies: { pair: [giver, taker], apart: orbitApart(mass + other, 12.94 * DAY) },
  };
}

/** Two yellow stars so close that they share one skin, and go round in eight hours: W Ursae Majoris. */
export function sharedSkin(): BodySystem {
  const [mass, other] = [1.14, 0.55];
  const apart = orbitApart(mass + other, 0.3336 * DAY);
  const one = (id: string, own: number, rest: number, kelvin: number, seed: number) =>
    bodyOf('yellow-star', id, { mass: own, radius: apart * lobeOf(own / rest), kelvin, seed });
  const large = one('large', mass, other, 5950, 5);
  return {
    ...{ id: 'shared-skin', version: 1, charge: 0.002 },
    scale: scaleFor(large, 800, 70),
    bodies: { pair: [large, one('small', other, mass, 6150, 8)], apart },
  };
}

/** A red giant and a white dwarf that feeds on it: a nova in waiting, like T Coronae Borealis. */
export function redGiantAndDwarf(): BodySystem {
  const [mass, other] = [1.12, 1.37];
  const giant = bodyOf('red-giant', 'giant', { mass, radius: 75 * 695_700, kelvin: 3600 });
  return {
    ...{ id: 'red-giant-and-dwarf', version: 1, charge: 0.0004 },
    scale: scaleFor(giant, 900, 45),
    bodies: {
      pair: [
        giant,
        bodyOf('white-dwarf', 'dwarf', {
          ...{ mass: other, radius: dwarfRadius(other), kelvin: 100_000 },
        }),
      ],
      apart: orbitApart(mass + other, 227.6 * DAY),
    },
  };
}

/**
 * Two black holes about to merge, after the pair whose waves were the first ever heard, GW150914, some rounds before they
 * met. The heavier one has the wider gas.
 */
export function blackHolePair(): BodySystem {
  const axis: Dir = unit([0.35, 0.9, 0.2]);
  const gas = (type: 'feeding-black-hole', id: string, mass: number, seed: number): Body => {
    const base = bodyOf(type, id);
    const by = mass / base.mass;
    return {
      ...base,
      ...{ mass, seed, radius: base.radius * by, spin: { axis, share: 0.95 } },
      disc: { inner: base.disc!.inner * by, outer: base.disc!.inner * by * 3.2, kelvin: 12_000 },
    };
  };
  const heavy = gas('feeding-black-hole', 'heavy', 36, 4);
  const light = gas('feeding-black-hole', 'light', 29, 12);
  return {
    ...{ id: 'black-hole-pair', version: 1 },
    scale: scaleFor(heavy, 160, 900),
    bodies: { pair: [heavy, light], apart: heavy.radius * 22, normal: axis },
  };
}

/** An orange star and a red one with a giant planet round both, as Kepler-16 has. */
export function twoSuns(): BodySystem {
  const a = bodyOf('yellow-star', 'a', { mass: 0.69, radius: 0.65 * 695_700, kelvin: 4450 });
  const b = bodyOf('red-dwarf', 'b', { mass: 0.2, radius: 0.226 * 695_700, kelvin: 3300 });
  const inner: Pair = { pair: [a, b], apart: 33_500_000, stretch: 0.16 };
  const planet = bodyOf('gas-giant', 'planet', { mass: 0.000318, radius: 53_900 });
  return {
    ...{ id: 'two-suns', version: 1, charge: 0.02 },
    scale: scaleFor(a, 240, 60),
    bodies: around(inner, [planet, 105_500_000, { normal: unit([degrees(2), 1, 0]) }]),
  };
}

export const SYSTEMS = {
  'white-dwarf-pair': whiteDwarfPair,
  'touching-stars': touchingStars,
  'shared-skin': sharedSkin,
  'red-giant-and-dwarf': redGiantAndDwarf,
  'black-hole-pair': blackHolePair,
  'two-suns': twoSuns,
} as const;

/** Rounds of the flight's clock per second, for whoever draws a body that spins. */
export const spinRate = ({ spin }: Body, { pace }: Scale): number =>
  spin?.seconds ? (TAU * pace) / spin.seconds : 0;
