import { SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, lerp, sin, TAU } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import type { momentum } from '@/sim';

type FlightLeg = ReturnType<typeof momentum.makeLeg>;
type FlightGate = FlightLeg['gates'][number];
type FlightRock = FlightLeg['rocks'][number];
type Rng = ReturnType<typeof makeRng>;
type Span = readonly [number, number];

interface Vec {
  x: number;
  y: number;
  z: number;
}

/** Section 5 of the feel spec for flight in true 3D. Lengths in cu, times in s. */
const TUNING = {
  /** Rings stay this near the middle of the volume, and this far apart. */
  rings: {
    reach: 520,
    apart: [600, 880] as Span,
    /** Turn from one stretch to the next, degrees. */
    turn: [32, 85] as Span,
    /** Tighter and tighter. The first one is a gift: a ship that only coasts passes through it. */
    radii: [70, 65, 60, 55, 50, 45],
    firstAt: [600, 700] as Span,
    firstOff: [15, 35] as Span,
    /** No ring comes this near the way between two others. */
    clear: 330,
    /** The way does not go back past the start. */
    leastZ: 350,
  },
  destinationRadius: 110,
  /** Layouts tried before the turns count as impossible. */
  layouts: 400,

  /**
   * The line: how an unhurried pilot flies it. It enters at the entry speed, thinks for a moment at every ring, and
   * then pushes until it flies straight at the next one.
   */
  line: { speed: 160, thrust: 100, delay: 0.35, step: 1 / 30, off: 0.6, seconds: 60 },
  /** Par, as a share of the time the line takes. */
  par: 1,
  /** Free of standing rocks on every side of the line, and more of it just after a ring, where everybody turns. */
  lane: { room: 45, afterRing: 95, seconds: 1.4 },

  /** A belt of big rocks across every stretch but the first, square to the line, with the lane through it. */
  belt: {
    at: [0.5, 0.72] as Span,
    depth: 200,
    reach: 330,
    count: 13,
    radius: [34, 74] as Span,
    room: 14,
    spread: 5,
  },
  /** Rocks that swing to and fro across the line, slowly enough to be read. */
  swingers: {
    /** On each stretch after the first. */
    count: [1, 1, 1, 1, 1, 1],
    at: [0.34, 0.8] as Span,
    radius: [20, 32] as Span,
    out: [95, 150] as Span,
    seconds: [7, 10] as Span,
  },
  /** Moons that circle a ring just outside its opening. */
  moons: { count: 2, radius: [13, 20] as Span, gap: 14, seconds: [6, 9] as Span },
  /** Big slow rocks on wide circles through the open space, so that no place is safe for ever. */
  wanderers: {
    count: 6,
    radius: [38, 62] as Span,
    out: [130, 260] as Span,
    seconds: [14, 24] as Span,
  },
  /** Rocks all over the volume. They show the pilot how it moves, whichever way it goes. */
  scattered: { count: 85, radius: [16, 70] as Span, reach: 740, beyond: 250, room: 40, spread: 4 },

  /** Wisps along the line, one every so many cu, in the middle part of each stretch. */
  wisps: { count: 3, at: [0.3, 0.75] as Span },
  /** Stretches with a boost orb in the gap of their belt. */
  orbs: [2, 4],
  /** Nothing that moves comes this near the way to the first ring: the first seconds are calm. */
  calm: 90,
  /** Free space round rings and pickups. */
  room: 24,
  tries: 40,
  /** The edges of the volume. */
  bounds: { side: 800, beyond: 300 },
};

const NAMES = ['Vega Vista', 'Port Cinder', 'Halfway Halo', 'Tin Lantern', 'Old Meridian'];

/** To and fro, or round and round: `a` sin + `b` cos of the time over `seconds`. */
export interface Swing {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  seconds: number;
}
export type RingRock = FlightRock & { swing?: Swing };
export type Ring = FlightGate & { normal: [x: number, y: number, z: number] };
export interface RingMap extends Omit<FlightLeg, 'rocks' | 'gates' | 'destination'> {
  rocks: RingRock[];
  gates: Ring[];
  destination: Ring & { name: string };
  bounds: { x: Span; y: Span; z: Span };
  /** Seconds that a good flight takes. */
  par: number;
  /** Length of the line through all rings, cu. */
  lineLength: number;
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
 * Six rings on a winding line through open space, for the ship that can go anywhere. The same seed and density give
 * the same map. `density` scales the rocks from 0.5 to 2. Rings, wisps and orbs stay where they are.
 */
export function makeRingMap(seed: number, density = 1): RingMap {
  return new Builder(makeRng(derive(seed, 'momentum-rings')), density).build(seed);
}

class Builder {
  private stops: Vec[] = [];
  private gates: Ring[] = [];
  private destination!: Ring;
  private line: Step[] = [];
  private readonly rocks: RingRock[] = [];
  private readonly wisps: Vec[] = [];
  private readonly orbs: Vec[] = [];

  constructor(
    private readonly rng: Rng,
    private readonly density: number,
  ) {}

  build(seed: number): RingMap {
    const { bounds } = TUNING;
    this.layOut();
    this.placePickups();
    // Each kind has its own dice, so a slider that adds one leaves the others where they are.
    for (let i = 1; i < this.stops.length; i++) this.placeBelt(this.rng.fork(`belt${i}`), i);
    this.placeSwingers(this.rng.fork('swingers'));
    this.placeMoons(this.rng.fork('moons'));
    this.placeWanderers(this.rng.fork('wanderers'));
    this.scatter(this.rng.fork('scattered'));
    const top = Math.max(...this.stops.map((p) => p.z));
    const lineLength = this.line
      .slice(1)
      .reduce((sum, p, i) => sum + distance(p, this.line[i]!), 0);
    const side: Span = [-bounds.side, bounds.side];
    const { rocks, wisps, orbs, gates } = this;
    const destination = { ...this.destination, name: this.rng.fork('name').pick(NAMES) };
    return {
      seed,
      length: top,
      rocks,
      wisps,
      orbs,
      gates,
      destination,
      bounds: { x: side, y: side, z: [-bounds.beyond, top + bounds.beyond] },
      par: this.line.at(-1)!.t * TUNING.par,
      lineLength,
    };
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
    const { rings } = TUNING;
    const angle = rng.range(0, TAU);
    const off = rng.range(...rings.firstOff);
    const stops: Vec[] = [
      { x: off * cos(angle), y: off * sin(angle), z: rng.range(...rings.firstAt) },
    ];
    let way: Vec = { x: 0, y: 0, z: 1 };
    while (stops.length <= rings.radii.length) {
      const from = stops.at(-1)!;
      let next: Vec | null = null;
      for (let k = 0; k < TUNING.tries && !next; k++) {
        const turn = (rng.range(...rings.turn) * TAU) / 360;
        const [side, over] = squareTo(way);
        const round = rng.range(0, TAU);
        const across = add(scale(side, cos(round)), scale(over, sin(round)));
        const to = add(scale(way, cos(turn)), scale(across, sin(turn)));
        const p = add(from, scale(to, rng.range(...rings.apart)));
        const isInside =
          Math.abs(p.x) < rings.reach && Math.abs(p.y) < rings.reach && p.z > rings.leastZ;
        const isClear = stops
          .slice(0, -1)
          .every(
            (s, i) =>
              distance(p, s) > rings.clear &&
              toSegment(p, i > 0 ? stops[i - 1]! : ORIGIN, s) > rings.clear &&
              toSegment(s, from, p) > rings.clear,
          );
        if (!isInside || !isClear) continue;
        next = p;
        way = to;
      }
      if (!next) return null;
      stops.push(next);
    }
    return stops;
  }

  /** A ring faces halfway between the way in and the way out. The gate at the end faces the way in. */
  private faceRings(): void {
    const { rings, destinationRadius } = TUNING;
    const faced = this.stops.map((p, i): Ring => {
      const way = unit(minus(p, i > 0 ? this.stops[i - 1]! : ORIGIN));
      const on = this.stops[i + 1];
      const n = on ? unit(add(way, unit(minus(on, p)))) : way;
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
      const wanted = this.scaled(rng, count[i - 1]!);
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
    const { reach } = TUNING.rings;
    for (let i = this.scaled(rng, count); i > 0; i--) {
      this.attempt(() => {
        const stretch = rng.int(1, this.stops.length - 1);
        const { p: near, way } = this.onLine(stretch, rng.float());
        const far = rng.range(...out);
        const p = around(rng, near, way, far);
        if (Math.abs(p.x) > reach + far || Math.abs(p.y) > reach + far) return false;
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
    const { count, radius: size, reach, beyond, room, spread } = TUNING.scattered;
    const top = Math.max(...this.stops.map((p) => p.z)) + beyond;
    this.spreadOut(this.scaled(rng, count), spread, room, () => ({
      p: { x: rng.range(-reach, reach), y: rng.range(-reach, reach), z: rng.range(0, top) },
      radius: rng.range(...size),
    }));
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
    const { lane, room } = TUNING;
    const reach = radius + SHIP_RADIUS_CU;
    const isOffLine = this.line.every((s) => {
      const isTurning = s.stretch > 0 && s.since < lane.seconds;
      return distance(s, p) > reach + (isTurning ? lane.afterRing : lane.room);
    });
    return isOffLine && this.isOffThings(p, reach + room);
  }

  private isOffThings(p: Vec, reach: number): boolean {
    const isOffRings = [...this.gates, this.destination].every(
      (g) => distance(p, g) > reach + g.radius,
    );
    return isOffRings && [...this.wisps, ...this.orbs].every((o) => distance(p, o) > reach);
  }

  /** A rock that moves may cross the line, but never a ring, the gate at the end or the start. */
  private placeMover(p: Vec, radius: number, a: Vec, b: Vec, seconds: number): boolean {
    const { room, tries } = TUNING;
    const reach = radius + SHIP_RADIUS_CU + room;
    const start = this.stops[0]!;
    for (let i = 0; i < tries; i++) {
      const angle = (i * TAU) / tries;
      const at = add(p, add(scale(a, sin(angle)), scale(b, cos(angle))));
      const isOffRings = [...this.gates, this.destination].every(
        (g) => distance(at, g) > reach + g.radius,
      );
      const isInRock = this.rocks.some((o) => !o.swing && distance(at, o) < radius + o.radius);
      if (!isOffRings || isInRock || toSegment(at, ORIGIN, start) < reach + TUNING.calm)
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

const ORIGIN: Vec = { x: 0, y: 0, z: 0 };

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
