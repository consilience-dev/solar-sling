import { SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, lerp, sin, TAU } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import { momentum } from '@/sim';
import { GIANT_REACH, type Giant, type GiantKind, giantRocks } from './giants';
import type { TrackOptions } from './options';

type FlightRock = momentum.FlightRock;
type Rng = ReturnType<typeof makeRng>;
type Span = readonly [number, number];

interface Vec {
  x: number;
  y: number;
  z: number;
}

/** Section 5 of the feel spec for flight in true 3D. Lengths in cu, times in s. */
const TUNING = {
  /** Rings lie in here, nearer a cube than a tube. A ship enters at the origin, along z. */
  space: { x: [-950, 950] as Span, y: [-700, 700] as Span, z: [0, 2400] as Span },
  /** The edges are this far outside the rings and the start. */
  edge: 550,
  rings: {
    apart: [600, 880] as Span,
    /** Turn from one stretch to the next, degrees. A gentle map has smaller ones and no hairpin. */
    turn: [32, 88] as Span,
    gentle: [32, 58] as Span,
    hairpin: [122, 150] as Span,
    /** The rings at which the hairpin can be, counted from 0. */
    hairpinAt: [1, 4] as Span,
    /** At least one stretch climbs or dives this steeply: the sine of 45 degrees, and a little. */
    climb: 0.72,
    /** Along every axis some ring lies at least this share of a stretch behind the one before. */
    back: 0.15,
    axes: 300,
    /** Tighter and tighter. The first one is a gift: a ship that only coasts passes through it. */
    radii: [70, 65, 60, 55, 50, 45],
    firstAt: [600, 700] as Span,
    firstOff: [15, 35] as Span,
    /** No ring comes this near the way between two others. */
    clear: 330,
  },
  destinationRadius: 110,
  /** Layouts tried before the turns count as impossible. */
  layouts: 4000,

  /**
   * The line: how an unhurried pilot flies it. It enters at the entry speed, thinks for a moment at every ring, and
   * then pushes until it flies straight at the next one.
   */
  line: { speed: 160, thrust: 100, delay: 0.35, step: 1 / 30, off: 0.6, seconds: 60 },
  /** Par, as a share of the time the line takes. A careful pilot takes a hundredth more than the line. */
  par: 1.26,
  /** The same where mist fills the map: it slows a careful pilot too. */
  parInMist: 1.64,
  /**
   * For a ship with a keel. Mist holds a ship to a speed, and this thin it leaves the engine something to win. A
   * first-timer without a keel would be lost in it. Par is the engine pilot's time and a quarter more, again as a
   * share of the line's time.
   */
  keel: { drag: 0.45, par: 0.87, parGentle: 0.81, parInMist: 1.03 },
  /**
   * The first three courses. The gas thins from one to the next, so that a pilot who has never flown and never lets
   * go of the engine is not at full speed all at once. `drag` holds the ship to about 120 / drag, cu/s. A ship with a
   * keel can turn at the speed that a thinner mist allows, and its par is a quarter over the engine pilot's time, s.
   * A ship without a keel is for pilots who know it. It has the thickest mist on the first and none after that.
   */
  freeDrag: 0.8,
  ladder: [
    { seed: 1, isGentle: true, keel: { drag: 0.36, par: 31 } },
    { seed: 2, isGentle: false, keel: { drag: 0.33, par: 34 } },
  ],
  /**
   * On the third course a pilot who never lets go of the engine swings wide between rings 5 and 6, and met the same
   * standing rock there on every flight. For a ship with a keel, standing rocks keep this far off that place.
   */
  wide: { x: 184, y: 524, z: 441, room: 45 },
  /**
   * Rings in the open on a map with mist, each in the middle of a clear hole in it. They stand beside the line and
   * face along it, so far off that the hole does not touch the line: leaving the mist is a choice.
   */
  bonus: {
    count: [1, 2] as Span,
    radius: 60,
    hole: 190,
    out: [330, 420] as Span,
    at: [0.3, 0.7] as Span,
    /** Distance from the line and from other rings, and room without rocks round the ring. */
    offLine: 310,
    offRings: 380,
    rockFree: 90,
  },
  /**
   * Free of standing rocks: this many radii of the next ring round the line and round the straight way there, and
   * so many cu just after a ring, where everybody turns.
   */
  lane: { radii: 1.5, afterRing: 110, seconds: 1.4 },

  /** Lights stand along the axis of every ring this far out on both sides. No standing rock hides them. */
  approach: { length: 300, room: 12 },

  /** A belt of big rocks across every stretch but the first, square to the line, with the lane through it. */
  belt: {
    at: [0.45, 0.65] as Span,
    depth: 420,
    reach: 330,
    count: 20,
    radius: [34, 74] as Span,
    room: 14,
    spread: 5,
  },
  /** Rocks that swing to and fro across the line, slowly enough to be read. */
  swingers: {
    /** On each stretch after the first. */
    count: 1,
    at: [0.34, 0.8] as Span,
    radius: [20, 32] as Span,
    out: [95, 150] as Span,
    seconds: [7, 10] as Span,
  },
  /** Moons that circle a ring just outside its opening. */
  moons: { count: 2, radius: [13, 20] as Span, gap: 14, seconds: [6, 9] as Span },
  /** Big slow rocks on wide circles through the open space, so that no place is safe for ever. */
  wanderers: {
    count: 3,
    radius: [38, 62] as Span,
    out: [130, 260] as Span,
    seconds: [14, 24] as Span,
  },
  /** Rocks all over the volume. They show the pilot how it moves, whichever way it goes. */
  scattered: { count: 120, radius: [16, 70] as Span, room: 40, spread: 4 },

  /** Wisps along the line, one every so many cu, in the middle part of each stretch. */
  wisps: { count: 6, at: [0.08, 0.9] as Span },
  /** Stretches with a boost orb in the gap of their belt. */
  orbs: [2, 4],
  /** Nothing that moves comes this near the way to the first ring: the first seconds are calm. */
  calm: 90,
  /** Free space round rings and pickups. */
  room: 24,
  tries: 40,
  /** One big thing to find the way by, off the line but in sight of most of it. */
  landmark: {
    radius: [150, 210] as Span,
    off: 130,
    tries: 400,
    kinds: ['wreck', 'moon', 'station'] as const,
  },
  /**
   * Very large rocks to find the way by, in sight from the rings but well off the way. They take the place of small
   * ones: of the standing rocks up to `small` cu that lie farther than `far` from the way, every second one goes.
   */
  giants: {
    kinds: ['long', 'split', 'rubble', 'long'] as GiantKind[],
    radius: [130, 230] as Span,
    /** From the way to the surface, and between a giant and any other rock. */
    off: 300,
    room: 30,
    far: 300,
    small: 30,
    /** Places tried for each. */
    tries: 160,
    /**
     * Seen from a ring, one counts as in the picture so far to the side of the way to the next, as cosines, and so near.
     * None stands behind a ring as seen from the one before: this much, as a tangent, is left beside its edge.
     */
    view: [0.72, 0.985] as Span,
    sight: 2600,
    beside: 0.09,
  },
};

const NAMES = ['Vega Vista', 'Port Cinder', 'Halfway Halo', 'Tin Lantern', 'Old Meridian'];

/** All that a flight needs, and what only a ring map has. */
export interface RingMap extends momentum.FlightLeg {
  gates: Ring[];
  destination: Ring & { name: string };
  bounds: momentum.FlightBounds;
  landmark: Landmark;
  /** Very large rocks to find the way by. Their balls are the last of `rocks`. */
  giants: Giant[];
  /** Seconds that a careful flight takes, and a quarter more. */
  par: number;
  /** Length of the line through all rings, cu. */
  lineLength: number;
}
export type Ring = momentum.FlightGate & Required<Pick<momentum.FlightGate, 'normal'>>;

/** It is solid, so it is one of the rocks too: `rocks[rock]`. */
export interface Landmark extends Vec {
  kind: (typeof TUNING.landmark.kinds)[number];
  radius: number;
  rock: number;
}

export interface RingMapOptions extends TrackOptions {
  /** Scales the rocks, 0.5 to 2. Rings, wisps and orbs stay where they are. */
  density?: number;
  /** For the first flight of a run: turns up to 60 degrees and no hairpin. */
  isGentle?: boolean;
  /** False for a map that turns by less than a right angle at every ring, so that nobody has to stop. */
  hasHairpin?: boolean;
  /** Mist fills the map, and one or two bonus rings stand in the open. */
  hasMist?: boolean;
}

/** A moment on the line. */
interface Step extends Vec {
  t: number;
  /** The stretch it belongs to: 0 leads to the first ring. */
  stretch: number;
  /** Since the last ring, s. */
  since: number;
}

/**
 * Six rings on a winding line through open space, for the ship that can go anywhere. The line has a hairpin and a
 * steep climb or dive, and runs along no axis. The same seed and options always give the same map.
 */
export function makeRingMap(seed: number, options: RingMapOptions = {}): RingMap {
  return new Builder(makeRng(derive(seed, 'momentum-rings')), options).build(seed);
}

/** The map for somebody who has never flown: gentle, and full of mist. */
export const makeFirstMap = (
  seed: number,
  density = 1,
  { hasKeel }: TrackOptions = {},
): RingMap => ({
  ...makeRingMap(seed, { density, isGentle: true, hasMist: true, hasKeel }),
  isSafe: true,
});

/**
 * One of the first three courses, from 1. The first is the map for somebody who has never flown. On all of them a hit
 * costs speed and is counted, and never ends the flight.
 */
export function makeLadderMap(
  rung: 1 | 2 | 3,
  { density = 1, hasKeel = false }: Pick<RingMapOptions, 'density' | 'hasKeel'> = {},
): RingMap {
  if (rung === 1) return makeFirstMap(1, density, { hasKeel });
  const { seed, isGentle, keel } = TUNING.ladder[rung - 2]!;
  const map = {
    ...makeRingMap(seed, { density, isGentle, hasHairpin: false, hasKeel }),
    isSafe: true,
  };
  if (!hasKeel) return map;
  const rocks = rung === 3 ? map.rocks.map(offTheWide) : map.rocks;
  return { ...map, rocks, par: keel.par, mist: [{ ...momentum.MIST, drag: keel.drag }] };
}

/** Moves a standing rock straight away from the place that has to stay free, just far enough. */
function offTheWide(rock: FlightRock): FlightRock {
  const { room, ...place } = TUNING.wide;
  const short = room + rock.radius - distance(rock, place);
  if (rock.swing || short <= 0) return rock;
  return { ...rock, ...add(rock, scale(unit(minus(rock, place)), short)) };
}

class Builder {
  private stops: Vec[] = [];
  private gates: Ring[] = [];
  private destination!: Ring;
  private readonly bonus: Ring[] = [];
  private line: Step[] = [];
  private rocks: FlightRock[] = [];
  private readonly wisps: Vec[] = [];
  private readonly orbs: Vec[] = [];

  private landmark!: Landmark;
  private readonly giants: Giant[] = [];
  private readonly density: number;
  private readonly isGentle: boolean;
  private readonly hasMist: boolean;
  private readonly hasHairpin: boolean;
  private readonly hasKeel: boolean;

  constructor(
    private readonly rng: Rng,
    {
      density = 1,
      isGentle = false,
      hasMist = false,
      hasHairpin = !isGentle,
      hasKeel = false,
    }: RingMapOptions,
  ) {
    this.density = density;
    this.isGentle = isGentle;
    this.hasMist = hasMist;
    this.hasHairpin = hasHairpin;
    this.hasKeel = hasKeel;
  }

  build(seed: number): RingMap {
    this.layOut();
    if (this.hasMist) this.placeBonus(this.rng.fork('bonus'));
    this.placePickups();
    this.placeLandmark(this.rng.fork('landmark'));
    // Each kind has its own dice, so a slider that adds one leaves the others where they are.
    for (let i = 1; i < this.stops.length; i++) this.placeBelt(this.rng.fork(`belt${i}`), i);
    this.placeSwingers(this.rng.fork('swingers'));
    this.placeMoons(this.rng.fork('moons'));
    this.placeWanderers(this.rng.fork('wanderers'));
    this.scatter(this.rng.fork('scattered'));
    this.thinOut();
    this.placeGiants(this.rng.fork('giants'));
    const lineLength = this.line
      .slice(1)
      .reduce((sum, p, i) => sum + distance(p, this.line[i]!), 0);
    const { rocks, wisps, orbs, landmark, giants, bonus, hasMist, hasKeel } = this;
    const holes = bonus.map(({ x, y, z }) => ({ x, y, z, radius: TUNING.bonus.hole }));
    const destination = { ...this.destination, name: this.rng.fork('name').pick(NAMES) };
    return {
      seed,
      length: Math.max(...this.stops.map((p) => p.z)),
      rocks,
      wisps,
      orbs,
      // The six come first: they are the course.
      gates: [...this.gates, ...bonus],
      destination,
      ...(hasMist && {
        mist: [{ ...momentum.MIST, drag: hasKeel ? TUNING.keel.drag : TUNING.freeDrag, holes }],
      }),
      bounds: this.bounds,
      landmark,
      giants,
      par: this.line.at(-1)!.t * this.parShare,
      lineLength,
    };
  }

  private get parShare(): number {
    const { par, parInMist, keel } = TUNING;
    if (!this.hasKeel) return this.hasMist ? parInMist : par;
    if (this.hasMist) return keel.parInMist;
    return this.isGentle ? keel.parGentle : keel.par;
  }

  /** Rings and the line through them, tried until an unhurried pilot can fly it. */
  private layOut(): void {
    for (let i = 0; i < TUNING.layouts; i++) {
      const stops = this.tryStops(this.rng.fork(`stops${i}`));
      if (!stops) continue;
      this.stops = stops;
      this.faceRings();
      if (this.drawLine()) return;
    }
    throw new Error('no ring map');
  }

  private tryStops(rng: Rng): Vec[] | null {
    const { rings, space } = TUNING;
    const hairpin = this.hasHairpin ? rng.int(...rings.hairpinAt) : -1;
    const isInside = (p: Vec) => AXIS_NAMES.every((k) => p[k] > space[k][0] && p[k] < space[k][1]);
    const angle = rng.range(0, TAU);
    const off = rng.range(...rings.firstOff);
    const stops: Vec[] = [
      { x: off * cos(angle), y: off * sin(angle), z: rng.range(...rings.firstAt) },
    ];
    let way: Vec = { x: 0, y: 0, z: 1 };
    while (stops.length <= rings.radii.length) {
      const from = stops.at(-1)!;
      const isHairpin = stops.length - 1 === hairpin;
      const turns = isHairpin ? rings.hairpin : this.isGentle ? rings.gentle : rings.turn;
      let next: Vec | null = null;
      for (let k = 0; k < TUNING.tries && !next; k++) {
        const turn = (rng.range(...turns) * TAU) / 360;
        const [side, over] = squareTo(way);
        const round = rng.range(0, TAU);
        const across = add(scale(side, cos(round)), scale(over, sin(round)));
        const to = add(scale(way, cos(turn)), scale(across, sin(turn)));
        const p = add(from, scale(to, rng.range(...rings.apart)));
        const isClear = stops
          .slice(0, -1)
          .every(
            (s, i) =>
              distance(p, s) > rings.clear &&
              toSegment(p, i > 0 ? stops[i - 1]! : ORIGIN, s) > rings.clear &&
              toSegment(s, from, p) > rings.clear,
          );
        if (!isInside(p) || !isClear) continue;
        next = p;
        way = to;
      }
      if (!next) return null;
      stops.push(next);
    }
    return this.isGentle || hasShape(stops) ? stops : null;
  }

  /** A ring faces halfway between the way in and the way out, and the gate at the end the way in. */
  private faceRings(): void {
    const { rings, destinationRadius } = TUNING;
    const faced = this.stops.map((p, i): Ring => {
      const way = unit(minus(p, i > 0 ? this.stops[i - 1]! : ORIGIN));
      const on = this.stops[i + 1];
      const out = on ? unit(minus(on, p)) : way;
      // Before a hairpin it faces the way in: nobody can turn round inside a ring.
      const n = dot(way, out) > 0 ? unit(add(way, out)) : way;
      const radius = rings.radii[i] ?? destinationRadius;
      return { ...p, radius, normal: [n.x, n.y, n.z] };
    });
    this.destination = faced.pop()!;
    this.gates = faced;
  }

  /** Flies the line. False if it misses a ring. */
  private drawLine(): boolean {
    const { speed, thrust, delay, step, off, seconds } = TUNING.line;
    const targets = [...this.gates, this.destination];
    this.line = [];
    let p: Vec = ORIGIN;
    let v: Vec = { x: 0, y: 0, z: speed };
    let stretch = 0;
    let since = delay;
    for (let t = 0; t < seconds; t += step) {
      this.line.push({ ...p, t, stretch, since });
      const ring = targets[stretch]!;
      if (since >= delay) {
        const change = minus(scale(unit(minus(ring, p)), speed), v);
        const size = length(change);
        v = add(v, scale(change, Math.min(1, (thrust * step) / (size || 1))));
      }
      const next = add(p, scale(v, step));
      const n = facing(ring);
      const [before, after] = [dot(minus(p, ring), n), dot(minus(next, ring), n)];
      if (before < 0 && after >= 0) {
        const at = add(p, scale(v, (step * before) / (before - after)));
        if (distance(at, ring) > ring.radius * off) return false;
        stretch += 1;
        since = 0;
        if (stretch === targets.length) return true;
      }
      p = next;
      since += step;
    }
    return false;
  }

  /** The point of the line after a share of a stretch, and the way it goes there. */
  private onLine(stretch: number, share: number): { p: Step; way: Vec } {
    const steps = this.line.filter((s) => s.stretch === stretch);
    const i = Math.min(steps.length - 2, Math.floor(share * (steps.length - 1)));
    return { p: steps[i]!, way: unit(minus(steps[i + 1]!, steps[i]!)) };
  }

  private placeBonus(rng: Rng): void {
    const { count, radius, out, at, offLine, offRings } = TUNING.bonus;
    const wanted = rng.int(...count);
    for (let i = 0; i < TUNING.layouts && this.bonus.length < wanted; i++) {
      // Not beside the first stretch, which is for learning.
      const stretch = rng.int(1, this.stops.length - 1);
      const { p: near, way } = this.onLine(stretch, rng.range(...at));
      const p = around(rng, near, way, rng.range(...out));
      const isApart =
        this.line.every((s) => distance(s, p) > offLine) &&
        this.allRings.every((g) => distance(g, p) > offRings);
      if (!isApart) continue;
      this.bonus.push({ ...p, radius, normal: [way.x, way.y, way.z], isBonus: true });
    }
  }

  private get allRings(): Ring[] {
    return [...this.gates, this.destination, ...this.bonus];
  }

  private get bounds(): RingMap['bounds'] {
    const [x, y, z] = AXIS_NAMES.map((k): [number, number] => {
      const all = [0, ...this.stops.map((p) => p[k])];
      return [Math.min(...all) - TUNING.edge, Math.max(...all) + TUNING.edge];
    });
    return { x: x!, y: y!, z: z! };
  }

  private placePickups(): void {
    const { wisps, orbs } = TUNING;
    for (let i = 0; i < this.stops.length; i++) {
      for (let k = 0; k < wisps.count; k++) {
        const { x, y, z } = this.onLine(i, lerp(...wisps.at, k / (wisps.count - 1))).p;
        this.wisps.push({ x, y, z });
      }
    }
    for (const i of orbs) {
      const { x, y, z } = this.onLine(i, lerp(...TUNING.belt.at, 0.5) + 0.06).p;
      this.orbs.push({ x, y, z });
    }
  }

  /** As central as it can be, so that it is seen from everywhere. */
  private placeLandmark(rng: Rng): void {
    const { radius: size, off, tries, kinds } = TUNING.landmark;
    const radius = rng.range(...size);
    const centre = scale(
      this.stops.reduce((sum, p) => add(sum, p), ORIGIN),
      1 / this.stops.length,
    );
    const toLine = (p: Vec) => Math.min(...this.line.map((s) => distance(s, p)));
    for (let i = 0; i < tries; i++) {
      // Farther and farther out, until there is room.
      const far = (i / tries) * TUNING.space.x[1];
      const p = around(rng, centre, unit(sphere(rng)), far);
      if (toLine(p) < radius + off || !this.isFree(p, radius)) continue;
      this.landmark = { ...p, radius, kind: rng.pick(kinds), rock: this.rocks.length };
      this.rocks.push({ ...p, radius, vx: 0, vy: 0, vz: 0 });
      return;
    }
    throw new Error('no room for a landmark');
  }

  private placeBelt(rng: Rng, stretch: number): void {
    const { at, depth, reach, count, radius: size, room, spread } = TUNING.belt;
    const { p: middle, way } = this.onLine(stretch, rng.range(...at));
    this.spreadOut(this.scaled(rng, count), spread, room, () => {
      const p = around(rng, middle, way, reach * Math.sqrt(rng.float()));
      return { p: add(p, scale(way, depth * rng.range(-0.5, 0.5))), radius: rng.range(...size) };
    });
  }

  private placeSwingers(rng: Rng): void {
    const { count, at, radius: size, out, seconds } = TUNING.swingers;
    for (let i = 1; i < this.stops.length; i++) {
      const wanted = this.scaled(rng, count);
      for (let k = 0; k < wanted; k++) {
        this.attempt(() => {
          const { p, way } = this.onLine(i, lerp(...at, (k + rng.float()) / wanted));
          const radius = rng.range(...size);
          const over = scale(minus(around(rng, p, way, 1), p), rng.range(...out) + radius);
          const phase = rng.range(0, TAU);
          const a = scale(over, cos(phase));
          const b = scale(over, sin(phase));
          return this.placeMover(p, radius, a, b, rng.range(...seconds));
        });
      }
    }
  }

  private placeMoons(rng: Rng): void {
    const { count, radius: size, gap, seconds } = TUNING.moons;
    // Not at the first ring, which is a gift.
    for (const ring of this.gates.slice(1)) {
      const wanted = this.scaled(rng, count);
      const [side, over] = squareTo(facing(ring));
      const start = rng.range(0, TAU);
      const time = rng.range(...seconds);
      const radius = rng.range(...size);
      const out = ring.radius + gap + radius;
      for (let i = 0; i < wanted; i++) {
        const angle = start + (i * TAU) / wanted;
        const a = add(scale(side, -sin(angle) * out), scale(over, cos(angle) * out));
        const b = add(scale(side, cos(angle) * out), scale(over, sin(angle) * out));
        this.push(ring, radius, a, b, time);
      }
    }
  }

  private placeWanderers(rng: Rng): void {
    const { count, radius: size, out, seconds } = TUNING.wanderers;
    for (let i = this.scaled(rng, count); i > 0; i--) {
      this.attempt(() => {
        const stretch = rng.int(1, this.stops.length - 1);
        const { p: near, way } = this.onLine(stretch, rng.float());
        const far = rng.range(...out);
        const p = around(rng, near, way, far);
        // Its circle passes through the line, on any slant.
        const inward = scale(minus(near, p), rng.range(0.85, 1.1));
        const [side, over] = squareTo(unit(inward));
        const slant = rng.range(0, TAU);
        const b = scale(add(scale(side, cos(slant)), scale(over, sin(slant))), length(inward));
        const phase = rng.range(0, TAU);
        return this.placeMover(
          p,
          rng.range(...size),
          add(scale(inward, cos(phase)), scale(b, sin(phase))),
          add(scale(inward, -sin(phase)), scale(b, cos(phase))),
          rng.range(...seconds),
        );
      });
    }
  }

  private scatter(rng: Rng): void {
    const { count, radius: size, room, spread } = TUNING.scattered;
    const { x, y, z } = this.bounds;
    this.spreadOut(this.scaled(rng, count), spread, room, () => ({
      p: { x: rng.range(...x), y: rng.range(...y), z: rng.range(...z) },
      radius: rng.range(...size),
    }));
  }

  /** How far a place is from the way: from the line, and from the straight ways between the rings. */
  private offWay(p: Vec): number {
    const stops = [...this.gates, this.destination];
    return Math.min(
      ...this.line.map((s) => distance(s, p)),
      ...stops.map((g, i) => toSegment(p, i > 0 ? stops[i - 1]! : ORIGIN, g)),
    );
  }

  /** Every second small rock goes, far from the way. Those near it stay as they are. */
  private thinOut(): void {
    const { far, small } = TUNING.giants;
    let count = 0;
    this.rocks = this.rocks.filter((rock) => {
      const isSpare = !rock.swing && rock.radius <= small && this.offWay(rock) > far;
      if (isSpare) count += 1;
      return !isSpare || count % 2 === 1;
    });
  }

  /** Each where it is seen from the most rings that see none yet. Rocks in its place make room. */
  private placeGiants(rng: Rng): void {
    const { kinds, radius: size, off, room, tries } = TUNING.giants;
    const { x, y, z } = this.bounds;
    const blind = new Set(this.views());
    const placed: { p: Vec; reach: number }[] = [];
    const balls: FlightRock[] = [];
    for (const kind of kinds) {
      const radius = rng.range(...size);
      const reach = radius * GIANT_REACH[kind];
      let best: Vec | null = null;
      let most = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < tries; i++) {
        const p = { x: rng.range(...x), y: rng.range(...y), z: rng.range(...z) };
        const isApart =
          distance(p, this.landmark) > reach + this.landmark.radius + room &&
          placed.every((o) => distance(p, o.p) > reach + o.reach + room);
        if (!isApart || this.offWay(p) < reach + off || this.isBehindRing(p, reach)) continue;
        // What it adds first, and then how far it is from the other ones.
        const apart = Math.min(1, ...placed.map((o) => distance(p, o.p) / TUNING.giants.sight));
        const worth = [...blind].filter((v) => sees(v, p)).length + apart;
        if (worth <= most) continue;
        most = worth;
        best = p;
      }
      if (!best) continue;
      const at = best;
      const long = unit(sphere(rng));
      placed.push({ p: at, reach });
      for (const v of blind) if (sees(v, at)) blind.delete(v);
      this.rocks = this.rocks.filter((o) => o.swing || distance(o, at) > reach + o.radius + room);
      const own = giantRocks(kind, at, radius, [long.x, long.y, long.z]);
      this.giants.push({ kind, rocks: own.map((_, i) => balls.length + i) });
      balls.push(...own);
    }
    for (const giant of this.giants) giant.rocks = giant.rocks.map((i) => this.rocks.length + i);
    this.rocks.push(...balls);
  }

  /** From the start and every ring, the way to the next. */
  private views(): View[] {
    const stops = [ORIGIN, ...this.gates, this.destination];
    return stops.slice(1).map((to, i) => ({ from: stops[i]!, way: unit(minus(to, stops[i]!)) }));
  }

  private isBehindRing(p: Vec, reach: number): boolean {
    const stops = [...this.gates, this.destination];
    return this.views().some(({ from, way }, i) => {
      const ring = stops[i]!;
      const far = dot(minus(p, from), way);
      const near = distance(ring, from);
      if (far < near) return false;
      const aside = distance(minus(p, from), scale(way, far));
      return (aside - reach) / far < ring.radius / near + TUNING.giants.beside;
    });
  }

  /** Places standing rocks, each at the best of `spread` places: the one farthest from the others. */
  private spreadOut(
    count: number,
    spread: number,
    room: number,
    choose: () => { p: Vec; radius: number },
  ): void {
    for (let i = 0; i < count; i++) {
      let best: { p: Vec; radius: number } | null = null;
      let widest = room;
      for (let k = 0; k < spread; k++) {
        const { p, radius } = choose();
        if (!this.isFree(p, radius)) continue;
        const still = this.rocks.filter((o) => !o.swing);
        const apart = Math.min(
          ...still.map((o) => distance(p, o) - o.radius - radius),
          Number.MAX_VALUE,
        );
        if (apart <= widest) continue;
        best = { p, radius };
        widest = apart;
      }
      if (best) this.rocks.push({ ...best.p, radius: best.radius, vx: 0, vy: 0, vz: 0 });
    }
  }

  /** Room for a standing rock: off the line, off the rings and pickups. */
  private isFree(p: Vec, radius: number): boolean {
    const { approach, lane, room } = TUNING;
    const reach = radius + SHIP_RADIUS_CU;
    const stops = [...this.gates, this.destination];
    const wide = stops.map((g) => reach + Math.min(g.radius * lane.radii, lane.afterRing));
    const isOffWay = stops.every(
      (g, i) => toSegment(p, i > 0 ? stops[i - 1]! : ORIGIN, g) > wide[i]!,
    );
    const isOffLights = this.allRings.every((g) => {
      const axis = scale(facing(g), approach.length);
      return toSegment(p, minus(g, axis), add(g, axis)) > reach + approach.room;
    });
    const isOffLine = this.line.every((s) => {
      const isTurning = s.stretch > 0 && s.since < lane.seconds;
      return distance(s, p) > (isTurning ? reach + lane.afterRing : wide[s.stretch]!);
    });
    return isOffWay && isOffLights && isOffLine && this.isOffThings(p, reach + room);
  }

  private isOffRings(p: Vec, reach: number): boolean {
    return this.allRings.every(
      (g) => distance(p, g) > reach + g.radius + (g.isBonus ? TUNING.bonus.rockFree : 0),
    );
  }

  private isOffThings(p: Vec, reach: number): boolean {
    return (
      this.isOffRings(p, reach) &&
      [...this.wisps, ...this.orbs].every((o) => distance(p, o) > reach)
    );
  }

  /** A rock that moves may cross the line, but never a ring, the gate at the end or the start. */
  private placeMover(p: Vec, radius: number, a: Vec, b: Vec, seconds: number): boolean {
    const { room, tries } = TUNING;
    const reach = radius + SHIP_RADIUS_CU + room;
    const start = this.stops[0]!;
    for (let i = 0; i < tries; i++) {
      const angle = (i * TAU) / tries;
      const at = add(p, add(scale(a, sin(angle)), scale(b, cos(angle))));
      const isInRock = this.rocks.some((o) => !o.swing && distance(at, o) < radius + o.radius);
      if (
        !this.isOffRings(at, reach) ||
        isInRock ||
        toSegment(at, ORIGIN, start) < reach + TUNING.calm
      )
        return false;
    }
    this.push(p, radius, a, b, seconds);
    return true;
  }

  private push({ x, y, z }: Vec, radius: number, a: Vec, b: Vec, seconds: number): void {
    const swing = { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, seconds };
    this.rocks.push({ x, y, z, radius, vx: 0, vy: 0, vz: 0, swing });
  }

  /** Fractions are left to chance, so that half the density gives half the maps a lone rock. */
  private scaled(rng: Rng, count: number): number {
    return Math.floor(count * this.density + rng.float());
  }

  private attempt(place: () => boolean): void {
    for (let i = 0; i < TUNING.tries; i++) if (place()) return;
  }
}

/** What a pilot sees at a ring, on the way to the next. */
interface View {
  from: Vec;
  way: Vec;
}

function sees({ from, way }: View, p: Vec): boolean {
  const { view, sight } = TUNING.giants;
  const far = distance(p, from);
  const ahead = dot(minus(p, from), way) / far;
  return far < sight && ahead > view[0] && ahead < view[1];
}

const AXIS_NAMES = ['x', 'y', 'z'] as const;
const ORIGIN: Vec = { x: 0, y: 0, z: 0 };

/** A direction, any way. */
function sphere(rng: Rng): Vec {
  const z = rng.range(-1, 1);
  const angle = rng.range(0, TAU);
  const flat = Math.sqrt(1 - z * z);
  return { x: flat * cos(angle), y: flat * sin(angle), z };
}

const AXES = (() => {
  const rng = makeRng(1);
  return Array.from({ length: TUNING.rings.axes }, () => sphere(rng));
})();

/** The rings lie along no axis, not even roughly, and one stretch goes steeply up or down. */
function hasShape(stops: readonly Vec[]): boolean {
  const { climb, back } = TUNING.rings;
  const ways = stops.slice(1).map((p, i) => unit(minus(p, stops[i]!)));
  const betweenRings = ways.slice(0, -1);
  return (
    ways.some((w) => Math.abs(w.y) > climb) &&
    AXES.every((axis) => betweenRings.some((w) => dot(w, axis) < -back))
  );
}

const facing = ({ normal: [x, y, z] }: Ring): Vec => ({ x, y, z });
const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const minus = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a: Vec): number => Math.sqrt(dot(a, a));
const unit = (a: Vec): Vec => scale(a, 1 / (length(a) || 1));
const distance = (a: Vec, b: Vec): number => length(minus(a, b));

function toSegment(p: Vec, a: Vec, b: Vec): number {
  const way = minus(b, a);
  const share = dot(minus(p, a), way) / (dot(way, way) || 1);
  return distance(p, add(a, scale(way, Math.min(1, Math.max(0, share)))));
}

/** Two directions square to `way` and to each other. */
function squareTo(way: Vec): [Vec, Vec] {
  const other = Math.abs(way.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const side = unit(cross(other, way));
  return [side, cross(way, side)];
}

const cross = (a: Vec, b: Vec): Vec => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

/** A point `out` from `p`, any way round, square to `way`. */
function around(rng: Rng, p: Vec, way: Vec, out: number): Vec {
  const [side, over] = squareTo(way);
  const angle = rng.range(0, TAU);
  return add(p, add(scale(side, out * cos(angle)), scale(over, out * sin(angle))));
}
